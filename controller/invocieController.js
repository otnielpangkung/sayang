const { createNumberedInvoice, lockInvoiceNumbers } = require('../services/invoiceNumber');
const { list, search } = require('../services/pagination');

const { User, Assignment, Invoice, InvoiceHistory, SubInvoice, Item, Division, Tax, Account, Output, SubOutput, Komponen, SubKomponen, sequelize } = require('../models');
const budgetItemLabel = require('../services/budgetItemLabel');
const { getItemsTotals } = require('../services/budgetLevel');
const { Op, Transaction } = require('sequelize');
const { assertInvoiceEditable, canDeleteInvoice, isInvoiceLocked } = require('../services/invoiceAccess');
const { recordInvoiceHistory } = require('../services/invoiceHistory');

exports.getTaxOptions = async (req, res) => {
    const taxes = await Tax.findAll({
        attributes: ['id', 'name'],
        order: [['name', 'ASC'], ['id', 'ASC']],
        raw: true
    });
    return res.json({ data: taxes.map(tax => ({ value: tax.id, label: tax.name })) });
};

function invalid(message, status = 400) {
    throw Object.assign(new Error(message), { status });
}

function invoiceLines(subInvoices) {
    if (!Array.isArray(subInvoices) || !subInvoices.length) invalid('Rincian invoice wajib diisi.');
    const itemAmounts = new Map();
    const taxIds = new Set();
    let itemTotal = 0n;
    let taxTotal = 0n;
    const lines = subInvoices.map((line, index) => {
        const row = index + 1;
        if (!line || Boolean(line.ItemId) === Boolean(line.TaxId)) {
            invalid(`Pilih salah satu, item anggaran atau pajak, pada baris ${row}.`);
        }
        const id = line.ItemId || line.TaxId;
        if (!/^\d+$/.test(String(id)) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) {
            invalid(`ID item atau pajak pada baris ${row} tidak valid.`);
        }
        if (!/^\d+$/.test(String(line.amount)) || Number(line.amount) < 1 || Number(line.amount) > 2147483647) {
            invalid(`Nominal pada baris ${row} harus antara Rp 1 dan Rp 2.147.483.647.`);
        }
        const amount = BigInt(line.amount);
        const itemId = line.ItemId ? Number(id) : null;
        const taxId = line.TaxId ? Number(id) : null;
        if (itemId) {
            itemTotal += amount;
            itemAmounts.set(itemId, (itemAmounts.get(itemId) || 0n) + amount);
        } else {
            taxTotal += amount;
            taxIds.add(taxId);
        }
        return { ItemId: itemId, TaxId: taxId, amount: Number(amount), notes: line.notes || null };
    });
    if (!itemAmounts.size) invalid('Tambahkan minimal satu baris item anggaran.');
    if (taxTotal > itemTotal) invalid('Total pajak tidak boleh melebihi total nominal item.');
    return { lines, itemAmounts, taxIds };
}

const formatAmount = new Intl.NumberFormat('id-ID');

async function validateBudget({ itemAmounts, taxIds }, transaction, invoiceId) {
    const ids = [...itemAmounts.keys()].sort((a, b) => a - b);
    const items = await Item.findAll({
        attributes: ['id', 'name'], where: { id: ids }, order: [['id', 'ASC']],
        lock: transaction.LOCK.UPDATE, transaction
    });
    if (items.length !== ids.length) invalid('Salah satu item anggaran tidak ditemukan.');
    if (taxIds.size && await Tax.count({ where: { id: [...taxIds] }, transaction }) !== taxIds.size) {
        invalid('Salah satu pajak tidak ditemukan.');
    }
    const totals = new Map((await getItemsTotals(ids, { transaction, invoiceId })).map(row => [row.id, row]));
    for (const item of items) {
        const { amount, totalRealized, totalBlocked = 0 } = totals.get(item.id);
        if (amount == null) invalid(`Pagu item #${item.id} (${item.name}) belum ditetapkan.`);
        const remaining = BigInt(amount) - BigInt(totalRealized) - BigInt(totalBlocked);
        const requested = itemAmounts.get(item.id);
        if (requested > remaining) {
            invalid(`Total item #${item.id} (${item.name}) Rp ${formatAmount.format(requested)} melebihi sisa pagu Rp ${formatAmount.format(remaining)}.`);
        }
    }
}

