// set-role.js — Cambia el rol de un usuario desde la terminal.
// Es la única forma de nombrar un superadmin (el panel no lo permite).
//
//   node set-role.js <usuario o correo> <user|streamer|moderator|superadmin>
//
const { pool } = require('./config/db');
const { ROLES } = require('./config/roles');

(async () => {
    const [who, role] = process.argv.slice(2);
    const valid = Object.values(ROLES);

    if (!who || !valid.includes(role)) {
        console.log('Uso: node set-role.js <usuario o correo> <' + valid.join('|') + '>');
        process.exit(1);
    }

    try {
        const [[roleRow]] = await pool.query('SELECT id FROM roles WHERE name = ?', [role]);
        if (!roleRow) {
            console.error(`❌ El rol "${role}" no existe. Ejecuta primero: node migrate_roles.js`);
            process.exit(1);
        }

        const [[user]] = await pool.query(
            'SELECT id, username FROM users WHERE username = ? OR email = ?', [who, who]);
        if (!user) {
            console.error(`❌ No existe el usuario "${who}".`);
            process.exit(1);
        }

        await pool.query('UPDATE users SET role_id = ? WHERE id = ?', [roleRow.id, user.id]);
        await pool.query(
            `INSERT INTO moderation_log (actor_id, action, target_type, target_id, detail)
             VALUES (NULL, 'set_role', 'user', ?, ?)`,
            [user.id, `Rol cambiado a ${role} desde la terminal`]
        ).catch(() => {});

        console.log(`✅ ${user.username} ahora es ${role}. Debe recargar la página para ver los cambios.`);
        process.exit(0);
    } catch (err) {
        console.error('❌ Error:', err.message);
        process.exit(1);
    }
})();
