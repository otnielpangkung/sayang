'use strict';

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn('Items', 'volumeFormula', { type: Sequelize.STRING, allowNull: true });
        await queryInterface.addColumn('Items', 'unitPrice', { type: Sequelize.BIGINT, allowNull: true });
        await queryInterface.addColumn('Items', 'blockedAmount', { type: Sequelize.BIGINT, allowNull: true });
    },
    async down(queryInterface) {
        for (const column of ['blockedAmount', 'unitPrice', 'volumeFormula']) {
            await queryInterface.removeColumn('Items', column);
        }
    }
};
