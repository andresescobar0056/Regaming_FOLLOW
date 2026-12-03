/**
 * services/rawgGames.js
 *
 * Fuente MULTIPLATAFORMA de candidatos para el ranking, usando RAWG.
 * A diferencia de Steam (solo PC), RAWG conoce PlayStation, Xbox y Nintendo.
 *
 * - Excluye juegos exclusivos de móvil (Android / iOS): solo se piden juegos
 *   que tengan versión en PC, PlayStation, Xbox o Nintendo (parent_platforms).
 * - Devuelve cada juego con `families` = las plataformas "grandes" en las que
 *   está, para pintar los iconos en el frontend.
 * - Caché en memoria con TTL para respetar los límites de la API.
 *
 * Requiere la variable de entorno RAWG_API_KEY (protegida en el backend).
 */
const axios = require('axios');

const API = 'https://api.rawg.io/api/games';

// parent_platforms de RAWG → familia nuestra. Solo estas cuentan para iconos.
// 1=PC, 2=PlayStation, 3=Xbox, 7=Nintendo  (4=iOS y 8=Android se excluyen)
const FAMILY_BY_PARENT = { 1: 'pc', 2: 'playstation', 3: 'xbox', 7: 'nintendo' };
const BIG_FOUR = '1,2,3,7';

const http = axios.create({
    timeout: 15000,
    headers: { 'Accept': 'application/json' },
});

// ─── Caché en memoria con TTL ────────────────────────────────────────────────
const _cache = new Map();
function cached(key, ttlMs, fetcher) {
    const hit = _cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.promise;
    const promise = fetcher().catch(err => { _cache.delete(key); throw err; });
    _cache.set(key, { promise, expiresAt: Date.now() + ttlMs });
    return promise;
}

function requireKey() {
    const key = process.env.RAWG_API_KEY;
    if (!key) throw new Error('Falta RAWG_API_KEY');
    return key;
}

const isoDate = d => d.toISOString().slice(0, 10);
const todayStr = () => new Date().toISOString().slice(0, 10);

/** Familias "grandes" (PC/PS/Xbox/Nintendo) en las que está el juego. */
function familiesOf(g) {
    const parents = g.parent_platforms || [];
    const fams = new Set();
    for (const p of parents) {
        const fam = FAMILY_BY_PARENT[p.platform?.id];
        if (fam) fams.add(fam);
    }
    return [...fams];
}

/** Normaliza un juego de RAWG a la forma que usa el ranking. */
function normalize(g) {
    return {
        id: g.id,
        name: g.name,
        released: g.released || null,
        background_image: g.background_image || null,
        genres: (g.genres || []).map(x => ({ name: x.name })),
        families: familiesOf(g),
        added: g.added || 0,
        rating: g.rating || 0,
        metacritic: g.metacritic || null,
    };
}

/**
 * Pide juegos a RAWG con filtros y devuelve una lista normalizada.
 * Siempre restringe a PC/PS/Xbox/Nintendo (excluye exclusivos de móvil).
 */
async function fetchPool({ ordering = '-added', dates = null, pages = 2, cacheKey, ttl = 6 * 60 * 60 * 1000 }) {
    const key = requireKey();
    return cached(`pool:${cacheKey || ordering + ':' + dates}`, ttl, async () => {
        const out = [];
        const seen = new Set();
        for (let page = 1; page <= pages; page++) {
            const params = {
                key,
                ordering,
                parent_platforms: BIG_FOUR,
                page_size: 40,
                page,
            };
            if (dates) params.dates = dates;
            const { data } = await http.get(API, { params });
            for (const g of (data.results || [])) {
                if (seen.has(g.id)) continue;
                seen.add(g.id);
                const n = normalize(g);
                // Debe tener imagen, nombre y al menos una plataforma grande
                if (n.name && n.background_image && n.families.length) out.push(n);
            }
            if (!data.next) break; // no hay más páginas
        }
        return out;
    });
}

/** Juegos populares/reconocidos ya lanzados (los que más gente tiene = popularidad). */
async function popularGames() {
    const pool = await fetchPool({ ordering: '-added', pages: 3, cacheKey: 'popular' });
    const today = todayStr();
    return pool.filter(g => g.released && g.released <= today);
}

/** Estrenos recientes con repercusión (últimos 120 días, por popularidad). */
async function recentReleases() {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 120);
    const pool = await fetchPool({
        ordering: '-added',
        dates: `${isoDate(from)},${isoDate(to)}`,
        pages: 2,
        cacheKey: 'recent',
        ttl: 3 * 60 * 60 * 1000,
    });
    const today = todayStr();
    return pool.filter(g => g.released && g.released <= today);
}

/** Próximos lanzamientos más esperados (de mañana hasta +2 años, por hype). */
async function upcomingGames() {
    const from = new Date();
    from.setDate(from.getDate() + 1);
    const to = new Date(from);
    to.setFullYear(to.getFullYear() + 2);
    const pool = await fetchPool({
        ordering: '-added',
        dates: `${isoDate(from)},${isoDate(to)}`,
        pages: 2,
        cacheKey: 'upcoming',
    });
    const today = todayStr();
    return pool.filter(g => !g.released || g.released > today);
}

module.exports = { popularGames, recentReleases, upcomingGames, familiesOf, normalize };
