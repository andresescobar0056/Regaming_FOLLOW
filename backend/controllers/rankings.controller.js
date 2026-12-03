const { pool } = require('../config/db');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/jwt');
const steam = require('../services/steamStore');
const rawg = require('../services/rawgGames');
const characters = require('../services/characters');

// ─── Composición de cada ciclo (3 días) ──────────────────────────────────────
const CYCLE_LAYOUT = {
    juegos: 8,      // populares/reconocidos, multiplataforma, variados por género
    personajes: 6,  // protagonistas de franquicias grandes (Wikidata/Wikipedia)
    estrenos: 4,    // lanzamientos recientes con repercusión
    proximos: 4,    // próximos lanzamientos más esperados
};

/** Mezcla un arreglo al azar (Fisher-Yates). */
function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/** Los `k` más populares (por "added" de RAWG o reseñas de Steam). */
function topByPopularity(games, k) {
    return [...games]
        .sort((a, b) => (b.added || b.reviewCount || 0) - (a.added || a.reviewCount || 0))
        .slice(0, k);
}

/**
 * Elige `count` juegos al azar evitando repetir demasiado el mismo género.
 * Se llama sobre un grupo ya filtrado por popularidad, así la selección es
 * aleatoria PERO ponderada: solo entran títulos reconocidos.
 */
function pickVaried(games, count, maxPerGenre = 2, exclude = new Set()) {
    const perGenre = new Map();
    const picked = [];
    const candidates = shuffle(games).filter(g => g.name && g.background_image);

    for (const g of candidates) {
        if (picked.length >= count) break;
        if (exclude.has(g.id)) continue;
        const genre = g.genres?.[0]?.name || 'Otro';
        if ((perGenre.get(genre) || 0) >= maxPerGenre) continue;
        perGenre.set(genre, (perGenre.get(genre) || 0) + 1);
        picked.push(g);
        exclude.add(g.id);
    }
    for (const g of candidates) {
        if (picked.length >= count) break;
        if (exclude.has(g.id)) continue;
        picked.push(g);
        exclude.add(g.id);
    }
    return picked;
}

const year = d => (d ? String(d).slice(0, 4) : null);
// "2027-01-07" → "7 ene 2027"
const fmtDate = d => {
    if (!d) return null;
    const date = new Date(`${d}T12:00:00Z`);
    return isNaN(date) ? d : date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('.', '');
};

/** Convierte un juego de Steam a la forma de candidato (Steam solo es PC). */
const fromSteam = g => ({
    id: g.id,
    name: g.name,
    background_image: g.background_image,
    released: g.released,
    genres: g.genres || [],
    families: ['pc'],
    reviewCount: g.ratings_count || g.reviews_count || 0,
    link: `game-details.html?id=${g.id}`, // la ficha de Steam sí funciona por appid
});

const gameItem = (g, category, subtitle) => ({
    title: g.name,
    category,
    image: g.background_image,
    subtitle,
    platforms: (g.families && g.families.length ? g.families : ['pc']).join(','),
    link: g.link || null, // los juegos de RAWG no tienen ficha interna → sin enlace
});

// ─── Caché del último catálogo real (reemplaza datos hardcodeados) ───────────
async function saveCatalogCache(items) {
    try {
        await pool.query(
            `INSERT INTO ranking_cache (name, data) VALUES ('catalog', ?)
             ON DUPLICATE KEY UPDATE data = VALUES(data)`,
            [JSON.stringify(items)]
        );
    } catch (e) { console.warn('No se pudo guardar el catálogo en caché:', e.message); }
}
async function loadCatalogCache() {
    try {
        const [rows] = await pool.query("SELECT data FROM ranking_cache WHERE name = 'catalog'");
        if (rows.length) return JSON.parse(rows[0].data);
    } catch (e) { console.warn('No se pudo leer el catálogo en caché:', e.message); }
    return [];
}

