const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/jwt');
const { pool } = require('../config/db');

/** Datos de la suspensión si el usuario está suspendido ahora mismo; si no, null. */
function activeBan(row) {
    if (!row.banned_until || new Date(row.banned_until) <= new Date()) return null;
    return {
        banned: true,
        bannedUntil: row.banned_until,
        permanent: new Date(row.banned_until).getFullYear() >= 9999,
        reason: row.ban_reason || null,
    };
}

const authMiddleware = async (req, res, next) => {
    let decoded;
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ success: false, message: 'No se proporcionó token de autenticación' });
        }

        decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
    } catch (error) {
        return res.status(401).json({ success: false, message: 'Token inválido o expirado' });
    }

    try {
        // El rol y la suspensión se leen de la base de datos en cada petición
        // (no del token), para que un cambio de rol o un baneo se aplique al instante.
        const [rows] = await pool.query(
            `SELECT r.name AS role, u.banned_until, u.ban_reason
             FROM users u JOIN roles r ON r.id = u.role_id
             WHERE u.id = ?`,
            [decoded.userId]
        );

        if (rows.length === 0) {
            return res.status(401).json({ success: false, message: 'La cuenta ya no existe' });
        }

        const ban = activeBan(rows[0]);
        if (ban) {
            return res.status(403).json({
                success: false,
                ...ban,
                message: ban.permanent ? 'Tu cuenta ha sido suspendida permanentemente.' : 'Tu cuenta está suspendida temporalmente.',
            });
        }

        // Mapear userId a id para mantener compatibilidad con todo el backend
        req.user = {
            id: decoded.userId,
            userId: decoded.userId,
            username: decoded.username,
            role: rows[0].role,
        };

        next();
    } catch (error) {
        next(error);
    }
};

module.exports = { authMiddleware, activeBan };
