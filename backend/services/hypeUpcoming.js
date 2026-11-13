const axios = require('axios');

// Próximos lanzamientos más esperados de TODAS las plataformas (PS5, Xbox,
// Nintendo, PC). Steam solo conoce juegos de PC, así que aquí se usa RAWG,
// ordenando por "added" (cuántos usuarios lo tienen en sus listas = hype).
// Los datos ya llegan con la forma que espera el frontend.

const CACHE_MS = 6 * 60 * 60 * 1000; // 6 h
let cache = { at: 0, games: null };

function isoDate(d) {
    return d.toISOString().slice(0, 10);
}

async function upcomingHype(size = 12) {
    if (cache.games && Date.now() - cache.at < CACHE_MS) {
        return cache.games.slice(0, size);
    }

    const key = process.env.RAWG_API_KEY;
    if (!key) throw new Error('Falta RAWG_API_KEY');

    const from = new Date();
    from.setDate(from.getDate() + 1);
    const to = new Date(from);
    to.setFullYear(to.getFullYear() + 2);

    const { data } = await axios.get('https://api.rawg.io/api/games', {
        timeout: 15000,
        params: {
            key,
            dates: `${isoDate(from)},${isoDate(to)}`,
            ordering: '-added',
            page_size: 40,
        },
    });

    const games = (data.results || [])
        .filter(g => g.background_image)
        .map(g => ({
            id: g.id,
            slug: g.slug,
            name: g.name,
            background_image: g.background_image,
            released: g.released,
            // RAWG pone el 31 de diciembre cuando solo se conoce el año
            year_only: !!(g.released && g.released.endsWith('-12-31')),
            platforms: g.platforms || [],
            hype: g.added,
        }));

    cache = { at: Date.now(), games };
    return games.slice(0, size);
}

module.exports = { upcomingHype };
