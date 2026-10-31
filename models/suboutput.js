'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class SubOutput extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      SubOutput.belongsTo(models.Output);
      SubOutput.hasMany(models.Komponen);
      SubOutput.hasMany(models.SubKomponen);
      SubOutput.hasMany(models.Item);
      // define association here
    }
  }
  SubOutput.init({
    name: DataTypes.STRING,
    OutputId: DataTypes.INTEGER
  }, {
    sequelize,
    modelName: 'SubOutput',
  });
  return SubOutput;
};