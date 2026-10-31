'use strict';
const fields = {
    Output: ['name', 'year'],
    SubOutput: ['name', 'OutputId'],
    Komponen: ['name', 'OutputId', 'SubOutputId'],
    SubKomponen: ['name', 'OutputId', 'SubOutputId', 'KomponenId'],
    Item: ['name', 'OutputId', 'SubOutputId', 'KomponenId', 'SubKomponenId', 'AccountId', 'amount', 'fundType']
};
const entities = Object.keys(fields);
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function diff(before, after) {
    return entities.flatMap(entity => {
        const old = new Map(before[entity].map(row => [row.id, row]));
        const next = new Map(after[entity].map(row => [row.id, row]));
        return [...new Set([...old.keys(), ...next.keys()])].flatMap(id => {
            const a = old.get(id), b = next.get(id);
            const changedFields = fields[entity].filter(key => (a?.[key] ?? null) !== (b?.[key] ?? null));
            return !a || !b || changedFields.length ? [{ entity, id, action: !a ? 'add' : !b ? 'delete' : 'update', before: a || null, after: b || null, changedFields }] : [];
        });
    });
}
function validate(snapshot) {
    for (const entity of entities) for (const row of snapshot[entity]) {
        if (typeof row.name !== 'string' || !row.name.trim() || row.name.length > 255) fail('name wajib diisi, maksimal 255 karakter');
        if (entity === 'Output' && !/^\d{4}$/.test(row.year)) fail('year harus empat digit');
        if (entity === 'Item' && (!/^\d+$/.test(String(row.amount)) || BigInt(row.amount) > 9223372036854775807n)) fail('amount harus bilangan bulat nonnegatif dalam rentang BIGINT');
        for (const field of fields[entity].filter(key => key.endsWith('Id') && key !== 'AccountId')) {
            if (row[field] == null) continue;
            const parentEntity = field.slice(0, -2);
            const parent = snapshot[parentEntity].find(record => record.id === row[field]);
            if (!parent) fail(`${entity}.${field} tidak ditemukan`);
            for (const key of fields[parentEntity].filter(key => key.endsWith('Id'))) {
                if (parent[key] != null && row[key] !== parent[key]) fail(`Hierarki ${entity}.${key} tidak sesuai induk`);
            }
        }
    }
}
function mutate(snapshot, operations) {
    if (!Array.isArray(operations) || !operations.length || operations.length > 500) fail('operations wajib berisi 1 sampai 500 perubahan');
    const next = structuredClone(snapshot);
    for (const operation of operations) {
        if (!operation || typeof operation !== 'object' || Array.isArray(operation)) fail('Operation tidak valid');
        const { entity, action, id, data = {} } = operation;
        if (!entities.includes(entity) || !['add', 'update', 'delete'].includes(action)) fail('entity atau action tidak valid');
        if (!Number.isSafeInteger(id) || id === 0 || (action === 'add' && id > 0)) fail('ID wajib integer; penambahan memakai ID negatif sementara');
        const row = next[entity].find(record => record.id === id);
        if (action === 'add' ? !!row : !row) fail('ID duplikat atau data tidak ditemukan');
        if (action === 'delete') {
            const queue = [[entity, id]];
            while (queue.length) {
                const [type, key] = queue.pop();
                next[type] = next[type].filter(record => record.id !== key);
                for (const child of entities.filter(typeName => fields[typeName].includes(`${type}Id`))) {
                    for (const record of next[child].filter(record => record[`${type}Id`] === key)) queue.push([child, record.id]);
                }
            }
        } else {
            if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).some(key => !fields[entity].includes(key))) fail('Field perubahan tidak valid');
            const values = { ...data };
            for (const key of Object.keys(values).filter(key => key.endsWith('Id'))) {
                if (values[key] !== null && (!Number.isSafeInteger(values[key]) || values[key] === 0 || (key === 'AccountId' && values[key] < 0))) fail(`${key} tidak valid`);
            }
            if (entity === 'Item' && values.amount !== undefined) {
                if (typeof values.amount === 'number' && !Number.isSafeInteger(values.amount)) fail('Kirim amount besar sebagai string');
                values.amount = String(values.amount);
            }
            if (row) Object.assign(row, values); else next[entity].push({ id, ...values });
        }
    }
    validate(next);
    return next;
}
module.exports = { fields, entities, diff, mutate, fail };
