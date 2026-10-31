const router = require('express').Router();
const controller = require('../controller/travellerController');
const { staffMiddleware, operatorMiddleware, adminMiddleware } = require('../middleware/roleMiddleware');
router.use(staffMiddleware);

router.get('/assignments', controller.getAllAssignment);
router.post('/assignments', operatorMiddleware, controller.addAssignment);
router.put('/assignments/:id', operatorMiddleware, controller.updateAssignment);
router.delete('/assignments/:id', operatorMiddleware, controller.deleteAssignment);
router.get('/assignments/:AssignmentId/personals', controller.getPersonByAssignment);

router.get('/personals', controller.getAllPersonal);
router.post('/personals', operatorMiddleware, controller.addPerson);
router.put('/personals/:id', operatorMiddleware, controller.editPerson);
router.delete('/personals/:id', operatorMiddleware, controller.deletePerson);
router.get('/personals/:id/costs', controller.getPeronalCost);

router.get('/costs', controller.getCost);
router.post('/costs', adminMiddleware, controller.addCost);
router.put('/costs/:id', adminMiddleware, controller.updateCost);
router.delete('/costs/:id', adminMiddleware, controller.deleteCost);

module.exports = router;
