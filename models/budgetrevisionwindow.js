'use strict';
module.exports = (sequelize, DataTypes) => sequelize.define('BudgetRevisionWindow', {
    id: { type: DataTypes.INTEGER, primaryKey: true },
    isOpen: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    openedAt: DataTypes.STRING,
    openedBy: DataTypes.INTEGER,
    closedAt: DataTypes.STRING,
    closedBy: DataTypes.INTEGER,
    createdAt: DataTypes.STRING,
    updatedAt: DataTypes.STRING
}, { timestamps: false });
