'use strict';
// Perubahan master hanya melalui apply, termasuk saat masa revisi dibuka.
module.exports = (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    return res.status(409).json({ success: false, message: 'Anggaran master hanya dapat diubah melalui draft pada masa revisi yang dibuka, lalu Terapkan revisi' });
};
