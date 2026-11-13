// migrate_ranking_cycles.js — Crea la tabla ranking_cycles en MySQL
const { pool } = require('./config/db');

async function migrateRankingCycles() {
    try {
        console.log('Iniciando migración de Ranking Cycles...');

        await pool.query(`
            CREATE TABLE IF NOT EXISTS ranking_cycles (
                id INT PRIMARY KEY AUTO_INCREMENT,
                started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                ends_at DATETIME NOT NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('Tabla ranking_cycles creada o ya existe.');

        // Insertar ciclo inicial si no hay ninguno
        const [[{ count }]] = await pool.query('SELECT COUNT(*) as count FROM ranking_cycles');
        if (count === 0) {
            await pool.query(
                'INSERT INTO ranking_cycles (started_at, ends_at) VALUES (NOW(), DATE_ADD(NOW(), INTERVAL 3 DAY))'
            );
            console.log('Ciclo inicial insertado.');
        }

        console.log('Migración de Ranking Cycles completada exitosamente.');
        process.exit(0);
    } catch (err) {
        console.error('Error en migración:', err);
        process.exit(1);
    }
}

migrateRankingCycles();
