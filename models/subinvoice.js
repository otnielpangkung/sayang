'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class SubInvoice extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      SubInvoice.belongsTo(models.Invoice);
      SubInvoice.belongsTo(models.Item);
      SubInvoice.belongsTo(models.Tax);
      // define association here
    }
  }
  SubInvoice.init({
    notes: DataTypes.TEXT,
    InvoiceId: DataTypes.INTEGER,
    ItemId: DataTypes.INTEGER,
    amount: DataTypes.INTEGER,
    TaxId: DataTypes.INTEGER
  }, {
    sequelize,
    modelName: 'SubInvoice',
  });
  return SubInvoice;
};