'use strict';
const db = require('../models');
const { entities, fields, fail, fundTypes } = require('./budgetDraft');
const { buildTree } = require('./budgetTree');

// Aggregate invoice lines and travel costs once per item before joining the budget.
const realizationByItem = (filterByItem = false, excludeInvoice = false, excludePersonal = false) => `
    SELECT ItemId, SUM(amount) AS amount
    FROM (
        SELECT ItemId, amount FROM SubInvoices ${filterByItem ? 'WHERE ItemId IN (:itemIds)' : ''}
            ${excludeInvoice ? 'AND (InvoiceId IS NULL OR InvoiceId <> :invoiceId)' : ''}
        UNION ALL
        SELECT ItemId, CAST(amount AS SIGNED) * quantity FROM PersonalCosts ${filterByItem ? 'WHERE ItemId IN (:itemIds)' : ''}
            ${excludePersonal ? 'AND (PersonalId IS NULL OR PersonalId <> :personalId)' : ''}
    ) expenses
    GROUP BY ItemId
`;

function withRemaining(row) {
    return { ...row, remainingAmount: row.totalAmount == null ? null :
        (BigInt(row.totalAmount) - BigInt(row.totalRealized) - BigInt(row.totalBlocked)).toString() };
}

function summarize(nodes) {
    const itemCount = nodes.reduce((sum, node) => sum + node.itemCount, 0);
    const missingAmountCount = nodes.reduce((sum, node) => sum + node.missingAmountCount, 0);
    const totalAmount = missingAmountCount ? null : nodes.reduce((sum, node) => sum + BigInt(node.totalAmount), 0n).toString();
    const totalRealized = nodes.reduce((sum, node) => sum + BigInt(node.totalRealized), 0n).toString();
    const totalBlocked = nodes.reduce((sum, node) => sum + BigInt(node.totalBlocked), 0n).toString();
    return withRemaining({ itemCount, missingAmountCount, totalAmount, totalRealized, totalBlocked });
}

async function loadRoots(year, transaction) {
    const [rows] = await db.sequelize.query(`
        SELECT o.id, o.name, o.year, COUNT(i.id) AS itemCount,
            COUNT(i.id) - COUNT(i.amount) AS missingAmountCount,
            CAST(COALESCE(SUM(i.amount), 0) AS CHAR) AS totalAmount,
            CAST(COALESCE(SUM(i.blockedAmount), 0) AS CHAR) AS totalBlocked,
            CAST(COALESCE(SUM(r.amount), 0) AS CHAR) AS totalRealized,
            (COUNT(i.id) > 0
                OR EXISTS (SELECT 1 FROM SubOutputs s WHERE s.OutputId = o.id)
                OR EXISTS (SELECT 1 FROM Komponens k WHERE k.OutputId = o.id)
                OR EXISTS (SELECT 1 FROM SubKomponens s WHERE s.OutputId = o.id)) AS hasChildren
        FROM Outputs o
        LEFT JOIN Items i ON i.OutputId = o.id
        LEFT JOIN (${realizationByItem()}) r ON r.ItemId = i.id
        WHERE o.year = :year
        GROUP BY o.id, o.name, o.year
        ORDER BY o.id
    `, { replacements: { year }, transaction });
    const outputs = rows.map(row => withRemaining({
        ...row,
        type: 'Output',
        itemCount: Number(row.itemCount),
        missingAmountCount: Number(row.missingAmountCount),
        totalAmount: Number(row.missingAmountCount) ? null : row.totalAmount,
        hasChildren: Boolean(Number(row.hasChildren))
    }));
    return { ...summarize(outputs), outputs };
}

async function loadDashboard(year, transaction) {
    const summary = await loadRoots(year, transaction);
    const [spending] = await db.sequelize.query(`
        SELECT LEFT(a.code, 2) AS prefix,
            CASE WHEN COUNT(*) = COUNT(i.amount) THEN CAST(SUM(i.amount) AS CHAR) END AS totalAmount,
            CAST(COALESCE(SUM(r.amount), 0) AS CHAR) AS totalRealized
        FROM Items i
        JOIN Outputs o ON o.id = i.OutputId
        JOIN Accounts a ON a.id = i.AccountId
        LEFT JOIN (${realizationByItem()}) r ON r.ItemId = i.id
        WHERE o.year = :year AND LEFT(a.code, 2) IN ('51', '52', '53')
        GROUP BY LEFT(a.code, 2)
    `, { replacements: { year }, transaction });
    return { totalAmount: summary.totalAmount, totalRealized: summary.totalRealized, spending };
}

