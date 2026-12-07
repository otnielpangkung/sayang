'use strict';

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn('Assignments', 'mak', { type: Sequelize.STRING, allowNull: true });
    },
    async down(queryInterface) {
        await queryInterface.removeColumn('Assignments', 'mak');
    }
};
