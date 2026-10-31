'use strict';
module.exports = {
    async up(qi, S) {
        await qi.sequelize.transaction(async transaction => {
            await qi.createTable('BudgetRevisionWindows', {
                id: { type: S.INTEGER, primaryKey: true, allowNull: false },
                isOpen: { type: S.BOOLEAN, allowNull: false, defaultValue: false },
                openedAt: S.STRING, openedBy: S.INTEGER,
                closedAt: S.STRING, closedBy: S.INTEGER,
                createdAt: { type: S.STRING, allowNull: false },
                updatedAt: { type: S.STRING, allowNull: false }
            }, { transaction });
            const now = new Date().toISOString();
            await qi.bulkInsert('BudgetRevisionWindows', [{ id: 1, isOpen: false, createdAt: now, updatedAt: now }], { transaction });
        });
    },
    async down(qi) { await qi.dropTable('BudgetRevisionWindows'); }
};
