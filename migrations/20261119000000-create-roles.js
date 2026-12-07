'use strict';

module.exports = {
    async up(qi, S) {
        const columns = await qi.describeTable('Users');
        if (!columns.role && columns.roleId) {
            await qi.dropTable('RolePermissions');
            return;
        }
        const select = sql => qi.sequelize.query(sql, { type: S.QueryTypes.SELECT });
        const settings = await select('SELECT \`role\`, permissions FROM RolePermissions');
        const roles = new Map(settings.map(row => [
            row.role,
            typeof row.permissions === 'string' ? row.permissions : JSON.stringify(row.permissions)
        ]));
        roles.set('verifikator', '[]');
        const users = await select('SELECT DISTINCT \`role\` FROM Users');
        if (users.some(user => !roles.has(user.role))) {
            throw new Error('Ada akun dengan role yang tidak ditemukan di RolePermissions.');
        }

        await qi.createTable('Roles', {
            id: { type: S.INTEGER, primaryKey: true, autoIncrement: true, allowNull: false },
            code: { type: S.STRING(32), unique: true, allowNull: false },
            permissions: { type: S.JSON, allowNull: false }
        });
        const [existingRole] = await select('SELECT id FROM Roles LIMIT 1');
        if (!existingRole) {
            await qi.bulkInsert('Roles', [...roles].map(([code, permissions]) => ({ code, permissions })));
        }
        if (!columns.roleId) await qi.addColumn('Users', 'roleId', { type: S.INTEGER });
        await qi.sequelize.query('UPDATE Users JOIN Roles ON Users.role = Roles.code SET Users.roleId = Roles.id');
        await qi.sequelize.query(
            'ALTER TABLE Users MODIFY roleId INTEGER NOT NULL, ' +
            'ADD CONSTRAINT users_role_id_fk FOREIGN KEY (roleId) REFERENCES Roles (id) ' +
            'ON DELETE RESTRICT ON UPDATE RESTRICT, DROP COLUMN \`role\`'
        );
        await qi.dropTable('RolePermissions');
    },

    async down(qi, S) {
        const [verifiers] = await qi.sequelize.query(
            "SELECT Users.id FROM Users JOIN Roles ON Users.roleId = Roles.id WHERE Roles.code = 'verifikator' LIMIT 1",
            { type: S.QueryTypes.SELECT }
        );
        if (verifiers) throw new Error('Pindahkan akun verifikator sebelum rollback migrasi Roles.');
        await qi.createTable('RolePermissions', {
            role: { type: S.STRING(32), primaryKey: true, allowNull: false },
            permissions: { type: S.JSON, allowNull: false }
        });
        await qi.sequelize.query("INSERT INTO RolePermissions (role, permissions) SELECT code, permissions FROM Roles WHERE code <> 'verifikator'");
        await qi.addColumn('Users', 'role', { type: S.STRING });
        await qi.sequelize.query('UPDATE Users JOIN Roles ON Users.roleId = Roles.id SET Users.role = Roles.code');
        await qi.changeColumn('Users', 'role', { type: S.STRING, allowNull: false });
        await qi.removeConstraint('Users', 'users_role_id_fk');
        await qi.removeColumn('Users', 'roleId');
        await qi.dropTable('Roles');
    }
};
