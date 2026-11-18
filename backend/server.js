const express = require('express');
const cors = require('cors');
const path = require('path');
const axios = require('axios');
require('dotenv').config();

// Configuración de DB y pool
require('./config/db');

const errorHandler = require('./middlewares/errorHandler');

// Rutas
const authRoutes = require('./routes/auth.routes');
const usersRoutes = require('./routes/users.routes');
const gamesRoutes = require('./routes/games.routes');
const userGamesRoutes = require('./routes/user_games.routes');
const clipsRoutes = require('./routes/clips.routes');
const connectionsRoutes = require('./routes/connections.routes');
const rankingsRoutes = require('./routes/rankings.routes');
const notificationsRoutes = require('./routes/notifications.routes');
const friendsRoutes       = require('./routes/friends.routes');
const chatRoutes          = require('./routes/chat.routes');
const adminRoutes         = require('./routes/admin.routes');

const app = express();

// =========================
// MIDDLEWARES
// =========================
// CORS: solo se aceptan peticiones del propio sitio, de FRONTEND_URL / BASE_URL
// y de localhost (desarrollo). Antes se aceptaba cualquier origen.
const ALLOWED_ORIGINS = [process.env.FRONTEND_URL, process.env.BASE_URL]
    .filter(Boolean)
    .map(u => u.replace(/\/+$/, ''));
const LOCALHOST_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

app.use(cors((req, callback) => {
    const origin = req.headers.origin;
    let allowed = !origin                                   // misma página / herramientas sin Origin
        || ALLOWED_ORIGINS.includes(origin)
        || LOCALHOST_ORIGIN.test(origin);
    if (!allowed) {
        try { allowed = new URL(origin).host === req.headers.host; } catch { allowed = false; }
    }
    callback(null, { origin: allowed });
}));
app.use(express.json());

// =========================
// RUTAS API
// =========================
app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/games', gamesRoutes);
app.use('/api/clips', clipsRoutes);
app.use('/api/connections', connectionsRoutes);
app.use('/api/rankings', rankingsRoutes);
app.use('/api/user-games', userGamesRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/friends',       friendsRoutes);
app.use('/api/chat',          chatRoutes);
app.use('/api/admin',         adminRoutes);
// Servir archivos estáticos se hace directamente
// uploads y raíz se configuran abajo

// =========================
// SERVIR ARCHIVOS ESTÁTICOS
// =========================
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// La carpeta raíz contiene también el backend, la base de datos, node_modules,
// el .rar del proyecto, etc. Solo se publican los archivos del frontend:
// archivos de la raíz (sin subcarpetas) con extensiones web, excepto los
// scripts de servidor.
const PUBLIC_EXTENSIONS = new Set([
    '.html', '.css', '.js', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico',
    '.mp4', '.webm', '.woff', '.woff2', '.ttf',
]);
const PRIVATE_ROOT_FILES = new Set(['server.js', 'setup.js']);

app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    let filePath;
    try { filePath = decodeURIComponent(req.path); } catch { return res.status(400).end(); }

    if (filePath === '/') return next(); // index.html

    const name = filePath.slice(1).toLowerCase();
    const isRootFile = !name.includes('/') && !name.includes('\\') && !name.includes('..');
    const ext = path.extname(name);

    if (isRootFile && PUBLIC_EXTENSIONS.has(ext) && !PRIVATE_ROOT_FILES.has(name)) return next();

    return res.status(404).end();
});
app.use(express.static(path.join(__dirname, '..')));

// =========================
// MANEJO GLOBAL DE ERRORES
// =========================
app.use(errorHandler);

// =========================
// INICIAR SERVIDOR
// =========================
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`🚀 Servidor backend corriendo en http://localhost:${PORT}`);
});