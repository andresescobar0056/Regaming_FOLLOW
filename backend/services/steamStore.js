/**
 * services/steamStore.js
 *
 * Reemplazo de la API de RAWG usando la tienda pública de Steam
 * (no requiere cuenta ni API key).
 *
 * Todas las funciones devuelven los juegos con la MISMA forma que devolvía
 * RAWG (id, name, background_image, rating 0-5, released YYYY-MM-DD,
 * genres[{name}], platforms[{platform:{name}}], tags, etc.), así el
 * frontend funciona sin cambios.
 *
 * Fuentes:
 *  - store.steampowered.com/search/results  → listas (populares, nuevos, ofertas…)
 *  - store.steampowered.com/api/appdetails  → ficha completa (en español)
 *  - steamspy.com/api.php                   → puntuación de un juego individual
 */

const axios = require('axios');

const STORE = 'https://store.steampowered.com';
const CC = 'us';            // precios en USD (igual que CheapShark antes)
const PAGE = 25;            // Steam devuelve 25 resultados por página

const http = axios.create({
    timeout: 10000,
    headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
    },
});

// ─── Caché en memoria con TTL (guarda promesas para no duplicar peticiones) ──
const _cache = new Map();
const MAX_CACHE = 3000;

function cached(key, ttlMs, fetcher) {
    const hit = _cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.promise;

    const promise = fetcher().catch(err => {
        _cache.delete(key);
        throw err;
    });
    _cache.set(key, { promise, expiresAt: Date.now() + ttlMs });

    if (_cache.size > MAX_CACHE) {
        // Eliminar las entradas más antiguas
        const excess = _cache.size - MAX_CACHE;
        let i = 0;
        for (const k of _cache.keys()) {
            if (i++ >= excess) break;
            _cache.delete(k);
        }
    }
    return promise;
}

// ─── Limitador de concurrencia (Steam limita ~200 fichas cada 5 minutos) ─────
function createLimiter(max) {
    let active = 0;
    const queue = [];
    const next = () => {
        if (active >= max || !queue.length) return;
        active++;
        const { fn, resolve, reject } = queue.shift();
        fn().then(resolve, reject).finally(() => { active--; next(); });
    };
    return fn => new Promise((resolve, reject) => { queue.push({ fn, resolve, reject }); next(); });
}
const limit = createLimiter(4);

// Si Steam responde 429 (demasiadas peticiones) pausamos las fichas un momento
let cooldownUntil = 0;

