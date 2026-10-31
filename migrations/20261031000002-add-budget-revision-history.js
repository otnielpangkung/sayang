'use strict';
module.exports = {
    async up(qi, S) {
        await qi.addColumn('BudgetRevisions', 'applicationNumber', { type: S.INTEGER, allowNull: true });
        await qi.addColumn('BudgetRevisions', 'idMapping', { type: S.JSON, allowNull: true });
        await qi.addColumn('BudgetRevisions', 'appliedSnapshot', { type: S.JSON, allowNull: true });
        await qi.addColumn('BudgetRevisions', 'accountSnapshot', { type: S.JSON, allowNull: true });
        const rows = await qi.sequelize.query('SELECT id FROM BudgetRevisions WHERE status = \'applied\' ORDER BY appliedAt ASC, id ASC', { type: S.QueryTypes.SELECT });
        for (let i = 0; i < rows.length; i++) await qi.bulkUpdate('BudgetRevisions', { applicationNumber: i + 1 }, { id: rows[i].id });
        await qi.addIndex('BudgetRevisions', ['applicationNumber'], { unique: true, name: 'budget_revision_application_number' });
        await qi.addIndex('BudgetRevisions', ['status', 'appliedAt'], { name: 'budget_revision_applied_at' });
    },
    async down(qi) {
        await qi.removeIndex('BudgetRevisions', 'budget_revision_applied_at');
        await qi.removeIndex('BudgetRevisions', 'budget_revision_application_number');
        for (const column of ['accountSnapshot', 'appliedSnapshot', 'idMapping', 'applicationNumber']) await qi.removeColumn('BudgetRevisions', column);
    }
};
