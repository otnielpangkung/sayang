const { Invoice, sequelize, Sequelize } = require('../models');

const yearFormat = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Makassar' });

async function lockInvoiceNumbers(transaction) {
    await sequelize.query('SELECT year FROM InvoiceNumberSequences WHERE year = 0 FOR UPDATE', { transaction });
}

async function createNumberedInvoice(data, transaction) {
    const year = yearFormat.format(new Date());
    const [{ lastNumber }] = await sequelize.query(
        'SELECT GREATEST(' +
        'COALESCE((SELECT lastNumber FROM InvoiceNumberSequences WHERE year = :year), 0), ' +
        "COALESCE((SELECT MAX(CAST(SUBSTRING_INDEX(number, '/', 1) AS UNSIGNED)) " +
        'FROM Invoices WHERE number REGEXP :pattern), 0)) AS lastNumber',
        { replacements: { year, pattern: '^[0-9]{1,18}/' + year + '$' }, type: Sequelize.QueryTypes.SELECT, transaction }
    );
    const next = (BigInt(lastNumber) + 1n).toString();
    await sequelize.query(
        'INSERT INTO InvoiceNumberSequences (year, lastNumber) VALUES (:year, :next) ' +
        'ON DUPLICATE KEY UPDATE lastNumber = VALUES(lastNumber)',
        { replacements: { year, next }, transaction }
    );
    return Invoice.create({ ...data, number: next.padStart(4, '0') + '/' + year }, { transaction });
}

module.exports = { createNumberedInvoice, lockInvoiceNumbers };
