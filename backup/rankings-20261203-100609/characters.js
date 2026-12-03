/**
 * services/characters.js
 *
 * Personajes destacados obtenidos de APIs abiertas (sin cuenta ni API key):
 *  - Wikidata (query.wikidata.org)  → grupo de protagonistas de videojuegos
 *  - Wikipedia (es / en)            → foto y descripción
 *  - Tienda de Steam                → juego al que lleva "Ver juego"
 *
 * Criterio del grupo:
 *  - Personaje jugable o protagonista.
 *  - Nacido en un videojuego o en una saga de videojuegos (no héroes de cómic).
 *  - Sin jefes, antagonistas ni personajes no jugables.
 *  - Con artículo en al menos 10 idiomas (= franquicia grande y conocida).
 */

const axios = require('axios');
const { translate } = require('@vitalets/google-translate-api');
const steam = require('./steamStore');

const http = axios.create({
    timeout: 30000,
    headers: { 'User-Agent': 'RegamingApp/1.0 (personal project)' },
});

const SPARQL = 'https://query.wikidata.org/sparql';
const MIN_LANGUAGES = 10;
const POOL_TTL = 24 * 60 * 60 * 1000;      // el grupo se renueva cada día
const CHARACTER_TTL = 24 * 60 * 60 * 1000; // cada personaje armado se guarda un día

// ─── Consultas a Wikidata ────────────────────────────────────────────────────

// Paso 1: ids de protagonistas de videojuegos (rápido)
const POOL_QUERY = `
SELECT ?c (MAX(?sl) AS ?links) WHERE {
  { ?c wdt:P31 wd:Q1062345 } UNION { ?c wdt:P31 wd:Q215972 }
  UNION { ?c wdt:P2868 wd:Q215972 } UNION { ?c wdt:P2868 wd:Q1062345 }
  { ?c wdt:P4584 ?f . ?f wdt:P31/wdt:P279* wd:Q7889 }
  UNION
  { ?c wdt:P8345 ?fr . ?fr wdt:P31/wdt:P279* wd:Q7058673 .
    FILTER NOT EXISTS { ?c wdt:P4584 ?f2 . FILTER NOT EXISTS { ?f2 wdt:P31/wdt:P279* wd:Q7889 } } }
  FILTER NOT EXISTS { VALUES ?badRole { wd:Q468388 wd:Q466466 wd:Q245204 } ?c wdt:P2868 ?badRole . }
  ?c wikibase:sitelinks ?sl . FILTER(?sl >= ${MIN_LANGUAGES})
} GROUP BY ?c`;
// Q1062345 personaje jugable · Q215972 protagonista · Q7889 videojuego
// Q7058673 saga de videojuegos · Q468388 jefe · Q466466 PNJ · Q245204 antagonista

// Paso 2: detalles de esos ids (nombre, artículos, saga, juegos con id de Steam)
const detailsQuery = ids => `
SELECT ?c ?labelEs ?labelEn ?eswiki ?enwiki ?franchiseLabel ?firstLabel ?steamId ?steamGameLabel WHERE {
  VALUES ?c { ${ids.map(id => `wd:${id}`).join(' ')} }
  OPTIONAL { ?c rdfs:label ?labelEs . FILTER(LANG(?labelEs) = 'es') }
  OPTIONAL { ?c rdfs:label ?labelEn . FILTER(LANG(?labelEn) = 'en') }
  OPTIONAL { ?a schema:about ?c ; schema:isPartOf <https://es.wikipedia.org/> ; schema:name ?eswiki . }
  OPTIONAL { ?b schema:about ?c ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?enwiki . }
  OPTIONAL { ?c wdt:P8345 ?fr . ?fr rdfs:label ?franchiseLabel . FILTER(LANG(?franchiseLabel) = 'en') }
  OPTIONAL { ?c wdt:P4584 ?fa . ?fa rdfs:label ?firstLabel . FILTER(LANG(?firstLabel) = 'en') }
  OPTIONAL {
    ?c wdt:P1441|wdt:P4584 ?g . ?g wdt:P1733 ?steamId .
    ?g rdfs:label ?steamGameLabel . FILTER(LANG(?steamGameLabel) = 'en')
  }
}`;

