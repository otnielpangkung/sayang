const router = require('express').Router();
const controller = require('../controller/travellerController');

router.get('/assignments', controller.getAllAssignment);
router.post('/assignments', controller.addAssignment);
router.put('/assignments/:id', controller.updateAssignment);
router.delete('/assignments/:id', controller.deleteAssignment);
router.get('/assignments/:AssignmentId/personals', controller.getPersonByAssignment);

router.get('/personals', controller.getAllPersonal);
router.post('/personals', controller.addPerson);
router.put('/personals/:id', controller.editPerson);
router.delete('/personals/:id', controller.deletePerson);
router.get('/personals/:id/costs', controller.getPeronalCost);

router.get('/costs', controller.getCost);
router.post('/costs', controller.addCost);
router.put('/costs/:id', controller.updateCost);
router.delete('/costs/:id', controller.deleteCost);

module.exports = router;
