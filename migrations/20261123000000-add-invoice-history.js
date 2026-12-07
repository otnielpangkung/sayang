'use strict';

module.exports = {
    async up(qi, S) {
        await qi.addColumn('Invoices', 'status', {
            type: S.STRING(32), allowNull: false, defaultValue: 'pending'
        });
        await qi.bulkUpdate('Invoices', { status: 'approved' }, { isApproved: true });
        await qi.createTable('InvoiceHistories', {
            id: { type: S.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
            InvoiceId: { type: S.INTEGER, allowNull: false },
            action: { type: S.STRING(32), allowNull: false },
            previousStatus: { type: S.STRING(32) },
            status: { type: S.STRING(32) },
            actorId: { type: S.INTEGER, allowNull: false },
            actorName: { type: S.STRING, allowNull: false },
            actorRole: { type: S.STRING(32), allowNull: false },
            note: { type: S.TEXT },
            createdAt: { type: S.DATE, allowNull: false }
        });
        await qi.addIndex('InvoiceHistories', ['InvoiceId', 'id']);
    },
    async down(qi) {
        await qi.dropTable('InvoiceHistories');
        await qi.removeColumn('Invoices', 'status');
    }
};
