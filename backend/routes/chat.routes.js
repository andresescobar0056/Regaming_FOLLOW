/**
 * routes/chat.routes.js
 *
 * GET  /api/chat/conversations              → listar mis chats
 * POST /api/chat/conversations              → crear DM o grupo
 * GET  /api/chat/conversations/:id/messages → mensajes de un chat
 * POST /api/chat/conversations/:id/messages → enviar mensaje
 * GET  /api/chat/users/search?q=            → buscar usuarios
 */

const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middlewares/auth');
const {
    getConversations,
    createConversation,
    getMessages,
    sendMessage,
    searchUsers,
} = require('../controllers/chat.controller');

router.use(authMiddleware);

router.get('/conversations',                  getConversations);
router.post('/conversations',                 createConversation);
router.get('/conversations/:id/messages',     getMessages);
router.post('/conversations/:id/messages',    sendMessage);
router.get('/users/search',                   searchUsers);

module.exports = router;
