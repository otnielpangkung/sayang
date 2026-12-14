const router = require('express').Router();
const controller = require('../controller/database');
const { requirePermission } = require('../middleware/roleMiddleware');
router.use(requirePermission('budget.read'));
router.use(require('../middleware/budgetMasterReadOnly'));

router.get('/realization-tree', controller.getRealizationTree);
router.get('/budget-tree', require('../controller/budgetRevision').budgetTree);
router.get('/outputs', controller.getOutput);
router.post('/outputs', controller.addOutput);
router.put('/outputs/:id', controller.editOutput);

const resources = {
    suboutputs: 'SubOutput',
    komponens: 'Komponen',
    subkomponens: 'SubKomponen',
    items: 'Item'
};
for (const [path, entity] of Object.entries(resources)) {
    router.get('/' + path, controller['get' + entity]);
    router.get('/' + path + '/:id', controller['get' + entity]);
    router.post('/' + path, controller['add' + entity]);
    router.put('/' + path + '/:id', controller['edit' + entity]);
    router.delete('/' + path + '/:id', controller['delete' + entity]);
}
router.get('/items/:id/submissions', requirePermission('invoices.read'), require('../controller/submissionReport').byItem);
router.get('/budget-report', require('../controller/submissionReport').budgetReport);
module.exports = router;