function writeError(res, error) {
    if (!error.status) console.error(error);
    return res.status(error.status || 500).json({ success: false, message: error.message });
}

exports.addInvoice = async (req, res) => {
    try {
        const breakdown = invoiceLines(req.body.subInvoices);
        const { date, ppk, account, paymentType, notes } = req.body;
        const invoice = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async transaction => {
            await lockInvoiceNumbers(transaction);
            await validateBudget(breakdown, transaction);
            const record = await createNumberedInvoice({
                date, ppk, account, paymentType, notes, UserId: req.user.id, DivisionId: req.user.DivisionId, type: 1
            }, transaction);
            await SubInvoice.bulkCreate(breakdown.lines.map(line => ({ ...line, InvoiceId: record.id })), { transaction });
            await recordInvoiceHistory(record, req.user, 'created', transaction, { previousStatus: null });
            return record;
        });
        return res.status(201).json({ success: true, message: 'Invoice berhasil dibuat', data: invoice });
    } catch (error) {
        return writeError(res, error);
    }
};

exports.getDivisionOptions = async (req, res) => {
    const data = await Division.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC'], ['id', 'ASC']] });
    return res.json({ data });
};

exports.getAllInvoice = async (req, res) => {

    try {
        const { keyword, startDate, endDate, divisionId, status } = req.query;
        const where = search(keyword, ['Invoice.number', 'Invoice.date', 'Invoice.notes', 'Division.name', 'Invoice.isApproved', 'Invoice.payDate']);
        if (status !== undefined && status !== '') {
            const decisionStatuses = ['rejected', 'needs_revision'];
            if (![...decisionStatuses, 'pending', 'approved', 'paid'].includes(status)) {
                invalid('Status filter tidak valid.');
            }
            if (status === 'paid') {
                where.payDate = { [Op.ne]: '' };
            } else {
                where.payDate = { [Op.or]: [null, ''] };
                if (decisionStatuses.includes(status)) {
                    where.status = status;
                } else {
                    where.status = { [Op.notIn]: decisionStatuses };
                    where.isApproved = status === 'approved' ? true : { [Op.or]: [false, null] };
                }
            }
        }
        if (divisionId) {
            if (typeof divisionId !== 'string' || !/^\d+$/.test(divisionId) || !Number.isSafeInteger(Number(divisionId)) || Number(divisionId) < 1) {
                invalid('ID bidang tidak valid.');
            }
            where.DivisionId = Number(divisionId);
        }
        for (const date of [startDate, endDate]) {
            if (date === undefined || date === '') continue;
            const parsed = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date) : null;
            if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
                invalid('Tanggal filter tidak valid.');
            }
        }
        if (startDate && endDate && startDate > endDate) invalid('Tanggal mulai harus sebelum atau sama dengan tanggal akhir.');
        if (startDate || endDate) {
            where.date = {};
            if (startDate) where.date[Op.gte] = startDate;
            if (endDate) where.date[Op.lte] = endDate;
        }
        const { rows: invoices, pagination } = await list(Invoice, req.query, {
            where,
            include: [{ model: Division, attributes: ['name'] }],
            order: [['date', 'DESC'], ['id', 'DESC']]
        });

        const ids = invoices.map(invoice => invoice.id);
        const [amounts] = ids.length ? await sequelize.query(
            `SELECT InvoiceId,
                CAST(SUM(CASE WHEN ItemId IS NOT NULL THEN COALESCE(amount, 0) ELSE 0 END) AS CHAR) AS total,
                CAST(SUM(CASE WHEN TaxId IS NOT NULL AND ItemId IS NULL THEN COALESCE(amount, 0) ELSE 0 END) AS CHAR) AS taxTotal
            FROM SubInvoices WHERE InvoiceId IN (:ids) GROUP BY InvoiceId`,
            { replacements: { ids } }
        ) : [[]];
        const totals = new Map(amounts.map(row => [row.InvoiceId, { total: row.total, taxTotal: row.taxTotal }]));

        return res.status(200).json({
            success: true,
            message: 'Invoice berhasil didapatkan',
            data: invoices.map(invoice => ({ ...invoice.get({ plain: true }), canDelete: !isInvoiceLocked(invoice) && canDeleteInvoice(req.user, invoice), ...(totals.get(invoice.id) ?? { total: '0', taxTotal: '0' }) })), pagination
        });
    } catch (error) {
        return writeError(res, error);
    }

}

