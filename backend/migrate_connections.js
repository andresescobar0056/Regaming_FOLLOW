// migrate_connections.js — Crea la tabla user_connections en MySQL
const { pool } = require('./config/db');

async function createConnectionsTable() {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_connections (
                id INT PRIMARY KEY AUTO_INCREMENT,
                user_id INT NOT NULL,
                platform VARCHAR(50) NOT NULL,
                platform_account_id VARCHAR(255) NOT NULL,
                platform_username VARCHAR(255),
                platform_email VARCHAR(255),
                platform_avatar_url VARCHAR(500),
                access_token TEXT,
                refresh_token TEXT,
                token_expires_at DATETIME,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                CONSTRAINT FK_UserConnections_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT UQ_User_Platform UNIQUE (user_id, platform)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla user_connections creada o ya existe');
        console.log('Migración de connections finalizada correctamente.');
        process.exit(0);
    } catch (err) {
        console.error('Error creando la tabla:', err);
        process.exit(1);
    }
}

createConnectionsTable();
