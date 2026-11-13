// migrate_user_games.js — Crea la tabla user_games en MySQL
const { pool } = require('./config/db');

(async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_games (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                game_id VARCHAR(50) NOT NULL,
                game_name VARCHAR(255) NOT NULL,
                game_image VARCHAR(500) NULL,
                rating FLOAT NULL,
                released DATE NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_UserGames_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT UQ_UserGame UNIQUE (user_id, game_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla user_games creada o ya existía');
        process.exit(0);
    } catch (err) {
        console.error('Error creando tabla user_games', err);
        process.exit(1);
    }
})();
