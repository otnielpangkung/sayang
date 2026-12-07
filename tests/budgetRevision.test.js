const { test } = require('node:test');
const assert = require('node:assert/strict');
const { entities, mutate, diff } = require('../services/budgetDraft');
const base = () => ({
    Output: [{ id: 1, name: 'Output', year: '2026' }],
    SubOutput: [{ id: 2, name: 'Sub', OutputId: 1 }],
    Komponen: [{ id: 3, name: 'Komponen', OutputId: 1, SubOutputId: 2 }],
    SubKomponen: [{ id: 4, name: 'Subkomponen', OutputId: 1, SubOutputId: 2, KomponenId: 3 }],
    Item: [{ id: 5, name: 'Item', OutputId: 1, SubOutputId: 2, KomponenId: 3, SubKomponenId: 4, amount: '1000', AccountId: 1 }]
});
test('draft pagu tidak mengubah snapshot awal dan menampilkan before/after', () => {
    const before = base();
    const after = mutate(before, [{ entity: 'Item', action: 'update', id: 5, data: { amount: '2000' } }]);
    assert.equal(before.Item[0].amount, '1000');
    assert.deepEqual(diff(before, after)[0].changedFields, ['amount']);
    assert.equal(diff(before, after)[0].after.amount, '2000');
});
test('hapus induk menghapus semua turunan termasuk item berelasi langsung', () => {
    const before = base();
    before.Item.push({ id: 6, name: 'Langsung', OutputId: 1, amount: '10' });
    const after = mutate(before, [{ entity: 'Output', action: 'delete', id: 1 }]);
    for (const entity of entities) assert.equal(after[entity].length, 0);
    assert.equal(diff(before, after).length, 6);
});
test('ID sementara dan jumlah BIGINT tetap presisi', () => {
    const after = mutate(base(), [
        { entity: 'SubKomponen', action: 'add', id: -1, data: { name: 'Baru', OutputId: 1, SubOutputId: 2, KomponenId: 3 } },
        { entity: 'Item', action: 'add', id: -2, data: { name: 'Baru', OutputId: 1, SubOutputId: 2, KomponenId: 3, SubKomponenId: -1, AccountId: 1, amount: '9007199254740993', fundType: 'RM' } }
    ]);
    assert.equal(after.Item[1].amount, '9007199254740993');
    assert.equal(after.Item[1].SubKomponenId, -1);
});
test('menolak hierarki tidak konsisten dan pagu tidak valid', () => {
    for (const data of [{ SubOutputId: 999 }, { amount: -1 }, { amount: 1.5 }, { amount: 9007199254740992 }, { amount: '9223372036854775808' }]) {
        assert.throws(() => mutate(base(), [{ entity: 'Item', action: 'update', id: 5, data }]));
    }
});

test('pagu dihitung dari faktor volume dan harga satuan, dengan blokir opsional', () => {
    const data = { volumeFormula: '[2 OR x 1,5 HR x 1 KL]', unitPrice: '2500', blockedAmount: '500' };
    const operation = { entity: 'Item', action: 'update', id: 5, data };
    assert.equal(mutate(base(), [operation]).Item[0].amount, '7500');
    assert.equal(mutate(base(), [operation]).Item[0].blockedAmount, '500');
    assert.throws(() => mutate(base(), [{ ...operation, data: { ...data, blockedAmount: '7501' } }]), /Blokir/);
    assert.throws(() => mutate(base(), [{ ...operation, data: { ...data, unitPrice: '1', volumeFormula: '[1,5 HR]' } }]), /rupiah bulat/);
});

test('detail baru mewajibkan RM atau PNP dan menerima satu faktor volume', () => {
    const operation = { entity: 'Item', action: 'add', id: -1, data: {
        name: 'Detail PNP', OutputId: 1, SubOutputId: 2, KomponenId: 3, SubKomponenId: 4, AccountId: 1,
        volumeFormula: '[2 HR]', unitPrice: '1500'
    } };
    assert.throws(() => mutate(base(), [operation]), /RM atau PNP/);
    operation.data.fundType = 'PNP';
    assert.equal(mutate(base(), [operation]).Item.at(-1).amount, '3000');
    for (const field of ['OutputId', 'SubOutputId', 'KomponenId', 'SubKomponenId', 'AccountId']) {
        assert.throws(() => mutate(base(), [{ ...operation, data: { ...operation.data, [field]: null } }]), /wajib diisi/);
    }
    operation.data.volumeFormula = '[1 OR x 1 HR x 1 KL x 1 PK]';
    assert.throws(() => mutate(base(), [operation]), /maksimal tiga/);
});