function parsePath(path) {
    let steps;
    try { steps = JSON.parse(path); } catch { fail('Cabang anggaran tidak valid'); }
    const types = [...entities.slice(0, -1), 'Account', 'Fund'];
    if (!Array.isArray(steps) || !steps.length || steps.length > types.length) fail('Cabang anggaran tidak valid');
    let previous = -1;
    for (const [index, step] of steps.entries()) {
        if (!Array.isArray(step) || step.length !== 2) fail('Cabang anggaran tidak valid');
        const [type, id] = step;
        const position = types.indexOf(type);
        const validId = type === 'Fund' ? id === null || fundTypes.includes(id)
            : Number.isSafeInteger(id) && id > 0 || type === 'Account' && id === null;
        if (position <= previous || (previous === -1 && position !== 0) || !validId
            || (type === 'Fund' && steps[index - 1]?.[0] !== 'Account')) {
            fail('Cabang anggaran tidak valid');
        }
        previous = position;
    }
    return steps;
}

async function loadChildren(year, path, transaction) {
    const steps = parsePath(path);
    const outputId = steps[0][1];
    const output = await db.Output.findOne({ where: { id: outputId, year }, raw: true, transaction });
    if (!output) fail('Output anggaran tidak ditemukan', 404);
    const snapshot = { Output: [output] };
    for (const type of entities.slice(1)) {
        snapshot[type] = await db[type].findAll({
            attributes: ['id', ...fields[type]], where: { OutputId: outputId },
            order: [['id', 'ASC']], raw: true, transaction
        });
    }
    const accountIds = [...new Set(snapshot.Item.map(item => item.AccountId).filter(id => id != null))];
    const accounts = await db.Account.findAll({
        attributes: ['id', 'code', 'name'], where: { id: { [db.Sequelize.Op.in]: accountIds } }, raw: true, transaction
    });
    const [expenses] = await db.sequelize.query(`
        SELECT r.ItemId, CAST(r.amount AS CHAR) AS amount
        FROM (${realizationByItem()}) r JOIN Items i ON i.id = r.ItemId
        WHERE i.OutputId = :outputId
    `, { replacements: { outputId }, transaction });
    const realized = new Map(expenses.map(row => [row.ItemId, BigInt(row.amount)]));
    const tree = buildTree(snapshot, accounts, year);
    let nodes = tree.outputs;
    for (const [type, id] of steps) {
        const parent = nodes.find(node => node.type === type && node.id === id);
        if (!parent) fail('Cabang anggaran tidak ditemukan', 404);
        nodes = parent.children;
    }
    function total(node) {
        return node.type === 'Item'
            ? realized.get(node.id) ?? 0n
            : node.children.reduce((sum, child) => sum + total(child), 0n);
    }
    return nodes.map(node => {
        const { children, ...data } = node;
        return withRemaining({ ...data, hasChildren: Boolean(children?.length), totalRealized: total(node).toString() });
    });
}

module.exports = (year, path, transaction) => path === undefined
    ? loadRoots(year, transaction)
    : loadChildren(year, path, transaction);

async function getItemsTotals(itemIds, { transaction, invoiceId, personalId } = {}) {
    if (!itemIds.length) return [];
    const [rows] = await db.sequelize.query(`
        SELECT i.id, CAST(i.amount AS CHAR) AS amount, CAST(COALESCE(i.blockedAmount, 0) AS CHAR) AS totalBlocked,
            CAST(COALESCE(r.amount, 0) AS CHAR) AS totalRealized
        FROM Items i
        LEFT JOIN (${realizationByItem(true, invoiceId != null, personalId != null)}) r ON r.ItemId = i.id
        WHERE i.id IN (:itemIds)
    `, { replacements: { itemIds, invoiceId, personalId }, transaction });
    return rows;
}

module.exports.loadDashboard = loadDashboard;
module.exports.getItemsTotals = getItemsTotals;
module.exports.getItemTotals = async itemId => {
    const [row] = await getItemsTotals([itemId]);
    return row && withRemaining({ ...row, totalAmount: row.amount });
};
