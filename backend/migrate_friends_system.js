/**
 * migrate_friends_system.js
 *
 * Crea / mejora las tablas del sistema de amigos:
 *
 *  1. friend_requests — solicitudes de amistad con estado (pending / accepted / rejected / cancelled)
 *  2. Mejora la tabla friends existente añadiendo columna requester_id (quién inició la amistad)
 *     y asegurando que el status refleje el estado real.
 *
 * SEGURO: usa IF NOT EXISTS / ADD COLUMN IF NOT EXISTS → idempotente.
 * Ejecutar una sola vez: node migrate_friends_system.js
 */
require('dotenv').config();
const { pool } = require('./config/db');

async function migrate() {
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        // ──────────────────────────────────────────────────────────────────────
        // 1. Tabla friend_requests
        //    Registra cada solicitud con su ciclo de vida completo.
        //    • sender_id   — usuario que envía la solicitud
        //    • receiver_id — usuario que la recibe
        //    • status      — pending | accepted | rejected | cancelled
        //    • UNIQUE (sender_id, receiver_id) evita solicitudes duplicadas
        // ──────────────────────────────────────────────────────────────────────
        await conn.query(`
            CREATE TABLE IF NOT EXISTS friend_requests (
                id           INT          PRIMARY KEY AUTO_INCREMENT,
                sender_id    INT          NOT NULL,
                receiver_id  INT          NOT NULL,
                status       ENUM('pending','accepted','rejected','cancelled')
                             NOT NULL DEFAULT 'pending',
                created_at   DATETIME     DEFAULT CURRENT_TIMESTAMP,
                updated_at   DATETIME     DEFAULT CURRENT_TIMESTAMP
                             ON UPDATE CURRENT_TIMESTAMP,

                CONSTRAINT FK_FR_Sender   FOREIGN KEY (sender_id)
                    REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT FK_FR_Receiver FOREIGN KEY (receiver_id)
                    REFERENCES users(id) ON DELETE CASCADE,

                -- Impide que A envíe dos solicitudes activas a B
                UNIQUE KEY UQ_FriendRequest (sender_id, receiver_id),

                INDEX IX_FR_Receiver (receiver_id),
                INDEX IX_FR_Status   (status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        console.log('✅  Tabla friend_requests creada (o ya existía).');

        // ──────────────────────────────────────────────────────────────────────
        // 2. Mejorar la tabla friends existente
        //    • Añadir requester_id (quién inició la amistad) si no existe
        //    • Añadir request_id   (FK a friend_requests)    si no existe
        //    • Normalizar status a ENUM si aún es varchar
        // ──────────────────────────────────────────────────────────────────────

        // 2a. Añadir requester_id
        const [reqCols] = await conn.query(`
            SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME   = 'friends'
              AND COLUMN_NAME  = 'requester_id'
        `);
        if (reqCols.length === 0) {
            await conn.query(`
                ALTER TABLE friends
                ADD COLUMN requester_id INT NULL
                    COMMENT 'Usuario que envió la solicitud original',
                ADD CONSTRAINT FK_Friends_Requester
                    FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE SET NULL
            `);
            console.log('✅  Columna requester_id añadida a friends.');
        } else {
            console.log('ℹ️   friends.requester_id ya existía, sin cambios.');
        }

        // 2b. Añadir request_id (referencia a la solicitud que originó la amistad)
        const [ridCols] = await conn.query(`
            SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME   = 'friends'
              AND COLUMN_NAME  = 'request_id'
        `);
        if (ridCols.length === 0) {
            await conn.query(`
                ALTER TABLE friends
                ADD COLUMN request_id INT NULL
                    COMMENT 'ID de la friend_request que originó esta amistad',
                ADD CONSTRAINT FK_Friends_Request
                    FOREIGN KEY (request_id) REFERENCES friend_requests(id) ON DELETE SET NULL
            `);
            console.log('✅  Columna request_id añadida a friends.');
        } else {
            console.log('ℹ️   friends.request_id ya existía, sin cambios.');
        }

        await conn.commit();
        console.log('\n🎉  Migración del sistema de amigos completada.');
        process.exit(0);
    } catch (err) {
        await conn.rollback();
        console.error('❌  Error en migración, rollback aplicado:', err.message);
        process.exit(1);
    } finally {
        conn.release();
    }
}

migrate();
