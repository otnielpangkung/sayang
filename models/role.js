module.exports = (sequelize, DataTypes) => sequelize.define('Role', {
    code: { type: DataTypes.STRING(32), allowNull: false, unique: true },
    permissions: { type: DataTypes.JSON, allowNull: false }
}, { timestamps: false });