async function sparql(query, attempt = 0) {
    try {
        const r = await http.post(SPARQL, new URLSearchParams({ query }).toString(), {
            headers: {
                'Accept': 'application/sparql-results+json',
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            timeout: 60000,
        });
        return r.data?.results?.bindings || [];
    } catch (err) {
        // Fallos momentáneos de Wikidata (429/5xx): reintentar un par de veces
        const status = err.response?.status;
        if (attempt < 2 && (!status || status === 429 || status >= 500)) {
            await new Promise(r => setTimeout(r, (attempt + 1) * 5000));
            return sparql(query, attempt + 1);
        }
        throw err;
    }
}

const qid = uri => String(uri).split('/').pop();

// ─── Grupo de personajes (caché de un día; se conserva el último si falla) ───
let pool = null;
let poolExpiresAt = 0;
let poolLoading = null;

async function loadPool() {
    const ids = (await sparql(POOL_QUERY)).map(b => qid(b.c.value));
    if (!ids.length) throw new Error('Wikidata no devolvió personajes');

    const byId = new Map();
    for (const b of await sparql(detailsQuery(ids))) {
        const id = qid(b.c.value);
        const e = byId.get(id) || {
            id, name: null, nameEn: null, eswiki: null, enwiki: null,
            franchise: null, firstGame: null, steamGames: new Map(),
        };
        if (b.labelEs) e.name = b.labelEs.value;
        if (b.labelEn) e.nameEn = b.labelEn.value;
        if (b.eswiki) e.eswiki = b.eswiki.value;
        if (b.enwiki) e.enwiki = b.enwiki.value;
        if (b.franchiseLabel) e.franchise = b.franchiseLabel.value;
        if (b.firstLabel) e.firstGame = b.firstLabel.value;
        if (b.steamId && /^\d+$/.test(b.steamId.value)) {
            e.steamGames.set(parseInt(b.steamId.value, 10), b.steamGameLabel?.value || null);
        }
        byId.set(id, e);
    }

    // Solo personajes con artículo en Wikipedia (de ahí salen foto y descripción)
    const entries = [...byId.values()]
        .filter(e => e.eswiki || e.enwiki)
        .map(e => ({ ...e, name: e.name || e.nameEn }));

    await attachWikipedia(entries);

    // Quedan los que tienen descripción e imagen en algún idioma
    return entries
        .filter(e => {
            const w = e.wiki.es || e.wiki.en;
            return (e.wiki.es?.extract || e.wiki.en?.extract) && (e.wiki.es?.image || e.wiki.en?.image || e.steamGames.size) && w;
        })
        .sort((a, b) => a.id.localeCompare(b.id)); // orden estable
}

async function getPool() {
    if (pool && Date.now() < poolExpiresAt) return pool;
    if (!poolLoading) {
        poolLoading = loadPool()
            .then(p => { pool = p; poolExpiresAt = Date.now() + POOL_TTL; return p; })
            .catch(err => {
                console.warn('No se pudo cargar el grupo de personajes de Wikidata:', err.message);
                if (pool) { poolExpiresAt = Date.now() + 60 * 60 * 1000; return pool; } // reintentar en 1 h
                throw err;
            })
            .finally(() => { poolLoading = null; });
    }
    return poolLoading;
}

// ─── Wikipedia: foto y descripción (en lotes, para respetar sus límites) ─────

const sleep = ms => new Promise(r => setTimeout(r, ms));

/** GET a la API de Wikipedia; si responde 429 espera lo que indica y reintenta. */
async function wikiGet(lang, params, attempt = 0) {
    try {
        const r = await http.get(`https://${lang}.wikipedia.org/w/api.php`, { params });
        return r.data;
    } catch (err) {
        if (err.response?.status === 429 && attempt < 3) {
            const wait = (parseInt(err.response.headers['retry-after'], 10) || 10) * 1000;
            await sleep(Math.min(wait, 30000));
            return wikiGet(lang, params, attempt + 1);
        }
        throw err;
    }
}

/**
 * Descripción, imagen y enlace de varios artículos a la vez.
 * Devuelve Map(tituloPedido -> { extract, image, url }).
 */
async function wikiBatch(lang, titles) {
    const out = new Map();
    const unique = [...new Set(titles.filter(Boolean))];

    for (let i = 0; i < unique.length; i += 20) { // extracts admite hasta 20 por pedido
        const chunk = unique.slice(i, i + 20);
        const data = await wikiGet(lang, {
            action: 'query', format: 'json', redirects: 1, titles: chunk.join('|'),
            prop: 'extracts|pageimages|info', inprop: 'url',
            exintro: 1, explaintext: 1, exlimit: 20,
            piprop: 'thumbnail', pithumbsize: 960, pilicense: 'any', pilimit: 50,
        });
        const q = data?.query || {};

        // Seguir normalizaciones y redirecciones hasta el título final
        const hop = new Map();
        for (const n of q.normalized || []) hop.set(n.from, n.to);
        for (const r of q.redirects || []) hop.set(r.from, r.to);
        const byTitle = new Map(Object.values(q.pages || {}).map(p => [p.title, p]));

        for (const asked of chunk) {
            let t = asked;
            for (let k = 0; k < 3 && hop.has(t); k++) t = hop.get(t);
            const page = byTitle.get(t);
            if (!page || page.missing !== undefined) continue;
            out.set(asked, {
                extract: (page.extract || '').trim(),
                image: page.thumbnail?.source || null,
                url: page.fullurl || `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(t)}`,
            });
        }
        if (i + 20 < unique.length) await sleep(1000); // pausa amable entre lotes
    }
    return out;
}

/** Agrega a cada personaje sus datos de Wikipedia (español; inglés si falta). */
async function attachWikipedia(entries) {
    const es = await wikiBatch('es', entries.map(e => e.eswiki)).catch(err => {
        console.warn('Wikipedia (es) no disponible:', err.message);
        return new Map();
    });
    // Inglés para todos: su imagen suele ser el arte oficial del personaje
    // (la Wikipedia en español solo admite imágenes libres: íconos, cosplays…)
    const en = await wikiBatch('en', entries.map(e => e.enwiki)).catch(err => {
        console.warn('Wikipedia (en) no disponible:', err.message);
        return new Map();
    });
    for (const e of entries) {
        e.wiki = {
            es: (e.eswiki && es.get(e.eswiki)) || null,
            en: (e.enwiki && en.get(e.enwiki)) || null,
        };
    }
    return entries;
}

/** Recorta el texto a ~650 caracteres terminando en un punto. */
function shorten(text, max = 650) {
    const clean = String(text || '')
        .replace(/[​-‏⁠﻿]/g, '')                        // caracteres invisibles
        .replace(/\s*\([^)]*[぀-ヿ㐀-鿿가-힯][^)]*\)/g, '') // (カービィ, Kābī?)
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;:])/g, '$1')
        .trim();
    if (clean.length <= max) return clean;
    const cut = clean.slice(0, max);
    const lastDot = cut.lastIndexOf('. ');
    return (lastDot > 200 ? cut.slice(0, lastDot + 1) : cut.trim() + '…');
}

