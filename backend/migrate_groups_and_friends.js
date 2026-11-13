// migrate_groups_and_friends.js — Crea tablas friends y group_participants en MySQL
const { pool } = require('./config/db');

async function migrate() {
    try {
        console.log('Iniciando migración de Amigos y Grupos...');

        // 1. Crear tabla de amigos
        await pool.query(`
            CREATE TABLE IF NOT EXISTS friends (
                id INT PRIMARY KEY AUTO_INCREMENT,
                user_id INT NOT NULL,
                friend_id INT NOT NULL,
                status VARCHAR(50) DEFAULT 'accepted',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_Friends_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT FK_Friends_Friend FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT UQ_Friendship UNIQUE (user_id, friend_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla friends creada o ya existe');

        // 2. Crear tabla de participantes de grupos
        await pool.query(`
            CREATE TABLE IF NOT EXISTS group_participants (
                id INT PRIMARY KEY AUTO_INCREMENT,
                debate_id INT NOT NULL,
                user_id INT NOT NULL,
                joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_GroupParticipants_Debate FOREIGN KEY (debate_id) REFERENCES debates(id) ON DELETE CASCADE,
                CONSTRAINT FK_GroupParticipants_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT UQ_Group_Participant UNIQUE (debate_id, user_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla group_participants creada o ya existe');

        // 3. Sembrar usuarios gamer semilla
        const seedUsers = [
            { username: 'GamerPro_99', email: 'gamerpro99@regaming.com', score: 150 },
            { username: 'CyberPanda',  email: 'cyberpanda@regaming.com',  score: 230 },
            { username: 'LaraCraft',   email: 'laracraft@regaming.com',   score: 310 },
            { username: 'MasterChief', email: 'masterchief@regaming.com', score: 420 },
            { username: 'Slayer_x',    email: 'slayerx@regaming.com',     score: 180 }
        ];
        const seedPasswordHash = '$2b$10$3yUu4c6v2U0Z/n7kP4F2Uu51iA9o5/Z9y61Wk9.zF6tG8n8c/pA6a';

        for (const seedUser of seedUsers) {
            await pool.query(
                `INSERT IGNORE INTO users (username, email, password_hash, role_id, score)
                 VALUES (?, ?, ?, 1, ?)`,
                [seedUser.username, seedUser.email, seedPasswordHash, seedUser.score]
            );
        }
        console.log('Usuarios gamer semilla creados o ya existían');

        // 4. Relacionar amistad bidireccional entre todos los usuarios y los gamer semilla
        const [seedRows] = await pool.query(
            `SELECT id FROM users WHERE username IN ('GamerPro_99', 'CyberPanda', 'LaraCraft', 'MasterChief', 'Slayer_x')`
        );
        const [allUsers] = await pool.query('SELECT id FROM users');

        for (const user of allUsers) {
            for (const seedUser of seedRows) {
                if (user.id !== seedUser.id) {
                    await pool.query(
                        `INSERT IGNORE INTO friends (user_id, friend_id, status) VALUES (?, ?, 'accepted')`,
                        [user.id, seedUser.id]
                    );
                    await pool.query(
                        `INSERT IGNORE INTO friends (user_id, friend_id, status) VALUES (?, ?, 'accepted')`,
                        [seedUser.id, user.id]
                    );
                }
            }
        }
        console.log('Amistades bidireccionales sembradas exitosamente');

        console.log('✅ Migración y sembrado finalizado correctamente.');
        process.exit(0);
    } catch (err) {
        console.error('❌ Error ejecutando la migración:', err);
        process.exit(1);
    }
}

migrate();
