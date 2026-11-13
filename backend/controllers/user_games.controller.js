const { pool } = require('../config/db');

// GET /api/user-games -> lista de juegos guardados del usuario autenticado
const getUserGames = async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM user_games WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    res.json({ success: true, games: rows });
  } catch (err) {
    next(err);
  }
};

// POST /api/user-games -> guarda juego favorito
const addUserGame = async (req, res, next) => {
  try {
    let { game_id, game_name, game_image, rating, released } = req.body;

    // Validar y limpiar fecha
    let parsedReleased = null;
    if (released && released !== 'N/A' && released !== '') {
      const dateVal = new Date(released);
      if (!isNaN(dateVal.getTime())) {
        parsedReleased = dateVal.toISOString().split('T')[0];
      }
    }
    if (!parsedReleased) {
      parsedReleased = new Date().toISOString().split('T')[0];
    }

    const parsedRating = parseFloat(rating) || 0;
    const cleanGameName = game_name ? game_name.substring(0, 255) : 'Juego';
    const cleanGameImage = game_image ? game_image.substring(0, 500) : null;

    await pool.query(
      `INSERT IGNORE INTO user_games (user_id, game_id, game_name, game_image, rating, released)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [req.user.id, game_id, cleanGameName, cleanGameImage, parsedRating, parsedReleased]
    );
    res.json({ success: true, message: 'Juego añadido a tu lista' });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/user-games/:game_id -> elimina juego de la lista
const deleteUserGame = async (req, res, next) => {
  try {
    const { game_id } = req.params;
    await pool.query(
      'DELETE FROM user_games WHERE user_id = ? AND game_id = ?',
      [req.user.id, game_id]
    );
    res.json({ success: true, message: 'Juego eliminado de tu lista' });
  } catch (err) {
    next(err);
  }
};

module.exports = { getUserGames, addUserGame, deleteUserGame };
