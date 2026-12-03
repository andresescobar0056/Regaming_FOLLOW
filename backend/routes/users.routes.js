const express = require('express');
const router = express.Router();
const multer = require('multer');

const { getProfile, getStreamers, getTopUsers, uploadProfileImage, uploadProfileBackground, getUserPublicProfile, getDashboardStats, searchPeople, getProfileImage, getProfileBackground } = require('../controllers/users.controller');
const { authMiddleware } = require('../middlewares/auth');

// Las imágenes se guardan en la base de datos (no en disco), porque el disco de
// Render es efímero y se borra al reiniciar/redeployar. multer las recibe en
// memoria y el controlador las guarda como BLOB en la tabla user_images.
const soloImagenes = (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) return cb(null, true);
    cb(new Error('El archivo debe ser una imagen'));
};
// Avatar: hasta 3 MB. Fondo: hasta 5 MB (por debajo del límite de TiDB).
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 3 * 1024 * 1024 },
    fileFilter: soloImagenes,
});
const uploadBackground = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: soloImagenes,
});

router.get('/profile', authMiddleware, getProfile);
router.get('/dashboard-stats', authMiddleware, getDashboardStats);
router.get('/search', authMiddleware, searchPeople); // Buscar personas (antes de /:id)
// Imágenes públicas (las carga la etiqueta <img>, sin token)
router.get('/:id/avatar', getProfileImage);
router.get('/:id/background', getProfileBackground);
router.get('/:id/profile', authMiddleware, getUserPublicProfile);
router.post('/profile-image', authMiddleware, upload.single('image'), uploadProfileImage);
router.post('/profile-background', authMiddleware, uploadBackground.single('background'), uploadProfileBackground);
router.get('/top', getTopUsers); // Público
router.get('/streamers', getStreamers); // Público: para la insignia 𝒱

module.exports = router;

