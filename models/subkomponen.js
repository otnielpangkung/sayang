'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class SubKomponen extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      SubKomponen.belongsTo(models.Output);
      SubKomponen.belongsTo(models.SubOutput);
      SubKomponen.belongsTo(models.Komponen);
      SubKomponen.hasMany(models.Item);
      // define association here
    }
  }
  SubKomponen.init({
    name: DataTypes.STRING,
    OutputId: DataTypes.INTEGER,
    SubOutputId: DataTypes.INTEGER,
    KomponenId: DataTypes.INTEGER
  }, {
    sequelize,
    modelName: 'SubKomponen',
  });
  return SubKomponen;
};