/** Arma todos los elementos del nuevo ciclo. Cada categoría falla por separado. */
async function buildCycleItems() {
    const items = [];
    const used = new Set();

    // JUEGOS — multiplataforma (RAWG); si RAWG falla, Steam (solo PC).
    try {
        let pool5;
        try {
            pool5 = topByPopularity(await rawg.popularGames(), 60);
        } catch (e) {
            console.warn('Ranking juegos: RAWG no disponible, usando Steam:', e.message);
            const pages = await Promise.all([1, 2, 3, 4].map(p =>
                steam.listGames({ page: p, pageSize: 20, sort: 'rating' }).then(r => r.games).catch(() => [])));
            pool5 = pages.flat().map(fromSteam);
        }
        for (const g of pickVaried(pool5, CYCLE_LAYOUT.juegos, 2, used)) {
            const genre = g.genres?.[0]?.name;
            items.push(gameItem(g, 'juegos', [genre, year(g.released)].filter(Boolean).join(' · ')));
        }
    } catch (e) { console.warn('Ranking: juegos no disponibles:', e.message); }

    // ESTRENOS recientes
    try {
        let pool5;
        try {
            pool5 = topByPopularity(await rawg.recentReleases(), 30);
        } catch (e) {
            const recent = await steam.discover('new', 20).catch(() => []);
            pool5 = (recent || []).map(fromSteam);
        }
        for (const g of pickVaried(pool5, CYCLE_LAYOUT.estrenos, 2, used)) {
            items.push(gameItem(g, 'estrenos', g.released ? `Estreno · ${fmtDate(g.released)}` : 'Estreno'));
        }
    } catch (e) { console.warn('Ranking: estrenos no disponibles:', e.message); }

    // PRÓXIMOS más esperados
    try {
        let pool5;
        try {
            pool5 = topByPopularity(await rawg.upcomingGames(), 30);
        } catch (e) {
            const next = await steam.upcoming(12).catch(() => []);
            pool5 = (next || []).map(fromSteam).map(g => ({ ...g, link: null }));
        }
        for (const g of pickVaried(pool5, CYCLE_LAYOUT.proximos, 2, used)) {
            items.push(gameItem(g, 'proximos', g.released ? `Sale el ${fmtDate(g.released)}` : 'Fecha por anunciar'));
        }
    } catch (e) { console.warn('Ranking: próximos no disponibles:', e.message); }

    // PERSONAJES protagonistas (Wikidata/Wikipedia)
    try {
        for (const c of await characters.randomCharacters(CYCLE_LAYOUT.personajes)) {
            items.push({
                title: c.name,
                category: 'personajes',
                image: c.image,
                subtitle: c.game ? `De: ${c.game}` : 'Protagonista',
                platforms: '',
                link: c.detailUrl,
            });
        }
    } catch (e) { console.warn('Ranking: personajes no disponibles:', e.message); }

    return items;
}

// Columnas extra. TiDB/MariaDB admiten ADD COLUMN IF NOT EXISTS.
let schemaReady = false;
async function ensureSchema() {
    if (schemaReady) return;
    try {
        await pool.query(
            `ALTER TABLE ranking_items
                ADD COLUMN IF NOT EXISTS subtitle VARCHAR(255) NULL,
                ADD COLUMN IF NOT EXISTS link VARCHAR(500) NULL,
                ADD COLUMN IF NOT EXISTS platforms VARCHAR(255) NULL`
        );
    } catch (e) {
        console.warn('No se pudieron agregar columnas al ranking:', e.message);
    }
    schemaReady = true;
}

/**
 * Archiva en ranking_history los resultados del ciclo que termina, calculando
 * el puesto dentro de cada categoría y marcando al ganador (1º con votos).
 */
