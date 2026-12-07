'use strict';

const names = ['PPh 21', 'PPN', 'PPh 4(2)'];
const seededAt = new Date('2026-11-22T00:00:00Z');

module.exports = {
    async up(qi, Sequelize) {
        await qi.sequelize.transaction(async transaction => {
            const existing = await qi.sequelize.query('SELECT name FROM Taxes WHERE name IN (:names)', {
                type: Sequelize.QueryTypes.SELECT, replacements: { names }, transaction
            });
            const existingNames = new Set(existing.map(row => row.name.toLowerCase()));
            const missing = names.filter(name => !existingNames.has(name.toLowerCase()));
            if (!missing.length) return;
            await qi.bulkInsert('Taxes', missing.map(name => ({ name, createdAt: seededAt, updatedAt: seededAt })), { transaction });
        });
    },
    async down(qi, Sequelize) {
        await qi.sequelize.transaction(async transaction => {
            const rows = await qi.sequelize.query(
                'SELECT t.id FROM Taxes t WHERE t.name IN (:names) AND t.createdAt = :seededAt AND NOT EXISTS (SELECT 1 FROM SubInvoices s WHERE s.TaxId = t.id)',
                { type: Sequelize.QueryTypes.SELECT, replacements: { names, seededAt }, transaction }
            );
            if (rows.length) await qi.bulkDelete('Taxes', { id: rows.map(row => row.id) }, { transaction });
        });
    }
};

