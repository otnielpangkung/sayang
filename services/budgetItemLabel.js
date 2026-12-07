const codeOf = name => name?.trim().split(/\s+/, 1)[0];

function budgetPath(item) {
    const codes = [];
    let fullCode = '';
    for (const node of [item.Output, item.SubOutput, item.Komponen, item.SubKomponen]) {
        const code = codeOf(node?.name);
        if (!code || code === fullCode) continue;
        const prefix = fullCode + '.';
        if (fullCode && code.startsWith(prefix)) {
            codes.push(code.slice(prefix.length));
            fullCode = code;
        } else {
            codes.push(code);
            fullCode = fullCode ? prefix + code : code;
        }
    }
    return codes;
}

module.exports = item => item
    ? [...budgetPath(item), item.Account?.code, item.name].filter(Boolean).join(' - ')
    : null;

module.exports.isTravelAccount = code => /^524\d{3}$/.test(code);

module.exports.budgetMak = item => item.Account?.code
    ? [...budgetPath(item), item.Account.code].join('.')
    : null;
