const { Output, Account, Item, SubOutput, Komponen, SubKomponen } = require('../models');
const { getItemTotals } = require('../services/budgetLevel');

const validId = value => /^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
const budgetItemLabel = require('../services/budgetItemLabel');
const { budgetMak, isTravelAccount } = budgetItemLabel;

exports.getMaks = async (req, res) => {
    const { year } = req.query;
    if (typeof year !== 'string' || !/^[1-9]\d{3}$/.test(year)) {
        return res.status(400).json({ message: 'Tahun anggaran harus empat digit' });
    }
    const items = await Item.findAll({
        attributes: ['OutputId'],
        include: [
            { model: Output, attributes: ['name'], where: { year } },
            ...[SubOutput, Komponen, SubKomponen].map(model => ({ model, attributes: ['name'] })),
            { model: Account, attributes: ['code', 'name'], required: true }
        ]
    });
    const options = new Map();
    for (const item of items) {
        const mak = budgetMak(item);
        if (!mak || !isTravelAccount(item.Account.code)) continue;
        const value = item.OutputId + ':' + mak;
        options.set(value, { value, mak, outputId: item.OutputId, account: item.Account.code, label: mak + ' - ' + item.Account.name });
    }
    return res.json({ data: [...options.values()].sort((a, b) => a.label.localeCompare(b.label)) });
};

exports.getOutputs = async (req, res) => {
    const { year } = req.query;
    if (typeof year !== 'string' || !/^[1-9]\d{3}$/.test(year)) {
        return res.status(400).json({ message: 'Tahun anggaran harus empat digit' });
    }
    const data = await Output.findAll({
        attributes: ['id', 'name'], where: { year }, order: [['name', 'ASC'], ['id', 'ASC']], raw: true
    });
    return res.json({ data: data.map(output => ({ value: output.id, label: output.name })) });
};

exports.getAccounts = async (req, res) => {
    const { outputId } = req.params;
    if (!validId(outputId)) return res.status(400).json({ message: 'ID output tidak valid' });
    const accounts = await Account.findAll({
        attributes: ['id', 'code', 'name'],
        include: [{ model: Item, attributes: [], where: { OutputId: outputId } }],
        group: ['Account.id', 'Account.code', 'Account.name'],
        order: [['code', 'ASC'], ['id', 'ASC']],
        raw: true
    });
    const codes = new Map();
    for (const account of accounts) {
        if (account.code && !codes.has(account.code)) {
            codes.set(account.code, { value: account.code, label: `${account.code} - ${account.name}` });
        }
    }
    return res.json({ data: [...codes.values()] });
};

exports.getItems = async (req, res) => {
    const { outputId } = req.params;
    const { account, mak } = req.query;
    if (!validId(outputId) || typeof account !== 'string' || !account.trim()) {
        return res.status(400).json({ message: 'ID output dan kode akun wajib diisi' });
    }
    const items = await Item.findAll({
        attributes: ['id', 'name'],
        where: { OutputId: outputId },
        include: [
            { model: Account, attributes: ['code'], where: { code: account } },
            ...[Output, SubOutput, Komponen, SubKomponen].map(model => ({ model, attributes: ['name'] }))
        ],
        order: [['id', 'ASC']]
    });
    const data = items.filter(item => mak === undefined || budgetMak(item) === mak).map(item => ({
        value: item.id,
        label: budgetItemLabel(item)
    }));
    return res.json({ data });
};


exports.getItemTotals = async (req, res) => {
    const { itemId } = req.params;
    if (!validId(itemId)) return res.status(400).json({ message: 'ID item tidak valid' });
    const data = await getItemTotals(itemId);
    if (!data) return res.status(404).json({ message: 'Item anggaran tidak ditemukan' });
    return res.json({ data });
};

