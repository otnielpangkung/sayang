'use strict';
const fields = {
    Output: ['name', 'year'],
    SubOutput: ['name', 'OutputId'],
    Komponen: ['name', 'OutputId', 'SubOutputId'],
    SubKomponen: ['name', 'OutputId', 'SubOutputId', 'KomponenId'],
    Item: ['name', 'OutputId', 'SubOutputId', 'KomponenId', 'SubKomponenId', 'AccountId', 'amount', 'volumeFormula', 'unitPrice', 'blockedAmount', 'fundType']
};
const entities = Object.keys(fields);
const fundTypes = ['RM', 'PNP'];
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
const maxAmount = 9223372036854775807n;
function money(value, label) {
    if ((typeof value === 'number' && !Number.isSafeInteger(value))
        || !/^\d+$/.test(String(value)) || BigInt(value) > maxAmount) {
        fail(label + ' harus bilangan bulat nonnegatif dalam rentang BIGINT');
    }
    return BigInt(value);
}

function normalizeItem(values) {
    if (values.amount != null) values.amount = money(values.amount, 'Pagu').toString();
    if (values.blockedAmount != null) values.blockedAmount = money(values.blockedAmount, 'Blokir').toString();
    if (values.volumeFormula == null && values.unitPrice == null) return;
    const formula = values.volumeFormula;
    if (typeof formula !== 'string' || formula.length > 255) fail('Rumus volume tidak valid');
    const factors = formula.trim().replace(/^\[(.*)\]$/, '$1').split(/\s+[xX×]\s+/);
    if (factors.length > 3) fail('Isi maksimal tiga faktor volume');
    let numerator = money(values.unitPrice, 'Harga satuan');
    let denominator = 1n;
    for (const factor of factors) {
        const match = /^(\d+)(?:[.,](\d+))?(?:\s+[A-Za-z][A-Za-z0-9._-]*)?$/.exec(factor.trim());
        if (!match) fail('Isi rumus volume seperti [1 OR x 1 HR x 1 KL]');
        const fraction = match[2] || '';
        const quantity = BigInt(match[1] + fraction);
        if (quantity === 0n) fail('Faktor volume harus lebih besar dari nol');
        numerator *= quantity;
        denominator *= 10n ** BigInt(fraction.length);
    }
    if (numerator % denominator !== 0n) fail('Pagu hasil perhitungan harus dalam rupiah bulat');
    values.volumeFormula = '[' + factors.map(factor => factor.trim()).join(' x ') + ']';
    values.unitPrice = money(values.unitPrice, 'Harga satuan').toString();
    values.amount = money(numerator / denominator, 'Pagu').toString();
}

function validate(snapshot) {
    for (const entity of entities) for (const row of snapshot[entity]) {
        if (typeof row.name !== 'string' || !row.name.trim() || row.name.length > 255) fail('name wajib diisi, maksimal 255 karakter');
        if (entity === 'Output' && !/^\d{4}$/.test(row.year)) fail('year harus empat digit');
        if (entity === 'Item') {
            const amount = money(row.amount, 'Pagu');
            if (money(row.blockedAmount ?? 0, 'Blokir') > amount) fail('Blokir tidak boleh melebihi pagu');
        }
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
            const updated = { ...row, id, ...values };
            for (const key of fields[entity].filter(field => field.endsWith('Id'))) {
                if ((!row || row[key] != null) && updated[key] == null) fail(`${entity}.${key} wajib diisi`);
            }
            if (entity === 'Item') {
                if ((!row || 'fundType' in values) && !fundTypes.includes(updated.fundType)) {
                    fail('Pilih sumber dana RM atau PNP');
                }
                if (row?.volumeFormula && (updated.volumeFormula == null || updated.unitPrice == null)) {
                    fail('Rumus volume dan harga satuan wajib diisi untuk item ini');
                }
                normalizeItem(updated);
            }
            if (row) Object.assign(row, updated); else next[entity].push(updated);
        }
    }
    validate(next);
    return next;
}
module.exports = { fields, entities, fundTypes, diff, mutate, fail };
