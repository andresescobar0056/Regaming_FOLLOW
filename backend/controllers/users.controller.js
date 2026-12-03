const { pool } = require('../config/db');

const getProfile = async (req, res, next) => {
    try {
        const userId = req.user.userId;

        const [rows] = await pool.query(
            `SELECT u.id, u.username, u.email, u.score, u.created_at, u.profile_image, u.profile_background, p.dark_mode,
                    r.name AS role
             FROM users u
             JOIN roles r ON r.id = u.role_id
             LEFT JOIN user_preferences p ON u.id = p.user_id
             WHERE u.id = ?`,
            [userId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
        }

        res.json({ success: true, profile: rows[0] });

    } catch (error) {
        next(error);
    }
};

const getTopUsers = async (req, res, next) => {
    try {
        const [rows] = await pool.query(
            `SELECT id, username, score
             FROM users
             ORDER BY score DESC, created_at ASC
             LIMIT 10`
        );

        res.json({ success: true, topUsers: rows });

    } catch (error) {
        next(error);
    }
};

// Guarda (o reemplaza) una imagen del usuario como BLOB en la tabla user_images
// y devuelve la URL pública desde la que se sirve. Un ?v=<timestamp> al final
// evita que el navegador muestre la imagen vieja en caché tras cambiarla.
const guardarImagen = async (userId, kind, file) => {
    await pool.query(
        `INSERT INTO user_images (user_id, kind, mime, data) VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE mime = VALUES(mime), data = VALUES(data)`,
        [userId, kind, file.mimetype, file.buffer]
    );
    const slug = kind === 'avatar' ? 'avatar' : 'background';
    return `/api/users/${userId}/${slug}?v=${Date.now()}`;
};

const uploadProfileImage = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No se subió ninguna imagen' });
        }

        const userId = req.user.userId;
        const imageUrl = await guardarImagen(userId, 'avatar', req.file);

        await pool.query(
            'UPDATE users SET profile_image = ? WHERE id = ?',
            [imageUrl, userId]
        );

        res.json({ success: true, imageUrl });
    } catch (error) {
        next(error);
    }
};

// Sirve una imagen guardada en la base de datos. Pública (la carga <img>).
const servirImagen = (kind) => async (req, res, next) => {
    try {
        const [rows] = await pool.query(
            'SELECT mime, data FROM user_images WHERE user_id = ? AND kind = ?',
            [req.params.id, kind]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Imagen no encontrada' });
        }
        res.set('Content-Type', rows[0].mime);
        // La URL cambia (?v=timestamp) cada vez que se sube una nueva, así que
        // se puede cachear de forma agresiva sin mostrar la antigua.
        res.set('Cache-Control', 'public, max-age=31536000, immutable');
        res.send(rows[0].data);
    } catch (error) {
        next(error);
    }
};

const getProfileImage = servirImagen('avatar');
const getProfileBackground = servirImagen('background');

const getUserPublicProfile = async (req, res, next) => {
    try {
        const targetUserId = req.params.id;

        const [userRows] = await pool.query(
            `SELECT u.id, u.username, u.score, u.profile_image, u.profile_background, u.created_at,
                    r.name AS role
             FROM users u
             JOIN roles r ON r.id = u.role_id
             WHERE u.id = ?`,
            [targetUserId]
        );

        if (userRows.length === 0) {
            return res.status(404).json({ success: false, message: 'Usuario no encontrado' });
        }

        const profile = userRows[0];

        const [gamesRows] = await pool.query(
            'SELECT * FROM user_games WHERE user_id = ? ORDER BY created_at DESC',
            [targetUserId]
        );

        res.json({
            success: true,
            profile,
            games: gamesRows
        });

    } catch (error) {
        next(error);
    }
};

