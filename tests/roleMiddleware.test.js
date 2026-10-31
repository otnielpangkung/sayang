const { test } = require('node:test');
const assert = require('node:assert/strict');
const { tokenGenerate } = require('../helper/token');
const roles = require('../middleware/roleMiddleware');
function run(middleware, headers) {
    let status, passed = false;
    middleware({ get: key => headers[key] }, {
        status(value) { status = value; return this; }, json() {}
    }, () => { passed = true; });
    return { status, passed };
}
test('Bearer dan access_token mengikuti hierarki role', () => {
    for (const [role, level] of [['staff', 1], ['operator', 2], ['admin', 3], ['superAdmin', 4]]) {
        for (const [minimum, required] of [['staff', 1], ['operator', 2], ['admin', 3], ['superAdmin', 4]]) {
            const token = tokenGenerate({ id: 1, role });
            for (const headers of [{ authorization: `Bearer ${token}` }, { access_token: token }]) {
                const result = run(roles[`${minimum}Middleware`], headers);
                assert.equal(result.passed, level >= required);
                if (level < required) assert.equal(result.status, 403);
            }
        }
    }
});
test('menolak token kosong serta role tidak dikenal', () => {
    assert.equal(run(roles.staffMiddleware, {}).status, 401);
    assert.equal(run(roles.staffMiddleware, { access_token: tokenGenerate({ id: 1, role: 'unknown' }) }).status, 403);
});
test('router user tidak memblokir router lain', async () => {
    const router = require('../router/user');
    let nextCalled = false;
    await new Promise((resolve, reject) => router.handle({ method: 'GET', url: '/database/outputs', headers: {} }, {}, error => {
        if (error) return reject(error);
        nextCalled = true;
        resolve();
    }));
    assert.equal(nextCalled, true);
});
