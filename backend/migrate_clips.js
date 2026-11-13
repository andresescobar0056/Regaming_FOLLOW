// migrate_clips.js — Crea las tablas clips, clip_likes y clip_comments en MySQL
const { pool } = require('./config/db');

async function createClipsTables() {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS clips (
                id INT PRIMARY KEY AUTO_INCREMENT,
                user_id INT NOT NULL,
                game_name VARCHAR(255) NOT NULL,
                video_url VARCHAR(500) NOT NULL,
                title VARCHAR(255) NOT NULL,
                views INT DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_Clips_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla clips creada o ya existe');

        await pool.query(`
            CREATE TABLE IF NOT EXISTS clip_likes (
                clip_id INT NOT NULL,
                user_id INT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (clip_id, user_id),
                CONSTRAINT FK_ClipLikes_Clip FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE,
                CONSTRAINT FK_ClipLikes_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla clip_likes creada o ya existe');

        await pool.query(`
            CREATE TABLE IF NOT EXISTS clip_comments (
                id INT PRIMARY KEY AUTO_INCREMENT,
                clip_id INT NOT NULL,
                user_id INT NOT NULL,
                content TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_ClipComments_Clip FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE,
                CONSTRAINT FK_ClipComments_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla clip_comments creada o ya existe');

        console.log('Todas las tablas de clips creadas con éxito.');
        process.exit(0);
    } catch (err) {
        console.error('Error creando tablas:', err);
        process.exit(1);
    }
}

createClipsTables();
