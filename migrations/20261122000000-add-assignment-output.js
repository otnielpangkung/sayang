'use strict';

module.exports = {
    async up(queryInterface, Sequelize) {
        await queryInterface.addColumn('Assignments', 'OutputId', {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: { model: 'Outputs', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'RESTRICT'
        });
    },
    async down(queryInterface) {
        await queryInterface.removeColumn('Assignments', 'OutputId');
    }
};
