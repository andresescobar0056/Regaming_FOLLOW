// config/roles.js — Roles de Regaming y qué puede hacer cada uno.
//
//   user        Usuario normal.
//   streamer    Usuario normal + podrá transmitir en vivo (cuando exista el streaming).
//   moderator   Modera contenido público (clips, comentarios de clips, fotos de perfil)
//               y suspende usuarios hasta MOD_MAX_BAN_DAYS días.
//   superadmin  Dueño: todo lo anterior, baneos permanentes y cambiar roles.
//               Solo se asigna con `node set-role.js <usuario> superadmin`.

const ROLES = Object.freeze({
    USER: 'user',
    STREAMER: 'streamer',
    MODERATOR: 'moderator',
    SUPERADMIN: 'superadmin',
});

const ROLE_LABELS = Object.freeze({
    user: 'Usuario',
    streamer: 'Streamer',
    moderator: 'Moderador',
    superadmin: 'Superadmin',
});

// Pueden entrar al panel de administración
const STAFF_ROLES = [ROLES.MODERATOR, ROLES.SUPERADMIN];

// Roles que el superadmin puede asignar desde el panel
const ASSIGNABLE_ROLES = [ROLES.USER, ROLES.STREAMER, ROLES.MODERATOR];

// Suspensión máxima que puede poner un moderador
const MOD_MAX_BAN_DAYS = 30;

// Fecha usada para los baneos permanentes
const PERMANENT_BAN = '9999-12-31 23:59:59';

module.exports = { ROLES, ROLE_LABELS, STAFF_ROLES, ASSIGNABLE_ROLES, MOD_MAX_BAN_DAYS, PERMANENT_BAN };
