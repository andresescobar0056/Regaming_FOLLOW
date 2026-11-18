// migrate_roles.js — Roles de moderador y streamer, suspensiones y registro de moderación.
// Se puede ejecutar varias veces sin problema.
const { pool } = require('./config/db');

(async () => {
    try {
        console.log('Iniciando migración de Roles...');

        await pool.query(`
            INSERT IGNORE INTO roles (name) VALUES ('user'), ('superadmin'), ('moderator'), ('streamer')
        `);

        // Suspensiones / baneos (banned_until en el futuro = suspendido)
        await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_until DATETIME NULL`);
        await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason VARCHAR(255) NULL`);

        // Qué hizo cada moderador / admin y cuándo
        await pool.query(`
            CREATE TABLE IF NOT EXISTS moderation_log (
                id INT AUTO_INCREMENT PRIMARY KEY,
                actor_id INT NULL,
                action VARCHAR(50) NOT NULL,
                target_type VARCHAR(30) NOT NULL,
                target_id INT NULL,
                detail VARCHAR(500) NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX IX_ModLog_Created (created_at),
                CONSTRAINT FK_ModLog_Actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        console.log('✅ Migración de roles finalizada correctamente.');
        process.exit(0);
    } catch (err) {
        console.error('❌ Error en la migración de roles', err);
        process.exit(1);
    }
})();
