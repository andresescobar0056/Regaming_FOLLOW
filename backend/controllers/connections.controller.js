const { pool } = require('../config/db');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const openid = require('openid');
const crypto = require('crypto');
const { JWT_SECRET } = require('../config/jwt');
const steam = require('../services/steamStore');

const STEAM_API_KEY = process.env.STEAM_API_KEY || '';

// Única plataforma de conexión soportada
const SUPPORTED_PLATFORMS = ['steam'];

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';

const relyingParty = new openid.RelyingParty(
    `${BASE_URL}/api/connections/steam/callback`,
    BASE_URL,
    true,
    false,
    []
);

// Encriptación simple para tokens (aes-256-cbc)
const ENCRYPTION_KEY = crypto.scryptSync(JWT_SECRET, 'salt', 32);
const IV_LENGTH = 16;

function encrypt(text) {
    if (!text) return null;
    let iv = crypto.randomBytes(IV_LENGTH);
    let cipher = crypto.createCipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY), iv);
    let encrypted = cipher.update(text);
    encrypted = Buffer.concat([encrypted, cipher.final()]);
    return iv.toString('hex') + ':' + encrypted.toString('hex');
}

function decrypt(text) {
    if (!text) return null;
    let textParts = text.split(':');
    let iv = Buffer.from(textParts.shift(), 'hex');
    let encryptedText = Buffer.from(textParts.join(':'), 'hex');
    let decipher = crypto.createDecipheriv('aes-256-cbc', Buffer.from(ENCRYPTION_KEY), iv);
    let decrypted = decipher.update(encryptedText);
    decrypted = Buffer.concat([decrypted, decipher.final()]);
    return decrypted.toString();
}

exports.initAuth = async (req, res) => {
    try {
        const platform = req.params.platform.toLowerCase();
        const userId = req.user.id;

        const stateToken = jwt.sign({ userId, platform, from: req.query.from || 'configuracion' }, JWT_SECRET, { expiresIn: '15m' });

        switch (platform) {
            case 'steam': {
                const returnTo = `${BASE_URL}/api/connections/steam/callback?state=${stateToken}`;
                const rp = new openid.RelyingParty(returnTo, BASE_URL, true, false, []);
                rp.authenticate('https://steamcommunity.com/openid', false, (error, authUrl) => {
                    if (error) return res.status(500).json({ error: 'Error inicializando Steam' });
                    res.json({ url: authUrl });
                });
                break;
            }
            default:
                res.status(400).json({ error: 'Plataforma no soportada' });
        }
    } catch (error) {
        console.error('Error initAuth:', error);
        res.status(500).json({ error: 'Error interno del servidor' });
    }
};

exports.callback = async (req, res) => {
    try {
        const platform = req.params.platform.toLowerCase();
        const stateToken = req.query.state;

        if (!SUPPORTED_PLATFORMS.includes(platform)) {
            return res.redirect(`${FRONTEND_URL}/configuracion.html?error=unsupported_platform`);
        }

        let userId;
        let callbackFrom = 'configuracion'; // default redirect target
        try {
            const decoded = jwt.verify(stateToken, JWT_SECRET);
            userId = decoded.userId;
            callbackFrom = decoded.from || 'configuracion';
            if (decoded.platform !== platform) throw new Error('Platform mismatch');
        } catch (err) {
            return res.redirect(`${FRONTEND_URL}/configuracion.html?error=invalid_state`);
        }

        let accountData = {
            accountId: null,
            username: null,
            avatarUrl: null,
            accessToken: null,
            refreshToken: null,
            expiresAt: null
        };

        if (platform === 'steam') {
            await new Promise((resolve, reject) => {
                const rp = new openid.RelyingParty(`${BASE_URL}/api/connections/steam/callback?state=${stateToken}`, BASE_URL, true, false, []);
                rp.verifyAssertion(req, async (error, result) => {
                    if (error || !result.authenticated) return reject('Steam auth failed');
                    const steamId = result.claimedIdentifier.split('/id/')[1];
                    accountData.accountId = steamId;
                    if (STEAM_API_KEY) {
                        try {
                            const profileRes = await axios.get(`http://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${STEAM_API_KEY}&steamids=${steamId}`);
                            const player = profileRes.data.response.players[0];
                            accountData.username = player.personaname;
                            accountData.avatarUrl = player.avatarfull;
                        } catch(e) { console.error('Error fetching steam profile'); }
                    } else {
                        accountData.username = 'Steam User ' + steamId;
                    }
                    resolve();
                });
            });
        }

        // Upsert en la base de datos usando INSERT ... ON DUPLICATE KEY UPDATE
        await pool.query(
            `INSERT INTO user_connections 
                (user_id, platform, platform_account_id, platform_username, platform_avatar_url, access_token, refresh_token)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
                platform_account_id = VALUES(platform_account_id),
                platform_username = VALUES(platform_username),
                platform_avatar_url = VALUES(platform_avatar_url),
                access_token = VALUES(access_token),
                refresh_token = VALUES(refresh_token),
                updated_at = NOW()`,
            [
                userId,
                platform,
                accountData.accountId,
                accountData.username,
                accountData.avatarUrl,
                encrypt(accountData.accessToken),
                encrypt(accountData.refreshToken)
            ]
        );

        // Redirigir a la página desde donde se inició el flujo (profile o configuracion)
        const redirectTo = callbackFrom === 'profile' ? 'profile.html' : 'configuracion.html';
        res.redirect(`${FRONTEND_URL}/${redirectTo}?connected=${platform}`);

    } catch (error) {
        console.error('Error callback:', error);
        res.redirect(`${FRONTEND_URL}/configuracion.html?error=auth_failed`);
    }
};

