/**
 * routes/friends.routes.js
 *
 * Todas las rutas requieren usuario autenticado (authMiddleware).
 *
 * GET    /api/friends                       → lista de amigos
 * GET    /api/friends/requests/pending      → solicitudes recibidas pendientes
 * GET    /api/friends/requests/sent         → solicitudes enviadas pendientes
 * POST   /api/friends/request/:userId       → enviar solicitud
 * POST   /api/friends/accept/:requestId     → aceptar solicitud
 * POST   /api/friends/reject/:requestId     → rechazar solicitud
 * DELETE /api/friends/request/:requestId    → cancelar solicitud enviada
 * DELETE /api/friends/:friendId             → eliminar amigo
 */

const express  = require('express');
const router   = express.Router();
const { authMiddleware } = require('../middlewares/auth');
const {
    sendRequest,
    acceptRequest,
    rejectRequest,
    cancelRequest,
    removeFriend,
    getFriends,
    getPendingRequests,
    getSentRequests,
    getUserFriends,
} = require('../controllers/friends.controller');

// ── Ruta pública (sin auth) ───────────────────────────────────────────────────
router.get('/user/:userId', getUserFriends);  // amigos de cualquier usuario

// Todas las demás rutas requieren autenticación
router.use(authMiddleware);

// ── Listados ──────────────────────────────────────────────────────────────────
router.get('/',                      getFriends);          // lista de amigos
router.get('/requests/pending',      getPendingRequests);  // solicitudes recibidas
router.get('/requests/sent',         getSentRequests);     // solicitudes enviadas

// ── Acciones sobre solicitudes ────────────────────────────────────────────────
router.post(  '/request/:userId',    sendRequest);         // enviar
router.post(  '/accept/:requestId',  acceptRequest);       // aceptar
router.post(  '/reject/:requestId',  rejectRequest);       // rechazar
router.delete('/request/:requestId', cancelRequest);       // cancelar (emisor)

// ── Amistad establecida ───────────────────────────────────────────────────────
router.delete('/:friendId',          removeFriend);        // eliminar amigo

module.exports = router;
