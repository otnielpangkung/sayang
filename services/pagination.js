const { Op, col, cast, fn, where } = require('sequelize');

function positive(value, fallback) {
    const number = Number(value);
    return typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(number) && number > 0
        ? number : fallback;
}

async function list(model, query, options) {
    if (query.page === undefined && query.limit === undefined) {
        return { rows: await model.findAll(options) };
    }
    const page = positive(query.page, 1);
    const limit = Math.min(positive(query.limit, 15), 100);
    const offset = Math.min(page - 1, Math.floor(Number.MAX_SAFE_INTEGER / limit)) * limit;
    const { rows, count } = await model.findAndCountAll({ ...options, distinct: true, limit, offset });
    return { rows, pagination: { page, limit, total: count } };
}

function search(keyword, columns) {
    return typeof keyword === 'string' && keyword.trim()
        ? { [Op.or]: columns.map(column => where(
            fn('INSTR', fn('LOWER', cast(col(column), 'CHAR')), keyword.trim().toLowerCase()),
            { [Op.gt]: 0 }
        )) }
        : {};
}

module.exports = { list, search };
