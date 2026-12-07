const { cekToken } = require('../helper/token');
const { User, Role, Division } = require('../models');
const { isTataUsaha } = require('../services/permissions');

module.exports = async (req, res, next) => {
    const authorization = req.get('authorization');
    const bearer = authorization && /^Bearer\s+(\S+)$/i.exec(authorization);
    const token = bearer ? bearer[1] : req.get('access_token');
    if (!token) return res.status(401).json({ message: 'Token diperlukan' });
    let claims;
    try {
        claims = cekToken(token);
        if (!claims || !Number.isSafeInteger(claims.id) || claims.id < 1) {
            return res.status(401).json({ message: 'Token tidak valid' });
        }
    } catch (error) {
        return res.status(401).json({ message: 'Token tidak valid atau sudah kedaluwarsa' });
    }
    const user = await User.findByPk(claims.id, {
        attributes: ['id', 'username', 'name', 'DivisionId'],
        include: [Role, { model: Division, attributes: ['name'] }]
    });
    if (!user) return res.status(401).json({ message: 'Pengguna tidak ditemukan' });
    if (!user.Role) return res.status(403).json({ message: 'Role tidak dikenali' });
    if (user.Role.code === 'verifikator' && !isTataUsaha(user.Division?.name)) {
        return res.status(403).json({ message: 'Verifikator hanya dapat ditempatkan di Tata Usaha' });
    }
    req.user = { id: user.id, username: user.username, name: user.name, role: user.Role.code, DivisionId: user.DivisionId };
    req.role = user.Role;
    next();
};
