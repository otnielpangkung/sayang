'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Item extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Item.belongsTo(models.Output);
      Item.belongsTo(models.SubOutput);
      Item.belongsTo(models.Komponen);
      Item.belongsTo(models.SubKomponen);
      Item.belongsTo(models.Account);
      Item.hasMany(models.SubInvoice);
      Item.hasMany(models.PersonalCost);
      // define association here
    }
  }
  Item.init({
    name: DataTypes.STRING,
    OutputId: DataTypes.INTEGER,
    SubOutputId: DataTypes.INTEGER,
    KomponenId: DataTypes.INTEGER,
    AccountId: DataTypes.INTEGER,
    SubKomponenId: DataTypes.INTEGER,
    amount: DataTypes.BIGINT,
    volumeFormula: DataTypes.STRING,
    unitPrice: DataTypes.BIGINT,
    blockedAmount: DataTypes.BIGINT,
    fundType: DataTypes.STRING,
  }, {
    sequelize,
    modelName: 'Item',
  });
  return Item;
};