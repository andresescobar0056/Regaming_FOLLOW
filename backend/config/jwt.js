// config/jwt.js — Única fuente del secreto JWT.
// Si JWT_SECRET no está definido en el .env, el servidor se niega a arrancar
// (antes se usaba un valor fijo de respaldo que permitía falsificar tokens).
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
    throw new Error('Falta la variable de entorno JWT_SECRET. Defínela en el archivo .env antes de iniciar el servidor.');
}

module.exports = { JWT_SECRET };
