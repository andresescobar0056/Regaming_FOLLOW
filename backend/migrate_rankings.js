// migrate_rankings.js — Crea las tablas ranking_items y ranking_votes en MySQL
const { pool } = require('./config/db');

async function migrateRankings() {
    try {
        console.log('Iniciando migración de Rankings...');

        await pool.query(`
            CREATE TABLE IF NOT EXISTS ranking_items (
                id INT PRIMARY KEY AUTO_INCREMENT,
                title VARCHAR(255) NOT NULL,
                category VARCHAR(50) NOT NULL,
                image VARCHAR(500) NOT NULL,
                points INT NOT NULL DEFAULT 0,
                votes_count INT NOT NULL DEFAULT 0,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla ranking_items creada o ya existe.');

        await pool.query(`
            CREATE TABLE IF NOT EXISTS ranking_votes (
                id INT PRIMARY KEY AUTO_INCREMENT,
                user_id INT NOT NULL,
                item_id INT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT FK_RankingVotes_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT FK_RankingVotes_Item FOREIGN KEY (item_id) REFERENCES ranking_items(id) ON DELETE CASCADE,
                CONSTRAINT UQ_RankingVote UNIQUE (user_id, item_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla ranking_votes creada o ya existe.');

        // Insertar datos iniciales si la tabla está vacía
        const [[{ count }]] = await pool.query('SELECT COUNT(*) as count FROM ranking_items');

        if (count === 0) {
            await pool.query(`
                INSERT INTO ranking_items (title, category, image, points, votes_count) VALUES 
                ('Black Myth: Wukong', 'juegos', 'https://cdn.mos.cms.futurecdn.net/PBzjSZy5sxMfbEFpskecSD.jpg', 0, 0),
                ('GTA VI', 'juegos', 'https://media.vandal.net/m/2-2026/23/20262239295557_1.jpg', 0, 0),
                ('Kratos', 'personajes', 'https://i.blogs.es/08d770/por-que-kratos-es-inmortal/1366_2000.png', 0, 0),
                ('Elden Ring: Nightreign', 'juegos', 'https://store-images.s-microsoft.com/image/apps.34436.14220340964291907.89c95a82-805b-43b9-8393-3be8df29bd15.02e8faf2-3502-4e18-aa20-ba1bdf43716f?q=90&w=480&h=270', 0, 0),
                ('Aloy (Horizon)', 'personajes', 'https://i0.wp.com/codigoespagueti.com/wp-content/uploads/2021/05/horizon-forbidden-west-aloy-fea.jpg', 0, 0)
            `);
            console.log('Datos iniciales insertados en ranking_items.');
        } else {
            await pool.query('UPDATE ranking_items SET points = 0, votes_count = 0');
            await pool.query('DELETE FROM ranking_votes');
            console.log('Contadores de ranking reiniciados a 0.');
        }

        console.log('Migración de Rankings completada exitosamente.');
        process.exit(0);
    } catch (err) {
        console.error('Error en migración:', err);
        process.exit(1);
    }
}

migrateRankings();
