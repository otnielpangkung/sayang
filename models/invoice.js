'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Invoice extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Invoice.hasMany(models.Assignment);
      Invoice.hasMany(models.SubInvoice);
      Invoice.belongsTo(models.User);
      Invoice.belongsTo(models.Division);
      // define association here
    }
  }
  Invoice.init({
    number: DataTypes.STRING,
    type: DataTypes.INTEGER,
    account: DataTypes.STRING,
    date: DataTypes.STRING,
    ppk: DataTypes.INTEGER,
    notes: DataTypes.TEXT,
    UserId: DataTypes.INTEGER,
    DivisionId: DataTypes.INTEGER,
    paymentType: DataTypes.INTEGER,
    isApproved: DataTypes.BOOLEAN,
    status: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'pending' },
    payDate: DataTypes.STRING
  }, {
    sequelize,
    modelName: 'Invoice',
  });
  return Invoice;
};
