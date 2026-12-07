const test = require('node:test');
const assert = require('node:assert/strict');
const { Invoice, InvoiceHistory, sequelize } = require('../models');
const { changeStatus, updateApprove } = require('../controller/invocieController');

test('tindakan invoice mencatat akun, memvalidasi alur, dan batal jika riwayat gagal', async t => {
    const events = [];
    const record = {
        id: 7, status: 'pending', isApproved: false,
        async update(values, { transaction }) {
            assert.equal(transaction, tx);
            Object.assign(this, values);
        }
    };
    const tx = { LOCK: { UPDATE: 'UPDATE' } };
    t.mock.method(sequelize, 'transaction', async callback => {
        const { status, isApproved } = record;
        try {
            return await callback(tx);
        } catch (error) {
            Object.assign(record, { status, isApproved });
            throw error;
        }
    });
    t.mock.method(Invoice, 'findByPk', async (_id, options) => {
        assert.deepEqual(options, { transaction: tx, lock: tx.LOCK.UPDATE });
        return record;
    });
    let failHistory = false;
    t.mock.method(InvoiceHistory, 'create', async (event, { transaction }) => {
        assert.equal(transaction, tx);
        if (failHistory) throw Object.assign(new Error('Riwayat gagal disimpan'), { status: 500 });
        events.push(event);
    });
    const verifier = { id: 3, name: ' Rina ', role: 'verifikator' };
    const operator = { id: 4, username: 'dedi', role: 'operator' };
    const approver = { id: 5, name: 'Andi', role: 'ppk' };
    async function act(action, note, user, permission, handler = changeStatus) {
        const req = { params: { id: 7 }, body: { action, note }, user, permissions: new Set([permission]) };
        const res = { code: 200, status(code) { this.code = code; return this; }, json() {} };
        await handler(req, res);
        return res.code;
    }
    assert.equal(await act('request_revision', ' ', verifier, 'invoices.review'), 400);
    assert.equal(await act('request_revision', 'Cek nominal', verifier, 'invoices.update'), 403);
    assert.equal(await act('request_revision', ' Cek nominal ', verifier, 'invoices.review'), 200);
    assert.equal(await act('approve', null, approver, 'invoices.approve'), 409);
    assert.equal(await act('resubmit', null, operator, 'invoices.update'), 200);
    failHistory = true;
    assert.equal(await act('approve', null, approver, 'invoices.approve'), 500);
    assert.equal(record.status, 'pending');
    assert.equal(record.isApproved, false);
    failHistory = false;
    assert.equal(await act(undefined, null, approver, 'invoices.approve', updateApprove), 200);
    assert.equal(record.isApproved, true);
    assert.equal(await act('revoke_approval', null, approver, 'invoices.approve'), 200);
    assert.equal(await act('reject', 'Tidak sesuai', approver, 'invoices.approve'), 200);
    assert.equal(await act('resubmit', null, operator, 'invoices.update'), 200);
    assert.equal(await act('reject', 'Lampiran masih kurang', approver, 'invoices.approve'), 200);
    assert.deepEqual(events.map(event => [event.action, event.actorName, event.previousStatus, event.status]), [
        ['request_revision', 'Rina', 'pending', 'needs_revision'],
        ['resubmit', 'dedi', 'needs_revision', 'pending'],
        ['approve', 'Andi', 'pending', 'approved'],
        ['revoke_approval', 'Andi', 'approved', 'pending'],
        ['reject', 'Andi', 'pending', 'rejected'],
        ['resubmit', 'dedi', 'rejected', 'pending'],
        ['reject', 'Andi', 'pending', 'rejected']
    ]);
    assert.deepEqual(events[0], {
        InvoiceId: 7, action: 'request_revision', previousStatus: 'pending', status: 'needs_revision',
        actorId: 3, actorName: 'Rina', actorRole: 'verifikator', note: 'Cek nominal'
    });
});
