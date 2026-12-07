const router = require('express').Router();
const controller = require('../controller/invoiceBudgetOptions');

const permissions = [
    'invoices.create', 'invoices.update', 'assignments.create', 'assignments.update',
    'personals.create', 'personals.update'
];
router.use((req, res, next) => {
    if (!permissions.some(permission => req.permissions.has(permission))) {
        return res.status(403).json({ message: 'Akses ditolak, Anda tidak memiliki izin' });
    }
    next();
});
router.get('/maks', controller.getMaks);
router.get('/outputs', controller.getOutputs);
router.get('/outputs/:outputId/accounts', controller.getAccounts);
router.get('/outputs/:outputId/items', controller.getItems);

router.get('/items/:itemId/totals', controller.getItemTotals);

module.exports = router;
