'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Tax extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Tax.hasMany(models.SubInvoice);
      // define association here
    }
  }
  Tax.init({
    name: DataTypes.STRING
  }, {
    sequelize,
    modelName: 'Tax',
  });
  return Tax;
};