/**
 * controllers/chat.controller.js
 *
 * Sistema de mensajería privada basado en debates + comments + group_participants.
 *
 * Rutas:
 *   GET  /api/chat/conversations         → mis chats/grupos
 *   POST /api/chat/conversations         → crear DM o grupo
 *   GET  /api/chat/conversations/:id/messages  → mensajes de un chat
 *   POST /api/chat/conversations/:id/messages  → enviar mensaje
 *   GET  /api/chat/users/search?q=       → buscar usuarios globalmente
 */

const { pool } = require('../config/db');
const { createNotification } = require('./notifications.controller');

/** Helper — id del usuario autenticado (compatible con ambos formatos del middleware) */
const uid = (req) => req.user.id ?? req.user.userId;

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/chat/conversations
// Devuelve todos los chats/grupos donde el usuario es participante.
// Para cada conversación incluye:
//   - participants: array con {id, username, profile_image} de cada participante
//   - other_user_id / other_username / other_profile_image: el interlocutor en DMs
// ─────────────────────────────────────────────────────────────────────────────
const getConversations = async (req, res, next) => {
    try {
        const userId = uid(req);

        // Conversaciones donde el usuario participa
        const [rows] = await pool.query(
            `SELECT
                d.id,
                d.title,
                d.created_at,
                u.id           AS creator_id,
                u.username,
                u.profile_image,
                (SELECT COUNT(*) FROM comments c WHERE c.debate_id = d.id) AS comments_count,
                (SELECT COUNT(*) FROM group_participants gp2 WHERE gp2.debate_id = d.id) AS participant_count
             FROM debates d
             INNER JOIN group_participants gp ON gp.debate_id = d.id AND gp.user_id = ?
             INNER JOIN users u ON u.id = d.user_id
             ORDER BY d.created_at DESC`,
            [userId]
        );

        // Para cada conversación, obtener todos los participantes
        const debatesWithParticipants = await Promise.all(rows.map(async (row) => {
            const [parts] = await pool.query(
                `SELECT u.id, u.username, u.profile_image
                 FROM group_participants gp
                 INNER JOIN users u ON u.id = gp.user_id
                 WHERE gp.debate_id = ?`,
                [row.id]
            );

            // En DMs (2 participantes), identificar al interlocutor
            let otherUser = null;
            if (row.participant_count === 2) {
                otherUser = parts.find(p => p.id !== userId) || null;
            }

            return {
                ...row,
                participants: parts,
                other_user_id:       otherUser?.id           ?? null,
                other_username:      otherUser?.username      ?? null,
                other_profile_image: otherUser?.profile_image ?? null,
            };
        }));

        return res.json({ success: true, debates: debatesWithParticipants });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/chat/conversations
// Crear un DM (1 participante adicional) o grupo (varios)
// Body: { title?: string, participantIds: number[] }
//
// Si es DM (1 participante) y ya existe un debate entre ambos, lo reutiliza.
// ─────────────────────────────────────────────────────────────────────────────
const createConversation = async (req, res, next) => {
    try {
        const userId = uid(req);
        let { title, participantIds } = req.body;

        if (!Array.isArray(participantIds) || participantIds.length === 0) {
            return res.status(400).json({ success: false, message: 'Se requiere al menos un participante.' });
        }

        // Asegurar que el creador no se incluya a sí mismo en la lista
        participantIds = participantIds
            .map(Number)
            .filter(id => id !== userId && !isNaN(id));

        if (participantIds.length === 0) {
            return res.status(400).json({ success: false, message: 'Participantes inválidos.' });
        }

        const isDm = participantIds.length === 1;

        // ── DM: buscar chat privado existente entre los dos usuarios ──────
        if (isDm) {
            const otherId = participantIds[0];
            const [existing] = await pool.query(
                `SELECT d.id, d.title
                 FROM debates d
                 INNER JOIN group_participants gp1 ON gp1.debate_id = d.id AND gp1.user_id = ?
                 INNER JOIN group_participants gp2 ON gp2.debate_id = d.id AND gp2.user_id = ?
                 WHERE (
                     SELECT COUNT(*) FROM group_participants gp3 WHERE gp3.debate_id = d.id
                 ) = 2
                 LIMIT 1`,
                [userId, otherId]
            );

            if (existing.length > 0) {
                return res.json({ success: true, group: existing[0], isExisting: true });
            }
        }

        // Obtener nombre de usuario del otro participante para el título por defecto
        let chatTitle = title && title.trim() ? title.trim() : null;
        if (!chatTitle) {
            if (isDm) {
                const [[other]] = await pool.query('SELECT username FROM users WHERE id = ?', [participantIds[0]]);
                chatTitle = other ? `Chat con ${other.username}` : 'Chat Privado';
            } else {
                const [[me]] = await pool.query('SELECT username FROM users WHERE id = ?', [userId]);
                chatTitle = `Grupo de ${me?.username ?? 'Usuario'}`;
            }
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            // 1. Crear el debate (sala de chat)
            const [ins] = await conn.query(
                `INSERT INTO debates (user_id, title, content) VALUES (?, ?, '')`,
                [userId, chatTitle]
            );
            const debateId = ins.insertId;

            // 2. Añadir participantes (creador + los indicados)
            const allParticipants = [userId, ...participantIds];
            for (const pid of allParticipants) {
                await conn.query(
                    `INSERT IGNORE INTO group_participants (debate_id, user_id) VALUES (?, ?)`,
                    [debateId, pid]
                );
            }

            await conn.commit();

            // 3. Notificar a los participantes (excepto el creador)
            for (const pid of participantIds) {
                await createNotification(pid, userId, 'chat_message', debateId).catch(() => {});
            }

            return res.status(201).json({
                success: true,
                group: { id: debateId, title: chatTitle },
                isExisting: false,
            });
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/chat/conversations/:id/messages
// Devuelve los mensajes de una conversación (solo si el usuario es participante)
// ─────────────────────────────────────────────────────────────────────────────
const getMessages = async (req, res, next) => {
    try {
        const userId = uid(req);
        const debateId = parseInt(req.params.id, 10);

        // Verificar que el usuario es participante
        const [[participant]] = await pool.query(
            `SELECT id FROM group_participants WHERE debate_id = ? AND user_id = ?`,
            [debateId, userId]
        );
        if (!participant) {
            return res.status(403).json({ success: false, message: 'No eres participante de esta conversación.' });
        }

        const [comments] = await pool.query(
            `SELECT c.id, c.content, c.created_at, u.username, u.profile_image
             FROM comments c
             INNER JOIN users u ON u.id = c.user_id
             WHERE c.debate_id = ?
             ORDER BY c.created_at ASC`,
            [debateId]
        );

        return res.json({ success: true, comments });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/chat/conversations/:id/messages
// Enviar un mensaje en una conversación
// Body: { content: string }
// ─────────────────────────────────────────────────────────────────────────────
const sendMessage = async (req, res, next) => {
    try {
        const userId = uid(req);
        const debateId = parseInt(req.params.id, 10);
        const { content } = req.body;

        if (!content || !content.trim()) {
            return res.status(400).json({ success: false, message: 'El mensaje no puede estar vacío.' });
        }

        // Verificar participación
        const [[participant]] = await pool.query(
            `SELECT id FROM group_participants WHERE debate_id = ? AND user_id = ?`,
            [debateId, userId]
        );
        if (!participant) {
            return res.status(403).json({ success: false, message: 'No eres participante de esta conversación.' });
        }

        const [ins] = await pool.query(
            `INSERT INTO comments (debate_id, user_id, content) VALUES (?, ?, ?)`,
            [debateId, userId, content.trim()]
        );

        // Notificar a los otros participantes
        const [others] = await pool.query(
            `SELECT user_id FROM group_participants WHERE debate_id = ? AND user_id != ?`,
            [debateId, userId]
        );
        for (const { user_id } of others) {
            await createNotification(user_id, userId, 'chat_message', debateId).catch(() => {});
        }

        return res.status(201).json({ success: true, commentId: ins.insertId });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/chat/users/search?q=
// Busca usuarios por username (para añadir amigos o iniciar chat)
// ─────────────────────────────────────────────────────────────────────────────
const searchUsers = async (req, res, next) => {
    try {
        const userId = uid(req);
        const q = (req.query.q || '').trim();

        if (!q) {
            return res.status(400).json({ success: false, message: 'Parámetro de búsqueda requerido.' });
        }

        const [rows] = await pool.query(
            `SELECT id, username, profile_image, score
             FROM users
             WHERE username LIKE ? AND id != ?
             ORDER BY score DESC
             LIMIT 20`,
            [`%${q}%`, userId]
        );

        return res.json({ success: true, users: rows });
    } catch (err) {
        next(err);
    }
};

module.exports = { getConversations, createConversation, getMessages, sendMessage, searchUsers };
