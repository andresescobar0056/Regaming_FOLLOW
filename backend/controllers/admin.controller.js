// controllers/admin.controller.js — Panel de administración (moderadores y superadmin).
//
// Reglas:
//  - Nadie puede actuar sobre sí mismo ni sobre un superadmin.
//  - Un moderador no puede suspender a otro moderador.
//  - Un moderador suspende hasta MOD_MAX_BAN_DAYS días; el baneo permanente es solo del superadmin.
//  - Crear y borrar cuentas es solo del superadmin.
//  - Cambiar roles es solo del superadmin, y "superadmin" no se asigna desde aquí
//    (solo con `node set-role.js`).
//  - Los mensajes privados (chat) NO se exponen en el panel.
//  - Todo queda registrado en moderation_log.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcrypt');
const { pool } = require('../config/db');
const {
    ROLES, ASSIGNABLE_ROLES, MOD_MAX_BAN_DAYS, PERMANENT_BAN,
} = require('../config/roles');
const { validateAccountFields, findDuplicate, normalizeEmail } = require('../services/accountRules');
const { sendVerificationEmail } = require('../config/mailer');
const { clearStreamersCache } = require('./users.controller');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const PAGE_SIZE = 25;

const isSuper = (req) => req.user.role === ROLES.SUPERADMIN;

function pageParam(req) {
    const page = parseInt(req.query.page, 10);
    return Number.isInteger(page) && page > 0 ? page : 1;
}

async function log(req, action, targetType, targetId, detail) {
    if (targetType === 'user') clearStreamersCache();
    try {
        await pool.query(
            `INSERT INTO moderation_log (actor_id, action, target_type, target_id, detail)
             VALUES (?, ?, ?, ?, ?)`,
            [req.user.id, action, targetType, targetId, detail ? String(detail).slice(0, 500) : null]
        );
    } catch (e) {
        console.error('No se pudo registrar la acción de moderación:', e.message);
    }
}

/** Borra un archivo de /uploads a partir de su URL pública, sin salirse de la carpeta. */
function deleteUpload(url) {
    if (!url || !url.startsWith('/uploads/')) return;
    const file = path.resolve(UPLOADS_DIR, '.' + url.slice('/uploads'.length));
    if (!file.startsWith(UPLOADS_DIR + path.sep)) return;
    fs.unlink(file, () => {}); // si ya no existe, no importa
}

/**
 * Carga el usuario objetivo y comprueba que quien actúa tenga autoridad sobre él.
 * Devuelve el usuario o responde con el error y devuelve null.
 */
async function loadTarget(req, res) {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) {
        res.status(400).json({ success: false, message: 'Usuario no válido' });
        return null;
    }
    const [[target]] = await pool.query(
        `SELECT u.id, u.username, u.profile_image, u.profile_background, r.name AS role
         FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?`,
        [id]
    );
    if (!target) {
        res.status(404).json({ success: false, message: 'Usuario no encontrado' });
        return null;
    }
    if (target.id === req.user.id) {
        res.status(403).json({ success: false, message: 'No puedes hacer esto sobre tu propia cuenta' });
        return null;
    }
    if (target.role === ROLES.SUPERADMIN) {
        res.status(403).json({ success: false, message: 'No se puede actuar sobre un superadmin' });
        return null;
    }
    if (!isSuper(req) && target.role === ROLES.MODERATOR) {
        res.status(403).json({ success: false, message: 'Solo el superadmin puede actuar sobre un moderador' });
        return null;
    }
    return target;
}

// ── Resumen ──────────────────────────────────────────────────────────────────
// GET /api/admin/stats
const getStats = async (req, res, next) => {
    try {
        const [[stats]] = await pool.query(`
            SELECT
                (SELECT COUNT(*) FROM users) AS users,
                (SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL 7 DAY) AS new_users_week,
                (SELECT COUNT(*) FROM users WHERE banned_until > NOW()) AS banned,
                (SELECT COUNT(*) FROM clips) AS clips,
                (SELECT COUNT(*) FROM clip_comments) AS clip_comments
        `);
        const [byRole] = await pool.query(`
            SELECT r.name AS role, COUNT(u.id) AS total
            FROM roles r LEFT JOIN users u ON u.role_id = r.id
            GROUP BY r.id, r.name`);
        res.json({
            success: true,
            me: { id: req.user.id, role: req.user.role },
            limits: { modMaxBanDays: MOD_MAX_BAN_DAYS, assignableRoles: ASSIGNABLE_ROLES },
            stats: { ...stats, byRole: Object.fromEntries(byRole.map(r => [r.role, r.total])) },
        });
    } catch (error) { next(error); }
};