exports.getSubInvoice = async (req, res) => {
    try {
        const { id } = req.params;
        const invoice = await Invoice.findByPk(id, { attributes: ['id', 'ppk', 'UserId', 'paymentType', 'isApproved', 'status', 'payDate'] });
        if (!invoice) invalid('Invoice tidak ditemukan', 404);
        const userIds = [invoice.ppk, invoice.UserId].filter(Boolean);
        const users = await User.findAll({ attributes: ['id', 'name', 'username'], where: { id: userIds } });
        const names = new Map(users.map(user => [user.id, user.name?.trim() || user.username]));
        const { rows: subInvoices, pagination } = await list(SubInvoice, req.query,
            { 
                where: { InvoiceId: id },
                order: [['id', 'ASC']],
                include: [
                    {
                        model: Item,
                        attributes: ['name', 'OutputId', 'AccountId'],
                        include: [
                            { model: Account, attributes: ['code'] },
                            ...[Output, SubOutput, Komponen, SubKomponen].map(model => ({ model, attributes: ['name'] }))
                        ]
                    },
                    {
                        model: Tax,
                        attributes: ['name']
                    }
                ] 
            });
        return res.status(200).json({
            success: true,
            message: 'SubInvoice berhasil didapatkan',
            invoice: { paymentType: invoice.paymentType, isApproved: invoice.isApproved, status: invoice.status, payDate: invoice.payDate, ppkName: names.get(invoice.ppk) ?? null, createdByName: names.get(invoice.UserId) ?? null },
            data: subInvoices.map(line => ({ ...line.get({ plain: true }), itemLabel: budgetItemLabel(line.Item) })), pagination
        });
    } catch (error) {
        return writeError(res, error);
    }
}

exports.updateInvoice = async (req, res) => {
    try {
        const { id } = req.params;
        const { number, date, ppk, account, paymentType, notes, subInvoices, resubmit = false } = req.body;
        if (typeof resubmit !== 'boolean') invalid('Pilihan pengajuan ulang tidak valid.');
        const invoice = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async transaction => {
            await lockInvoiceNumbers(transaction);
            const record = await Invoice.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!record) invalid('Invoice tidak ditemukan', 404);
            assertInvoiceEditable(record);
            const previousStatus = record.status;
            if (resubmit && !invoiceActions.resubmit.from.includes(previousStatus)) {
                invalid('Invoice sudah berubah. Muat ulang sebelum mengajukan ulang.', 409);
            }
            if (number !== undefined && number !== record.number) {
                if (typeof number !== 'string' || !number.trim() || number.length > 255) invalid('Nomor invoice tidak valid.');
                const duplicate = await Invoice.findOne({ where: { number, id: { [Op.ne]: record.id } }, transaction });
                if (duplicate) invalid('Nomor invoice sudah digunakan.', 409);
            }
            const breakdown = invoiceLines(subInvoices);
            await validateBudget(breakdown, transaction, record.id);
            await record.update({ number, date, ppk, account, paymentType, notes }, { transaction });
            await SubInvoice.destroy({ where: { InvoiceId: record.id }, transaction });
            await SubInvoice.bulkCreate(breakdown.lines.map(line => ({ ...line, InvoiceId: record.id })), { transaction });
            await recordInvoiceHistory(record, req.user, 'updated', transaction);
            if (resubmit) {
                await record.update({ status: 'pending', isApproved: false }, { transaction });
                await recordInvoiceHistory(record, req.user, 'resubmit', transaction, { previousStatus });
            }
            return record;
        });
        return res.status(200).json({ success: true, message: 'Invoice berhasil diupdate', data: invoice });
    } catch (error) {
        return writeError(res, error);
    }
};

exports.deleteInvoice = async (req, res) => {
    try {
        await sequelize.transaction(async transaction => {
            const invoice = await Invoice.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!invoice) invalid('Invoice tidak ditemukan', 404);
            if (!canDeleteInvoice(req.user, invoice)) invalid('Anda tidak berhak menghapus invoice ini.', 403);
            assertInvoiceEditable(invoice);
            const closedAssignment = await Assignment.findOne({
                where: { InvoiceId: invoice.id, closedAt: { [Op.ne]: null } },
                transaction
            });
            if (closedAssignment) invalid('Invoice terkait surat tugas yang sudah ditutup.', 409);
            await Assignment.update({ InvoiceId: null }, { where: { InvoiceId: invoice.id }, transaction });
            await SubInvoice.destroy({ where: { InvoiceId: invoice.id }, transaction });
            await recordInvoiceHistory(invoice, req.user, 'deleted', transaction, { status: null });
            await invoice.destroy({ transaction });
        });
        return res.json({ success: true, message: 'Invoice berhasil dihapus.' });
    } catch (error) {
        return writeError(res, error);
    }
};

