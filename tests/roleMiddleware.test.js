const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const app = require('../app');
const { User, Role, BudgetRevisionWindow, sequelize } = require('../models');
const { tokenGenerate } = require('../helper/token');

test('perubahan izin role berlaku untuk token yang sudah diterbitkan', async t => {
    const settings = new Map([
        ['ppk', []], ['kpa', []], ['operator', []], ['superAdmin', []], ['staff', []], ['verifikator', []]
    ]);
    t.mock.method(User, 'findByPk', async id => {
        const code = ['superAdmin', 'operator', 'verifikator', 'verifikator'][id - 1];
        const name = id === 4 ? 'Inspeksi' : 'Tata Usaha';
        return { id, Role: { code, permissions: settings.get(code) }, Division: { name } };
    });
    t.mock.method(Role, 'findAll', async () => [...settings].map(([code, permissions]) => ({ code, permissions })));
    t.mock.method(Role, 'findOne', async ({ where: { code } }) => settings.has(code) ? {
        code,
        update: async ({ permissions }) => settings.set(code, permissions)
    } : null);
    const window = { isOpen: false, async update(values) { Object.assign(this, values); } };
    t.mock.method(BudgetRevisionWindow, 'findByPk', async () => window);
    t.mock.method(sequelize, 'transaction', async (_, callback) => callback({ LOCK: { UPDATE: 'UPDATE' } }));

    const server = app.listen(0, '127.0.0.1');
    t.after(() => new Promise(resolve => server.close(resolve)));
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}`;
    const manager = { authorization: `Bearer ${tokenGenerate({ id: 1, role: 'staff' })}` };
    const operator = { access_token: tokenGenerate({ id: 2, role: 'superAdmin' }) };
    const update = (role, permissions, headers = manager) => fetch(url + '/role-permissions/' + role, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions })
    });
    const openWindow = () => fetch(url + '/budget-revisions/window/open', { method: 'POST', headers: operator });

    assert.equal((await fetch(url + '/me/permissions')).status, 401);
    assert.deepEqual(await (await fetch(url + '/me/permissions', { headers: operator })).json(), {
        role: 'operator', permissions: []
    });
    const matrix = await (await fetch(url + '/role-permissions', { headers: manager })).json();
    assert.equal(matrix.roles.length, 6);
    assert.deepEqual(matrix.roles.find(entry => entry.role === 'verifikator'), { role: 'verifikator', permissions: [] });
    const verifierPermissions = id => fetch(url + '/me/permissions', {
        headers: { access_token: tokenGenerate({ id }) }
    });
    assert.equal((await verifierPermissions(3)).status, 200);
    assert.equal((await verifierPermissions(4)).status, 403);
    assert.equal(matrix.catalog.find(entry => entry.key === 'permissions.manage').editable, false);
    assert.equal((await update('operator', [], operator)).status, 403);
    assert.equal((await update('operator', ['permissions.manage'])).status, 400);
    assert.equal((await openWindow()).status, 403);
    assert.equal((await update('operator', ['budgetRevisions.manageWindow'])).status, 200);
    assert.equal((await openWindow()).status, 200);
    assert.equal(window.openedBy, 2);
    assert.equal((await update('operator', [])).status, 200);
    assert.equal((await openWindow()).status, 403);
    assert.deepEqual(await (await update('superAdmin', [])).json(), {
        role: 'superAdmin', permissions: ['permissions.manage']
    });
});
