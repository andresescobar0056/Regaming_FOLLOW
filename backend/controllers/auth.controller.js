const bcrypt   = require('bcrypt');
const jwt      = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/jwt');
const crypto   = require('crypto');
const { pool } = require('../config/db');
const { sendVerificationEmail } = require('../config/mailer');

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

// ─── Regex compartida (debe coincidir con auth.js del frontend) ───────────────
const USERNAME_REGEX = /^[a-zA-Z0-9\-_.]+$/;
// RFC 5322 simplificado — rechaza formatos claramente inválidos
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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

        // ── Validación del nombre de usuario ──────────────────────────────────
        if (username.includes(' ')) {
            return res.status(400).json({
                success: false, field: 'username',
                message: 'El nombre de usuario no puede contener espacios.',
            });
        }
        if (username.length < 3) {
            return res.status(400).json({
                success: false, field: 'username',
                message: 'El nombre de usuario debe tener al menos 3 caracteres.',
            });
        }
        if (username.length > 20) {
            return res.status(400).json({
                success: false, field: 'username',
                message: 'El nombre de usuario no puede superar los 20 caracteres.',
            });
        }
        if (!USERNAME_REGEX.test(username)) {
            return res.status(400).json({
                success: false, field: 'username',
                message: 'Solo se permiten letras, números, guion (-), guion bajo (_) y punto (.).',
            });
        }

        // ── Validación de email ───────────────────────────────────────────────
        const emailNorm = email.trim().toLowerCase();

        if (!EMAIL_REGEX.test(emailNorm)) {
            return res.status(400).json({
                success: false, field: 'email',
                message: 'El formato del correo electrónico no es válido.',
            });
        }

        // ── Validación de contraseña ──────────────────────────────────────────
        if (password.length < 8) {
            return res.status(400).json({
                success: false, field: 'password',
                message: 'La contraseña debe tener al menos 8 caracteres.',
            });
        }
        if (password.length > 64) {
            return res.status(400).json({
                success: false, field: 'password',
                message: 'La contraseña no puede superar los 64 caracteres.',
            });
        }
        if (!/[A-Z]/.test(password)) {
            return res.status(400).json({
                success: false, field: 'password',
                message: 'La contraseña debe incluir al menos una letra mayúscula.',
            });
        }
        if (!/[a-z]/.test(password)) {
            return res.status(400).json({
                success: false, field: 'password',
                message: 'La contraseña debe incluir al menos una letra minúscula.',
            });
        }
        if (!/[0-9]/.test(password)) {
            return res.status(400).json({
                success: false, field: 'password',
                message: 'La contraseña debe incluir al menos un número.',
            });
        }
        if (!/[^A-Za-z0-9]/.test(password)) {
            return res.status(400).json({
                success: false, field: 'password',
                message: 'La contraseña debe incluir al menos un carácter especial (!@#$%…).',
            });
        }
        // ─────────────────────────────────────────────────────────────────────

        // ── Comprobación de duplicados ────────────────────────────────────────
        const [checkRows] = await pool.query(
            'SELECT id, username, email FROM users WHERE username = ? OR email = ?',
            [username, emailNorm],
        );

        if (checkRows.length > 0) {
            const usernameTaken = checkRows.some(
                (row) => row.username.toLowerCase() === username.toLowerCase(),
            );
            if (usernameTaken) {
                return res.status(400).json({
                    success: false, field: 'username',
                    message: 'Ese nombre de usuario ya está en uso. Elige otro.',
                });
            }
            return res.status(400).json({
                success: false, field: 'email',
                message: 'Ese correo electrónico ya está registrado.',
            });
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
            'SELECT * FROM users WHERE username = ? OR email = ?',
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

        // Generar JWT
        const token = jwt.sign(
            { userId: user.id, username: user.username, role: user.role_id },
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
