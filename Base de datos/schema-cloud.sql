-- =========================================================================
-- Re:gaming — Esquema COMPLETO y compatible con TiDB / MySQL (producción)
-- Incluye TODAS las tablas que usa el backend + datos iniciales mínimos.
-- Sin sintaxis exclusiva de MariaDB (sin LOCK TABLES, current_timestamp(), etc.)
-- =========================================================================

CREATE DATABASE IF NOT EXISTS regaming_db CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE regaming_db;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS moderation_log;
DROP TABLE IF EXISTS steam_rawg_cache;
DROP TABLE IF EXISTS ranking_votes;
DROP TABLE IF EXISTS ranking_items;
DROP TABLE IF EXISTS ranking_cycles;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS user_connections;
DROP TABLE IF EXISTS user_games;
DROP TABLE IF EXISTS clip_comments;
DROP TABLE IF EXISTS clip_likes;
DROP TABLE IF EXISTS clips;
DROP TABLE IF EXISTS group_participants;
DROP TABLE IF EXISTS friend_requests;
DROP TABLE IF EXISTS friends;
DROP TABLE IF EXISTS votes;
DROP TABLE IF EXISTS comments;
DROP TABLE IF EXISTS debates;
DROP TABLE IF EXISTS email_verifications;
DROP TABLE IF EXISTS user_preferences;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS roles;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE roles (
    id   INT         PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO roles (name) VALUES ('user'), ('superadmin'), ('moderator'), ('streamer');

CREATE TABLE users (
    id                   INT          PRIMARY KEY AUTO_INCREMENT,
    username             VARCHAR(100) NOT NULL UNIQUE,
    email                VARCHAR(255) NOT NULL UNIQUE,
    password_hash        VARCHAR(255) NOT NULL,
    role_id              INT          NOT NULL DEFAULT 1,
    score                INT          NOT NULL DEFAULT 0,
    profile_image        VARCHAR(500),
    profile_background   VARCHAR(500),
    last_username_change DATETIME     NULL,
    created_at           DATETIME     DEFAULT CURRENT_TIMESTAMP,
    is_verified          TINYINT(1)   NOT NULL DEFAULT 0,
    banned_until         DATETIME     NULL,
    ban_reason           VARCHAR(255) NULL,
    CONSTRAINT FK_Users_Role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE user_preferences (
    user_id         INT        PRIMARY KEY,
    theme           VARCHAR(20) DEFAULT 'dark',
    dark_mode       TINYINT(1)  DEFAULT 0,
    bubbles_enabled TINYINT(1)  DEFAULT 1,
    updated_at      DATETIME    DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT FK_Prefs_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE email_verifications (
    id         INT         PRIMARY KEY AUTO_INCREMENT,
    user_id    INT         NOT NULL,
    token      VARCHAR(64) NOT NULL UNIQUE,
    expires_at DATETIME    NOT NULL,
    used       TINYINT(1)  NOT NULL DEFAULT 0,
    created_at DATETIME    DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_EmailVer_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE debates (
    id         INT          PRIMARY KEY AUTO_INCREMENT,
    user_id    INT          NOT NULL,
    title      VARCHAR(255) NOT NULL,
    content    TEXT         NOT NULL,
    created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Debates_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE comments (
    id         INT      PRIMARY KEY AUTO_INCREMENT,
    debate_id  INT      NOT NULL,
    user_id    INT      NOT NULL,
    content    TEXT     NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Comments_Debate FOREIGN KEY (debate_id) REFERENCES debates(id) ON DELETE CASCADE,
    CONSTRAINT FK_Comments_User   FOREIGN KEY (user_id)   REFERENCES users(id)   ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE votes (
    id          INT         PRIMARY KEY AUTO_INCREMENT,
    user_id     INT         NOT NULL,
    target_type VARCHAR(50) NOT NULL,
    target_id   INT         NOT NULL,
    value       INT         NOT NULL,
    created_at  DATETIME    DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Votes_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT UQ_Vote UNIQUE (user_id, target_type, target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE friends (
    id         INT         PRIMARY KEY AUTO_INCREMENT,
    user_id    INT         NOT NULL,
    friend_id  INT         NOT NULL,
    status     VARCHAR(50) DEFAULT 'accepted',
    created_at DATETIME    DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Friends_User   FOREIGN KEY (user_id)   REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT FK_Friends_Friend FOREIGN KEY (friend_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT UQ_Friendship UNIQUE (user_id, friend_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE friend_requests (
    id          INT      PRIMARY KEY AUTO_INCREMENT,
    sender_id   INT      NOT NULL,
    receiver_id INT      NOT NULL,
    status      ENUM('pending','accepted','rejected','cancelled') NOT NULL DEFAULT 'pending',
    created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT UQ_FriendRequest UNIQUE (sender_id, receiver_id),
    CONSTRAINT FK_FR_Sender   FOREIGN KEY (sender_id)   REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT FK_FR_Receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE group_participants (
    id        INT      PRIMARY KEY AUTO_INCREMENT,
    debate_id INT      NOT NULL,
    user_id   INT      NOT NULL,
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_GroupParticipants_Debate FOREIGN KEY (debate_id) REFERENCES debates(id) ON DELETE CASCADE,
    CONSTRAINT FK_GroupParticipants_User   FOREIGN KEY (user_id)   REFERENCES users(id)   ON DELETE CASCADE,
    CONSTRAINT UQ_Group_Participant UNIQUE (debate_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE clips (
    id            INT          PRIMARY KEY AUTO_INCREMENT,
    user_id       INT          NOT NULL,
    game_name     VARCHAR(255) NOT NULL,
    title         VARCHAR(255) NOT NULL,
    description   TEXT,
    video_url     VARCHAR(500) NOT NULL,
    thumbnail_url VARCHAR(500),
    views         INT          DEFAULT 0,
    featured      TINYINT(1)   DEFAULT 0,
    created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Clips_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX IX_Clips_GameName  ON clips(game_name);
CREATE INDEX IX_Clips_CreatedAt ON clips(created_at);

CREATE TABLE clip_likes (
    clip_id    INT      NOT NULL,
    user_id    INT      NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (clip_id, user_id),
    CONSTRAINT FK_ClipLikes_Clip FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE,
    CONSTRAINT FK_ClipLikes_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX IX_ClipLikes_ClipId ON clip_likes(clip_id);

CREATE TABLE clip_comments (
    id         INT      PRIMARY KEY AUTO_INCREMENT,
    clip_id    INT      NOT NULL,
    user_id    INT      NOT NULL,
    content    TEXT     NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_ClipComments_Clip FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE,
    CONSTRAINT FK_ClipComments_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX IX_ClipComments_ClipId ON clip_comments(clip_id);

CREATE TABLE user_games (
    id         INT          PRIMARY KEY AUTO_INCREMENT,
    user_id    INT          NOT NULL,
    game_id    VARCHAR(50)  NOT NULL,
    game_name  VARCHAR(255) NOT NULL,
    game_image VARCHAR(500),
    rating     FLOAT,
    released   DATE,
    created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_UserGames_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT UQ_UserGame UNIQUE (user_id, game_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE user_connections (
    id                  INT          PRIMARY KEY AUTO_INCREMENT,
    user_id             INT          NOT NULL,
    platform            VARCHAR(50)  NOT NULL,
    platform_account_id VARCHAR(255) NOT NULL,
    platform_username   VARCHAR(255),
    platform_email      VARCHAR(255),
    platform_avatar_url VARCHAR(500),
    access_token        TEXT,
    refresh_token       TEXT,
    token_expires_at    DATETIME,
    created_at          DATETIME     DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT FK_UserConnections_User FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT UQ_User_Platform UNIQUE (user_id, platform)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE notifications (
    id           INT         PRIMARY KEY AUTO_INCREMENT,
    user_id      INT         NOT NULL,
    sender_id    INT         NOT NULL,
    type         VARCHAR(50) NOT NULL,
    reference_id VARCHAR(50),
    is_read      TINYINT(1)  DEFAULT 0,
    created_at   DATETIME    DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Notifications_User   FOREIGN KEY (user_id)   REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT FK_Notifications_Sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE ranking_cycles (
    id         INT      PRIMARY KEY AUTO_INCREMENT,
    started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    ends_at    DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE ranking_items (
    id          INT          PRIMARY KEY AUTO_INCREMENT,
    title       VARCHAR(255) NOT NULL,
    category    VARCHAR(50)  NOT NULL,
    image       VARCHAR(500) NOT NULL,
    points      INT          NOT NULL DEFAULT 0,
    votes_count INT          NOT NULL DEFAULT 0,
    created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE ranking_votes (
    id         INT      PRIMARY KEY AUTO_INCREMENT,
    user_id    INT      NOT NULL,
    item_id    INT      NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_RankingVotes_User FOREIGN KEY (user_id) REFERENCES users(id)         ON DELETE CASCADE,
    CONSTRAINT FK_RankingVotes_Item FOREIGN KEY (item_id) REFERENCES ranking_items(id) ON DELETE CASCADE,
    CONSTRAINT UQ_RankingVote UNIQUE (user_id, item_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE steam_rawg_cache (
    steam_appid   INT          PRIMARY KEY,
    rawg_id       INT          DEFAULT NULL,
    rawg_name     VARCHAR(255) DEFAULT NULL,
    rawg_image    VARCHAR(500) DEFAULT NULL,
    rawg_released DATE         DEFAULT NULL,
    rawg_rating   FLOAT        DEFAULT NULL,
    looked_up_at  DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY IX_rawg_id (rawg_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE moderation_log (
    id          INT          PRIMARY KEY AUTO_INCREMENT,
    actor_id    INT          NULL,
    action      VARCHAR(50)  NOT NULL,
    target_type VARCHAR(30)  NOT NULL,
    target_id   INT          NULL,
    detail      VARCHAR(500) NULL,
    created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
    INDEX IX_ModLog_Created (created_at),
    CONSTRAINT FK_ModLog_Actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- =========================================================================
-- DATOS INICIALES
-- =========================================================================
INSERT INTO ranking_items (title, category, image, points, votes_count) VALUES
('Black Myth: Wukong',    'juegos',      'https://cdn.mos.cms.futurecdn.net/PBzjSZy5sxMfbEFpskecSD.jpg', 0, 0),
('GTA VI',                'juegos',      'https://media.vandal.net/m/2-2026/23/20262239295557_1.jpg', 0, 0),
('Kratos',                'personajes',  'https://i.blogs.es/08d770/por-que-kratos-es-inmortal/1366_2000.png', 0, 0),
('Elden Ring: Nightreign','juegos',      'https://store-images.s-microsoft.com/image/apps.34436.14220340964291907.89c95a82-805b-43b9-8393-3be8df29bd15.02e8faf2-3502-4e18-aa20-ba1bdf43716f?q=90&w=480&h=270', 0, 0),
('Aloy (Horizon)',        'personajes',  'https://i0.wp.com/codigoespagueti.com/wp-content/uploads/2021/05/horizon-forbidden-west-aloy-fea.jpg', 0, 0);

INSERT INTO ranking_cycles (started_at, ends_at)
VALUES (NOW(), DATE_ADD(NOW(), INTERVAL 3 DAY));
