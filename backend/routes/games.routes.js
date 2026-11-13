const express = require('express');
const router = express.Router();
const { 
    getUpcomingGames, 
    getOffers, 
    getGames, 
    searchGames, 
    getGameById, 
    getPopularGames,
    discoverGames,
} = require('../controllers/games.controller');
const { getFeatured } = require('../controllers/featured.controller');

// Endpoints
router.get('/popular', getPopularGames);           // GET /api/games/popular
router.get('/upcoming', getUpcomingGames);         // GET /api/games/upcoming
router.get('/offers', getOffers);                  // GET /api/games/offers
router.get('/search', searchGames);                // GET /api/games/search
router.get('/featured', getFeatured);              // GET /api/games/featured
router.get('/discover/:category', discoverGames);  // GET /api/games/discover/:category
router.get('/:id', getGameById);                   // GET /api/games/:id
router.get('/', getGames);                         // GET /api/games

module.exports = router;
