'use strict';
function jsonField(DataTypes, name, allowNull = true) {
    return {
        type: DataTypes.JSON,
        allowNull,
        get() {
            const value = this.getDataValue(name);
            return typeof value === 'string' ? JSON.parse(value) : value;
        }
    };
}

module.exports = (sequelize, DataTypes) => sequelize.define('BudgetRevision', {
    title: { type: DataTypes.STRING, allowNull: false },
    status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'draft' },
    version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    createdBy: { type: DataTypes.INTEGER, allowNull: false },
    appliedBy: DataTypes.INTEGER,
    appliedAt: DataTypes.DATE,
    applicationNumber: { type: DataTypes.INTEGER, unique: true },
    idMapping: jsonField(DataTypes, 'idMapping'),
    appliedSnapshot: jsonField(DataTypes, 'appliedSnapshot'),
    accountSnapshot: jsonField(DataTypes, 'accountSnapshot'),
    before: jsonField(DataTypes, 'before', false),
    after: jsonField(DataTypes, 'after', false)
});
