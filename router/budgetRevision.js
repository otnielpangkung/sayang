const router = require('express').Router();
const controller = require('../controller/budgetRevision');
// Mengikuti autentikasi router utama; hak akses sama dengan CRUD master.
router.get('/window', controller.windowStatus);
router.post('/window/open', controller.openWindow);
router.post('/window/close', controller.closeWindow);
router.get('/', controller.list);
router.post('/', controller.create);
router.get('/:id', controller.get);
router.put('/:id', controller.save);
router.post('/:id/apply', controller.apply);
router.post('/:id/cancel', controller.cancel);
module.exports = router;
