const { pool } = require('../config/db');

// Obtener todas las notificaciones del usuario actual
const getNotifications = async (req, res, next) => {
    try {
        const userId = req.user.userId;

        const [rows] = await pool.query(
            `SELECT n.id, n.user_id, n.sender_id, n.type, n.reference_id, n.is_read, n.created_at,
                    u.username AS sender_username, u.profile_image AS sender_profile_image
             FROM notifications n
             INNER JOIN users u ON n.sender_id = u.id
             WHERE n.user_id = ?
             ORDER BY n.created_at DESC`,
            [userId]
        );

        res.json({ success: true, notifications: rows });
    } catch (error) {
        next(error);
    }
};

// Marcar una notificación individual como leída
const markAsRead = async (req, res, next) => {
    try {
        const userId = req.user.userId;
        const notificationId = req.params.id;

        await pool.query(
            'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
            [notificationId, userId]
        );

        res.json({ success: true, message: 'Notificación marcada como leída' });
    } catch (error) {
        next(error);
    }
};

// Marcar todas las notificaciones del usuario como leídas
const markAllAsRead = async (req, res, next) => {
    try {
        const userId = req.user.userId;

        await pool.query(
            'UPDATE notifications SET is_read = 1 WHERE user_id = ?',
            [userId]
        );

        res.json({ success: true, message: 'Todas las notificaciones marcadas como leídas' });
    } catch (error) {
        next(error);
    }
};

// Helper interno para crear notificaciones desde otros controladores
const createNotification = async (userId, senderId, type, referenceId) => {
    try {
        // Evitar notificarse a uno mismo
        if (userId.toString() === senderId.toString()) return false;

        await pool.query(
            'INSERT INTO notifications (user_id, sender_id, type, reference_id) VALUES (?, ?, ?, ?)',
            [userId, senderId, type, referenceId ? referenceId.toString() : null]
        );
        return true;
    } catch (err) {
        console.error('Error in createNotification helper:', err);
        return false;
    }
};

module.exports = {
    getNotifications,
    markAsRead,
    markAllAsRead,
    createNotification
};
