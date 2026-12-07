'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const accounts = require('../data/accounts.json');
const budget = require('../data/budget-2026.json');
const divisions = require('../data/divisions.json');
const users = require('../data/users.json');
const datasets = { Accounts: accounts, ...budget, Divisions: divisions, Users: users };
const indexes = {};
for (const [table, rows] of Object.entries(datasets)) {
  indexes[table] = new Map(rows.map(row => [row.id, row]));
  assert.equal(indexes[table].size, rows.length, `Duplicate ID: ${table}`);
  for (const row of rows) {
    assert.ok(Number.isInteger(row.id) && row.id > 0);
    assert.ok(row.name && row.name.length <= 255, `${table}: invalid name ${row.id}`);
  }
}
const refs = { OutputId: 'Outputs', SubOutputId: 'SubOutputs', KomponenId: 'Komponens', SubKomponenId: 'SubKomponens', AccountId: 'Accounts', DivisionId: 'Divisions' };
for (const rows of Object.values(datasets)) {
  for (const row of rows) {
    for (const [field, table] of Object.entries(refs)) {
      if (!(field in row)) continue;
      const parent = indexes[table].get(row[field]);
      assert.ok(parent, `Missing ${field}=${row[field]}`);
      for (const ancestor of Object.keys(refs)) {
        if (ancestor in row && ancestor in parent) {
          assert.equal(row[ancestor], parent[ancestor], `Inconsistent ${ancestor}: ${row.name}`);
        }
      }
    }
  }
}
// CSV has quoted descriptions containing commas; compare against its original rows.
const csv = fs.readFileSync(require.resolve('../data/account.csv'), 'utf8').trim().split(/\r?\n/).slice(1);
assert.equal(csv.length, accounts.length);
for (const line of csv) {
  const match = line.match(/^(\d+),(\d+),(.*),[^,]*,[^,]*$/);
  assert.ok(match, `Invalid CSV row: ${line}`);
  const row = indexes.Accounts.get(Number(match[1]));
  assert.equal(row.code, match[2]);
  assert.equal(row.name, match[3].replace(/^"|"$/g, '').replace(/""/g, '"'));
}
assert.equal(divisions.length, 6);
assert.deepEqual([...new Set(users.map(user => user.role))].sort(), ['kpa', 'operator', 'ppk', 'staff', 'superAdmin']);
for (const division of divisions) assert.ok(users.some(u => u.role === 'staff' && u.DivisionId === division.id));
assert.equal(budget.Items.length, 810);
for (const item of budget.Items) {
  assert.match(item.amount, /^\d+$/, `Item ${item.id}: amount wajib berupa string integer nonnegatif`);
  assert.ok(BigInt(item.amount) <= 9223372036854775807n, `Item ${item.id}: amount melampaui BIGINT`);
  assert.ok(['RM', 'PNP'].includes(item.fundType), `Item ${item.id}: sumber dana tidak valid`);
}
const sumItems = predicate => budget.Items.filter(predicate).reduce((total, item) => total + BigInt(item.amount), 0n);
assert.equal(sumItems(() => true), 29469394000n, 'Total pagu harus sesuai alokasi PDF DIPA 7');
assert.equal(indexes.Items.get(1).amount, '16000');
assert.equal(indexes.Items.get(583).amount, '24956000');
assert.equal(indexes.Items.get(584).amount, '139941000');
assert.equal(indexes.Items.get(585).amount, '81000000');
assert.equal(sumItems(item => item.KomponenId === 39), 8759590000n, 'Total komponen 002 sesuai PDF');
assert.ok(budget.Items.some(item => item.amount === '0'), 'Item bernilai nol harus tetap disertakan');
assert.equal(budget.SubOutputs.find(r => r.name.startsWith('3165.QCD.U44')).OutputId, 11);
assert.ok(budget.SubKomponens.some(r => r.name.startsWith('CA ')));
assert.ok(budget.Items.find(r => r.id === 808).name.startsWith('Biaya Penginapan'));
console.log('Seed valid:', Object.fromEntries(Object.entries(datasets).map(([k,v]) => [k,v.length])));

// Exercise the actual seeder without a running MySQL server.
async function checkSeeder() {
  const seeder = require('../seeders/20261028000000-initial-data');
  const { cekPass } = require('../helper/bcrypt');
  const previousPassword = process.env.SEED_USER_PASSWORD;
  delete process.env.SEED_USER_PASSWORD;
  const inserted = {};
  const transaction = {};
  const roles = ['superAdmin', 'kpa', 'ppk', 'operator', 'verifikator', 'staff']
    .map((code, index) => ({ id: index + 1, code }));
  const qi = {
    queryGenerator: { quoteTable: table => '`' + table + '`' },
    sequelize: {
      transaction: async callback => callback(transaction),
      query: async sql => sql === 'SELECT id, code FROM Roles' ? roles : []
    },
    bulkInsert: async (table, rows, options) => {
      assert.equal(options.transaction, transaction);
      inserted[table] = rows;
    }
  };
  try {
    await seeder.up(qi, require('sequelize'));
    assert.deepEqual(Object.keys(inserted), Object.keys(datasets));
    for (const item of inserted.Items) {
      const source = indexes.Items.get(item.id);
      assert.equal(item.amount, source.amount);
      assert.equal(item.fundType, source.fundType);
    }
    for (const user of inserted.Users) {
      const source = users.find(row => row.id === user.id);
      assert.equal(user.password, source.password);
      assert.equal(user.roleId, roles.find(row => row.code === source.role).id);
      assert.ok(cekPass('12345', user.password));
    }
    let writes = 0;
    qi.sequelize.query = async () => [{ id: 1 }];
    qi.bulkInsert = async () => { writes++; };
    await assert.rejects(() => seeder.up(qi, require('sequelize')), /Accounts kosong/);
    assert.equal(writes, 0);
    console.log('Seeder checks passed: insertion order, bcrypt, existing-data protection, no password environment variable.');
  } finally {
    if (previousPassword === undefined) delete process.env.SEED_USER_PASSWORD;
    else process.env.SEED_USER_PASSWORD = previousPassword;
  }
}
checkSeeder().catch(error => { console.error(error); process.exitCode = 1; });
