/**
 * controllers/friends.controller.js
 *
 * Sistema de amigos — lógica de negocio
 *
 * Tablas usadas:
 *   friend_requests (id, sender_id, receiver_id, status, created_at, updated_at)
 *   friends         (id, user_id, friend_id, requester_id, request_id, status, created_at)
 *   notifications   (reutilizada via helper createNotification)
 *
 * Tipos de notificación registrados:
 *   'friend_request'  — nueva solicitud recibida
 *   'friend_accept'   — solicitud aceptada
 */

const { pool }              = require('../config/db');
const { createNotification } = require('./notifications.controller');

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Devuelve el userId del usuario autenticado de forma consistente con el middleware */
const uid = (req) => req.user.id ?? req.user.userId;

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/friends/request/:userId
// Enviar solicitud de amistad a otro usuario
// ─────────────────────────────────────────────────────────────────────────────
const sendRequest = async (req, res, next) => {
    try {
        const senderId   = uid(req);
        const receiverId = parseInt(req.params.userId, 10);

        if (senderId === receiverId) {
            return res.status(400).json({ success: false, message: 'No puedes enviarte una solicitud a ti mismo.' });
        }

        // Verificar que el receptor existe
        const [[target]] = await pool.query(
            'SELECT id, username FROM users WHERE id = ?', [receiverId]
        );
        if (!target) {
            return res.status(404).json({ success: false, message: 'Usuario no encontrado.' });
        }

        // Verificar que no sean ya amigos
        const [[existing]] = await pool.query(
            `SELECT id FROM friends
             WHERE (user_id = ? AND friend_id = ?)
                OR (user_id = ? AND friend_id = ?)`,
            [senderId, receiverId, receiverId, senderId]
        );
        if (existing) {
            return res.status(409).json({ success: false, message: 'Ya sois amigos.' });
        }

        // Verificar que no exista solicitud pendiente en ninguna dirección
        const [[pendingReq]] = await pool.query(
            `SELECT id, sender_id, status FROM friend_requests
             WHERE ((sender_id = ? AND receiver_id = ?)
                 OR (sender_id = ? AND receiver_id = ?))
               AND status = 'pending'`,
            [senderId, receiverId, receiverId, senderId]
        );
        if (pendingReq) {
            if (pendingReq.sender_id === senderId) {
                return res.status(409).json({ success: false, message: 'Ya enviaste una solicitud pendiente a este usuario.' });
            }
            // El otro ya envió solicitud → auto-aceptar (coincidencia)
            return acceptRequestById(req, res, next, pendingReq.id, senderId);
        }

        // Insert or re-activate a previous cancelled/rejected request
        const [result] = await pool.query(
            `INSERT INTO friend_requests (sender_id, receiver_id, status)
             VALUES (?, ?, 'pending')
             ON DUPLICATE KEY UPDATE
                 status     = 'pending',
                 updated_at = NOW()`,
            [senderId, receiverId]
        );

        // Resolve the actual request id (insertId on new row, or re-query on UPDATE)
        let actualRequestId = result.insertId;
        if (!actualRequestId) {
            const [[existing2]] = await pool.query(
                `SELECT id FROM friend_requests WHERE sender_id = ? AND receiver_id = ?`,
                [senderId, receiverId]
            );
            actualRequestId = existing2.id;
        }

        // Notify receiver
        await createNotification(receiverId, senderId, 'friend_request', actualRequestId);

        return res.status(201).json({
            success:   true,
            requestId: actualRequestId,
            message:   `Solicitud de amistad enviada a ${target.username}.`,
        });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/friends/accept/:requestId
// Aceptar solicitud de amistad (solo el receptor puede aceptar)
// ─────────────────────────────────────────────────────────────────────────────
const acceptRequest = async (req, res, next) => {
    try {
        const requestId = parseInt(req.params.requestId, 10);
        return acceptRequestById(req, res, next, requestId, uid(req));
    } catch (err) {
        next(err);
    }
};

/** Lógica compartida de aceptación usada tanto por acceptRequest como por sendRequest (auto-accept) */
async function acceptRequestById(req, res, next, requestId, acceptorId) {
    try {
        // Buscar solicitud pendiente que pertenezca al aceptante como receptor
        const [[fr]] = await pool.query(
            `SELECT id, sender_id, receiver_id, status
             FROM friend_requests
             WHERE id = ? AND receiver_id = ? AND status = 'pending'`,
            [requestId, acceptorId]
        );
        if (!fr) {
            return res.status(404).json({
                success: false,
                message: 'Solicitud no encontrada, ya procesada o no eres el destinatario.',
            });
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            // 1. Marcar solicitud como aceptada
            await conn.query(
                `UPDATE friend_requests SET status = 'accepted' WHERE id = ?`,
                [fr.id]
            );

            // 2. Insertar amistad bidireccional usando solo las columnas base
            //    (user_id, friend_id, status) que existen en todos los entornos.
            //    requester_id y request_id son columnas opcionales añadidas por
            //    migrate_friends_system.js — si no existen, INSERT IGNORE las
            //    silencia y no inserta nada, que es precisamente el bug que
            //    impedía que los amigos apareciesen tras aceptar la solicitud.
            await conn.query(
                `INSERT IGNORE INTO friends (user_id, friend_id, status)
                 VALUES (?, ?, 'accepted'),
                        (?, ?, 'accepted')`,
                [
                    fr.sender_id,   fr.receiver_id,
                    fr.receiver_id, fr.sender_id,
                ]
            );

            // 3. Actualizar requester_id y request_id si esas columnas existen
            //    (añadidas por migrate_friends_system.js). Se hace en UPDATE
            //    separado para no fallar si la columna no existe.
            try {
                await conn.query(
                    `UPDATE friends
                     SET requester_id = ?, request_id = ?
                     WHERE (user_id = ? AND friend_id = ?)
                        OR (user_id = ? AND friend_id = ?)`,
                    [
                        fr.sender_id, fr.id,
                        fr.sender_id, fr.receiver_id,
                        fr.receiver_id, fr.sender_id,
                    ]
                );
            } catch (_) {
                // columnas opcionales no disponibles — ignorar
            }

            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }

        // 3. Notificar al que envió la solicitud
        await createNotification(fr.sender_id, acceptorId, 'friend_accept', fr.id);

        return res.json({
            success: true,
            message: 'Solicitud aceptada. ¡Ahora sois amigos!',
        });
    } catch (err) {
        next(err);
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/friends/reject/:requestId
// Rechazar solicitud (solo el receptor puede rechazar)
// ─────────────────────────────────────────────────────────────────────────────
const rejectRequest = async (req, res, next) => {
    try {
        const userId    = uid(req);
        const requestId = parseInt(req.params.requestId, 10);

        const [result] = await pool.query(
            `UPDATE friend_requests
             SET status = 'rejected'
             WHERE id = ? AND receiver_id = ? AND status = 'pending'`,
            [requestId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: 'Solicitud no encontrada, ya procesada o no eres el destinatario.',
            });
        }

        return res.json({ success: true, message: 'Solicitud rechazada.' });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/friends/request/:requestId
// Cancelar solicitud enviada (solo el emisor puede cancelarla)
// ─────────────────────────────────────────────────────────────────────────────
const cancelRequest = async (req, res, next) => {
    try {
        const userId    = uid(req);
        const requestId = parseInt(req.params.requestId, 10);

        const [result] = await pool.query(
            `UPDATE friend_requests
             SET status = 'cancelled'
             WHERE id = ? AND sender_id = ? AND status = 'pending'`,
            [requestId, userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: 'Solicitud no encontrada, ya procesada o no eres el emisor.',
            });
        }

        return res.json({ success: true, message: 'Solicitud cancelada.' });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// DELETE /api/friends/:friendId
// Eliminar amigo (ambos lados de la amistad y la request asociada)
// ─────────────────────────────────────────────────────────────────────────────
const removeFriend = async (req, res, next) => {
    try {
        const userId   = uid(req);
        const friendId = parseInt(req.params.friendId, 10);

        // Verificar que la amistad existe
        const [[bond]] = await pool.query(
            `SELECT id FROM friends
             WHERE (user_id = ? AND friend_id = ?)
                OR (user_id = ? AND friend_id = ?)
             LIMIT 1`,
            [userId, friendId, friendId, userId]
        );
        if (!bond) {
            return res.status(404).json({ success: false, message: 'No sois amigos.' });
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            // Eliminar ambas filas de friends
            await conn.query(
                `DELETE FROM friends
                 WHERE (user_id = ? AND friend_id = ?)
                    OR (user_id = ? AND friend_id = ?)`,
                [userId, friendId, friendId, userId]
            );

            // Marcar la friend_request original como cancelada (mantiene historial)
            await conn.query(
                `UPDATE friend_requests
                 SET status = 'cancelled'
                 WHERE ((sender_id = ? AND receiver_id = ?)
                     OR (sender_id = ? AND receiver_id = ?))
                   AND status = 'accepted'`,
                [userId, friendId, friendId, userId]
            );

            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }

        return res.json({ success: true, message: 'Amigo eliminado.' });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/friends
// Lista de amigos del usuario autenticado
// ─────────────────────────────────────────────────────────────────────────────
const getFriends = async (req, res, next) => {
    try {
        const userId = uid(req);

        const [rows] = await pool.query(
            `SELECT
                u.id,
                u.username,
                u.profile_image,
                u.score,
                f.created_at AS friends_since
             FROM friends f
             INNER JOIN users u ON u.id = f.friend_id
             WHERE f.user_id = ?
             ORDER BY u.username ASC`,
            [userId]
        );

        return res.json({ success: true, friends: rows });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/friends/requests/pending
// Solicitudes pendientes recibidas por el usuario autenticado
// ─────────────────────────────────────────────────────────────────────────────
const getPendingRequests = async (req, res, next) => {
    try {
        const userId = uid(req);

        const [rows] = await pool.query(
            `SELECT
                fr.id          AS request_id,
                fr.created_at,
                u.id           AS sender_id,
                u.username     AS sender_username,
                u.profile_image AS sender_avatar,
                u.score        AS sender_score
             FROM friend_requests fr
             INNER JOIN users u ON u.id = fr.sender_id
             WHERE fr.receiver_id = ? AND fr.status = 'pending'
             ORDER BY fr.created_at DESC`,
            [userId]
        );

        return res.json({ success: true, requests: rows });
    } catch (err) {
        next(err);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/friends/requests/sent
// Solicitudes enviadas por el usuario autenticado (aún pendientes)
// ─────────────────────────────────────────────────────────────────────────────
const getSentRequests = async (req, res, next) => {
    try {
        const userId = uid(req);

        const [rows] = await pool.query(
            `SELECT
                fr.id          AS request_id,
                fr.created_at,
                u.id           AS receiver_id,
                u.username     AS receiver_username,
                u.profile_image AS receiver_avatar
             FROM friend_requests fr
             INNER JOIN users u ON u.id = fr.receiver_id
             WHERE fr.sender_id = ? AND fr.status = 'pending'
             ORDER BY fr.created_at DESC`,
            [userId]
        );

        return res.json({ success: true, requests: rows });
    } catch (err) {
        next(err);
    }
};

module.exports = {
    sendRequest,
    acceptRequest,
    rejectRequest,
    cancelRequest,
    removeFriend,
    getFriends,
    getPendingRequests,
    getSentRequests,
    getUserFriends,
};

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/friends/user/:userId  — público, sin auth
// Lista de amigos de cualquier usuario por su ID
// ─────────────────────────────────────────────────────────────────────────────
async function getUserFriends(req, res, next) {
    try {
        const targetId = parseInt(req.params.userId, 10);
        if (!targetId) {
            return res.status(400).json({ success: false, message: 'ID de usuario inválido.' });
        }

        const [rows] = await pool.query(
            `SELECT
                u.id,
                u.username,
                u.profile_image,
                u.score,
                f.created_at AS friends_since
             FROM friends f
             INNER JOIN users u ON u.id = f.friend_id
             WHERE f.user_id = ?
             ORDER BY u.username ASC`,
            [targetId]
        );

        return res.json({ success: true, friends: rows });
    } catch (err) {
        next(err);
    }
}
