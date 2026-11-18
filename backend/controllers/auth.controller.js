const bcrypt   = require('bcrypt');
const jwt      = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/jwt');
const crypto   = require('crypto');
const { pool } = require('../config/db');
const { sendVerificationEmail } = require('../config/mailer');
const { activeBan } = require('../middlewares/auth');
const { validateAccountFields, findDuplicate, normalizeEmail } = require('../services/accountRules');

// ─── Utilidades ───────────────────────────────────────────────────────────────

/** Genera un token hex de 64 caracteres (32 bytes) */
function generateToken() {
    return crypto.randomBytes(32).toString('hex');
}

/** Devuelve una fecha 24 horas en el futuro como string MySQL */
function expiresIn24h() {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 19).replace('T', ' ');
}


// ─────────────────────────────────────────────────────────────────────────────
// REGISTER
// ─────────────────────────────────────────────────────────────────────────────
const register = async (req, res, next) => {
    try {
        const { username, email, password, confirmPassword } = req.body;

        if (!username || !email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Todos los campos son obligatorios',
            });
        }

        // ── Validación de confirmación de contraseña ──────────────────────────
        if (confirmPassword !== undefined && password !== confirmPassword) {
            return res.status(400).json({
                success: false, field: 'confirmPassword',
                message: 'Las contraseñas no coinciden.',
            });
        }

        // ── Validación (mismas reglas que la creación desde el panel) ─────────
        const invalid = validateAccountFields({ username, email, password });
        if (invalid) {
            return res.status(400).json({ success: false, ...invalid });
        }
        const emailNorm = normalizeEmail(email);

        // ── Comprobación de duplicados ────────────────────────────────────────
        const duplicate = await findDuplicate(username, emailNorm);
        if (duplicate) {
            return res.status(400).json({ success: false, ...duplicate });
        }

        // ── Crear usuario (sin verificar) ─────────────────────────────────────
        const salt        = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        const [insertResult] = await pool.query(
            'INSERT INTO users (username, email, password_hash, is_verified) VALUES (?, ?, ?, 0)',
            [username, emailNorm, passwordHash],
        );
        const newUserId = insertResult.insertId;

        // Preferencias por defecto
        await pool.query('INSERT INTO user_preferences (user_id) VALUES (?)', [newUserId]);

        // ── Generar y guardar token de verificación ───────────────────────────
        const verifToken  = generateToken();
        const verifExpiry = expiresIn24h();

        await pool.query(
            'INSERT INTO email_verifications (user_id, token, expires_at) VALUES (?, ?, ?)',
            [newUserId, verifToken, verifExpiry],
        );

        // ── Enviar correo ─────────────────────────────────────────────────────
        try {
            await sendVerificationEmail(emailNorm, username, verifToken);
        } catch (mailErr) {
            // El error de envío no debe romper el registro; se loguea y continúa
            console.error('⚠️  Error al enviar correo de verificación:', mailErr.message);
        }

        return res.status(201).json({
            success:         true,
            requiresVerification: true,
            message:         `Cuenta creada. Revisa tu correo (${emailNorm}) para verificar tu cuenta antes de iniciar sesión.`,
        });

    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// LOGIN
// ─────────────────────────────────────────────────────────────────────────────
const login = async (req, res, next) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).json({
                success: false,
                message: 'Usuario y contraseña obligatorios',
            });
        }

        // Buscar por username o email
        const [rows] = await pool.query(
            `SELECT u.*, r.name AS role_name
             FROM users u JOIN roles r ON r.id = u.role_id
             WHERE u.username = ? OR u.email = ?`,
            [username, username],
        );

        if (rows.length === 0) {
            return res.status(400).json({ success: false, message: 'Credenciales incorrectas' });
        }

        const user = rows[0];

        // Verificar contraseña antes de revelar el estado de verificación
        const validPassword = await bcrypt.compare(password, user.password_hash);
        if (!validPassword) {
            return res.status(400).json({ success: false, message: 'Credenciales incorrectas' });
        }

        // ── Bloquear si el email no está verificado ───────────────────────────
        if (!user.is_verified) {
            return res.status(403).json({
                success: false,
                requiresVerification: true,
                email: user.email,          // el frontend lo usa para el reenvío
                message: 'Debes verificar tu correo electrónico antes de iniciar sesión.',
            });
        }

        // ── Bloquear si la cuenta está suspendida ────────────────────────────
        const ban = activeBan(user);
        if (ban) {
            const until = ban.permanent ? null : new Date(ban.bannedUntil)
                .toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short', hourCycle: 'h23' });
            return res.status(403).json({
                success: false,
                ...ban,
                message: (ban.permanent
                    ? 'Tu cuenta ha sido suspendida permanentemente.'
                    : `Tu cuenta está suspendida hasta el ${until}.`)
                    + (ban.reason ? ` Motivo: ${ban.reason}` : ''),
            });
        }

        // Generar JWT (el rol real se vuelve a leer de la BD en cada petición)
        const token = jwt.sign(
            { userId: user.id, username: user.username, role: user.role_name },
            JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' },
        );

        return res.json({
            success: true,
            message: 'Login exitoso',
            token,
            user: {
                id:            user.id,
                username:      user.username,
                profile_image: user.profile_image,
                role:          user.role_name,
            },
        });

    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// VERIFY EMAIL  GET /api/auth/verify-email?token=<token>
