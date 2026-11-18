// services/accountRules.js — Reglas para crear cuentas, compartidas entre el
// registro normal (auth.controller) y la creación desde el panel (admin.controller).
const { pool } = require('../config/db');

// Debe coincidir con auth.js del frontend
const USERNAME_REGEX = /^[a-zA-Z0-9\-_.]+$/;
// RFC 5322 simplificado — rechaza formatos claramente inválidos
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

/**
 * Valida usuario, correo y contraseña.
 * Devuelve { field, message } con el primer error, o null si todo está bien.
 */
function validateAccountFields({ username, email, password }) {
    username = String(username || '');
    password = String(password || '');

    // ── Nombre de usuario ──
    if (username.includes(' ')) return { field: 'username', message: 'El nombre de usuario no puede contener espacios.' };
    if (username.length < 3) return { field: 'username', message: 'El nombre de usuario debe tener al menos 3 caracteres.' };
    if (username.length > 20) return { field: 'username', message: 'El nombre de usuario no puede superar los 20 caracteres.' };
    if (!USERNAME_REGEX.test(username)) {
        return { field: 'username', message: 'Solo se permiten letras, números, guion (-), guion bajo (_) y punto (.).' };
    }

    // ── Correo ──
    if (!EMAIL_REGEX.test(normalizeEmail(email))) {
        return { field: 'email', message: 'El formato del correo electrónico no es válido.' };
    }

    // ── Contraseña ──
    if (password.length < 8) return { field: 'password', message: 'La contraseña debe tener al menos 8 caracteres.' };
    if (password.length > 64) return { field: 'password', message: 'La contraseña no puede superar los 64 caracteres.' };
    if (!/[A-Z]/.test(password)) return { field: 'password', message: 'La contraseña debe incluir al menos una letra mayúscula.' };
    if (!/[a-z]/.test(password)) return { field: 'password', message: 'La contraseña debe incluir al menos una letra minúscula.' };
    if (!/[0-9]/.test(password)) return { field: 'password', message: 'La contraseña debe incluir al menos un número.' };
    if (!/[^A-Za-z0-9]/.test(password)) {
        return { field: 'password', message: 'La contraseña debe incluir al menos un carácter especial (!@#$%…).' };
    }
    return null;
}

/** Devuelve { field, message } si el usuario o el correo ya existen; si no, null. */
async function findDuplicate(username, email) {
    const emailNorm = normalizeEmail(email);
    const [rows] = await pool.query(
        'SELECT id, username, email FROM users WHERE username = ? OR email = ?',
        [username, emailNorm],
    );
    if (rows.length === 0) return null;
    if (rows.some(r => r.username.toLowerCase() === String(username).toLowerCase())) {
        return { field: 'username', message: 'Ese nombre de usuario ya está en uso. Elige otro.' };
    }
    return { field: 'email', message: 'Ese correo electrónico ya está registrado.' };
}

module.exports = { USERNAME_REGEX, EMAIL_REGEX, normalizeEmail, validateAccountFields, findDuplicate };
