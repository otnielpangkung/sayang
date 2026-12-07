const router = require('express').Router();
const { login } = require('../controller/userController');
router.post('/login', login);
router.use(require('./authenticate'));
router.use(require('../middleware/roleMiddleware').loadPermissions);
router.use('/', require('./permissions'));
router.use('/', require('./user'));
router.use('/database', require('./database'));
router.use('/budget-revisions', require('./budgetRevision'));
router.use('/traveller', require('./traveller'));
router.use('/budget-options', require('./budgetOptions'));
router.use('/invoices', require('./invoice'));
router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error(error);
    return res.status(500).json({ message: 'Terjadi kesalahan server' });
});
module.exports = router;
