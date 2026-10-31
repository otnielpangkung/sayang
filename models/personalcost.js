'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class PersonalCost extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      PersonalCost.belongsTo(models.Personal);
      PersonalCost.belongsTo(models.Cost);
      PersonalCost.belongsTo(models.Item);
      PersonalCost.belongsTo(models.Assignment);
      // define association here
    }
  }
  PersonalCost.init({
    PersonalId: DataTypes.INTEGER,
    CostId: DataTypes.INTEGER,
    amount: DataTypes.INTEGER,
    quantity: DataTypes.INTEGER,
    AssignmentId: DataTypes.INTEGER,
    ItemId: DataTypes.INTEGER,
    notes: DataTypes.STRING,
  }, {
    sequelize,
    modelName: 'PersonalCost',
  });
  return PersonalCost;
};