// ── Usuarios ─────────────────────────────────────────────────────────────────
// GET /api/admin/users?q=&filter=all|banned|staff|streamer&page=
const listUsers = async (req, res, next) => {
    try {
        const page = pageParam(req);
        const q = String(req.query.q || '').trim().slice(0, 100);
        const where = [];
        const params = [];

        if (q) {
            // El correo solo lo puede buscar/ver el superadmin
            if (isSuper(req)) {
                where.push('(u.username LIKE ? OR u.email LIKE ?)');
                params.push(`%${q}%`, `%${q}%`);
            } else {
                where.push('u.username LIKE ?');
                params.push(`%${q}%`);
            }
        }
        switch (req.query.filter) {
            case 'banned': where.push('u.banned_until > NOW()'); break;
            case 'staff': where.push("r.name IN ('moderator','superadmin')"); break;
            case 'streamer': where.push("r.name = 'streamer'"); break;
        }
        const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

        const [rows] = await pool.query(
            `SELECT u.id, u.username, ${isSuper(req) ? 'u.email,' : ''} u.profile_image, u.profile_background,
                    u.created_at, u.is_verified, u.banned_until, u.ban_reason, r.name AS role,
                    (SELECT COUNT(*) FROM clips c WHERE c.user_id = u.id) AS clips_count
             FROM users u JOIN roles r ON r.id = u.role_id
             ${whereSql}
             ORDER BY u.created_at DESC
             LIMIT ? OFFSET ?`,
            [...params, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]
        );

        const now = new Date();
        const users = rows.slice(0, PAGE_SIZE).map(u => ({
            ...u,
            banned: !!(u.banned_until && new Date(u.banned_until) > now),
            ban_permanent: !!(u.banned_until && new Date(u.banned_until).getFullYear() >= 9999),
        }));
        res.json({ success: true, users, page, hasMore: rows.length > PAGE_SIZE });
    } catch (error) { next(error); }
};

// PATCH /api/admin/users/:id/role  { role }   — solo superadmin
const setUserRole = async (req, res, next) => {
    try {
        const role = String(req.body.role || '');
        if (!ASSIGNABLE_ROLES.includes(role)) {
            return res.status(400).json({ success: false, message: 'Rol no válido' });
        }
        const target = await loadTarget(req, res);
        if (!target) return;
        if (target.role === role) {
            return res.json({ success: true, message: 'El usuario ya tiene ese rol' });
        }

        await pool.query(
            'UPDATE users SET role_id = (SELECT id FROM roles WHERE name = ?) WHERE id = ?',
            [role, target.id]
        );
        await log(req, 'set_role', 'user', target.id, `${target.username}: ${target.role} → ${role}`);
        res.json({ success: true, message: `${target.username} ahora es ${role}` });
    } catch (error) { next(error); }
};

// POST /api/admin/users/:id/ban  { days, reason }   (days = 0 → permanente, solo superadmin)
const banUser = async (req, res, next) => {
    try {
        const days = parseInt(req.body.days, 10);
        const reason = String(req.body.reason || '').trim().slice(0, 255);

        if (!Number.isInteger(days) || days < 0 || days > 3650) {
            return res.status(400).json({ success: false, message: 'Duración no válida' });
        }
        if (!reason) {
            return res.status(400).json({ success: false, message: 'Escribe el motivo de la suspensión' });
        }
        if (!isSuper(req) && (days === 0 || days > MOD_MAX_BAN_DAYS)) {
            return res.status(403).json({
                success: false,
                message: `Los moderadores pueden suspender hasta ${MOD_MAX_BAN_DAYS} días. El baneo permanente es solo del superadmin.`,
            });
        }

        const target = await loadTarget(req, res);
        if (!target) return;

        if (days === 0) {
            await pool.query('UPDATE users SET banned_until = ?, ban_reason = ? WHERE id = ?',
                [PERMANENT_BAN, reason, target.id]);
        } else {
            await pool.query(
                'UPDATE users SET banned_until = NOW() + INTERVAL ? DAY, ban_reason = ? WHERE id = ?',
                [days, reason, target.id]);
        }
        const what = days === 0 ? 'permanentemente' : `${days} día(s)`;
        await log(req, 'ban', 'user', target.id, `${target.username} suspendido ${what}. Motivo: ${reason}`);
        res.json({ success: true, message: `${target.username} suspendido ${what}` });
    } catch (error) { next(error); }
};

