const router = require('express').Router();
const controller = require('../controller/userController');
const { adminMiddleware, superAdminMiddleware } = require('../middleware/roleMiddleware');
router.use(['/users', '/divisions'], adminMiddleware);

router.get('/users', controller.getAllUsers);
router.post('/users', superAdminMiddleware, controller.addUser);
router.get('/users/:id', controller.getOneUser);

router.get('/divisions', controller.getAllDivision);
router.post('/divisions', controller.addDivision);
router.put('/divisions/:id', controller.updateDivision);
router.delete('/divisions/:id', controller.deleteDivision);

module.exports = router;
