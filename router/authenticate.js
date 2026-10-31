const { cekToken } = require('../helper/token');

module.exports = (req, res, next) => {
    const authorization = req.get('authorization');
    const bearer = authorization && /^Bearer\s+(\S+)$/i.exec(authorization);
    const token = bearer ? bearer[1] : req.get('access_token');
    if (!token) return res.status(401).json({ message: 'Token diperlukan' });
    try {
        const user = cekToken(token);
        if (!user || typeof user !== 'object' || !user.id) {
            return res.status(401).json({ message: 'Token tidak valid' });
        }
        req.user = user;
    } catch (error) {
        return res.status(401).json({ message: 'Token tidak valid atau sudah kedaluwarsa' });
    }
    next();
};
