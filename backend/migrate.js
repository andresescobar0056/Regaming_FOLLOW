// migrate.js — Crea la tabla users con la columna profile_image si no existe
const { pool } = require('./config/db');

async function alterTable() {
    try {
        const [cols] = await pool.query(
            `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS 
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'profile_image'`
        );

        if (cols.length === 0) {
            await pool.query('ALTER TABLE users ADD COLUMN profile_image VARCHAR(500)');
            console.log('Columna profile_image agregada exitosamente');
        } else {
            console.log('La columna profile_image ya existe');
        }

        console.log('Script SQL finalizado');
        process.exit(0);
    } catch (err) {
        console.error('Error alterando tabla:', err);
        process.exit(1);
    }
}

alterTable();
