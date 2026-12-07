module.exports = (sequelize, DataTypes) => sequelize.define('InvoiceHistory', {
    InvoiceId: { type: DataTypes.INTEGER, allowNull: false },
    action: { type: DataTypes.STRING(32), allowNull: false },
    previousStatus: DataTypes.STRING(32),
    status: DataTypes.STRING(32),
    actorId: { type: DataTypes.INTEGER, allowNull: false },
    actorName: { type: DataTypes.STRING, allowNull: false },
    actorRole: { type: DataTypes.STRING(32), allowNull: false },
    note: DataTypes.TEXT
}, { updatedAt: false });
