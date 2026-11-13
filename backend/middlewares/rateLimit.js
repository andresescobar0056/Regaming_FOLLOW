// middlewares/rateLimit.js — Limitador de intentos simple en memoria (sin dependencias).
// Frena ataques de fuerza bruta contra el login y otros endpoints sensibles.

/**
 * @param {object} opts
 * @param {number} opts.windowMs - ventana de tiempo en milisegundos
 * @param {number} opts.max      - número máximo de peticiones por IP dentro de la ventana
 * @param {string} [opts.message]
 */
function rateLimit({ windowMs, max, message }) {
    const hits = new Map(); // ip -> { count, resetAt }

    // Limpieza periódica para no acumular IPs viejas en memoria
    const cleaner = setInterval(() => {
        const now = Date.now();
        for (const [ip, entry] of hits) {
            if (entry.resetAt <= now) hits.delete(ip);
        }
    }, windowMs);
    if (cleaner.unref) cleaner.unref();

    return (req, res, next) => {
        const ip = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
        const now = Date.now();
        let entry = hits.get(ip);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(ip, entry);
        }

        entry.count++;

        if (entry.count > max) {
            const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
            res.set('Retry-After', String(retryAfter));
            return res.status(429).json({
                success: false,
                message: message || 'Demasiados intentos. Inténtalo de nuevo más tarde.',
            });
        }

        next();
    };
}

module.exports = rateLimit;