exports.getMyConnections = async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT platform, platform_username, platform_avatar_url, updated_at 
             FROM user_connections WHERE user_id = ?`,
            [req.user.id]
        );

        const connections = {};
        rows.forEach(row => {
            connections[row.platform] = {
                connected: true,
                username: row.platform_username,
                avatarUrl: row.platform_avatar_url,
                updatedAt: row.updated_at
            };
        });

        res.json(connections);
    } catch (error) {
        console.error('Error fetching connections:', error);
        res.status(500).json({ error: 'Error fetching connections' });
    }
};

exports.disconnect = async (req, res) => {
    try {
        const platform = req.params.platform.toLowerCase();
        if (!SUPPORTED_PLATFORMS.includes(platform)) {
            return res.status(400).json({ error: 'Plataforma no soportada' });
        }

        await pool.query(
            'DELETE FROM user_connections WHERE user_id = ? AND platform = ?',
            [req.user.id, platform]
        );

        res.json({ success: true, message: `Desvinculado de ${platform} correctamente` });
    } catch (error) {
        console.error('Error disconnect:', error);
        res.status(500).json({ error: 'Error desconectando' });
    }
};

// ──────────────────────────────────────────────────────────────────────────────
// STEAM — estado de conexión y sincronización de biblioteca
// ──────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/connections/steam/status
 * Devuelve si el usuario tiene Steam vinculado y el SteamID64 + nombre de perfil.
 */
exports.getSteamStatus = async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT platform_account_id, platform_username, platform_avatar_url, updated_at
             FROM user_connections
             WHERE user_id = ? AND platform = 'steam'`,
            [req.user.id]
        );

        if (!rows.length) {
            return res.json({ connected: false });
        }

        const row = rows[0];
        res.json({
            connected: true,
            steamId: row.platform_account_id,
            username: row.platform_username,
            avatarUrl: row.platform_avatar_url,
            updatedAt: row.updated_at,
        });
    } catch (error) {
        console.error('getSteamStatus error:', error);
        res.status(500).json({ error: 'Error obteniendo estado de Steam' });
    }
};

/**
 * POST /api/connections/steam/sync
 *
 * Flujo:
 *  1. Obtiene perfil Steam actualizado (avatar/nombre)
 *  2. Obtiene biblioteca de Steam (GetOwnedGames)
 *  3. Para cada juego, resuelve el ID de RAWG mediante caché (steam_rawg_cache)
 *     — cache hit  → usa datos almacenados directamente
 *     — cache miss → busca en RAWG por nombre, guarda en caché
 *  4. Inserta en user_games con datos enriquecidos (INSERT IGNORE)
 *  5. Actualiza datos de juegos ya existentes con image/name/released/rating de RAWG
 *     solo si game_id empieza por 'steam_' (no toca juegos RAWG manuales)
 */