// DELETE /api/admin/users/:id/ban
const unbanUser = async (req, res, next) => {
    try {
        const target = await loadTarget(req, res);
        if (!target) return;

        const [[row]] = await pool.query('SELECT banned_until FROM users WHERE id = ?', [target.id]);
        const permanent = row.banned_until && new Date(row.banned_until).getFullYear() >= 9999;
        if (permanent && !isSuper(req)) {
            return res.status(403).json({ success: false, message: 'Solo el superadmin puede levantar un baneo permanente' });
        }

        await pool.query('UPDATE users SET banned_until = NULL, ban_reason = NULL WHERE id = ?', [target.id]);
        await log(req, 'unban', 'user', target.id, `${target.username} reactivado`);
        res.json({ success: true, message: `${target.username} ya no está suspendido` });
    } catch (error) { next(error); }
};

// DELETE /api/admin/users/:id/image?type=avatar|background
const resetUserImage = async (req, res, next) => {
    try {
        const type = req.query.type === 'background' ? 'background' : 'avatar';
        const column = type === 'background' ? 'profile_background' : 'profile_image';
        const target = await loadTarget(req, res);
        if (!target) return;

        await pool.query(`UPDATE users SET ${column} = NULL WHERE id = ?`, [target.id]);
        deleteUpload(target[column]);
        await log(req, 'reset_image', 'user', target.id,
            `${type === 'background' ? 'Fondo' : 'Foto'} de perfil de ${target.username} eliminada`);
        res.json({ success: true, message: type === 'background' ? 'Fondo eliminado' : 'Foto de perfil eliminada' });
    } catch (error) { next(error); }
};

// POST /api/admin/users  { username, email, password, role, sendVerification }   — solo superadmin
// Con sendVerification = false la cuenta queda verificada y lista para usar.
const createUser = async (req, res, next) => {
    try {
        const { username, email, password } = req.body || {};
        const role = String((req.body && req.body.role) || ROLES.USER);
        const sendVerification = !!(req.body && req.body.sendVerification);

        if (!username || !email || !password) {
            return res.status(400).json({ success: false, message: 'Usuario, correo y contraseña son obligatorios' });
        }
        if (!ASSIGNABLE_ROLES.includes(role)) {
            return res.status(400).json({ success: false, field: 'role', message: 'Rol no válido' });
        }
        const invalid = validateAccountFields({ username, email, password });
        if (invalid) return res.status(400).json({ success: false, ...invalid });

        const emailNorm = normalizeEmail(email);
        const duplicate = await findDuplicate(username, emailNorm);
        if (duplicate) return res.status(400).json({ success: false, ...duplicate });

        const passwordHash = await bcrypt.hash(password, 10);
        const [result] = await pool.query(
            `INSERT INTO users (username, email, password_hash, role_id, is_verified)
             VALUES (?, ?, ?, (SELECT id FROM roles WHERE name = ?), ?)`,
            [username, emailNorm, passwordHash, role, sendVerification ? 0 : 1]
        );
        const newId = result.insertId;
        await pool.query('INSERT INTO user_preferences (user_id) VALUES (?)', [newId]);

        let mailNote = '';
        if (sendVerification) {
            const token = crypto.randomBytes(32).toString('hex');
            const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
            await pool.query('INSERT INTO email_verifications (user_id, token, expires_at) VALUES (?, ?, ?)',
                [newId, token, expires]);
            try {
                await sendVerificationEmail(emailNorm, username, token);
                mailNote = ` Se envió el correo de verificación a ${emailNorm}.`;
            } catch (mailErr) {
                console.error('⚠️  Error al enviar correo de verificación:', mailErr.message);
                mailNote = ' No se pudo enviar el correo de verificación; el usuario puede pedir que se reenvíe al iniciar sesión.';
            }
        }

        await log(req, 'create_user', 'user', newId,
            `${username} (${role})${sendVerification ? ', pendiente de verificar correo' : ', verificada'}`);
        res.status(201).json({
            success: true,
            id: newId,
            message: `Cuenta ${username} creada como ${role}.${mailNote}`,
        });
    } catch (error) { next(error); }
};

