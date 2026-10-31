'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Komponen extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Komponen.belongsTo(models.Output);
      Komponen.belongsTo(models.SubOutput);
      Komponen.hasMany(models.SubKomponen);
      Komponen.hasMany(models.Item);
      // define association here
    }
  }
  Komponen.init({
    name: DataTypes.STRING,
    OutputId: DataTypes.INTEGER,
    SubOutputId: DataTypes.INTEGER
  }, {
    sequelize,
    modelName: 'Komponen',
  });
  return Komponen;
};