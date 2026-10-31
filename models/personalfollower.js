'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class PersonalFollower extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      PersonalFollower.belongsTo(models.Personal);
      // define association here
    }
  }
  PersonalFollower.init({
    name: DataTypes.STRING,
    PersonalId: DataTypes.INTEGER,
    birthDate: DataTypes.STRING,
    notes: DataTypes.TEXT
  }, {
    sequelize,
    modelName: 'PersonalFollower',
  });
  return PersonalFollower;
};