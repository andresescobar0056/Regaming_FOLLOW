/**
 * migrate_steam_rawg_cache.js
 * Crea la tabla que mapea Steam AppID → RAWG ID para enriquecer la biblioteca.
 * Ejecutar una sola vez: node migrate_steam_rawg_cache.js
 */
require('dotenv').config();
const { pool } = require('./config/db');

(async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS steam_rawg_cache (
                steam_appid   INT          PRIMARY KEY,
                rawg_id       INT          NULL,          -- NULL = juego no encontrado en RAWG
                rawg_name     VARCHAR(255) NULL,
                rawg_image    VARCHAR(500) NULL,
                rawg_released DATE         NULL,
                rawg_rating   FLOAT        NULL,
                looked_up_at  DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX IX_rawg_id (rawg_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `);
        console.log('✅  Tabla steam_rawg_cache creada (o ya existía).');
        process.exit(0);
    } catch (err) {
        console.error('❌  Error creando tabla:', err.message);
        process.exit(1);
    }
})();
