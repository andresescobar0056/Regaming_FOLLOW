const express = require('express');
const router  = express.Router();
const {
    register,
    login,
    verifyEmail,
    resendVerification,
} = require('../controllers/auth.controller');
const rateLimit = require('../middlewares/rateLimit');

// Máximo 10 intentos de login por IP cada 15 minutos (protección contra fuerza bruta)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Demasiados intentos de inicio de sesión. Espera 15 minutos e inténtalo de nuevo.',
});

router.post('/register',              register);
router.post('/login',  loginLimiter,   login);
router.get('/verify-email',           verifyEmail);           // ?token=<hex>
router.post('/resend-verification',   resendVerification);    // body: { email }

module.exports = router;
