const { catalog, managementPermission, effectivePermissions } = require('../services/permissions');

async function loadPermissions(req, res, next) {
    req.permissions = new Set(effectivePermissions(req.role.code, req.role.permissions));
    next();
}

function requirePermission(permission) {
    if (permission !== managementPermission && !Object.hasOwn(catalog, permission)) {
        throw new Error(`Izin tidak terdaftar: ${permission}`);
    }
    return (req, res, next) => {
        if (!req.permissions.has(permission)) {
            return res.status(403).json({ message: 'Akses ditolak, Anda tidak memiliki izin' });
        }
        next();
    };
}

module.exports = { loadPermissions, requirePermission };
