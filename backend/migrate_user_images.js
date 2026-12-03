// Migración: tabla para guardar avatares y fondos de perfil DENTRO de la base
// de datos (en vez del disco del servidor, que en Render es efímero y se borra
// al reiniciar/redeployar). Compatible con TiDB Serverless.
//
// Uso:  node migrate_user_images.js
// Necesita las variables DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_DATABASE,
// DB_SSL (las mismas que usa el backend).
const { pool } = require('./config/db');

(async () => {
    try {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS user_images (
                user_id    INT         NOT NULL,
                kind       VARCHAR(16) NOT NULL,          -- 'avatar' | 'background'
                mime       VARCHAR(64) NOT NULL,          -- image/png, image/jpeg...
                data       LONGBLOB    NOT NULL,          -- los bytes de la imagen
                updated_at TIMESTAMP   DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (user_id, kind)
            )
        `);
        console.log('✅ Tabla user_images lista.');
        process.exit(0);
    } catch (e) {
        console.error('❌ Error creando user_images:', e.code || '', e.message);
        process.exit(1);
    }
})();
