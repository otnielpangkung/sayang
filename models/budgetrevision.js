'use strict';
module.exports = (sequelize, DataTypes) => sequelize.define('BudgetRevision', {
    title: { type: DataTypes.STRING, allowNull: false },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'draft' },
    version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    createdBy: { type: DataTypes.INTEGER, allowNull: false },
    appliedBy: DataTypes.INTEGER,
    appliedAt: DataTypes.DATE,
    applicationNumber: { type: DataTypes.INTEGER, unique: true },
    idMapping: DataTypes.JSON,
    appliedSnapshot: DataTypes.JSON,
    accountSnapshot: DataTypes.JSON,
    before: { type: DataTypes.JSON, allowNull: false },
    after: { type: DataTypes.JSON, allowNull: false }
});