// DELETE /api/admin/users/:id  { confirm: "<nombre de usuario>" }   — solo superadmin
// Borra la cuenta y todo lo suyo (clips, comentarios, amigos, mensajes, etc.).
// Los chats grupales que creó pasan a otro participante para no borrar
// las conversaciones de los demás.
const deleteUser = async (req, res, next) => {
    try {
        const target = await loadTarget(req, res);
        if (!target) return;
        if (String((req.body && req.body.confirm) || '') !== target.username) {
            return res.status(400).json({
                success: false,
                message: 'Para confirmar, escribe exactamente el nombre de usuario de la cuenta',
            });
        }

        const [clips] = await pool.query('SELECT video_url, thumbnail_url FROM clips WHERE user_id = ?', [target.id]);

        const conn = await pool.getConnection();
        let transferred = 0;
        try {
            await conn.beginTransaction();

            // Pasar los chats que creó a otro participante (el que entró primero)
            const [owned] = await conn.query('SELECT id FROM debates WHERE user_id = ?', [target.id]);
            for (const d of owned) {
                const [[heir]] = await conn.query(
                    `SELECT user_id FROM group_participants
                     WHERE debate_id = ? AND user_id <> ?
                     ORDER BY joined_at ASC, id ASC LIMIT 1`,
                    [d.id, target.id]
                );
                if (heir) {
                    await conn.query('UPDATE debates SET user_id = ? WHERE id = ?', [heir.user_id, d.id]);
                    transferred++;
                }
            }

            // El resto se borra en cascada por las claves foráneas
            await conn.query('DELETE FROM users WHERE id = ?', [target.id]);
            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }

        // Archivos subidos por el usuario
        deleteUpload(target.profile_image);
        deleteUpload(target.profile_background);
        for (const c of clips) { deleteUpload(c.video_url); deleteUpload(c.thumbnail_url); }

        const reason = String((req.body && req.body.reason) || '').trim();
        await log(req, 'delete_user', 'user', target.id,
            `${target.username} (${target.role}) eliminado con ${clips.length} clip(s)` +
            (transferred ? `; ${transferred} chat(s) pasaron a otro participante` : '') +
            (reason ? `. Motivo: ${reason}` : ''));
        res.json({ success: true, message: `La cuenta ${target.username} fue eliminada` });
    } catch (error) { next(error); }
};