// ─────────────────────────────────────────────────────────────────────────────
const verifyEmail = async (req, res, next) => {
    try {
        const { token } = req.query;

        if (!token) {
            return res.status(400).json({ success: false, message: 'Token no proporcionado.' });
        }

        // Buscar token válido y no usado
        const [rows] = await pool.query(
            `SELECT ev.id, ev.user_id, ev.expires_at, ev.used
             FROM email_verifications ev
             WHERE ev.token = ?
             LIMIT 1`,
            [token],
        );

        if (rows.length === 0) {
            return res.status(400).json({
                success: false,
                code: 'INVALID_TOKEN',
                message: 'El enlace de verificación no es válido.',
            });
        }

        const record = rows[0];

        if (record.used) {
            return res.status(400).json({
                success: false,
                code: 'ALREADY_USED',
                message: 'Este enlace ya fue utilizado.',
            });
        }

        if (new Date(record.expires_at) < new Date()) {
            return res.status(400).json({
                success: false,
                code: 'EXPIRED',
                message: 'El enlace de verificación ha expirado. Solicita uno nuevo.',
            });
        }

        // Marcar usuario como verificado y token como usado
        await pool.query('UPDATE users SET is_verified = 1 WHERE id = ?', [record.user_id]);
        await pool.query('UPDATE email_verifications SET used = 1 WHERE id = ?',  [record.id]);

        return res.json({
            success: true,
            message: '¡Correo verificado correctamente! Ya puedes iniciar sesión.',
        });

    } catch (error) {
        next(error);
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// RESEND VERIFICATION  POST /api/auth/resend-verification
// ─────────────────────────────────────────────────────────────────────────────
const resendVerification = async (req, res, next) => {
    try {
        const { email } = req.body;

        if (!email) {
            return res.status(400).json({ success: false, message: 'El correo es obligatorio.' });
        }

        const emailNorm = email.trim().toLowerCase();

        // Buscar usuario no verificado con ese email
        const [users] = await pool.query(
            'SELECT id, username, is_verified FROM users WHERE email = ? LIMIT 1',
            [emailNorm],
        );

        // Respuesta genérica para no revelar si el email existe en la BD
        const genericOk = {
            success: true,
            message: 'Si el correo está registrado y pendiente de verificación, recibirás un nuevo enlace en breve.',
        };

        if (users.length === 0 || users[0].is_verified) {
            return res.json(genericOk);
        }

        const user = users[0];

        // Invalidar tokens previos no usados
        await pool.query(
            'UPDATE email_verifications SET used = 1 WHERE user_id = ? AND used = 0',
            [user.id],
        );

        // Crear nuevo token
        const newToken  = generateToken();
        const newExpiry = expiresIn24h();

        await pool.query(
            'INSERT INTO email_verifications (user_id, token, expires_at) VALUES (?, ?, ?)',
            [user.id, newToken, newExpiry],
        );

        try {
            await sendVerificationEmail(emailNorm, user.username, newToken);
        } catch (mailErr) {
            console.error('⚠️  Error al reenviar correo:', mailErr.message);
        }

        return res.json(genericOk);

    } catch (error) {
        next(error);
    }
};

module.exports = { register, login, verifyEmail, resendVerification };
