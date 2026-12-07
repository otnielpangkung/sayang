const router = require('express').Router();
const controller = require('../controller/userController');
const { requirePermission } = require('../middleware/roleMiddleware');

router.put('/me/password', controller.changePassword);
router.get('/users', requirePermission('users.read'), controller.getAllUsers);
router.post('/users', requirePermission('users.create'), controller.addUser);
router.get('/users/ppk-options', (req, res, next) => {
    const permissions = ['invoices.create', 'invoices.update', 'assignments.create', 'assignments.update'];
    if (!permissions.some(permission => req.permissions.has(permission))) {
        return res.status(403).json({ message: 'Akses ditolak, Anda tidak memiliki izin' });
    }
    next();
}, controller.getPpkOptions);

router.get('/users/:id', requirePermission('users.read'), controller.getOneUser);

router.get('/divisions', requirePermission('divisions.read'), controller.getAllDivision);
router.post('/divisions', requirePermission('divisions.create'), controller.addDivision);
router.put('/divisions/:id', requirePermission('divisions.update'), controller.updateDivision);
router.delete('/divisions/:id', requirePermission('divisions.delete'), controller.deleteDivision);

module.exports = router;
