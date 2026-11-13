const { pool } = require('../config/db');
const { createNotification } = require('./notifications.controller');

// GET /api/clips
const getAllClips = async (req, res, next) => {
    try {
        const { game } = req.query;
        let query = `
            SELECT 
                c.id, c.video_url, c.title, c.game_name, c.views, c.created_at,
                c.user_id, u.username, u.profile_image,
                (SELECT COUNT(*) FROM clip_likes WHERE clip_id = c.id) as likes_count,
                (SELECT COUNT(*) FROM clip_comments WHERE clip_id = c.id) as comments_count
            FROM clips c
            INNER JOIN users u ON c.user_id = u.id
        `;
        const params = [];

        if (game) {
            query += ' WHERE c.game_name = ?';
            params.push(game);
        }
        query += ' ORDER BY c.created_at DESC';

        const [rows] = await pool.query(query, params);
        res.json({ success: true, clips: rows });
    } catch (error) {
        next(error);
    }
};

// POST /api/clips
const uploadClip = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No se subió ningún video' });
        }

        const { title, game_name } = req.body;
        if (!title || !game_name) {
            return res.status(400).json({ success: false, message: 'Título y juego son obligatorios' });
        }

        const userId = req.user.userId;
        const videoUrl = `/uploads/clips/${req.file.filename}`;

        const [result] = await pool.query(
            'INSERT INTO clips (user_id, game_name, video_url, title) VALUES (?, ?, ?, ?)',
            [userId, game_name, videoUrl, title]
        );

        const [clipRows] = await pool.query('SELECT * FROM clips WHERE id = ?', [result.insertId]);

        res.status(201).json({ success: true, message: 'Clip publicado', clip: clipRows[0] });
    } catch (error) {
        next(error);
    }
};

// POST /api/clips/:id/like
const toggleLike = async (req, res, next) => {
    try {
        const clipId = req.params.id;
        const userId = req.user.userId;

        // Verificar si ya dio like
        const [check] = await pool.query(
            'SELECT * FROM clip_likes WHERE clip_id = ? AND user_id = ?',
            [clipId, userId]
        );

        let liked = false;

        if (check.length > 0) {
            // Quitar like
            await pool.query(
                'DELETE FROM clip_likes WHERE clip_id = ? AND user_id = ?',
                [clipId, userId]
            );
        } else {
            // Dar like
            await pool.query(
                'INSERT INTO clip_likes (clip_id, user_id) VALUES (?, ?)',
                [clipId, userId]
            );
            liked = true;

            // Notificación de like en clip
            const [clipOwnerRows] = await pool.query(
                'SELECT user_id FROM clips WHERE id = ?',
                [clipId]
            );
            const clipOwnerId = clipOwnerRows[0]?.user_id;
            if (clipOwnerId && clipOwnerId !== userId) {
                await createNotification(clipOwnerId, userId, 'clip_like', clipId);
            }
        }

        // Obtener nuevo conteo
        const [countRows] = await pool.query(
            'SELECT COUNT(*) as total FROM clip_likes WHERE clip_id = ?',
            [clipId]
        );

        res.json({ success: true, liked, likes_count: countRows[0].total });
    } catch (error) {
        next(error);
    }
};

// POST /api/clips/:id/view
const incrementViews = async (req, res, next) => {
    try {
        const clipId = req.params.id;
        await pool.query('UPDATE clips SET views = views + 1 WHERE id = ?', [clipId]);
        res.json({ success: true });
    } catch (error) {
        next(error);
    }
};

// GET /api/clips/:id/comments
const getComments = async (req, res, next) => {
    try {
        const clipId = req.params.id;
        const [rows] = await pool.query(
            `SELECT c.id, c.content, c.created_at, c.user_id, u.username, u.profile_image 
             FROM clip_comments c
             INNER JOIN users u ON c.user_id = u.id
             WHERE c.clip_id = ?
             ORDER BY c.created_at DESC`,
            [clipId]
        );
        res.json({ success: true, comments: rows });
    } catch (error) {
        next(error);
    }
};

// POST /api/clips/:id/comments
const addComment = async (req, res, next) => {
    try {
        const clipId = req.params.id;
        const userId = req.user.userId;
        const { content } = req.body;

        if (!content) return res.status(400).json({ success: false, message: 'Comentario vacío' });

        const [result] = await pool.query(
            'INSERT INTO clip_comments (clip_id, user_id, content) VALUES (?, ?, ?)',
            [clipId, userId, content]
        );

        const [commentRows] = await pool.query(
            'SELECT * FROM clip_comments WHERE id = ?',
            [result.insertId]
        );

        // Notificación de comentario en clip
        const [clipOwnerRows] = await pool.query(
            'SELECT user_id FROM clips WHERE id = ?',
            [clipId]
        );
        const clipOwnerId = clipOwnerRows[0]?.user_id;
        if (clipOwnerId && clipOwnerId !== userId) {
            await createNotification(clipOwnerId, userId, 'clip_comment', clipId);
        }

        // Notificar menciones con @username
        const mentionRegex = /@([a-zA-Z0-9_-]+)/g;
        let match;
        while ((match = mentionRegex.exec(content)) !== null) {
            const mentionedUsername = match[1];
            const [userRows] = await pool.query(
                'SELECT id FROM users WHERE username = ?',
                [mentionedUsername]
            );
            const mentionedUserId = userRows[0]?.id;
            if (mentionedUserId && mentionedUserId !== userId) {
                await createNotification(mentionedUserId, userId, 'mention', clipId);
            }
        }

        res.status(201).json({ success: true, message: 'Comentario agregado', comment: commentRows[0] });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    getAllClips,
    uploadClip,
    toggleLike,
    incrementViews,
    getComments,
    addComment
};
