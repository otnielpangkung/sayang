'use strict';
const { entities, fundTypes } = require('./budgetDraft');
function resolveSnapshot(snapshot, mapping) {
    const result = structuredClone(snapshot);
    for (const entity of entities) for (const row of result[entity]) {
        if (row.id < 0) row.id = mapping[entity]?.[row.id] ?? row.id;
        for (const parent of entities) {
            const key = `${parent}Id`;
            if (row[key] < 0) row[key] = mapping[parent]?.[row[key]] ?? row[key];
        }
    }
    return result;
}
function buildTree(snapshot, accounts, year) {
    const nodes = new Map(), roots = [], accountIndex = new Map(accounts.map(row => [row.id, row]));
    const key = (type, id) => `${type}:${id}`;
    for (const type of entities.filter(type => type !== 'Item')) for (const row of snapshot[type]) {
        nodes.set(key(type, row.id), { ...row, type, children: [] });
    }
    for (const type of entities.filter(type => type !== 'Item')) for (const row of snapshot[type]) {
        const node = nodes.get(key(type, row.id));
        const parents = entities.slice(0, entities.indexOf(type)).reverse();
        const parentType = parents.find(parent => row[`${parent}Id`] != null);
        const parent = parentType && nodes.get(key(parentType, row[`${parentType}Id`]));
        if (parent) parent.children.push(node); else roots.push(node);
    }
    const groups = new Map();
    const funds = new Map();
    for (const row of snapshot.Item) {
        const parentType = [...entities].reverse().find(type => type !== 'Item' && row[`${type}Id`] != null);
        const parent = parentType && nodes.get(key(parentType, row[`${parentType}Id`]));
        const groupKey = `${parent ? key(parentType, parent.id) : 'root'}:Account:${row.AccountId ?? 'none'}`;
        if (!groups.has(groupKey)) {
            const account = accountIndex.get(row.AccountId);
            const group = { type: 'Account', id: row.AccountId ?? null, code: account?.code ?? null, name: account?.name ?? (row.AccountId ? `Akun ${row.AccountId}` : 'Tanpa akun'), children: [] };
            groups.set(groupKey, group);
            (parent ? parent.children : roots).push(group);
        }
        const fundType = fundTypes.includes(row.fundType) ? row.fundType : null;
        const fundKey = groupKey + ':Fund:' + fundType;
        if (!funds.has(fundKey)) {
            const fund = { type: 'Fund', id: fundType, name: fundType ?? 'Sumber dana belum diisi', children: [] };
            funds.set(fundKey, fund);
            groups.get(groupKey).children.push(fund);
        }
        funds.get(fundKey).children.push({ ...row, type: 'Item', totalAmount: row.amount == null ? null : String(row.amount), totalBlocked: String(row.blockedAmount ?? 0), itemCount: 1, missingAmountCount: row.amount == null ? 1 : 0 });
    }
    function total(node) {
        if (node.type === 'Item') return;
        node.children.forEach(total);
        node.totalBlocked = node.children.reduce((sum, child) => sum + BigInt(child.totalBlocked), 0n).toString();
        node.itemCount = node.children.reduce((sum, child) => sum + child.itemCount, 0);
        node.missingAmountCount = node.children.reduce((sum, child) => sum + child.missingAmountCount, 0);
        node.totalAmount = node.missingAmountCount ? null : node.children.reduce((sum, child) => sum + BigInt(child.totalAmount), 0n).toString();
    }
    const filtered = year ? roots.filter(row => row.type === 'Output' && String(row.year) === String(year)) : roots;
    const summary = { type: 'Summary', children: filtered };
    total(summary);
    return { totalAmount: summary.totalAmount, totalBlocked: summary.totalBlocked, itemCount: summary.itemCount, missingAmountCount: summary.missingAmountCount, outputs: filtered };
}
module.exports = { buildTree, resolveSnapshot };
