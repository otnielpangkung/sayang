'use strict';

const readPermissions = [
    'budget.read', 'budgetRevisions.read', 'invoices.read', 'assignments.read', 'personals.read', 'costs.read'
];
const travelPermissions = [
    'budgetRevisions.create', 'budgetRevisions.update', 'budgetRevisions.cancel',
    'invoices.create', 'invoices.update', 'assignments.readAll', 'personals.readAll',
    'assignments.create', 'assignments.update', 'assignments.delete',
    'personals.create', 'personals.update', 'personals.delete'
];
const approvalPermissions = [
    'budgetRevisions.apply', 'budgetRevisions.manageWindow', 'invoices.approve', 'invoices.setPayDate',
    'costs.create', 'costs.update', 'costs.delete', 'users.read',
    'divisions.read', 'divisions.create', 'divisions.update', 'divisions.delete'
];
const operatorPermissions = [...readPermissions, ...travelPermissions];
const kpaPermissions = [...operatorPermissions, ...approvalPermissions];

module.exports = {
    async up(qi, S) {
        await qi.createTable('RolePermissions', {
            role: { type: S.STRING(32), primaryKey: true, allowNull: false },
            permissions: { type: S.JSON, allowNull: false }
        });
        await qi.sequelize.transaction(async transaction => {
            const defaults = {
                staff: readPermissions,
                operator: operatorPermissions,
                ppk: operatorPermissions,
                kpa: kpaPermissions,
                superAdmin: [...kpaPermissions, 'users.create']
            };
            await qi.bulkInsert('RolePermissions', Object.entries(defaults).map(([role, permissions]) => ({
                role,
                permissions: JSON.stringify(permissions)
            })), { transaction });
            await qi.bulkUpdate('Users', { role: 'kpa' }, { role: 'admin' }, { transaction });
            await qi.bulkUpdate('Users', { role: 'superAdmin' }, { role: 'super admin' }, { transaction });
        });
    },
    async down(qi) {
        await qi.dropTable('RolePermissions');
        await qi.bulkUpdate('Users', { role: 'admin' }, { role: 'kpa' });
    }
};
