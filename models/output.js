'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Output extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Output.hasMany(models.SubOutput);
      Output.hasMany(models.Komponen);
      Output.hasMany(models.SubKomponen);
      Output.hasMany(models.Item);
      // define association here
    }
  }
  Output.init({
    name: DataTypes.STRING,
    year: DataTypes.STRING
  }, {
    sequelize,
    modelName: 'Output',
  });
  return Output;
};