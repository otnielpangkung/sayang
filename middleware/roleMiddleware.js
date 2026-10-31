const { cekToken } = require('../helper/token');

// Hierarki role
const roleLevel = {
  superAdmin: 4,
  admin: 3,
  operator: 2,
  staff: 1
};

// Middleware dinamis berdasarkan role minimal
const authorize = (minimumRole) => {
  return (req, res, next) => {
    try {
      const authorization = req.get('authorization');
      const bearer = authorization && /^Bearer\s+(\S+)$/i.exec(authorization);
      const access_token = bearer ? bearer[1] : req.get('access_token');

      if (!access_token) {
        return res.status(401).json({
          msg: 'Token tidak ditemukan'
        });
      }

      const decoded = cekToken(access_token);

      if (!decoded || typeof decoded !== 'object' || !decoded.id) {
        return res.status(401).json({
          msg: 'Token tidak valid'
        });
      }

      const userRole = decoded.role;

      // Pastikan role terdaftar
      if (!Object.hasOwn(roleLevel, userRole)) {
        return res.status(403).json({
          msg: 'Role tidak dikenali'
        });
      }

      // Periksa hierarki akses
      if (roleLevel[userRole] < roleLevel[minimumRole]) {
        return res.status(403).json({
          msg: 'Akses ditolak, Anda tidak memiliki izin'
        });
      }

      req.user = decoded;

      next();

    } catch (error) {
      console.error('Authorization error:', error);

      return res.status(401).json({
        msg: 'Token tidak valid atau telah kedaluwarsa'
      });
    }
  };
};

// Middleware berdasarkan role
const superAdminMiddleware = authorize('superAdmin');

const adminMiddleware = authorize('admin');

const operatorMiddleware = authorize('operator');

const staffMiddleware = authorize('staff');

// Alias untuk kompatibilitas kode lama
const pegawaiMiddleware = staffMiddleware;

module.exports = {
  superAdminMiddleware,
  adminMiddleware,
  operatorMiddleware,
  staffMiddleware,
  pegawaiMiddleware
};
