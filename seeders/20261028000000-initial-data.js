'use strict';

const accounts = require('../data/accounts.json');
const budget = require('../data/budget-2026.json');
const divisions = require('../data/divisions.json');
const users = require('../data/users.json');

const datasets = {
  Accounts: accounts,
  Outputs: budget.Outputs,
  SubOutputs: budget.SubOutputs,
  Komponens: budget.Komponens,
  SubKomponens: budget.SubKomponens,
  Items: budget.Items,
  Divisions: divisions,
  Users: users
};

/** Initial seed for an empty database. Fixed account/division IDs are intentional. */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async transaction => {
      // Refuse to replace existing records or silently link items to unrelated IDs.
      for (const table of Object.keys(datasets)) {
        const quoted = queryInterface.queryGenerator.quoteTable(table);
        const rows = await queryInterface.sequelize.query(
          `SELECT id FROM ${quoted} LIMIT 1`,
          { type: Sequelize.QueryTypes.SELECT, transaction }
        );
        if (rows.length) throw new Error(`Seed awal membutuhkan tabel ${table} kosong.`);
      }
      const roles = await queryInterface.sequelize.query('SELECT id, code FROM Roles', {
        type: Sequelize.QueryTypes.SELECT, transaction
      });
      const roleIds = new Map(roles.map(({ id, code }) => [code, id]));
      const userRecords = users.map(({ role, ...user }) => {
        const roleId = roleIds.get(role);
        if (!roleId) throw new Error(`Role seed tidak ditemukan: ${role}`);
        return { ...user, roleId };
      });
      const now = new Date();
      for (const [table, rows] of Object.entries({ ...datasets, Users: userRecords })) {
        const records = rows.map(row => ({
          ...row,
          createdAt: now,
          updatedAt: now
        }));
        await queryInterface.bulkInsert(table, records, { transaction });
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async transaction => {
      for (const [table, rows] of Object.entries(datasets).reverse()) {
        await queryInterface.bulkDelete(table, { id: rows.map(row => row.id) }, { transaction });
      }
    });
  }
};