const uploadProfileBackground = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No se subió ninguna imagen de fondo' });
        }

        const userId = req.user.userId;
        const backgroundUrl = await guardarImagen(userId, 'background', req.file);

        await pool.query(
            'UPDATE users SET profile_background = ? WHERE id = ?',
            [backgroundUrl, userId]
        );

        res.json({ success: true, backgroundUrl });
    } catch (error) {
        next(error);
    }
};

// GET /api/users/dashboard-stats — datos reales para los logros y estadísticas del dashboard
const getDashboardStats = async (req, res, next) => {
    try {
        const userId = req.user.userId;

        // 1. Juegos en biblioteca
        const [[gamesRow]] = await pool.query(
            'SELECT COUNT(*) as total, MIN(created_at) as first_added FROM user_games WHERE user_id = ?',
            [userId]
        );

        // 2. Valoración promedio de la biblioteca
        const [[avgRow]] = await pool.query(
            'SELECT AVG(rating) as avg_rating FROM user_games WHERE user_id = ? AND rating > 0',
            [userId]
        );

        // 3. Primer juego añadido (nombre + fecha)
        const [[firstGame]] = await pool.query(
            'SELECT game_name, created_at FROM user_games WHERE user_id = ? ORDER BY created_at ASC LIMIT 1',
            [userId]
        );

        // 4. Total de comentarios en clips
        const [[commentsRow]] = await pool.query(
            'SELECT COUNT(*) as total FROM clip_comments WHERE user_id = ?',
            [userId]
        );

        // 5. Total de clips subidos
        const [[clipsRow]] = await pool.query(
            'SELECT COUNT(*) as total FROM clips WHERE user_id = ?',
            [userId]
        );

        // 6. Total de likes recibidos en clips propios
        const [[likesRow]] = await pool.query(
            `SELECT COUNT(*) as total FROM clip_likes cl
             INNER JOIN clips c ON cl.clip_id = c.id
             WHERE c.user_id = ?`,
            [userId]
        );

        // 7. Distribución de valoraciones (para gráfica)
        const [ratingsDistrib] = await pool.query(
            `SELECT FLOOR(rating) as stars, COUNT(*) as count
             FROM user_games WHERE user_id = ? AND rating > 0
             GROUP BY FLOOR(rating) ORDER BY stars ASC`,
            [userId]
        );

        // 8. Juegos añadidos por mes (últimos 6 meses)
        const [monthlyAdded] = await pool.query(
            `SELECT DATE_FORMAT(created_at, '%Y-%m') as month, COUNT(*) as count
             FROM user_games WHERE user_id = ?
               AND created_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
             GROUP BY month ORDER BY month ASC`,
            [userId]
        );

        // 9. Top 5 juegos más valorados por el usuario (para mostrar en actividad)
        const [topGames] = await pool.query(
            `SELECT game_name, game_image, rating, created_at
             FROM user_games WHERE user_id = ? AND rating > 0
             ORDER BY rating DESC LIMIT 5`,
            [userId]
        );

        // 10. Score del usuario
        const [[scoreRow]] = await pool.query(
            'SELECT score FROM users WHERE id = ?',
            [userId]
        );

        res.json({
            success: true,
            stats: {
                totalGames: gamesRow.total || 0,
                firstGameAdded: firstGame ? { name: firstGame.game_name, date: firstGame.created_at } : null,
                avgRating: avgRow.avg_rating ? parseFloat(avgRow.avg_rating).toFixed(2) : null,
                totalComments: commentsRow.total || 0,
                totalClips: clipsRow.total || 0,
                totalLikesReceived: likesRow.total || 0,
                score: scoreRow ? scoreRow.score : 0,
                ratingsDistribution: ratingsDistrib,
                monthlyAdded,
                topGames,
            }
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/users/search?q=texto&page=1
 * Busca personas por nombre de usuario. Sin texto, devuelve sugerencias
 * (los usuarios con más puntos). Cada resultado incluye la relación con
 * quien busca: amigo, solicitud enviada, solicitud recibida o ninguna.
 */
const searchPeople = async (req, res, next) => {
    try {
        const me = req.user.id ?? req.user.userId;
        const q = String(req.query.q || '').trim().slice(0, 50);
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const PAGE_SIZE = 24;
        const offset = (page - 1) * PAGE_SIZE;

        // Escapar comodines de LIKE para que "%" o "_" se busquen literalmente
        const like = q.replace(/[\\%_]/g, c => '\\' + c);

        const where = q ? 'AND u.username LIKE ?' : '';
        const params = [me, me, me, me, me, me];
        if (q) params.push(`%${like}%`);

        // Orden: coincidencia exacta, luego los que empiezan igual, luego por puntos
        const order = q
            ? 'ORDER BY (LOWER(u.username) = LOWER(?)) DESC, (u.username LIKE ?) DESC, u.score DESC, u.username ASC'
            : 'ORDER BY u.score DESC, u.created_at ASC';
        if (q) params.push(q, `${like}%`);

        params.push(PAGE_SIZE + 1, offset); // uno extra para saber si hay más

        const [rows] = await pool.query(
            `SELECT u.id, u.username, u.profile_image, u.score, u.created_at,
                    (SELECT COUNT(*) FROM friends f WHERE f.user_id = u.id) AS friends_count,
                    EXISTS(SELECT 1 FROM friends f
                            WHERE (f.user_id = ? AND f.friend_id = u.id)
                               OR (f.user_id = u.id AND f.friend_id = ?)) AS is_friend,
                    (SELECT fr.id FROM friend_requests fr
                      WHERE fr.sender_id = ? AND fr.receiver_id = u.id AND fr.status = 'pending' LIMIT 1) AS sent_request_id,
                    (SELECT fr.id FROM friend_requests fr
                      WHERE fr.sender_id = u.id AND fr.receiver_id = ? AND fr.status = 'pending' LIMIT 1) AS received_request_id
               FROM users u
              WHERE u.id <> ? AND u.id <> ? ${where}
              ${order}
              LIMIT ? OFFSET ?`,
            params
        );

        const hasMore = rows.length > PAGE_SIZE;
        const people = rows.slice(0, PAGE_SIZE).map(r => ({
            id: r.id,
            username: r.username,
            profile_image: r.profile_image,
            score: r.score,
            member_since: r.created_at,
            friends_count: Number(r.friends_count) || 0,
            relation: r.is_friend ? 'friend'
                : r.sent_request_id ? 'sent'
                : r.received_request_id ? 'received'
                : 'none',
            request_id: r.sent_request_id || r.received_request_id || null,
        }));

        res.json({ success: true, query: q, page, hasMore, people });
    } catch (error) {
        next(error);
    }
};

// GET /api/users/streamers — público. Nombres de los streamers, para que el
// frontend ponga la insignia 𝒱 junto a su nombre en cualquier parte.
// Se guarda 60 s en memoria porque lo pide cada página.
let streamersCache = { at: 0, usernames: null };
const getStreamers = async (req, res, next) => {
    try {
        if (!streamersCache.usernames || Date.now() - streamersCache.at > 60 * 1000) {
            const [rows] = await pool.query(
                `SELECT u.username FROM users u JOIN roles r ON r.id = u.role_id
                 WHERE r.name = 'streamer' AND (u.banned_until IS NULL OR u.banned_until <= NOW())`
            );
            streamersCache = { at: Date.now(), usernames: rows.map(r => r.username) };
        }
        res.set('Cache-Control', 'public, max-age=60');
        res.json({ success: true, usernames: streamersCache.usernames });
    } catch (error) {
        next(error);
    }
};

const clearStreamersCache = () => { streamersCache = { at: 0, usernames: null }; };

module.exports = {
    getProfile,
    getStreamers,
    clearStreamersCache,
    getTopUsers,
    uploadProfileImage,
    uploadProfileBackground,
    getProfileImage,
    getProfileBackground,
    getUserPublicProfile,
    getDashboardStats,
    searchPeople,
};
