// migrate_notifications.js — Crea la tabla notifications en MySQL
const { pool } = require('./config/db');

(async () => {
    try {
        console.log('Iniciando migración de Notificaciones...');

        await pool.query(`
            CREATE TABLE IF NOT EXISTS notifications (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                sender_id INT NOT NULL,
                type VARCHAR(50) NOT NULL,
                reference_id VARCHAR(50) NULL,
                is_read TINYINT(1) DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_Notifications_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT FK_Notifications_Sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);

        console.log('✅ Migración de notificaciones finalizada correctamente.');
        process.exit(0);
    } catch (err) {
        console.error('❌ Error creando tabla notifications', err);
        process.exit(1);
    }
})();