async function archiveCycle(conn, cycle) {
    const [items] = await conn.query(
        'SELECT title, category, image, subtitle, platforms, points, votes_count FROM ranking_items'
    );
    if (!items.length) return;

    // Agrupar por categoría y ordenar por puntos (desempate: votos)
    const byCat = new Map();
    for (const it of items) {
        if (!byCat.has(it.category)) byCat.set(it.category, []);
        byCat.get(it.category).push(it);
    }
    for (const [, list] of byCat) {
        list.sort((a, b) => b.points - a.points || b.votes_count - a.votes_count);
        let rank = 0;
        for (const it of list) {
            rank++;
            const isWinner = rank === 1 && it.points > 0 ? 1 : 0;
            await conn.query(
                `INSERT INTO ranking_history
                    (cycle_id, title, category, image, subtitle, platforms, points, votes_count,
                     rank_in_category, is_winner, cycle_started_at, cycle_ended_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [cycle.id, it.title, it.category, it.image, it.subtitle, it.platforms,
                 it.points, it.votes_count, rank, isWinner, cycle.started_at, cycle.ends_at]
            );
        }
    }

    // Conservar solo los últimos 15 ciclos en el historial
    try {
        const [cycleIds] = await conn.query(
            'SELECT DISTINCT cycle_id FROM ranking_history ORDER BY cycle_id DESC'
        );
        if (cycleIds.length > 15) {
            const threshold = cycleIds[14].cycle_id;
            await conn.query('DELETE FROM ranking_history WHERE cycle_id < ?', [threshold]);
        }
    } catch (e) { /* la poda no es crítica */ }
}

// Candado: si dos visitas llegan a la vez al vencer el ciclo, solo se genera uno
let generating = null;
function generateNewCycle() {
    if (!generating) {
        generating = generateNewCycleInner().finally(() => { generating = null; });
    }
    return generating;
}

async function generateNewCycleInner() {
    try {
        console.log('Generando nuevo ciclo de ranking (3 días)...');
        await ensureSchema();
        let newItems = await buildCycleItems();

        // ¿Están todas las categorías? Si falta alguna, completar con el último
        // catálogo real (en vez de datos inventados), y acortar el ciclo a 2 h.
        const missing = cat => !newItems.some(i => i.category === cat);
        if (Object.keys(CYCLE_LAYOUT).some(missing)) {
            const cache = await loadCatalogCache();
            for (const cat of Object.keys(CYCLE_LAYOUT)) {
                if (missing(cat)) {
                    const fromCache = cache.filter(i => i.category === cat);
                    if (fromCache.length) newItems = newItems.concat(fromCache);
                }
            }
        }
        const complete = Object.keys(CYCLE_LAYOUT).every(cat => newItems.some(i => i.category === cat));
        const duration = complete ? 'INTERVAL 3 DAY' : 'INTERVAL 2 HOUR';
        if (!complete) console.warn('Ciclo de ranking incompleto; se reintentará en 2 horas.');
        else await saveCatalogCache(newItems); // guardar como último catálogo bueno

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            // Archivar el ciclo que termina ANTES de borrar nada
            const [prev] = await conn.query(
                'SELECT id, started_at, ends_at FROM ranking_cycles ORDER BY id DESC LIMIT 1'
            );
            if (prev.length) await archiveCycle(conn, prev[0]);

            await conn.query('DELETE FROM ranking_votes');
            await conn.query('DELETE FROM ranking_items');
            await conn.query(
                `INSERT INTO ranking_cycles (started_at, ends_at) VALUES (NOW(), DATE_ADD(NOW(), ${duration}))`
            );

            for (const it of shuffle(newItems)) {
                await conn.query(
                    'INSERT INTO ranking_items (title, category, image, subtitle, link, platforms, points, votes_count) VALUES (?, ?, ?, ?, ?, ?, 0, 0)',
                    [it.title.substring(0, 255), it.category, String(it.image).substring(0, 500),
                     it.subtitle ? String(it.subtitle).substring(0, 255) : null,
                     it.link ? String(it.link).substring(0, 500) : null,
                     it.platforms ? String(it.platforms).substring(0, 255) : null]
                );
            }
            console.log(`Ciclo de ranking creado con ${newItems.length} elementos.`);

            await conn.commit();
            console.log('Successfully completed ranking generation.');
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }
    } catch (err) {
        console.error('Fatal error generating new cycle:', err);
    }
}

exports.getItems = async (req, res) => {
    try {
        await ensureSchema();

        // Verificar el ciclo actual
        const [cycleRows] = await pool.query(
            'SELECT id, ends_at FROM ranking_cycles ORDER BY id DESC LIMIT 1'
        );

        let cycleEndsAt = null;

        if (cycleRows.length === 0) {
            await generateNewCycle();
            const [newCycleRows] = await pool.query(
                'SELECT ends_at FROM ranking_cycles ORDER BY id DESC LIMIT 1'
            );
            cycleEndsAt = newCycleRows[0].ends_at;
        } else {
            const currentCycle = cycleRows[0];
            const now = new Date();
            const endsAt = new Date(currentCycle.ends_at);

            if (now > endsAt) {
                await generateNewCycle();
                const [newCycleRows] = await pool.query(
                    'SELECT ends_at FROM ranking_cycles ORDER BY id DESC LIMIT 1'
                );
                cycleEndsAt = newCycleRows[0].ends_at;
            } else {
                cycleEndsAt = currentCycle.ends_at;
            }
        }

        const [items] = await pool.query(
            'SELECT id, title, category, image, subtitle, link, platforms, points, votes_count FROM ranking_items ORDER BY points DESC, votes_count DESC'
        );

        // Comprobar en qué categorías ya votó el usuario en este ciclo (1 voto por categoría)
        let hasVoted = false;
        let votedItemId = null;
        let votedItemIds = [];
        let votedCategories = [];
        try {
            const authHeader = req.headers.authorization;
            if (authHeader && authHeader.startsWith('Bearer ')) {
                const token = authHeader.split(' ')[1];
                const decoded = jwt.verify(token, JWT_SECRET);
                const userId = decoded.userId;

                const [voteRows] = await pool.query(
                    `SELECT v.item_id, i.category
                       FROM ranking_votes v JOIN ranking_items i ON i.id = v.item_id
                      WHERE v.user_id = ?`,
                    [userId]
                );

                if (voteRows.length > 0) {
                    hasVoted = true;
                    votedItemId = voteRows[0].item_id;
                    votedItemIds = voteRows.map(r => r.item_id);
                    votedCategories = [...new Set(voteRows.map(r => r.category))];
                }
            }
        } catch (authError) {
            // Ignorar errores de verificación de token para mantener la ruta pública
        }

        res.json({
            success: true,
            items,
            cycleEndsAt,
            hasVoted,
            votedItemId,
            votedItemIds,
            votedCategories
        });
    } catch (error) {
        console.error('Error fetching ranking items:', error);
        res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
};

// GET /api/rankings/history — ganadores de los ciclos anteriores
exports.getHistory = async (req, res) => {
    try {
        const [rows] = await pool.query(
            `SELECT cycle_id, title, category, image, subtitle, platforms, points, votes_count,
                    rank_in_category, cycle_started_at, cycle_ended_at
               FROM ranking_history
              WHERE is_winner = 1
              ORDER BY cycle_id DESC, category ASC`
        );

        // Agrupar por ciclo
        const cyclesMap = new Map();
        for (const r of rows) {
            if (!cyclesMap.has(r.cycle_id)) {
                cyclesMap.set(r.cycle_id, {
                    cycleId: r.cycle_id,
                    startedAt: r.cycle_started_at,
                    endedAt: r.cycle_ended_at,
                    winners: [],
                });
            }
            cyclesMap.get(r.cycle_id).winners.push({
                title: r.title, category: r.category, image: r.image,
                subtitle: r.subtitle, platforms: r.platforms,
                points: r.points, votes_count: r.votes_count,
            });
        }

        res.json({ success: true, cycles: [...cyclesMap.values()].slice(0, 6) });
    } catch (error) {
        console.error('Error fetching ranking history:', error);
        res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
};

exports.voteItem = async (req, res) => {
    try {
        const userId = req.user.id;
        const itemId = parseInt(req.params.id);

        if (!itemId) {
            return res.status(400).json({ success: false, error: 'ID de ítem inválido.' });
        }

        // El elemento debe existir en el ciclo actual
        const [itemRows] = await pool.query('SELECT category FROM ranking_items WHERE id = ?', [itemId]);
        if (itemRows.length === 0) {
            return res.status(404).json({ success: false, error: 'Ese elemento ya no está en el ranking.' });
        }

        // Un voto por categoría en cada ciclo
        const [checkRows] = await pool.query(
            `SELECT 1 FROM ranking_votes v JOIN ranking_items i ON i.id = v.item_id
              WHERE v.user_id = ? AND i.category = ?`,
            [userId, itemRows[0].category]
        );

        if (checkRows.length > 0) {
            return res.status(400).json({ success: false, error: 'Ya votaste en esta categoría durante este ciclo. Puedes votar en las otras categorías.' });
        }

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            await conn.query(
                'INSERT INTO ranking_votes (user_id, item_id) VALUES (?, ?)',
                [userId, itemId]
            );

            await conn.query(
                'UPDATE ranking_items SET points = points + 10, votes_count = votes_count + 1 WHERE id = ?',
                [itemId]
            );

            await conn.commit();
        } catch (err) {
            await conn.rollback();
            throw err;
        } finally {
            conn.release();
        }

        res.json({ success: true, message: 'Voto registrado. +10 puntos.' });

    } catch (error) {
        console.error('Error voting item:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ success: false, error: 'Ya has votado por este elemento.' });
        }
        res.status(500).json({ success: false, error: 'Internal Server Error' });
    }
};
