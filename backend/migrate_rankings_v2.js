// migrate_rankings_v2.js
// Cambios para el ranking multiplataforma:
//  - ranking_items gana la columna `platforms` (p.ej. "pc,playstation,xbox").
//  - ranking_history: archiva los resultados y ganadores de cada ciclo pasado.
//  - ranking_cache: guarda el último catálogo real (reemplaza los datos
//    hardcodeados de respaldo; si una fuente falla se reutiliza este).
// Compatible con TiDB Serverless.
const { pool } = require('./config/db');

(async () => {
    try {
        // 1) Columna de plataformas en los ítems del ciclo actual
        try {
            await pool.query(
                'ALTER TABLE ranking_items ADD COLUMN IF NOT EXISTS platforms VARCHAR(255) NULL'
            );
            console.log('✅ ranking_items.platforms lista.');
        } catch (e) {
            console.warn('ranking_items.platforms:', e.code || e.message);
        }

        // 2) Historial de ciclos (resultados + ganadores)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS ranking_history (
                id               INT PRIMARY KEY AUTO_INCREMENT,
                cycle_id         INT NOT NULL,
                title            VARCHAR(255) NOT NULL,
                category         VARCHAR(50)  NOT NULL,
                image            VARCHAR(500),
                subtitle         VARCHAR(255),
                platforms        VARCHAR(255),
                points           INT NOT NULL DEFAULT 0,
                votes_count      INT NOT NULL DEFAULT 0,
                rank_in_category INT NOT NULL DEFAULT 0,
                is_winner        TINYINT NOT NULL DEFAULT 0,
                cycle_started_at DATETIME NULL,
                cycle_ended_at   DATETIME NULL,
                archived_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_hist_cycle (cycle_id),
                INDEX idx_hist_winner (is_winner)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('✅ ranking_history lista.');

        // 3) Caché del último catálogo real que funcionó
        await pool.query(`
            CREATE TABLE IF NOT EXISTS ranking_cache (
                name       VARCHAR(64) PRIMARY KEY,
                data       LONGTEXT NOT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('✅ ranking_cache lista.');

        console.log('Migración rankings v2 completada.');
        process.exit(0);
    } catch (err) {
        console.error('❌ Error en migración rankings v2:', err.code || '', err.message);
        process.exit(1);
    }
})();
