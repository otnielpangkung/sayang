const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildTree, resolveSnapshot } = require('../services/budgetTree');
const seed = require('../data/budget-2026.json');
const accounts = require('../data/accounts.json');
const snapshot = { Output: seed.Outputs, SubOutput: seed.SubOutputs, Komponen: seed.Komponens, SubKomponen: seed.SubKomponens, Item: seed.Items };
test('810 item dihitung sekali dan total sesuai PDF di semua tingkat', () => {
    const tree = buildTree(snapshot, accounts, '2026');
    assert.equal(tree.totalAmount, '29469394000');
    assert.equal(tree.itemCount, 810);
    assert.equal(tree.missingAmountCount, 0);
    const output = tree.outputs.find(row => row.id === 17);
    const component = output.children.find(row => row.id === 22).children.find(row => row.id === 39);
    assert.equal(component.totalAmount, '8759590000');
    const sub = component.children.find(row => row.id === 145);
    assert.equal(sub.totalAmount, '245897000');
    assert.ok(sub.children.every(row => row.type === 'Account'));
    assert.equal(sub.children.find(row => row.id === 123).totalAmount, '220941000');
    assert.equal(sub.children.find(row => row.id === 123).children.flatMap(fund => fund.children).length, 2);
    assert.equal(buildTree(snapshot, accounts, '2025').itemCount, 0);
});
test('akun memisahkan rincian berdasarkan sumber dana tanpa mengubah total', () => {
    const data = {
        Output: [{ id: 1, year: '2026' }], SubOutput: [], Komponen: [], SubKomponen: [],
        Item: [
            { id: 1, OutputId: 1, AccountId: 1, amount: '500', fundType: 'RM' },
            { id: 2, OutputId: 1, AccountId: 1, amount: '300', fundType: 'PNP' },
            { id: 3, OutputId: 1, AccountId: 1, amount: '200', fundType: 'RM' }
        ]
    };
    const account = buildTree(data, []).outputs[0].children[0];
    assert.equal(account.totalAmount, '1000');
    assert.deepEqual(account.children.map(fund => [fund.id, fund.totalAmount, fund.children.length]),
        [['RM', '700', 2], ['PNP', '300', 1]]);
});
test('akun yang sama di subkomponen berbeda tidak digabung', () => {
    const tree = buildTree(snapshot, accounts);
    const groups = [];
    function visit(node) { if (node.type === 'Account') groups.push(node); (node.children || []).forEach(visit); }
    tree.outputs.forEach(visit);
    assert.ok(groups.filter(node => node.id === 123).length > 1);
});
test('pagu belum terisi tidak dianggap nol dan BIGINT tidak kehilangan presisi', () => {
    const data = { Output: [{ id: 1, year: '2026', name: 'O' }], SubOutput: [], Komponen: [], SubKomponen: [], Item: [{ id: 1, OutputId: 1, AccountId: 1, amount: '9007199254740993' }, { id: 2, OutputId: 1, AccountId: 1, amount: null }] };
    assert.equal(buildTree(data, []).totalAmount, null);
    assert.equal(buildTree(data, []).missingAmountCount, 1);
    data.Item.pop();
    assert.equal(buildTree(data, []).totalAmount, '9007199254740993');
});
test('snapshot riwayat memetakan ID induk dan item tanpa mengubah draft', () => {
    const data = { Output: [{ id: -1 }], SubOutput: [], Komponen: [], SubKomponen: [], Item: [{ id: -2, OutputId: -1 }] };
    const resolved = resolveSnapshot(data, { Output: { '-1': 10 }, Item: { '-2': 20 } });
    assert.equal(resolved.Output[0].id, 10);
    assert.equal(resolved.Item[0].id, 20);
    assert.equal(resolved.Item[0].OutputId, 10);
    assert.equal(data.Item[0].id, -2);
});