async function toSpanish(text) {
    try { return (await translate(text, { to: 'es' })).text; } catch { return text; }
}

// ─── Juego de Steam para el botón "Ver juego" ────────────────────────────────

async function resolveSteamGame(entry) {
    // 1) Juegos donde aparece según Wikidata (más nuevos primero), validados en Steam
    const candidates = [...entry.steamGames.keys()].sort((a, b) => b - a).slice(0, 4);
    for (const appid of candidates) {
        const details = await steam.getAppDetails(appid).catch(() => null);
        if (details && details.type === 'game') return { appid, name: details.name };
    }
    // 2) Buscar en la tienda por la saga o el juego de su primera aparición,
    //    aceptando solo resultados cuyo nombre coincida de verdad
    for (const term of [entry.franchise, entry.firstGame]) {
        const found = await steam.findGame(term).catch(() => null);
        if (found && namesMatch(term, found.name)) return found;
    }
    return null;
}

const normalizeName = s => String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[™®©]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** ¿El juego encontrado corresponde al nombre buscado? (evita coincidencias falsas) */
function namesMatch(term, found) {
    const a = normalizeName(term);
    const b = normalizeName(found);
    if (!a || !b) return false;
    if (a.includes(b) || b.includes(a)) return true;
    const ta = new Set(a.split(' ').filter(w => w.length > 2));
    const tb = b.split(' ').filter(w => w.length > 2);
    if (!ta.size || !tb.length) return false;
    // Todas las palabras importantes del nombre buscado deben estar en el encontrado
    const foundWords = new Set(tb);
    return [...ta].every(w => foundWords.has(w));
}

// ─── Elección de imagen ──────────────────────────────────────────────────────
// Las imágenes subidas directamente a la Wikipedia en inglés (/wikipedia/en/)
// son el arte oficial del personaje. Las de Wikimedia Commons suelen ser
// fotos, cosplays o logos, así que van al final.
const isOfficialArt = url => !!url && url.includes('/wikipedia/en/');
const looksBad = url => !!url && /logo|cosplay|icon|wordmark|signature/i.test(url.split('?')[0].split('/').pop());

/** ¿Existe la imagen? (HEAD rápido) */
async function imageExists(url) {
    try {
        const r = await http.head(url, { timeout: 8000, validateStatus: () => true });
        return r.status === 200;
    } catch { return false; }
}

