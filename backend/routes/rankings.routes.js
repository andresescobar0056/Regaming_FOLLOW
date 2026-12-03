const express = require('express');
const router = express.Router();
const rankingsController = require('../controllers/rankings.controller');
const { authMiddleware } = require('../middlewares/auth');

// Obtener todos los rankings (público)
router.get('/', rankingsController.getItems);

// Ganadores de ciclos anteriores (público)
router.get('/history', rankingsController.getHistory);

// Votar por un ítem (protegido)
router.post('/:id/vote', authMiddleware, rankingsController.voteItem);

module.exports = router;
