const express = require('express');
const router = express.Router();

const { authMiddleware } = require('../middlewares/auth');
const verifyRole = require('../middlewares/roleMiddleware');
const { ROLES, STAFF_ROLES } = require('../config/roles');
const admin = require('../controllers/admin.controller');

// Todo el panel exige sesión y ser moderador o superadmin
router.use(authMiddleware, verifyRole(STAFF_ROLES));
const superOnly = verifyRole([ROLES.SUPERADMIN]);

router.get('/stats', admin.getStats);

router.get('/users', admin.listUsers);
router.post('/users', superOnly, admin.createUser);
router.delete('/users/:id', superOnly, admin.deleteUser);
router.patch('/users/:id/role', superOnly, admin.setUserRole);
router.post('/users/:id/ban', admin.banUser);
router.delete('/users/:id/ban', admin.unbanUser);
router.delete('/users/:id/image', admin.resetUserImage);

router.get('/clips', admin.listClips);
router.delete('/clips/:id', admin.deleteClip);

router.get('/clip-comments', admin.listClipComments);
router.delete('/clip-comments/:id', admin.deleteClipComment);

router.get('/log', admin.getLog);

module.exports = router;
