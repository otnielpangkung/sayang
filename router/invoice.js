const router = require('express').Router();
const controller = require('../controller/invocieController');

router.get('/', controller.getAllInvoice);
router.post('/', controller.addInvoice);
router.get('/:id/subinvoices', controller.getSubInvoice);
router.put('/:id', controller.updateInvoice);
router.patch('/:id/approve', controller.updateApprove);
router.patch('/:id/pay-date', controller.editPayDate);

module.exports = router;
