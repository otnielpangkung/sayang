'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class Assignment extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      Assignment.belongsTo(models.User);
      Assignment.belongsTo(models.Division);
      Assignment.belongsTo(models.Invoice);
      Assignment.belongsTo(models.Output);
      Assignment.hasMany(models.Personal)
      Assignment.hasMany(models.PersonalCost)
      // define association here
    }
  }
  Assignment.init({
    number: DataTypes.STRING,
    kegiatan: DataTypes.STRING,
    destination: DataTypes.STRING,
    departure: DataTypes.STRING,
    transport: DataTypes.STRING,
    date: DataTypes.STRING,
    startDate: DataTypes.STRING,
    endDate: DataTypes.STRING,
    ppk: DataTypes.INTEGER,
    account: DataTypes.STRING,
    mak: DataTypes.STRING,
    OutputId: DataTypes.INTEGER,
    UserId: DataTypes.INTEGER,
    DivisionId: DataTypes.INTEGER,
    InvoiceId: DataTypes.INTEGER,
    closedAt: DataTypes.DATE,
    isApproved: DataTypes.BOOLEAN
  }, {
    sequelize,
    modelName: 'Assignment',
  });
  return Assignment;
};
