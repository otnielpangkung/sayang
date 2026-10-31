'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Personal extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Personal.belongsTo(models.Assignment);
      Personal.hasMany(models.PersonalCost);
      Personal.hasMany(models.PersonalFollower);
      // define association here
    }
  }
  Personal.init({
    name: DataTypes.STRING,
    AssignmentId: DataTypes.INTEGER,
    nip: DataTypes.STRING,
    pangkat: DataTypes.STRING,
    golongan: DataTypes.STRING,
    startDate: DataTypes.STRING,
    endDate: DataTypes.STRING,
    notes: DataTypes.TEXT
  }, {
    sequelize,
    modelName: 'Personal',
  });
  return Personal;
};
