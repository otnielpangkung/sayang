const router = require('express').Router();
const controller = require('../controller/invocieController');
const { requirePermission } = require('../middleware/roleMiddleware');

router.use('/budget-options', require('./budgetOptions'));

router.get('/tax-options', (req, res, next) => {
    if (!req.permissions.has('invoices.create') && !req.permissions.has('invoices.update')) {
        return res.status(403).json({ message: 'Akses ditolak, Anda tidak memiliki izin' });
    }
    next();
}, controller.getTaxOptions);

router.get('/division-options', requirePermission('invoices.read'), controller.getDivisionOptions);
router.get('/', requirePermission('invoices.read'), controller.getAllInvoice);
router.post('/', requirePermission('invoices.create'), controller.addInvoice);
router.get('/:id/subinvoices', requirePermission('invoices.read'), controller.getSubInvoice);
router.get('/:id/history', requirePermission('invoices.read'), controller.getHistory);
router.delete('/:id', requirePermission('invoices.read'), controller.deleteInvoice);
router.put('/:id', requirePermission('invoices.update'), controller.updateInvoice);
router.patch('/:id/approve', requirePermission('invoices.approve'), controller.updateApprove);
router.patch('/:id/status', controller.changeStatus);
router.patch('/:id/pay-date', requirePermission('invoices.setPayDate'), controller.editPayDate);

router.get('/summary', requirePermission('invoices.read'), require('../controller/submissionReport').summary);
module.exports = router;
