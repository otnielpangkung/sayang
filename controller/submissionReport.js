const { sequelize, Sequelize } = require('../models');

function expenses(filter = '') {
    return `
        SELECT ItemId, InvoiceId, amount FROM SubInvoices
        WHERE ItemId IS NOT NULL ${filter}
        UNION ALL
        SELECT c.ItemId, a.InvoiceId, CAST(c.amount AS SIGNED) * c.quantity
        FROM PersonalCosts c JOIN Assignments a ON a.id = c.AssignmentId
        WHERE c.ItemId IS NOT NULL ${filter}
    `;
}

exports.summary = async (req, res, next) => {
    const { year } = req.query;
    if (typeof year !== 'string' || !/^\d{4}$/.test(year)) return res.status(400).json({ message: 'Tahun tidak valid.' });
    try {
        const rows = await sequelize.query(`
            SELECT CASE WHEN i.payDate IS NOT NULL AND CAST(i.payDate AS CHAR) <> '' THEN 'paid'
                        WHEN i.isApproved = 1 AND COALESCE(i.status,'') NOT IN ('rejected','needs_revision') THEN 'approved'
                        ELSE 'outstanding' END AS category,
                   COUNT(*) AS documents, CAST(COALESCE(SUM(e.amount),0) AS CHAR) AS amount
            FROM Invoices i
            LEFT JOIN (SELECT InvoiceId, SUM(amount) AS amount FROM (${expenses()}) expense_rows GROUP BY InvoiceId) e
                ON e.InvoiceId = i.id
            WHERE i.date >= :start AND i.date < :end
            GROUP BY category
        `, { replacements: { start: year + '-01-01', end: (Number(year) + 1) + '-01-01' }, type: Sequelize.QueryTypes.SELECT });
        res.json({ data: rows });
    } catch (error) { next(error); }
};

exports.byItem = async (req, res, next) => {
    const item = Number(req.params.id);
    if (!Number.isSafeInteger(item) || item < 1) return res.status(400).json({ message: 'Item tidak valid.' });
    try {
        const rows = await itemRows([item]);
        res.json({ data: rows });
    } catch (error) { next(error); }
};

async function itemRows(ids, transaction) {
    if (!ids.length) return [];
    return sequelize.query(`
            SELECT e.ItemId, i.id, i.date, i.number AS invoiceNumber, COALESCE(NULLIF(TRIM(i.notes),''), a.kegiatan, i.number) AS description,
                   CAST(e.amount AS CHAR) AS amount
            FROM (SELECT ItemId, InvoiceId, SUM(amount) AS amount FROM (${expenses('AND ItemId IN (:ids)')}) expense_rows GROUP BY ItemId, InvoiceId) e
            JOIN Invoices i ON i.id = e.InvoiceId
            LEFT JOIN (SELECT InvoiceId, MAX(kegiatan) AS kegiatan FROM Assignments GROUP BY InvoiceId) a ON a.InvoiceId = i.id
            ORDER BY i.date DESC, i.id DESC
        `, { replacements: { ids }, transaction, type: Sequelize.QueryTypes.SELECT });
}

const db = require('../models');
const { entities, fields } = require('../services/budgetDraft');
const { buildTree } = require('../services/budgetTree');
const { getItemsTotals } = require('../services/budgetLevel');

exports.budgetReport = async (req, res, next) => {
    const { year, outputs, level } = req.query;
    const levels = ['Output','SubOutput','Komponen','SubKomponen','Account','Fund','Item','Transaction'];
    const depth = levels.indexOf(level);
    const ids = typeof outputs === 'string' ? outputs.split(',').map(Number) : [];
    if (typeof year !== 'string' || !/^\d{4}$/.test(year) || depth < 0 ||
        (outputs !== undefined && (!ids.length || ids.some(id => !Number.isSafeInteger(id) || id < 1)))) {
        return res.status(400).json({ message: 'Pilihan laporan tidak valid.' });
    }
    if (level === 'Transaction' && !req.permissions.has('invoices.read')) {
        return res.status(403).json({ message: 'Tidak ada akses transaksi.' });
    }
    try {
        const data = await sequelize.transaction(async transaction => {
            const snapshot = {};
            for (const type of entities) {
                const where = type === 'Output' ? { year, ...(ids.length ? { id: ids } : {}) }
                    : { OutputId: snapshot.Output.map(row => row.id) };
                snapshot[type] = await db[type].findAll({
                    where, attributes: ['id', ...fields[type]], order: [['id','ASC']], raw: true, transaction
                });
            }
            const accounts = await db.Account.findAll({ attributes: ['id','code','name'], raw: true, transaction });
            const itemIds = snapshot.Item.map(row => row.id);
            const totals = await getItemsTotals(itemIds, { transaction });
            const realized = new Map(totals.map(row => [row.id, BigInt(row.totalRealized)]));
            const transactions = new Map();
            if (level === 'Transaction') {
                for (const row of await itemRows(itemIds, transaction)) {
                    if (!transactions.has(row.ItemId)) transactions.set(row.ItemId, []);
                    transactions.get(row.ItemId).push(row);
                }
            }
            function visit(node) {
                const value = node.type === 'Item' ? realized.get(node.id) ?? 0n
                    : node.children.reduce((sum, child) => sum + visit(child), 0n);
                node.totalRealized = String(value);
                if (node.children) node.children = node.children.filter(child => levels.indexOf(child.type) <= depth);
                if (transactions.has(node.id) && node.type === 'Item') node.transactions = transactions.get(node.id);
                return value;
            }
            const tree = buildTree(snapshot, accounts, year);
            tree.outputs.forEach(visit);
            return tree.outputs;
        });
        res.json({ data });
    } catch (error) { next(error); }
};