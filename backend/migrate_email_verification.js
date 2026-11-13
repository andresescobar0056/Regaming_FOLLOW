/**
 * migrate_email_verification.js
 * Añade la columna is_verified a users y crea la tabla email_verifications.
 * Ejecutar una sola vez: node migrate_email_verification.js
 */
require('dotenv').config();
const { pool } = require('./config/db');

async function migrate() {
    try {
        // 1. Añadir columna is_verified a users (si no existe)
        await pool.query(`
            ALTER TABLE users
            ADD COLUMN IF NOT EXISTS is_verified TINYINT(1) NOT NULL DEFAULT 0
        `);
        console.log('✅ Columna is_verified añadida a users (o ya existía).');

        // 2. Crear tabla email_verifications
        await pool.query(`
            CREATE TABLE IF NOT EXISTS email_verifications (
                id         INT          PRIMARY KEY AUTO_INCREMENT,
                user_id    INT          NOT NULL,
                token      VARCHAR(64)  NOT NULL UNIQUE,
                expires_at DATETIME     NOT NULL,
                used       TINYINT(1)   NOT NULL DEFAULT 0,
                created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_EmailVer_User FOREIGN KEY (user_id)
                    REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('✅ Tabla email_verifications creada (o ya existía).');

        console.log('\n🎉 Migración completada.');
        process.exit(0);
    } catch (err) {
        console.error('❌ Error en migración:', err.message);
        process.exit(1);
    }
}

migrate();
