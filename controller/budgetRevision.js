'use strict';
const db = require('../models');
const { fields, entities, diff, mutate, fail } = require('../services/budgetDraft');
const { buildTree, resolveSnapshot } = require('../services/budgetTree');

async function snapshot(transaction) {
    const result = {};
    // Urutan penguncian konsisten; SERIALIZABLE juga melindungi penambahan baris.
    for (const entity of entities) {
        const rows = await db[entity].findAll({ attributes: ['id', ...fields[entity]], order: [['id', 'ASC']], transaction, lock: transaction.LOCK.UPDATE, raw: true });
        result[entity] = rows.map(row => {
            if (entity === 'Item' && row.amount != null) row.amount = String(row.amount);
            return row;
        });
    }
    return result;
}
async function checkUsage(before, after, transaction) {
    const deleted = diff(before, after).filter(change => change.entity === 'Item' && change.action === 'delete').map(change => change.id).filter(id => id > 0);
    if (deleted.length) for (const model of [db.SubInvoice, db.PersonalCost]) {
        const used = await model.findOne({ where: { ItemId: { [db.Sequelize.Op.in]: deleted } }, transaction, lock: transaction.LOCK.UPDATE });
        if (used) fail('Tidak dapat menghapus anggaran: item atau turunannya sudah memiliki SubInvoice/PersonalCost', 409);
    }
    const accounts = [...new Set(after.Item.map(row => row.AccountId).filter(id => id != null))];
    if (accounts.length) {
        const found = await db.Account.count({ where: { id: { [db.Sequelize.Op.in]: accounts } }, transaction });
        if (found !== accounts.length) fail('AccountId tidak ditemukan');
    }
}
function present(record) {
    const data = record.toJSON();
    data.changes = diff(data.before, data.after);
    return data;
}
function endpoint(handler, successStatus = 200) {
    return async (req, res) => {
        try {
            const data = await handler(req);
            return res.status(successStatus).json({ success: true, data });
        } catch (error) {
            const status = error.status || (error.name === 'SequelizeValidationError' ? 400 : 500);
            if (status === 500) console.error(error);
            return res.status(status).json({ success: false, message: status === 500 ? 'Gagal memproses revisi anggaran' : error.message });
        }
    };
}
const transact = callback => db.sequelize.transaction({ isolationLevel: db.Sequelize.Transaction.ISOLATION_LEVELS.SERIALIZABLE }, callback);
async function windowState(transaction) {
    const state = await db.BudgetRevisionWindow.findByPk(1, { transaction, lock: transaction.LOCK.UPDATE });
    if (!state) fail('Pengaturan masa revisi belum tersedia. Jalankan migrasi', 503);
    return state;
}
async function requireOpen(transaction) {
    const state = await windowState(transaction);
    if (!state.isOpen) fail('Masa revisi anggaran sedang ditutup', 409);
}
exports.windowStatus = endpoint(() => transact(windowState));
function changeWindow(isOpen) {
    return endpoint(req => {
        if (!['admin', 'superAdmin'].includes(req.user?.role)) fail('Hanya admin atau superAdmin yang dapat membuka/menutup masa revisi', 403);
        return transact(async transaction => {
            const state = await windowState(transaction);
            if (state.isOpen === isOpen) fail(`Masa revisi sudah ${isOpen ? 'dibuka' : 'ditutup'}`, 409);
            await state.update(isOpen
                ? { isOpen: true, openedAt: new Date().toISOString(), openedBy: req.user.id, closedAt: null, closedBy: null }
                : { isOpen: false, closedAt: new Date().toISOString(), closedBy: req.user.id }, { transaction });
            return state;
        });
    });
}
exports.openWindow = changeWindow(true);
exports.closeWindow = changeWindow(false);
async function revision(req, transaction) {
    if (!/^\d+$/.test(req.params.id)) fail('ID revisi tidak valid');
    const record = await db.BudgetRevision.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!record) fail('Revisi tidak ditemukan', 404);
    return record;
}
function editable(req, record) {
    if (record.status !== 'draft') fail('Revisi sudah diterapkan atau dibatalkan', 409);
    if (req.body?.version !== record.version) fail('Versi draft berubah; muat ulang revisi', 409);
}
exports.list = endpoint(() => db.BudgetRevision.findAll({ attributes: ['id', 'title', 'status', 'version', 'createdBy', 'appliedBy', 'appliedAt', 'applicationNumber', 'createdAt', 'updatedAt'], order: [['id', 'DESC']], limit: 100 }));
exports.get = endpoint(req => transact(async transaction => present(await revision(req, transaction))));
exports.create = endpoint(req => transact(async transaction => {
    await requireOpen(transaction);
    const title = req.body?.title;
    if (typeof title !== 'string' || !title.trim() || title.length > 255) fail('title wajib diisi, maksimal 255 karakter');
    const before = await snapshot(transaction);
    return present(await db.BudgetRevision.create({ title: title.trim(), before, after: before, createdBy: req.user.id }, { transaction }));
}), 201);
exports.save = endpoint(req => transact(async transaction => {
    await requireOpen(transaction);
    const record = await revision(req, transaction);
    editable(req, record);
    const after = mutate(record.after, req.body.operations);
    await checkUsage(record.before, after, transaction);
    await record.update({ after, version: record.version + 1 }, { transaction });
    return present(record);
}));
exports.cancel = endpoint(req => transact(async transaction => {
    const record = await revision(req, transaction);
    editable(req, record);
    await record.update({ status: 'cancelled', version: record.version + 1 }, { transaction });
    return present(record);
}));
exports.apply = endpoint(req => transact(async transaction => {
    await requireOpen(transaction);
    const record = await revision(req, transaction);
    editable(req, record);
    const current = await snapshot(transaction);
    if (diff(record.before, current).length) fail('Master anggaran berubah sejak draft dibuat. Buat revisi baru dari master terbaru', 409);
    await checkUsage(current, record.after, transaction);
    const changes = diff(record.before, record.after);
    if (!changes.length) fail('Tidak ada perubahan untuk diterapkan');
    const mapping = {};
    for (const entity of entities) {
        mapping[entity] = {};
        for (const change of changes.filter(change => change.entity === entity && change.action !== 'delete')) {
            const values = Object.fromEntries(fields[entity].map(key => [key, change.after[key] ?? null]));
            for (const key of fields[entity].filter(key => key.endsWith('Id') && key !== 'AccountId')) {
                if (values[key] < 0) values[key] = mapping[key.slice(0, -2)][values[key]];
            }
            if (change.action === 'add') {
                const created = await db[entity].create(values, { transaction });
                mapping[entity][change.id] = created.id;
            } else await db[entity].update(values, { where: { id: change.id }, transaction });
        }
    }
    for (const entity of [...entities].reverse()) {
        const ids = changes.filter(change => change.entity === entity && change.action === 'delete').map(change => change.id);
        if (ids.length) await db[entity].destroy({ where: { id: { [db.Sequelize.Op.in]: ids } }, transaction });
    }
    const lastNumber = await db.BudgetRevision.max('applicationNumber', { transaction });
    const accountSnapshot = await db.Account.findAll({ attributes: ['id', 'code', 'name'], raw: true, transaction });
    await record.update({ status: 'applied', appliedBy: req.user.id, appliedAt: new Date(), version: record.version + 1,
        applicationNumber: (lastNumber || 0) + 1, idMapping: mapping,
        appliedSnapshot: resolveSnapshot(record.after, mapping), accountSnapshot }, { transaction });
    return { ...present(record), idMapping: mapping };
}));

