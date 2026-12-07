const router = require('express').Router();
const controller = require('../controller/travellerController');
const { requirePermission } = require('../middleware/roleMiddleware');

router.get('/assignments/options', (req, res, next) => {
    if (!req.permissions.has('personals.create') && !req.permissions.has('personals.update')) {
        return res.status(403).json({ message: 'Akses ditolak, Anda tidak memiliki izin' });
    }
    next();
}, controller.getAssignmentOptions);

router.get('/assignments/division-options', requirePermission('assignments.read'), controller.getAssignmentDivisionOptions);
router.get('/assignments', requirePermission('assignments.read'), controller.getAllAssignment);
router.post('/assignments', requirePermission('assignments.create'), controller.addAssignment);
router.get('/assignments/:id/nominatif', requirePermission('assignments.read'), controller.getNomination);
router.patch('/assignments/:id/close', requirePermission('assignments.update'), controller.closeAssignment);
router.put('/assignments/:id', requirePermission('assignments.update'), controller.updateAssignment);
router.delete('/assignments/:id', requirePermission('assignments.delete'), controller.deleteAssignment);
router.get('/assignments/:AssignmentId/personals', requirePermission('assignments.read'), controller.getPersonByAssignment);
router.get('/assignments/:AssignmentId/personals/:id', requirePermission('assignments.read'), requirePermission('personals.update'), controller.getAssignmentPersonal);
router.put('/assignments/:AssignmentId/personals/:id', requirePermission('assignments.read'), requirePermission('personals.update'), controller.editPerson);

function requirePersonalWrite(req, res, next) {
    if (!req.permissions.has('personals.create') && !req.permissions.has('personals.update')) {
        return res.status(403).json({ message: 'Akses ditolak, Anda tidak memiliki izin' });
    }
    next();
}

router.get('/costs/options', requirePersonalWrite, controller.getCostOptions);
router.get('/personals/people-options', requirePersonalWrite, controller.getPeopleOptions);

router.get('/personals', requirePermission('personals.read'), controller.getAllPersonal);
router.post('/personals', requirePermission('personals.create'), controller.addPerson);
router.put('/personals/:id', requirePermission('personals.update'), controller.editPerson);
router.delete('/personals/:id', requirePermission('personals.delete'), controller.deletePerson);
router.get('/personals/:id/costs', requirePermission('personals.read'), controller.getPeronalCost);

router.get('/costs', requirePermission('costs.read'), controller.getCost);
router.post('/costs', requirePermission('costs.create'), controller.addCost);
router.put('/costs/:id', requirePermission('costs.update'), controller.updateCost);
router.delete('/costs/:id', requirePermission('costs.delete'), controller.deleteCost);

module.exports = router;
