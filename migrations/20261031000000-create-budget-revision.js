'use strict';
module.exports = {
    async up(queryInterface, S) {
        await queryInterface.createTable('BudgetRevisions', {
            id: { type: S.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
            title: { type: S.STRING, allowNull: false },
            status: { type: S.STRING, allowNull: false, defaultValue: 'draft' },
            version: { type: S.INTEGER, allowNull: false, defaultValue: 1 },
            createdBy: { type: S.INTEGER, allowNull: false },
            appliedBy: S.INTEGER,
            appliedAt: S.DATE,
            before: { type: S.JSON, allowNull: false },
            after: { type: S.JSON, allowNull: false },
            createdAt: { type: S.DATE, allowNull: false },
            updatedAt: { type: S.DATE, allowNull: false }
        });
    },
    async down(queryInterface) { await queryInterface.dropTable('BudgetRevisions'); }
};
