const router = require('express').Router();
const { Role } = require('../models');
const { catalog, managementPermission, effectivePermissions } = require('../services/permissions');
const { requirePermission } = require('../middleware/roleMiddleware');

router.get('/me/permissions', (req, res) => {
    res.json({ name: req.user.name, role: req.user.role, permissions: [...req.permissions] });
});

router.use('/role-permissions', requirePermission(managementPermission));

router.get('/role-permissions', async (req, res) => {
    const settings = await Role.findAll({ order: [['id', 'ASC']] });
    res.json({
        catalog: [
            ...Object.entries(catalog).map(([key, label]) => ({ key, label, editable: true })),
            { key: managementPermission, label: 'Kelola pengaturan izin role', editable: false }
        ],
        roles: settings.map(({ code, permissions }) => ({ role: code, permissions: effectivePermissions(code, permissions) }))
    });
});

router.put('/role-permissions/:role', async (req, res) => {
    const settings = await Role.findOne({ where: { code: req.params.role } });
    if (!settings) return res.status(404).json({ message: 'Role tidak ditemukan' });
    const role = settings.code;
    const permissions = req.body?.permissions;
    if (!Array.isArray(permissions) || permissions.some(key => typeof key !== 'string' || !Object.hasOwn(catalog, key))) {
        return res.status(400).json({ message: 'permissions harus berupa array berisi kode izin yang dapat diubah' });
    }
    const selected = [...new Set(permissions)];
    await settings.update({ permissions: selected });
    res.json({ role, permissions: effectivePermissions(role, selected) });
});

module.exports = router;