// Controller diuji memakai adapter transaksi in-memory, tanpa mengakses database lokal.
const modelPath = require.resolve('../models');
const original = require.cache[modelPath];
const record = { id: 1, status: 'draft', version: 1, before: base(), after: base(), toJSON() { return { ...this }; }, async update(values) { Object.assign(this, values); } };
let used = false;
let realized = '0';
const windowState = { isOpen: true, async update(values) { Object.assign(this, values); } };
const writes = [];
let historyOptions;
const fake = {
    Sequelize: { Op: { in: Symbol('in'), gte: Symbol('gte'), lt: Symbol('lt') }, Transaction: { ISOLATION_LEVELS: { SERIALIZABLE: 'SERIALIZABLE' } } },
    sequelize: { query: async () => [[{ id: 5, totalRealized: realized }]], transaction: async (_, callback) => callback({ LOCK: { UPDATE: 'UPDATE' } }) },
    BudgetRevision: { findByPk: async () => record, max: async () => 2, findOne: async () => record,
        findAndCountAll: async options => { historyOptions = options; return { rows: [], count: 0 }; } },
    BudgetRevisionWindow: { findByPk: async () => windowState },
    SubInvoice: { findOne: async () => used ? { id: 1 } : null },
    PersonalCost: { findOne: async () => null },
    Account: { count: async () => 1, findAll: async () => [{ id: 1, code: '521111', name: 'Akun lama' }] }
};
for (const entity of entities) fake[entity] = {
    findAll: async () => base()[entity],
    create: async values => { writes.push({ entity, values }); return { id: 100 }; },
    update: async values => { writes.push({ entity, values }); },
    destroy: async () => { writes.push({ entity, deleted: true }); }
};
require.cache[modelPath] = { id: modelPath, filename: modelPath, loaded: true, exports: fake };
const controller = require('../controller/budgetRevision');
if (original) require.cache[modelPath] = original; else delete require.cache[modelPath];
async function call(handler, body, role = 'operator', query = {}) {
    let status, payload;
    await handler({ params: { id: '1', number: '3' }, query, body, user: { id: 1, role }, method: 'POST' }, { status(value) { status = value; return this; }, json(value) { payload = value; } });
    return { status, payload };
}
test('save menolak hapus induk yang memiliki realisasi dan tidak menulis master', async () => {
    used = true;
    const result = await call(controller.save, { version: 1, operations: [{ entity: 'Komponen', action: 'delete', id: 3 }] });
    assert.equal(result.status, 409);
    assert.equal(record.after.Item.length, 1);
    assert.equal(writes.length, 0);
});
test('simpan dan terapkan menolak blokir yang menyisakan pagu di bawah realisasi', async () => {
    const operations = [{ entity: 'Item', action: 'update', id: 5, data: { blockedAmount: '300' } }];
    used = false;
    realized = '800';
    try {
        const save = await call(controller.save, { version: 1, operations });
        assert.equal(save.status, 409);
        record.after = mutate(base(), operations);
        const apply = await call(controller.apply, { version: 1 });
        assert.equal(apply.status, 409);
        assert.equal(writes.length, 0);
    } finally {
        realized = '0';
        record.after = base();
    }
});
test('apply memeriksa ulang realisasi yang muncul setelah draft disimpan', async () => {
    used = true;
    record.after = mutate(base(), [{ entity: 'Komponen', action: 'delete', id: 3 }]);
    const result = await call(controller.apply, { version: 1 });
    assert.equal(result.status, 409);
    assert.equal(writes.length, 0);
});
test('apply menolak master berubah dan versi draft kedaluwarsa', async () => {
    record.before = base();
    record.before.Item[0].amount = '9';
    assert.equal((await call(controller.apply, { version: 1 })).status, 409);
    assert.equal((await call(controller.save, { version: 0 })).status, 409);
    assert.equal(writes.length, 0);
});
test('apply memetakan ID sementara menjadi ID master dan menutup draft', async () => {
    used = false;
    record.before = base();
    record.after = mutate(base(), [
        { entity: 'SubKomponen', action: 'add', id: -1, data: { name: 'Baru', OutputId: 1, SubOutputId: 2, KomponenId: 3 } },
        { entity: 'Item', action: 'add', id: -2, data: { name: 'Baru', OutputId: 1, SubOutputId: 2, KomponenId: 3, SubKomponenId: -1, AccountId: 1, amount: '20', fundType: 'RM' } }
    ]);
    const result = await call(controller.apply, { version: 1 });
    assert.equal(result.status, 200);
    assert.equal(writes[1].values.SubKomponenId, 100);
    assert.equal(record.status, 'applied');
    assert.equal(record.applicationNumber, 3);
    assert.equal(record.idMapping.Item[-2], 100);
    assert.equal(record.appliedSnapshot.Item[1].id, 100);
    assert.equal(record.appliedSnapshot.Item[1].SubKomponenId, 100);
    assert.equal(record.accountSnapshot[0].name, 'Akun lama');
    assert.equal((await call(controller.apply, { version: 2 })).status, 409);
});
test('masa revisi tertutup menolak create/save/apply tanpa mengubah draft atau master', async () => {
    windowState.isOpen = false;
    const previousWrites = writes.length;
    const previousVersion = record.version;
    for (const handler of [controller.create, controller.save, controller.apply]) {
        const result = await call(handler, { version: previousVersion });
        assert.equal(result.status, 409);
        assert.match(result.payload.message, /Masa revisi/);
    }
    assert.equal(record.version, previousVersion);
    assert.equal(writes.length, previousWrites);
});
test('masa revisi bisa dibuka dan ditutup oleh pengguna yang lolos middleware izin', async () => {
    assert.equal(windowState.isOpen, false);
    assert.equal((await call(controller.openWindow, {}, 'kpa')).status, 200);
    assert.equal(windowState.isOpen, true);
    assert.equal(windowState.openedBy, 1);
    assert.equal((await call(controller.openWindow, {}, 'kpa')).status, 409);
    assert.equal((await call(controller.closeWindow, {}, 'superAdmin')).status, 200);
    assert.equal(windowState.isOpen, false);
    assert.equal(windowState.closedBy, 1);
});
test('draft dapat dilihat dan dibatalkan saat masa revisi ditutup', async () => {
    record.status = 'draft';
    assert.equal((await call(controller.get, {})).status, 200);
    assert.equal((await call(controller.cancel, { version: record.version })).status, 200);
    assert.equal(record.status, 'cancelled');
});
test('endpoint master hanya mengizinkan pembacaan', () => {
    const guard = require('../middleware/budgetMasterReadOnly');
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
        let status;
        guard({ method }, { status(value) { status = value; return this; }, json() {} }, () => assert.fail('Mutasi master lolos'));
        assert.equal(status, 409);
    }
    let passed = false;
    guard({ method: 'GET' }, {}, () => { passed = true; });
    assert.equal(passed, true);
});
test('riwayat memfilter Maret berdasarkan waktu penerapan UTC+08 dan membatasi halaman', async () => {
    assert.equal((await call(controller.history, {}, 'staff', { year: '2026', month: '3', page: '2', limit: '10' })).status, 200);
    assert.equal(historyOptions.where.status, 'applied');
    assert.equal(historyOptions.limit, 10);
    assert.equal(historyOptions.offset, 10);
    assert.deepEqual(historyOptions.order, [['appliedAt', 'DESC'], ['id', 'DESC']]);
    assert.equal(historyOptions.where.appliedAt[fake.Sequelize.Op.gte].toISOString(), '2026-02-28T16:00:00.000Z');
    assert.equal(historyOptions.where.appliedAt[fake.Sequelize.Op.lt].toISOString(), '2026-03-31T16:00:00.000Z');
});
test('riwayat menolak filter bulan tanpa tahun dan angka tidak valid', async () => {
    for (const query of [{ month: '3' }, { year: '2026', month: '13' }, { page: '0' }, { limit: '101' }, { year: 'abc' }]) {
        assert.equal((await call(controller.history, {}, 'staff', query)).status, 400);
    }
});
test('anggaran historis menggunakan snapshot ID master dan nama akun saat apply', async () => {
    const result = await call(controller.historicalBudget, {}, 'staff', { year: '2026' });
    assert.equal(result.status, 200);
    const subcomponents = result.payload.data.budget.outputs[0].children[0].children[0].children;
    const fund = subcomponents.find(row => row.id === 100).children[0].children[0];
    assert.equal(fund.id, 'RM');
    const newItem = fund.children[0];
    assert.equal(newItem.id, 100);
    assert.equal(result.payload.data.budget.totalAmount, '1020');
    assert.equal(subcomponents[0].children[0].name, 'Akun lama');
});
