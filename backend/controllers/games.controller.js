const axios = require('axios');
const steam = require('../services/steamStore');
const { upcomingHype } = require('../services/hypeUpcoming');

// Los datos de juegos vienen de la tienda de Steam (services/steamStore.js),
// convertidos al mismo formato que devolvía RAWG para que el frontend no cambie.
// Las descripciones ya llegan en español desde Steam.

const getUpcoming = (req, res, next) => {
    try {
        const upcomingReleases = [
            { title: "Silksong", platform: "PC, Switch, Xbox", date: "2026-12-01T00:00:00" },
            { title: "GTA VI", platform: "PS5, Xbox Series", date: "2026-10-15T00:00:00" },
            { title: "Metroid Prime 4", platform: "Switch", date: "2026-11-20T00:00:00" },
            { title: "The Witcher 4", platform: "PC, PS5", date: "2027-03-01T00:00:00" }
        ];
        res.json({ success: true, games: upcomingReleases });
    } catch (error) {
        next(error);
    }
};

const getOffers = async (req, res, next) => {
    try {
        const response = await axios.get('https://www.cheapshark.com/api/1.0/deals?upperPrice=60', { timeout: 10000 });
        res.json({ success: true, deals: response.data });
    } catch (error) {
        next(error);
    }
};

const getGames = async (req, res, next) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const pageSize = 20;
        const sort = req.query.sort || 'popular';

        const currency = steam.normalizeCurrency(req.query.currency);
        const { games, hasMore } = await steam.listGames({ page, pageSize, sort, currency });
        res.json({ success: true, games, nextPage: page + 1, hasMore });
    } catch (error) {
        console.error('Error fetching games page', error.message);
        const fallbackGames = [];
        res.status(500).json({ success: false, message: 'Error obteniendo juegos', fallbackGames });
    }
};

const searchGames = async (req, res, next) => {
    try {
        const query = req.query.q || '';
        const games = await steam.searchGames(query, 20, steam.normalizeCurrency(req.query.currency));
        res.json({ success: true, games });
    } catch (error) {
        console.error('Error searching games', error.message);
        res.status(500).json({ success: false, message: 'Error en búsqueda de juegos' });
    }
};

const getGameById = async (req, res, next) => {
    try {
        const { id } = req.params;
        const result = await steam.getGame(id);

        if (!result) {
            return res.status(404).json({ success: false, message: 'Juego no encontrado' });
        }

        res.json({
            success: true,
            game: result.game,
            screenshots: result.screenshots,
            trailers: result.trailers
        });
    } catch (error) {
        console.error('Error fetching game by id', error.message);
        res.status(500).json({ success: false, message: 'Error obteniendo detalles del juego' });
    }
};

const getPopularGames = async (req, res, next) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const { games } = await steam.listGames({ page, pageSize: 20, sort: 'popular', currency: steam.normalizeCurrency(req.query.currency) });
        res.json(games);
    } catch (error) {
        console.error('Error fetching popular games', error.message);
        res.status(500).json([]);
    }
};

// ── Endpoint unificado para el selector de categorías del explorador ──────────
const discoverGames = async (req, res, next) => {
    const { category } = req.params;
    const PAGE_SIZE = 20;

    try {
        const games = await steam.discover(category, PAGE_SIZE, steam.normalizeCurrency(req.query.currency));
        if (games === null) {
            return res.status(400).json({ success: false, message: 'Categoría no válida' });
        }
        res.json({ success: true, games });
    } catch (error) {
        console.error(`Error in discoverGames [${category}]:`, error.message);
        res.status(500).json({ success: false, games: [], message: 'Error obteniendo juegos' });
    }
};

const getUpcomingGames = async (req, res, next) => {
    try {
        // Los 12 próximos lanzamientos más esperados de cualquier plataforma (RAWG);
        // si RAWG falla, se usan los más deseados de Steam (solo PC).
        let games;
        try {
            games = await upcomingHype(12);
        } catch (e) {
            console.warn('RAWG no disponible para próximos lanzamientos:', e.message);
            games = await steam.upcoming(12, steam.normalizeCurrency(req.query.currency));
        }
        res.json({ success: true, games });
    } catch (error) {
        console.error('Error fetching upcoming games', error.message);
        res.status(500).json({ success: false, games: [] });
    }
};

module.exports = {
    getUpcoming,
    getOffers,
    getGames,
    searchGames,
    getGameById,
    getPopularGames,
    getUpcomingGames,
    discoverGames,
};