async function pickImage(enImage, esImage, game) {
    if (isOfficialArt(enImage) && !looksBad(enImage)) return enImage;

    // Portada vertical del juego en Steam (suele mostrar al protagonista)
    if (game) {
        const steamArt = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.appid}/library_600x900_2x.jpg`;
        if (await imageExists(steamArt)) return steamArt;
    }

    for (const url of [enImage, esImage]) {
        if (url && !looksBad(url)) return url;
    }
    return null; // solo hay logos/cosplays: mejor destacar a otro personaje
}

// ─── Personaje completo (caché por personaje) ────────────────────────────────
const built = new Map(); // id -> { data, expiresAt }

async function buildCharacter(entry) {
    const hit = built.get(entry.id);
    if (hit && Date.now() < hit.expiresAt) return hit.data;

    const { es, en } = entry.wiki || {};
    const game = await resolveSteamGame(entry).catch(() => null);

    let description = es?.extract || '';
    if (!description && en?.extract) description = await toSpanish(shorten(en.extract));
    description = shorten(description);

    const image = await pickImage(en?.image, es?.image, game);

    if (!image || !description) {
        // sin foto o sin texto no se destaca
        throw new Error(`sin ${!image ? 'imagen' : 'descripción'} (es:${!!es} en:${!!en} juego:${!!game})`);
    }

    const gameName = game?.name || entry.franchise || entry.firstGame || null;
    const data = {
        type: 'character',
        name: entry.name,
        image,
        game: gameName,
        gameRawgId: game ? game.appid : null, // appid de Steam (nombre de campo conservado)
        role: 'Protagonista',
        description,
        detailUrl: game ? `game-details.html?id=${game.appid}` : (es?.url || en?.url),
        ctaLabel: game ? 'Ver juego' : 'Ver en Wikipedia',
        source: 'Wikipedia',
        sourceUrl: es?.url || en?.url || null, // atribución (licencia CC BY-SA)
    };
    built.set(entry.id, { data, expiresAt: Date.now() + CHARACTER_TTL });
    return data;
}

// ─── Selección aleatoria por turno ───────────────────────────────────────────

/** Número pseudoaleatorio estable a partir del turno (todos ven el mismo). */
function seededIndex(seed, length) {
    let x = (seed * 2654435761) >>> 0;
    x ^= x >>> 16; x = Math.imul(x, 2246822507) >>> 0;
    x ^= x >>> 13; x = Math.imul(x, 3266489909) >>> 0;
    x ^= x >>> 16;
    return (x >>> 0) % length; // >>> 0: siempre positivo
}

const NO_REPEAT = 5; // no repetir ninguno de los últimos 5 turnos

/** Índice elegido para un turno, saltando los usados en los turnos anteriores. */
function indexForSlot(slot, length, depth = 0) {
    let index = seededIndex(slot, length);
    if (depth >= NO_REPEAT || length <= NO_REPEAT) return index;
    const recent = new Set();
    for (let k = 1; k <= NO_REPEAT; k++) recent.add(indexForSlot(slot - k, length, depth + NO_REPEAT));
    while (recent.has(index)) index = (index + 1) % length;
    return index;
}

/**
 * Devuelve el personaje destacado del turno `slot`: elegido al azar del grupo,
 * sin repetir los de los turnos recientes. Si uno falla, prueba el siguiente.
 */
async function featuredCharacter(slot) {
    const list = await getPool();
    if (!list.length) throw new Error('Grupo de personajes vacío');

    const index = indexForSlot(slot, list.length);

    for (let tries = 0; tries < Math.min(6, list.length); tries++) {
        const entry = list[(index + tries) % list.length];
        const data = await buildCharacter(entry).catch(err => {
            console.warn(`Personaje destacado "${entry.name}" omitido:`, err.message);
            return null;
        });
        if (data) return data;
    }
    throw new Error('No se pudo armar ningún personaje');
}

/**
 * Devuelve `count` protagonistas distintos elegidos al azar (para el ranking).
 * Omite los que no tengan foto o descripción.
 */
async function randomCharacters(count) {
    const list = [...await getPool()];
    for (let i = list.length - 1; i > 0; i--) { // mezcla Fisher-Yates
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
    }
    const out = [];
    for (const entry of list) {
        if (out.length >= count) break;
        const data = await buildCharacter(entry).catch(() => null);
        if (data) out.push(data);
    }
    return out;
}

module.exports = { featuredCharacter, randomCharacters, getPool };