// ── Clips ────────────────────────────────────────────────────────────────────
// GET /api/admin/clips?q=&page=
const listClips = async (req, res, next) => {
    try {
        const page = pageParam(req);
        const q = String(req.query.q || '').trim().slice(0, 100);
        const params = [];
        let where = '';
        if (q) {
            where = 'WHERE c.title LIKE ? OR c.game_name LIKE ? OR u.username LIKE ?';
            params.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        const [rows] = await pool.query(
            `SELECT c.id, c.title, c.game_name, c.video_url, c.views, c.created_at,
                    u.id AS user_id, u.username,
                    (SELECT COUNT(*) FROM clip_comments cc WHERE cc.clip_id = c.id) AS comments_count
             FROM clips c JOIN users u ON u.id = c.user_id
             ${where}
             ORDER BY c.created_at DESC
             LIMIT ? OFFSET ?`,
            [...params, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]
        );
        res.json({ success: true, clips: rows.slice(0, PAGE_SIZE), page, hasMore: rows.length > PAGE_SIZE });
    } catch (error) { next(error); }
};

// DELETE /api/admin/clips/:id  { reason }
const deleteClip = async (req, res, next) => {
    try {
        const id = parseInt(req.params.id, 10);
        const [[clip]] = await pool.query(
            `SELECT c.id, c.title, c.video_url, c.thumbnail_url, u.username, r.name AS owner_role
             FROM clips c JOIN users u ON u.id = c.user_id JOIN roles r ON r.id = u.role_id
             WHERE c.id = ?`, [id]);
        if (!clip) return res.status(404).json({ success: false, message: 'Clip no encontrado' });
        if (clip.owner_role === ROLES.SUPERADMIN && !isSuper(req)) {
            return res.status(403).json({ success: false, message: 'No puedes borrar contenido del superadmin' });
        }

        await pool.query('DELETE FROM clips WHERE id = ?', [id]); // likes y comentarios se borran en cascada
        deleteUpload(clip.video_url);
        deleteUpload(clip.thumbnail_url);
        const reason = String((req.body && req.body.reason) || '').trim();
        await log(req, 'delete_clip', 'clip', id,
            `"${clip.title}" de ${clip.username}${reason ? '. Motivo: ' + reason : ''}`);
        res.json({ success: true, message: 'Clip eliminado' });
    } catch (error) { next(error); }
};

// ── Comentarios de clips ─────────────────────────────────────────────────────
// GET /api/admin/clip-comments?q=&page=
const listClipComments = async (req, res, next) => {
    try {
        const page = pageParam(req);
        const q = String(req.query.q || '').trim().slice(0, 100);
        const params = [];
        let where = '';
        if (q) {
            where = 'WHERE cc.content LIKE ? OR u.username LIKE ?';
            params.push(`%${q}%`, `%${q}%`);
        }
        const [rows] = await pool.query(
            `SELECT cc.id, cc.content, cc.created_at, cc.clip_id, c.title AS clip_title,
                    u.id AS user_id, u.username
             FROM clip_comments cc
             JOIN users u ON u.id = cc.user_id
             JOIN clips c ON c.id = cc.clip_id
             ${where}
             ORDER BY cc.created_at DESC
             LIMIT ? OFFSET ?`,
            [...params, PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]
        );
        res.json({ success: true, comments: rows.slice(0, PAGE_SIZE), page, hasMore: rows.length > PAGE_SIZE });
    } catch (error) { next(error); }
};

// DELETE /api/admin/clip-comments/:id
const deleteClipComment = async (req, res, next) => {
    try {
        const id = parseInt(req.params.id, 10);
        const [[comment]] = await pool.query(
            `SELECT cc.id, cc.content, u.username, r.name AS owner_role
             FROM clip_comments cc JOIN users u ON u.id = cc.user_id JOIN roles r ON r.id = u.role_id
             WHERE cc.id = ?`, [id]);
        if (!comment) return res.status(404).json({ success: false, message: 'Comentario no encontrado' });
        if (comment.owner_role === ROLES.SUPERADMIN && !isSuper(req)) {
            return res.status(403).json({ success: false, message: 'No puedes borrar contenido del superadmin' });
        }

        await pool.query('DELETE FROM clip_comments WHERE id = ?', [id]);
        await log(req, 'delete_comment', 'clip_comment', id,
            `De ${comment.username}: "${comment.content.slice(0, 200)}"`);
        res.json({ success: true, message: 'Comentario eliminado' });
    } catch (error) { next(error); }
};

// ── Registro de moderación ───────────────────────────────────────────────────
// GET /api/admin/log?page=
const getLog = async (req, res, next) => {
    try {
        const page = pageParam(req);
        const [rows] = await pool.query(
            `SELECT l.id, l.action, l.target_type, l.target_id, l.detail, l.created_at,
                    a.username AS actor
             FROM moderation_log l LEFT JOIN users a ON a.id = l.actor_id
             ORDER BY l.created_at DESC, l.id DESC
             LIMIT ? OFFSET ?`,
            [PAGE_SIZE + 1, (page - 1) * PAGE_SIZE]
        );
        res.json({ success: true, entries: rows.slice(0, PAGE_SIZE), page, hasMore: rows.length > PAGE_SIZE });
    } catch (error) { next(error); }
};

module.exports = {
    getStats,
    listUsers, createUser, deleteUser, setUserRole, banUser, unbanUser, resetUserImage,
    listClips, deleteClip,
    listClipComments, deleteClipComment,
    getLog,
};
