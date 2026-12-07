'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class User extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      User.belongsTo(models.Division);
      User.belongsTo(models.Role, { foreignKey: 'roleId' });
      User.hasMany(models.Invoice);
      User.hasMany(models.Assignment)
      // define association here
  }
  }
  User.init({
    username: DataTypes.STRING,
    name: DataTypes.STRING,
    nip: DataTypes.STRING,
    pangkat: DataTypes.STRING,
    golongan: DataTypes.STRING,
    password: DataTypes.STRING,
    DivisionId: DataTypes.INTEGER,
    roleId: { type: DataTypes.INTEGER, allowNull: false }
  }, {
    sequelize,
    modelName: 'User',
  });
  return User;
};
