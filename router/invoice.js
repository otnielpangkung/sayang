const router = require('express').Router();
const controller = require('../controller/invocieController');
const { staffMiddleware, operatorMiddleware, adminMiddleware } = require('../middleware/roleMiddleware');
router.use(staffMiddleware);

router.get('/', controller.getAllInvoice);
router.post('/', operatorMiddleware, controller.addInvoice);
router.get('/:id/subinvoices', controller.getSubInvoice);
router.put('/:id', operatorMiddleware, controller.updateInvoice);
router.patch('/:id/approve', adminMiddleware, controller.updateApprove);
router.patch('/:id/pay-date', adminMiddleware, controller.editPayDate);

module.exports = router;