// ─── Utilidades ──────────────────────────────────────────────────────────────
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeEntities(str) {
    if (!str) return str;
    return str
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
        .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

function slugify(str) {
    return String(str || '')
        .normalize('NFD').replace(/[̀-ͯ]/g, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const MONTHS = {
    jan: 1, ene: 1, feb: 2, mar: 3, apr: 4, abr: 4, may: 5, jun: 6, jul: 7,
    aug: 8, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dec: 12, dic: 12,
};

/** Convierte fechas de Steam ("Oct 22, 2026", "22 Oct, 2026", "24 FEB 2022") a "YYYY-MM-DD". */
function parseSteamDate(str) {
    if (!str) return null;
    const s = decodeEntities(String(str)).trim();
    const pad = n => String(n).padStart(2, '0');

    let m = s.match(/^([A-Za-zÀ-ÿ]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/);          // Oct 22, 2026
    if (m) {
        const mon = MONTHS[m[1].slice(0, 3).toLowerCase()];
        if (mon) return `${m[3]}-${pad(mon)}-${pad(m[2])}`;
    }
    m = s.match(/^(\d{1,2})\s+(?:de\s+)?([A-Za-zÀ-ÿ]+)\.?,?\s+(?:de\s+)?(\d{4})$/i); // 22 Oct, 2026 / 24 FEB 2022
    if (m) {
        const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
        if (mon) return `${m[3]}-${pad(mon)}-${pad(m[1])}`;
    }
    return null; // "2027", "Q1 2027", "To be announced", "Coming soon"…
}

/** Elimina scripts, iframes y atributos peligrosos del HTML de descripciones. */
function sanitizeHtml(html) {
    if (!html) return html;
    return String(html)
        .replace(/<(script|style|iframe|object|embed|form)[\s\S]*?<\/\1>/gi, '')
        .replace(/<(script|style|iframe|object|embed|form|link|meta)[^>]*>/gi, '')
        .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

function stripHtml(html) {
    return decodeEntities(String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
}

function parsePrice(str) {
    if (!str) return null;
    const n = parseFloat(String(str).replace(/[^0-9.]/g, ''));
    return isNaN(n) ? null : n;
}

const PLATFORM_DEFS = {
    windows: { id: 4, name: 'PC', slug: 'pc' },
    mac:     { id: 5, name: 'macOS', slug: 'macos' },
    linux:   { id: 6, name: 'Linux', slug: 'linux' },
};

// ─── Búsqueda / listas de la tienda ──────────────────────────────────────────

/** Extrae los juegos del HTML que devuelve la búsqueda de Steam. */
function parseSearchRows(html) {
    const rows = String(html || '').split('<a href=').slice(1);
    const items = [];

    for (const row of rows) {
        const get = re => { const m = row.match(re); return m ? m[1].trim() : null; };

        const appid = get(/data-ds-appid="([\d,]+)"/);
        if (!appid || appid.includes(',')) continue; // paquetes/bundles: se ignoran

        const name = decodeEntities(get(/<span class="title">([^<]*)<\/span>/));
        if (!name) continue;

        const reviews = row.match(/(\d+)% of the ([\d,]+) user reviews/);
        const platforms = ['windows', 'mac', 'linux'].filter(p =>
            row.includes(`platform_img ${p === 'windows' ? 'win' : p}`)
        );

        const discount = parseInt(get(/data-discount="(\d+)"/) || '0', 10);

        items.push({
            appid: parseInt(appid, 10),
            name,
            releasedRaw: get(/class="search_released[^"]*">([^<]*)</),
            reviewPct: reviews ? parseInt(reviews[1], 10) : null,
            reviewCount: reviews ? parseInt(reviews[2].replace(/,/g, ''), 10) : 0,
            platforms,
            capsule: get(/<div class="search_capsule"><img src="([^"]+)"/),
            discount,
            originalPrice: parsePrice(get(/class="discount_original_price">([^<]*)</)),
            finalPrice: parsePrice(get(/class="discount_final_price">([^<]*)</)),
        });
    }
    return items;
}

/**
 * Consulta la búsqueda de la tienda.
 * @param {object} params  filtros de Steam (filter, sort_by, specials, term…)
 * @param {number} start   desplazamiento
 */
function searchStore(params = {}, start = 0) {
    const qs = new URLSearchParams({
        query: '',
        infinite: '1',
        start: String(start),
        count: String(PAGE),
        cc: CC,
        l: 'english',
        category1: '998', // solo juegos (sin DLC, software ni hardware)
        ...params,
    });
    const url = `${STORE}/search/results/?${qs.toString()}`;

    return cached(`search:${url}`, 15 * 60 * 1000, () => searchLimit(async () => {
        const r = await http.get(url);
        const items = parseSearchRows(r.data?.results_html);
        // Recordar las reseñas de cada juego para que la ficha muestre la misma nota
        for (const i of items) {
            if (i.reviewPct != null) reviewCache.set(i.appid, { pct: i.reviewPct, count: i.reviewCount });
        }
        return { total: r.data?.total_count || 0, items };
    }));
}

const searchLimit = createLimiter(4);
const reviewCache = new Map(); // appid -> { pct, count }

/** Devuelve `count` juegos a partir de `start`, pidiendo varias páginas si hace falta. */
async function searchRange(params, start, count) {
    const firstPage = Math.floor(start / PAGE) * PAGE;
    const pages = [];
    for (let s = firstPage; s < start + count; s += PAGE) pages.push(searchStore(params, s));
    const results = await Promise.all(pages);

    const seen = new Set();
    const all = results.flatMap(r => r.items).filter(i => !seen.has(i.appid) && seen.add(i.appid));
    const offset = start - firstPage;
    return { total: results[0]?.total || 0, items: all.slice(offset, offset + count) };
}

// ─── Ficha de un juego ───────────────────────────────────────────────────────

/** Ficha completa de Steam en español (null si no existe). Caché 24 h. */
function getAppDetails(appid) {
    const id = parseInt(appid, 10);
    if (!id) return Promise.resolve(null);

    return cached(`app:${id}`, 24 * 60 * 60 * 1000, () => limit(async () => {
        if (Date.now() < cooldownUntil) throw new Error('Steam en pausa por límite de peticiones');
        try {
            const r = await http.get(`${STORE}/api/appdetails`, { params: { appids: id, l: 'spanish', cc: CC } });
            const entry = r.data?.[id];
            return entry?.success ? entry.data : null;
        } catch (err) {
            if (err.response?.status === 429) cooldownUntil = Date.now() + 60 * 1000;
            throw err;
        }
    }));
}

/** Puntuación (positivas/negativas) desde SteamSpy. Caché 24 h. */
function getReviewStats(appid) {
    const id = parseInt(appid, 10);
    return cached(`spy:${id}`, 24 * 60 * 60 * 1000, async () => {
        const r = await http.get('https://steamspy.com/api.php', {
            params: { request: 'appdetails', appid: id }, timeout: 6000,
        });
        const pos = r.data?.positive || 0;
        const neg = r.data?.negative || 0;
        return { positive: pos, negative: neg, total: pos + neg };
    }).catch(() => ({ positive: 0, negative: 0, total: 0 }));
}

/**
 * Puntuación real 0-5 al estilo SteamDB: parte del % de reseñas positivas de
 * Steam y lo acerca al 50 % cuando hay pocas reseñas. Así un juego con 300
 * reseñas al 99 % no supera a uno con 2 millones al 95 %.
 *   nota = media − (media − 0,5) · 2^(−log10(total + 1))
 */
/** Número de reseñas positivas (porcentaje × total). */
function positiveReviews(pct, count) {
    if (pct == null || !count) return 0;
    return Math.round((pct / 100) * count);
}

function steamRating(pct, count) {
    if (pct == null || !count) return 0;
    const avg = pct / 100;
    const score = avg - (avg - 0.5) * Math.pow(2, -Math.log10(count + 1));
    return Math.round(score * 5 * 100) / 100;
}

// ─── Conversión al formato RAWG ──────────────────────────────────────────────

/**
 * @param {object|null} item     resultado de la búsqueda (puede ser null)
 * @param {object|null} details  ficha de appdetails (puede ser null)
 * @param {object} [extra]       { reviewPct, reviewCount } si vienen de otra fuente
 */
function toRawgGame(item, details, extra = {}) {
    const id = item?.appid ?? details?.steam_appid;
    const name = item?.name || details?.name || '';

    const reviewPct = extra.reviewPct ?? item?.reviewPct ?? null;
    const reviewCount = extra.reviewCount ?? item?.reviewCount ?? 0;

    const released = parseSteamDate(item?.releasedRaw) || parseSteamDate(details?.release_date?.date);

    const platformKeys = details?.platforms
        ? Object.keys(PLATFORM_DEFS).filter(k => details.platforms[k])
        : (item?.platforms?.length ? item.platforms : ['windows']);
    const platforms = platformKeys.map(k => ({ platform: { ...PLATFORM_DEFS[k] } }));

    const genres = (details?.genres || []).map(g => ({
        id: parseInt(g.id, 10), name: g.description, slug: slugify(g.description),
    }));
    const tags = (details?.categories || []).map(c => ({
        id: c.id, name: c.description, slug: slugify(c.description), language: 'spa',
    }));

    return {
        id,
        slug: slugify(name),
        name,
        released,
        tba: !released,
        background_image: details?.header_image || item?.capsule || null,
        background_image_additional: details?.background_raw || details?.background || null,
        rating: steamRating(reviewPct, reviewCount),
        review_percent: reviewPct,
        positive_reviews: positiveReviews(reviewPct, reviewCount),
        rating_top: 5,
        ratings_count: reviewCount,
        reviews_count: reviewCount,
        added: reviewCount,
        playtime: 0,
        metacritic: details?.metacritic?.score ?? null,
        genres,
        platforms,
        parent_platforms: platforms,
        tags,
        short_screenshots: (details?.screenshots || []).slice(0, 7).map(s => ({ id: s.id, image: s.path_full })),
        esrb_rating: null,
        store_url: `https://store.steampowered.com/app/${id}/`,
    };
}

// ─── Monedas: precios reales de la tienda de Steam de cada país ──────────────
const CURRENCIES = { USD: 'us', COP: 'co', MXN: 'mx', EUR: 'es' };

function normalizeCurrency(currency) {
    const c = String(currency || 'USD').toUpperCase();
    return CURRENCIES[c] ? c : 'USD';
}

/**
 * Precios de varios juegos a la vez en la moneda pedida (una sola consulta).
 * Devuelve { appid: price_overview | null }. Caché 30 min.
 */
function getPrices(appids, currency) {
    const cc = CURRENCIES[normalizeCurrency(currency)];
    const ids = [...new Set(appids.map(Number).filter(Boolean))].sort((a, b) => a - b);
    if (!ids.length) return Promise.resolve({});

    return cached(`prices:${cc}:${ids.join(',')}`, 30 * 60 * 1000, () => limit(async () => {
        if (Date.now() < cooldownUntil) throw new Error('Steam en pausa por límite de peticiones');
        try {
            const r = await http.get(`${STORE}/api/appdetails`, {
                params: { appids: ids.join(','), filters: 'price_overview', cc },
            });
            const out = {};
            for (const id of ids) {
                const entry = r.data?.[id];
                out[id] = entry?.success ? (entry.data?.price_overview || null) : null;
            }
            return out;
        } catch (err) {
            if (err.response?.status === 429) cooldownUntil = Date.now() + 60 * 1000;
            throw err;
        }
    }));
}

/** Completa una lista de resultados de búsqueda con sus fichas y precios. */
async function hydrate(items, currency = 'USD') {
    const [details, prices] = await Promise.all([
        Promise.all(items.map(i => getAppDetails(i.appid).catch(() => null))),
        getPrices(items.map(i => i.appid), currency).catch(() => null),
    ]);

    return items.map((item, i) => {
        const game = toRawgGame(item, details[i]);
        game.is_free = !!details[i]?.is_free;

        const po = prices ? prices[item.appid] : null;
        if (po) {
            game.price = {
                currency: po.currency,
                initial: po.initial / 100,
                final: po.final / 100,
                discount: po.discount_percent,
                final_formatted: po.final_formatted,
                initial_formatted: po.initial_formatted || po.final_formatted,
            };
            if (po.discount_percent > 0) {
                game._discount = {
                    salePrice: po.final_formatted,
                    normalPrice: po.initial_formatted || po.final_formatted,
                    savings: po.discount_percent,
                    currency: po.currency,
                    dealID: null,
                };
            }
        } else if (!prices && item.discount > 0 && item.finalPrice != null) {
            // Si no se pudieron consultar los precios, usar los de la búsqueda (USD)
            game._discount = {
                salePrice: `$${item.finalPrice.toFixed(2)}`,
                normalPrice: `$${(item.originalPrice ?? item.finalPrice).toFixed(2)}`,
                savings: item.discount,
                currency: 'USD',
                dealID: null,
            };
        }
        return game;
    }).filter(g => g.name && g.background_image);
}

// ─── API pública (equivalentes a los endpoints de RAWG que usaba el proyecto) ─

// ─── Explorar: todos los órdenes trabajan sobre el mismo grupo de juegos ─────
// Los 300 juegos más vendidos de Steam ahora mismo. Así "Mejor puntuados",
// "Más recientes", "A-Z", etc. son coherentes entre sí y no aparecen juegos
// desconocidos con 20 reseñas.
const POOL_SIZE = 300;
const MIN_REVIEWS_TOP = 1000; // mínimo de reseñas para entrar en "Mejor puntuados"

async function getTopSellerPool() {
    const { items } = await searchRange({ filter: 'topsellers' }, 0, POOL_SIZE);
    return items.map((item, rank) => ({
        ...item,
        rank, // posición en ventas (0 = el más vendido)
        released: parseSteamDate(item.releasedRaw),
        score: steamRating(item.reviewPct, item.reviewCount),
        positives: positiveReviews(item.reviewPct, item.reviewCount),
    }));
}

const todayStr = () => new Date().toISOString().slice(0, 10);

const SORTERS = {
    // Más relevantes: muchas reseñas Y buenas reseñas, desempate por ventas
    popular: pool => [...pool].sort((a, b) =>
        (b.score * Math.log10(b.reviewCount + 1)) - (a.score * Math.log10(a.reviewCount + 1)) || a.rank - b.rank),

    // Mejor puntuados: más reseñas POSITIVAS primero (un juego con 1 millón de
    // positivas siempre va por encima de uno con 8), desempate por nota
    rating: pool => pool
        .filter(i => i.reviewCount >= MIN_REVIEWS_TOP)
        .sort((a, b) => b.positives - a.positives || b.score - a.score),

    // Más recientes: solo juegos ya lanzados, del más nuevo al más viejo
    released_desc: pool => pool
        .filter(i => i.released && i.released <= todayStr())
        .sort((a, b) => b.released.localeCompare(a.released) || a.rank - b.rank),

    // Más antiguos
    released_asc: pool => pool
        .filter(i => i.released && i.released <= todayStr())
        .sort((a, b) => a.released.localeCompare(b.released) || a.rank - b.rank),

    // A-Z
    name: pool => [...pool].sort((a, b) =>
        a.name.localeCompare(b.name, 'es', { sensitivity: 'base', numeric: true })),
};

/** Lista paginada para Explorar. */
async function listGames({ page = 1, pageSize = 20, sort = 'popular', currency = 'USD' } = {}) {
    const start = (Math.max(1, page) - 1) * pageSize;

    // En descuento: ofertas actuales ordenadas por ventas (más compradas primero)
    if (sort === 'discount') {
        const { total, items } = await searchRange({ specials: '1', filter: 'topsellers' }, start, pageSize);
        const games = (await hydrate(items.filter(i => i.discount > 0), currency))
            .filter(g => g._discount); // solo los que también están en oferta en esa moneda
        return { games, hasMore: start + pageSize < total };
    }

    const sorter = SORTERS[sort] || SORTERS.popular;
    const sorted = sorter(await getTopSellerPool());
    const games = await hydrate(sorted.slice(start, start + pageSize), currency);
    return { games, hasMore: start + pageSize < sorted.length };
}

/** Búsqueda por texto (equivale a GET /games?search=…). */
async function searchGames(query, pageSize = 20, currency = 'USD') {
    const { items } = await searchRange({ term: query }, 0, pageSize);
    return hydrate(items, currency);
}

const isFuture = g => !g.released || new Date(g.released) > new Date();

/** Categorías del explorador de la página principal. */
async function discover(category, size = 20, currency = 'USD') {
    switch (category) {
        case 'popular': {
            const { items } = await searchRange({ filter: 'topsellers' }, 0, size);
            return hydrate(items, currency);
        }
        case 'trending': {
            const { items } = await searchRange({ filter: 'popularnew' }, 0, size);
            return hydrate(items, currency);
        }
        case 'new': {
            const { items } = await searchRange({ filter: 'popularnew' }, 0, 50);
            const today = Date.now();
            const ninetyDays = 90 * 24 * 60 * 60 * 1000;
            const recent = items
                .map(i => ({ i, d: parseSteamDate(i.releasedRaw) }))
                .filter(x => x.d && new Date(x.d).getTime() <= today && today - new Date(x.d).getTime() <= ninetyDays)
                .sort((a, b) => b.d.localeCompare(a.d))
                .slice(0, size)
                .map(x => x.i);
            return hydrate(recent.length ? recent : items.slice(0, size), currency);
        }
        case 'top': {
            // Mismo criterio que "Mejor puntuados" en Explorar
            const best = SORTERS.rating(await getTopSellerPool()).slice(0, size);
            return hydrate(best, currency);
        }
        case 'upcoming':
            return upcoming(size, currency);
        case 'discount': {
            const { items } = await searchRange({ specials: '1', filter: 'topsellers' }, 0, 50);
            return (await hydrate(items.filter(i => i.discount > 0).slice(0, size), currency))
                .filter(g => g._discount);
        }
        default:
            return null;
    }
}

/** Próximos lanzamientos más esperados (los más deseados en Steam). */
async function upcoming(size = 12, currency = 'USD') {
    const { items } = await searchRange({ filter: 'popularwishlist' }, 0, 75);
    const now = new Date();
    const withDate = [];
    const noDate = [];
    for (const i of items) {
        const d = parseSteamDate(i.releasedRaw);
        if (d && new Date(d) > now) withDate.push(i);
        else if (!d) noDate.push(i);
    }
    // Primero los que tienen fecha confirmada (manteniendo el orden de popularidad)
    const picked = [...withDate, ...noDate].slice(0, size + 5);
    const games = await hydrate(picked, currency);
    return games.filter(isFuture).slice(0, size);
}

/** Ficha completa (equivale a GET /games/:id + /screenshots + /movies). */
async function getGame(appid) {
    // Si el juego ya apareció en una lista, usar exactamente las mismas reseñas
    // para que la nota de la ficha coincida con la de la tarjeta.
    const known = reviewCache.get(parseInt(appid, 10));
    const [details, stats] = await Promise.all([
        getAppDetails(appid),
        known ? null : getReviewStats(appid),
    ]);
    if (!details) return null;

    const reviewPct = known ? known.pct
        : (stats.total > 0 ? Math.round((stats.positive / stats.total) * 100) : null);
    const reviewCount = known ? known.count : stats.total;
    const game = toRawgGame(null, details, { reviewPct, reviewCount });

    game.description = sanitizeHtml(details.detailed_description || details.about_the_game || details.short_description || '');
    game.description_raw = stripHtml(details.short_description || details.about_the_game || '');
    game.developers = (details.developers || []).map(n => ({ name: n, slug: slugify(n) }));
    game.publishers = (details.publishers || []).map(n => ({ name: n, slug: slugify(n) }));
    game.website = details.website || game.store_url;

    const screenshots = (details.screenshots || []).map(s => ({
        id: s.id, image: s.path_full, width: 1920, height: 1080,
    }));

    const trailers = (details.movies || []).map(m => {
        const mp4 = m.mp4 || {};
        const max = mp4.max || mp4['480'] || m.hls_h264 || null;
        return {
            id: m.id,
            name: m.name,
            preview: m.thumbnail,
            data: { 480: mp4['480'] || max, max },
        };
    }).filter(t => t.data.max);

    if (trailers.length) game.clip = { clip: trailers[0].data.max, preview: trailers[0].preview };

    return { game, screenshots, trailers };
}

/**
 * Busca un juego en la tienda por nombre y devuelve { appid, name } del
 * resultado más relevante (sin pedir fichas). null si no hay resultados.
 */
async function findGame(term) {
    if (!term) return null;
    const { items } = await searchStore({ term: String(term) }, 0);
    return items.length ? { appid: items[0].appid, name: items[0].name } : null;
}

/** Datos básicos para enriquecer juegos importados de una biblioteca de Steam. */
async function getBasicInfo(appid) {
    const details = await getAppDetails(appid).catch(() => null);
    if (!details) return null;
    return {
        name: details.name,
        image: details.header_image,
        released: parseSteamDate(details.release_date?.date),
    };
}

module.exports = {
    CURRENCIES,
    normalizeCurrency,
    listGames,
    searchGames,
    discover,
    upcoming,
    getGame,
    getAppDetails,
    getReviewStats,
    getBasicInfo,
    findGame,
    toRawgGame,
    parseSteamDate,
    stripHtml,
};