function validYear(value) {
    if (value !== undefined && !/^[1-9]\d{3}$/.test(String(value))) fail('year harus empat digit');
    return value;
}
function positive(value, fallback, max = Number.MAX_SAFE_INTEGER) {
    if (value === undefined) return fallback;
    if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > max) fail('Parameter angka tidak valid');
    return Number(value);
}
exports.budgetTree = endpoint(req => transact(async transaction => {
    const year = validYear(req.query.year);
    const data = await snapshot(transaction);
    const accounts = await db.Account.findAll({ attributes: ['id', 'code', 'name'], raw: true, transaction });
    return buildTree(data, accounts, year);
}));
exports.history = endpoint(async req => {
    const query = req.query, year = validYear(query.year);
    const month = positive(query.month, undefined, 12);
    if (month && !year) fail('year wajib untuk filter month');
    const page = positive(query.page, 1), limit = positive(query.limit, 20, 100);
    const where = { status: 'applied' };
    if (query.applicationNumber !== undefined) where.applicationNumber = positive(query.applicationNumber);
    if (year) {
        const startMonth = month || 1;
        const start = new Date(`${year}-${String(startMonth).padStart(2, '0')}-01T00:00:00+08:00`);
        // Batas waktu dihitung dari awal bulan lokal, bukan hari terakhir bulan UTC.
        const endMonth = month ? (month === 12 ? 1 : month + 1) : 1;
        const endYear = Number(year) + (!month || month === 12 ? 1 : 0);
        const until = new Date(`${endYear}-${String(endMonth).padStart(2, '0')}-01T00:00:00+08:00`);
        where.appliedAt = { [db.Sequelize.Op.gte]: start, [db.Sequelize.Op.lt]: until };
    }
    const result = await db.BudgetRevision.findAndCountAll({ where, attributes: ['id', 'title', 'applicationNumber', 'appliedAt', 'appliedBy'], order: [['applicationNumber', 'DESC']], limit, offset: (page - 1) * limit });
    return { rows: result.rows, total: result.count, page, limit };
});
exports.historicalBudget = endpoint(req => transact(async transaction => {
    const number = positive(req.params.number);
    const year = validYear(req.query.year);
    const record = await db.BudgetRevision.findOne({ where: { status: 'applied', applicationNumber: number }, transaction });
    if (!record) fail('Penerapan revisi tidak ditemukan', 404);
    const data = record.appliedSnapshot || (record.idMapping ? resolveSnapshot(record.after, record.idMapping) : record.after);
    if (entities.some(type => data[type].some(row => row.id < 0))) fail('Revisi lama belum menyimpan pemetaan ID; snapshot historis lengkap tidak tersedia', 409);
    return { revisionId: record.id, applicationNumber: number, appliedAt: record.appliedAt,
        accountNamesAvailable: !!record.accountSnapshot,
        budget: buildTree(data, record.accountSnapshot || [], year) };
}));