exports.getHistory = async (req, res) => {
    try {
        const { id } = req.params;
        const { rows, pagination } = await list(InvoiceHistory, req.query, {
            where: { InvoiceId: id }, order: [['id', 'DESC']]
        });
        if (!rows.length && !pagination?.total && !await Invoice.findByPk(id, { attributes: ['id'] })) {
            invalid('Invoice tidak ditemukan', 404);
        }
        return res.json({ success: true, data: rows, pagination });
    } catch (error) {
        return writeError(res, error);
    }
};

const invoiceActions = {
    approve: { permission: 'invoices.approve', from: ['pending'], to: 'approved' },
    reject: { permission: 'invoices.approve', from: ['pending'], to: 'rejected', requiresNote: true },
    request_revision: { permission: 'invoices.review', from: ['pending'], to: 'needs_revision', requiresNote: true },
    resubmit: { permission: 'invoices.update', from: ['needs_revision', 'rejected'], to: 'pending' },
    revoke_approval: { permission: 'invoices.approve', from: ['approved'], to: 'pending' }
};

async function changeInvoiceStatus(req, res, legacyToggle = false) {
    try {
        const { action, note } = req.body ?? {};
        if (!legacyToggle && (typeof action !== 'string' || !Object.hasOwn(invoiceActions, action))) {
            invalid('Tindakan invoice tidak valid.');
        }
        if (note != null && (typeof note !== 'string' || note.length > 4000)) {
            invalid('Catatan harus berupa teks dengan maksimal 4000 karakter.');
        }
        const invoice = await sequelize.transaction(async transaction => {
            const record = await Invoice.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!record) invalid('Invoice tidak ditemukan', 404);
            const previousStatus = record.status;
            const selectedAction = legacyToggle ? (record.isApproved ? 'revoke_approval' : 'approve') : action;
            const rule = invoiceActions[selectedAction];
            if (!req.permissions.has(rule.permission)) invalid('Akses ditolak, Anda tidak memiliki izin', 403);
            if (record.payDate) invalid('Status invoice yang sudah dibayarkan tidak dapat diubah.', 409);
            if (!rule.from.includes(previousStatus)) invalid('Tindakan tidak sesuai dengan status invoice saat ini.', 409);
            const reason = note?.trim() || null;
            if (rule.requiresNote && !reason) invalid('Alasan wajib diisi.');
            await record.update({ status: rule.to, isApproved: rule.to === 'approved' }, { transaction });
            await recordInvoiceHistory(record, req.user, selectedAction, transaction, { previousStatus, note: reason });
            return record;
        });
        return res.json({ success: true, message: 'Invoice berhasil diupdate', data: invoice });
    } catch (error) {
        return writeError(res, error);
    }
}

exports.updateApprove = (req, res) => changeInvoiceStatus(req, res, true);
exports.changeStatus = (req, res) => changeInvoiceStatus(req, res);

exports.editPayDate = async (req, res) => {
    try {
        const { payDate } = req.body ?? {};
        const parsed = typeof payDate === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(payDate) ? new Date(payDate) : null;
        if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== payDate) {
            invalid('Tanggal bayar tidak valid.');
        }
        const invoice = await sequelize.transaction(async transaction => {
            const record = await Invoice.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!record) invalid('Invoice tidak ditemukan', 404);
            if (!record.isApproved && record.status !== 'approved') invalid('Invoice harus disetujui sebelum dibayar.', 409);
            if (payDate !== record.payDate) {
                if (record.payDate) invalid('Tanggal bayar invoice yang sudah dibayarkan tidak dapat diubah.', 409);
                await record.update({ payDate }, { transaction });
                await recordInvoiceHistory(record, req.user, 'pay_date_changed', transaction, { note: payDate });
            }
            return record;
        });
        return res.status(200).json({
            success: true,
            message: 'Invoice berhasil diupdate',
            data: invoice
        });
    } catch (error) {
        return writeError(res, error);
    }
}
