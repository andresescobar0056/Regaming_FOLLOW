const { pool } = require('../config/db');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/jwt');
const steam = require('../services/steamStore');
const characters = require('../services/characters');

const FALLBACK_GAMES = [
    { name: "The Witcher 3: Wild Hunt", image: "https://media.rawg.io/media/games/618/618c2031a07bbff6b4f611f10b6bcdbc.jpg" },
    { name: "Grand Theft Auto V", image: "https://media.rawg.io/media/games/456/456fc5a11f81d78612148a9c28979d1e.jpg" },
    { name: "Portal 2", image: "https://media.rawg.io/media/games/328/328361590d7b409edeb173cc3110547f.jpg" },
    { name: "Counter-Strike: Global Offensive", image: "https://media.rawg.io/media/games/736/736194a1d1e4e38608f5b8edd1690640.jpg" },
    { name: "Tomb Raider (2013)", image: "https://media.rawg.io/media/games/021/02184bae5104ced0f2ea63db90a48f02.jpg" },
    { name: "The Elder Scrolls V: Skyrim", image: "https://media.rawg.io/media/games/7a2/7a211ae2e670d1ec2629c0a850d8d4c6.jpg" },
    { name: "Red Dead Redemption 2", image: "https://media.rawg.io/media/games/511/511a4307d0055e2672c3fc31b1499d27.jpg" },
    { name: "Left 4 Dead 2", image: "https://media.rawg.io/media/games/198/198157c7738987974e81b5c4c3cfc297.jpg" },
    { name: "BioShock Infinite", image: "https://media.rawg.io/media/games/fc1/fc150dc6dca947fd63f27134b91a0240.jpg" }
];

// ─── Composición de cada ciclo (3 días) ──────────────────────────────────────
const CYCLE_LAYOUT = {
    juegos: 8,      // mejor puntuados de Steam, variados por género
    personajes: 6,  // protagonistas de franquicias grandes (Wikidata/Wikipedia)
    estrenos: 4,    // lanzamientos populares de los últimos 90 días
    proximos: 4,    // próximos lanzamientos más deseados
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

/** Elige `count` juegos al azar evitando repetir demasiado el mismo género. */
function pickVaried(games, count, maxPerGenre = 2, exclude = new Set()) {
    const perGenre = new Map();
    const picked = [];
    const candidates = shuffle(games).filter(g => g.name && g.background_image);

    // 1ª pasada: respetar el límite por género para dar variedad
    for (const g of candidates) {
        if (picked.length >= count) break;
        if (exclude.has(g.id)) continue;
        const genre = g.genres?.[0]?.name || 'Otro';
        if ((perGenre.get(genre) || 0) >= maxPerGenre) continue;
        perGenre.set(genre, (perGenre.get(genre) || 0) + 1);
        picked.push(g);
        exclude.add(g.id);
    }
    // 2ª pasada: si faltan, completar con los demás (aunque repitan género)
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
const gameItem = (g, category, subtitle) => ({
    title: g.name,
    category,
    image: g.background_image,
    subtitle,
    link: `game-details.html?id=${g.id}`,
});

/** Arma todos los elementos del nuevo ciclo. Cada categoría falla por separado. */
async function buildCycleItems() {
    const items = [];
    const used = new Set();

    // Juegos: 80 mejor puntuados (4 páginas) → 8 al azar, máximo 2 por género
    try {
        const pages = await Promise.all([1, 2, 3, 4].map(page =>
            steam.listGames({ page, pageSize: 20, sort: 'rating' }).then(r => r.games).catch(() => [])));
        for (const g of pickVaried(pages.flat(), CYCLE_LAYOUT.juegos, 2, used)) {
            const genre = g.genres?.[0]?.name;
            items.push(gameItem(g, 'juegos', [genre, year(g.released)].filter(Boolean).join(' · ')));
        }
    } catch (e) { console.warn('Ranking: juegos no disponibles:', e.message); }

    // Estrenos recientes
    try {
        const recent = await steam.discover('new', 20);
        for (const g of pickVaried(recent, CYCLE_LAYOUT.estrenos, 2, used)) {
            items.push(gameItem(g, 'estrenos', g.released ? `Estreno · ${fmtDate(g.released)}` : 'Estreno'));
        }
    } catch (e) { console.warn('Ranking: estrenos no disponibles:', e.message); }

    // Próximos más esperados
    try {
        const next = await steam.upcoming(12);
        for (const g of pickVaried(next, CYCLE_LAYOUT.proximos, 2, used)) {
            items.push(gameItem(g, 'proximos', g.released ? `Sale el ${fmtDate(g.released)}` : 'Fecha por anunciar'));
        }
    } catch (e) { console.warn('Ranking: próximos no disponibles:', e.message); }

    // Personajes protagonistas
    try {
        for (const c of await characters.randomCharacters(CYCLE_LAYOUT.personajes)) {
            items.push({
                title: c.name,
                category: 'personajes',
                image: c.image,
                subtitle: c.game ? `De: ${c.game}` : 'Protagonista',
                link: c.detailUrl,
            });
        }
    } catch (e) { console.warn('Ranking: personajes no disponibles:', e.message); }

    // Si Steam no respondió nada, usar los juegos de respaldo
    if (!items.some(i => i.category === 'juegos')) {
        for (const g of shuffle(FALLBACK_GAMES)) {
            items.push({ title: g.name, category: 'juegos', image: g.image, subtitle: null, link: null });
        }
    }
    return items;
}

// Columnas extra (subtítulo y enlace). MariaDB admite ADD COLUMN IF NOT EXISTS.
let schemaReady = false;
async function ensureSchema() {
    if (schemaReady) return;
    try {
        await pool.query(
            `ALTER TABLE ranking_items
                ADD COLUMN IF NOT EXISTS subtitle VARCHAR(255) NULL,
                ADD COLUMN IF NOT EXISTS link VARCHAR(500) NULL`
        );
    } catch (e) {
        console.warn('No se pudieron agregar columnas al ranking:', e.message);
    }
    schemaReady = true;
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
        const newItems = await buildCycleItems();

        // Si alguna API falló y faltan categorías, el ciclo dura solo 2 horas
        // para volver a intentarlo pronto (en vez de quedar incompleto 3 días).
        const complete = Object.keys(CYCLE_LAYOUT).every(cat => newItems.some(i => i.category === cat));
        const duration = complete ? 'INTERVAL 3 DAY' : 'INTERVAL 2 HOUR';
        if (!complete) console.warn('Ciclo de ranking incompleto; se reintentará en 2 horas.');

        const conn = await pool.getConnection();
        try {
            await conn.beginTransaction();

            await conn.query('DELETE FROM ranking_votes');
            await conn.query('DELETE FROM ranking_items');
            await conn.query(
                `INSERT INTO ranking_cycles (started_at, ends_at) VALUES (NOW(), DATE_ADD(NOW(), ${duration}))`
            );

            for (const it of shuffle(newItems)) {
                await conn.query(
                    'INSERT INTO ranking_items (title, category, image, subtitle, link, points, votes_count) VALUES (?, ?, ?, ?, ?, 0, 0)',
                    [it.title.substring(0, 255), it.category, String(it.image).substring(0, 500),
                     it.subtitle ? String(it.subtitle).substring(0, 255) : null,
                     it.link ? String(it.link).substring(0, 500) : null]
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
            'SELECT id, title, category, image, subtitle, link, points, votes_count FROM ranking_items ORDER BY points DESC, votes_count DESC'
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
                const secret = JWT_SECRET;
                const decoded = jwt.verify(token, secret);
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
