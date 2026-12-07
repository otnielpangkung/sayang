'use strict';

module.exports = {
    async up(qi, S) {
        await qi.createTable('InvoiceNumberSequences', {
            year: { type: S.INTEGER, primaryKey: true },
            lastNumber: { type: S.BIGINT, allowNull: false }
        });
        await qi.bulkInsert('InvoiceNumberSequences', [{ year: 0, lastNumber: 0 }]);
    },
    async down(qi) {
        await qi.dropTable('InvoiceNumberSequences');
    }
};