exports.syncSteamLibrary = async (req, res) => {
    try {
        const apiKey     = process.env.STEAM_API_KEY;
        const BATCH_SIZE = 5;   // juegos por lote para no saturar la tienda de Steam
        const BATCH_MS   = 300; // ms entre lotes

        if (!apiKey) {
            return res.status(503).json({ success: false, message: 'Steam API Key no configurada.' });
        }

        // ── 1. SteamID64 del usuario ───────────────────────────────────────
        const [connRows] = await pool.query(
            `SELECT platform_account_id FROM user_connections WHERE user_id = ? AND platform = 'steam'`,
            [req.user.id]
        );
        if (!connRows.length) {
            return res.status(400).json({ success: false, message: 'No tienes una cuenta de Steam vinculada.' });
        }
        const steamId = connRows[0].platform_account_id;

        // ── 2. Perfil Steam (avatar + nombre) ─────────────────────────────
        let player = null;
        try {
            const profileRes = await axios.get(
                `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${apiKey}&steamids=${steamId}`
            );
            player = profileRes.data?.response?.players?.[0] || null;
            if (player) {
                await pool.query(
                    `UPDATE user_connections SET platform_username=?, platform_avatar_url=?, updated_at=NOW()
                     WHERE user_id=? AND platform='steam'`,
                    [player.personaname, player.avatarfull, req.user.id]
                );
            }
        } catch (e) {
            console.warn('Steam profile fetch failed (non-fatal):', e.message);
        }

        // ── 3. Biblioteca de Steam ─────────────────────────────────────────
        const gamesRes = await axios.get(
            `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${apiKey}&steamid=${steamId}&include_appinfo=true&include_played_free_games=true&format=json`
        );
        const games = gamesRes.data?.response?.games;

        if (!games) {
            return res.json({
                success: false,
                privateProfile: true,
                message: 'La biblioteca de Steam es privada. Ve a Steam › Configuración › Privacidad y cambia "Detalles del juego" a Público.',
            });
        }
        if (!games.length) {
            return res.json({ success: true, synced: 0, message: 'No se encontraron juegos en la biblioteca de Steam.' });
        }

        // ── 4. Cargar caché existente de una sola consulta ────────────────
        const appIds = games.map(g => g.appid);
        const [cacheRows] = await pool.query(
            `SELECT steam_appid, rawg_id, rawg_name, rawg_image, rawg_released, rawg_rating
             FROM steam_rawg_cache WHERE steam_appid IN (?)`,
            [appIds]
        );
        const cacheMap = new Map(cacheRows.map(r => [r.steam_appid, r]));

        // ── Helper: obtener la ficha del juego en la tienda de Steam y guardar en caché ──
        // (antes se buscaba en RAWG; la tabla steam_rawg_cache conserva su nombre)
        const lookupRawg = async (appid, steamName) => {
            try {
                const info = await steam.getBasicInfo(appid);
                if (!info) throw new Error('Sin ficha en la tienda de Steam');

                const entry = {
                    rawg_id:       null,
                    rawg_name:     info.name     ?? null,
                    rawg_image:    info.image    ?? null,
                    rawg_released: info.released ?? null,
                    rawg_rating:   null,
                };

                // Guardar en caché (INSERT OR REPLACE)
                await pool.query(
                    `INSERT INTO steam_rawg_cache
                         (steam_appid, rawg_id, rawg_name, rawg_image, rawg_released, rawg_rating)
                     VALUES (?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                         rawg_id       = VALUES(rawg_id),
                         rawg_name     = VALUES(rawg_name),
                         rawg_image    = VALUES(rawg_image),
                         rawg_released = VALUES(rawg_released),
                         rawg_rating   = VALUES(rawg_rating),
                         looked_up_at  = NOW()`,
                    [appid, entry.rawg_id, entry.rawg_name, entry.rawg_image, entry.rawg_released, entry.rawg_rating]
                );
                return entry;
            } catch (e) {
                console.warn(`RAWG lookup failed for "${steamName}" (appid ${appid}):`, e.message);
                // Guardar un marcador de "intentado pero no encontrado" para no volver a buscar
                await pool.query(
                    `INSERT INTO steam_rawg_cache (steam_appid, rawg_id) VALUES (?, NULL)
                     ON DUPLICATE KEY UPDATE looked_up_at = NOW()`,
                    [appid]
                ).catch(() => {});
                return null;
            }
        };

        // ── 5. Procesar juegos en lotes ────────────────────────────────────
        let synced  = 0;
        let updated = 0;
        const sleep = ms => new Promise(r => setTimeout(r, ms));

        for (let i = 0; i < games.length; i += BATCH_SIZE) {
            const batch = games.slice(i, i + BATCH_SIZE);

            await Promise.all(batch.map(async (game) => {
                if (!game.appid || !game.name) return;

                const gameId      = `steam_${game.appid}`;
                const hoursPlayed = game.playtime_forever
                    ? parseFloat((game.playtime_forever / 60).toFixed(1))
                    : 0;

                // Resolver datos enriquecidos
                let enriched = cacheMap.get(game.appid) || null;
                if (!enriched) {
                    // Solo llamar a RAWG si el juego no está en caché en absoluto
                    enriched = await lookupRawg(game.appid, game.name);
                }

                // Datos finales a guardar (RAWG si disponible, Steam como fallback)
                const finalName    = enriched?.rawg_name    || game.name.substring(0, 255);
                const finalImage   = enriched?.rawg_image   || `https://cdn.akamai.steamstatic.com/steam/apps/${game.appid}/header.jpg`;
                const finalRating  = (enriched?.rawg_rating > 0) ? enriched.rawg_rating : null;
                const finalRelease = enriched?.rawg_released || null;

                // Limpiar fechas inválidas
                let parsedRelease = null;
                if (finalRelease) {
                    const d = new Date(finalRelease);
                    if (!isNaN(d.getTime())) parsedRelease = d.toISOString().split('T')[0];
                }

                // Intentar insertar (nuevo juego)
                const [ins] = await pool.query(
                    `INSERT IGNORE INTO user_games
                         (user_id, game_id, game_name, game_image, rating, released)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [req.user.id, gameId,
                     finalName.substring(0, 255),
                     finalImage ? finalImage.substring(0, 500) : null,
                     finalRating,
                     parsedRelease]
                );

                if (ins.affectedRows > 0) {
                    synced++;
                } else if (enriched?.rawg_image || enriched?.rawg_name) {
                    // Juego ya existía → actualizar solo los campos enriquecidos de Steam
                    // (no sobreescribe rating si el usuario lo modificó manualmente)
                    await pool.query(
                        `UPDATE user_games
                         SET game_name  = ?,
                             game_image = ?,
                             released   = COALESCE(?, released)
                         WHERE user_id = ? AND game_id = ?`,
                        [finalName.substring(0, 255),
                         finalImage ? finalImage.substring(0, 500) : null,
                         parsedRelease,
                         req.user.id, gameId]
                    );
                    updated++;
                }
            }));

            // Pausa entre lotes para respetar rate-limits de RAWG (gratuito: ~20 req/s)
            if (i + BATCH_SIZE < games.length) await sleep(BATCH_MS);
        }

        res.json({
            success: true,
            synced,
            updated,
            total:   games.length,
            message: [
                `Sincronización completada:`,
                synced  > 0 ? `${synced} juego${synced  !== 1 ? 's' : ''} nuevo${synced  !== 1 ? 's' : ''} importado${synced  !== 1 ? 's' : ''}` : null,
                updated > 0 ? `${updated} actualizado${updated !== 1 ? 's' : ''} con datos de Steam` : null,
                `(${games.length} en tu biblioteca de Steam)`
            ].filter(Boolean).join(' · '),
            player: player ? { name: player.personaname, avatar: player.avatarfull } : null,
        });

    } catch (error) {
        console.error('syncSteamLibrary error:', error.message);
        if (error?.response?.status === 401 || error?.response?.status === 403) {
            return res.json({
                success: false,
                privateProfile: true,
                message: 'La cuenta de Steam es privada o no tiene permisos suficientes.',
            });
        }
        res.status(500).json({ success: false, message: 'Error al sincronizar con Steam. Inténtalo de nuevo.' });
    }
};
