-- =====================================================
-- CINOVA DATABASE
-- DATABASE NAME: cinova_db
-- =====================================================

CREATE DATABASE IF NOT EXISTS cinova_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE cinova_db;


-- =====================================================
-- 1. USERS
-- Stores registered user accounts
-- =====================================================

CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    username VARCHAR(50) DEFAULT NULL,
    email VARCHAR(150) NOT NULL,
    password VARCHAR(255) NOT NULL,
    avatar VARCHAR(500) DEFAULT NULL,
    bio VARCHAR(280) DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    presence_status ENUM('online', 'busy') NOT NULL DEFAULT 'online',
    token_version INT UNSIGNED NOT NULL DEFAULT 0,
    last_seen_at DATETIME DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_username (username)
) ENGINE=InnoDB;


-- =====================================================
-- 2. ROOMS
-- Stores private watching rooms and expiry information
-- =====================================================

CREATE TABLE IF NOT EXISTS rooms (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_code VARCHAR(30) NOT NULL,
    invite_token VARCHAR(100) NOT NULL,

    title VARCHAR(150) NOT NULL,
    category VARCHAR(50) DEFAULT NULL,
    description VARCHAR(400) DEFAULT NULL,
    creator_id INT UNSIGNED NOT NULL,

    max_members INT UNSIGNED DEFAULT NULL,

    status ENUM('active', 'closed', 'expired')
        NOT NULL DEFAULT 'active',

    visibility ENUM('private', 'public')
        NOT NULL DEFAULT 'private',

    auto_play_next BOOLEAN NOT NULL DEFAULT TRUE,
    playlist_completed BOOLEAN NOT NULL DEFAULT FALSE,

    empty_since DATETIME DEFAULT NULL,
    empty_expires_at DATETIME DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    closed_at DATETIME DEFAULT NULL,
    closed_by INT UNSIGNED DEFAULT NULL,

    retention_expires_at DATETIME DEFAULT NULL,

    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_rooms_code (room_code),
    UNIQUE KEY uq_rooms_invite (invite_token),

    INDEX idx_rooms_creator (creator_id),
    INDEX idx_rooms_status (status),
    INDEX idx_rooms_visibility_status (visibility, status),
    INDEX idx_rooms_empty_expiry (empty_expires_at),
    INDEX idx_rooms_retention (retention_expires_at),

    CONSTRAINT fk_rooms_creator
        FOREIGN KEY (creator_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_rooms_closed_by
        FOREIGN KEY (closed_by)
        REFERENCES users(id)
        ON DELETE SET NULL

) ENGINE=InnoDB;


-- =====================================================
-- 3. ROOM MEMBERS
-- Stores permanent room membership and removal details
-- =====================================================

CREATE TABLE IF NOT EXISTS room_members (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,

    role ENUM('host', 'member')
        NOT NULL DEFAULT 'member',

    status ENUM('active', 'left', 'removed')
        NOT NULL DEFAULT 'active',

    joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    left_at DATETIME DEFAULT NULL,

    removed_at DATETIME DEFAULT NULL,
    removed_by INT UNSIGNED DEFAULT NULL,

    rejoined_at DATETIME DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_room_member (room_id, user_id),

    INDEX idx_members_user (user_id),
    INDEX idx_members_status (room_id, status),

    CONSTRAINT fk_members_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_members_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_members_removed_by
        FOREIGN KEY (removed_by)
        REFERENCES users(id)
        ON DELETE SET NULL

) ENGINE=InnoDB;


-- =====================================================
-- 4. ROOM MEMBER CONNECTIONS
-- Tracks active devices and Socket.IO connections
-- =====================================================

CREATE TABLE IF NOT EXISTS room_member_connections (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_member_id INT UNSIGNED NOT NULL,

    socket_id VARCHAR(150) NOT NULL,

    connection_status ENUM('connected', 'disconnected')
        NOT NULL DEFAULT 'connected',

    connected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    disconnected_at DATETIME DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_socket_id (socket_id),

    INDEX idx_connection_member (room_member_id),
    INDEX idx_connection_status (connection_status),

    CONSTRAINT fk_connections_member
        FOREIGN KEY (room_member_id)
        REFERENCES room_members(id)
        ON DELETE RESTRICT

) ENGINE=InnoDB;


-- =====================================================
-- 5. ROOM MEMBER REJOIN REQUESTS
-- Removed members need creator approval to rejoin
-- =====================================================

CREATE TABLE IF NOT EXISTS room_member_rejoin_requests (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,

    status ENUM('pending', 'approved', 'rejected', 'cancelled')
        NOT NULL DEFAULT 'pending',

    requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    reviewed_by INT UNSIGNED DEFAULT NULL,
    reviewed_at DATETIME DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_rejoin_room_user (room_id, user_id),
    INDEX idx_rejoin_status (status),

    CONSTRAINT fk_rejoin_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_rejoin_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_rejoin_reviewer
        FOREIGN KEY (reviewed_by)
        REFERENCES users(id)
        ON DELETE SET NULL

) ENGINE=InnoDB;


-- =====================================================
-- 6. VIDEOS
-- Stores video metadata and physical storage references
-- =====================================================

CREATE TABLE IF NOT EXISTS videos (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_id INT UNSIGNED NOT NULL,
    uploaded_by INT UNSIGNED NOT NULL,

    title VARCHAR(255) NOT NULL,

    original_filename VARCHAR(255) NOT NULL,
    stored_filename VARCHAR(255) NOT NULL,

    file_path VARCHAR(1000) DEFAULT NULL,

    mime_type VARCHAR(100) NOT NULL,
    extension VARCHAR(20) NOT NULL,

    file_size BIGINT UNSIGNED NOT NULL,
    duration_seconds DECIMAL(12,2) DEFAULT NULL,
    playlist_order INT UNSIGNED NOT NULL DEFAULT 1,
    thumbnail_url VARCHAR(1000) DEFAULT NULL,
    thumbnail_path VARCHAR(1000) DEFAULT NULL,

    status ENUM('uploading', 'available', 'failed', 'deleted')
        NOT NULL DEFAULT 'uploading',

    uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    INDEX idx_videos_room (room_id),
    INDEX idx_videos_uploader (uploaded_by),
    INDEX idx_videos_status (status),

    CONSTRAINT fk_videos_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_videos_uploader
        FOREIGN KEY (uploaded_by)
        REFERENCES users(id)
        ON DELETE RESTRICT

) ENGINE=InnoDB;


-- =====================================================
-- 7. CHAT MESSAGES
-- Stores text messages and system notifications
-- =====================================================

CREATE TABLE IF NOT EXISTS chat_messages (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_id INT UNSIGNED NOT NULL,
    sender_id INT UNSIGNED DEFAULT NULL,
    reply_to_message_id BIGINT UNSIGNED DEFAULT NULL,

    message TEXT NOT NULL,

    message_type ENUM('text', 'system')
        NOT NULL DEFAULT 'text',

    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_chat_room_time (room_id, created_at),
    INDEX idx_chat_sender (sender_id),
    INDEX idx_chat_reply_to (reply_to_message_id),

    CONSTRAINT fk_chat_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_chat_sender
        FOREIGN KEY (sender_id)
        REFERENCES users(id)
        ON DELETE SET NULL

) ENGINE=InnoDB;


-- =====================================================
-- 8. PLAYBACK STATES
-- Stores authoritative synchronized playback state
-- =====================================================

CREATE TABLE IF NOT EXISTS playback_states (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_id INT UNSIGNED NOT NULL,
    video_id INT UNSIGNED DEFAULT NULL,

    source_type ENUM('uploaded', 'external') NOT NULL DEFAULT 'uploaded',
    platform_id VARCHAR(32) DEFAULT NULL,
    platform_name VARCHAR(64) DEFAULT NULL,
    external_url VARCHAR(1000) DEFAULT NULL,
    external_video_id VARCHAR(120) DEFAULT NULL,
    external_title VARCHAR(255) DEFAULT NULL,
    embed_supported BOOLEAN NOT NULL DEFAULT FALSE,

    is_playing BOOLEAN NOT NULL DEFAULT FALSE,

    position_seconds DECIMAL(12,2) NOT NULL DEFAULT 0,

    updated_by INT UNSIGNED DEFAULT NULL,

    version BIGINT UNSIGNED NOT NULL DEFAULT 0,

    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_playback_room (room_id),

    INDEX idx_playback_video (video_id),

    CONSTRAINT fk_playback_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_playback_video
        FOREIGN KEY (video_id)
        REFERENCES videos(id)
        ON DELETE SET NULL,

    CONSTRAINT fk_playback_user
        FOREIGN KEY (updated_by)
        REFERENCES users(id)
        ON DELETE SET NULL

) ENGINE=InnoDB;


-- =====================================================
-- 9. PLAYBACK READINESS
-- Stores each participant's I'm Ready status
-- =====================================================

CREATE TABLE IF NOT EXISTS playback_readiness (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_member_id INT UNSIGNED NOT NULL,
    video_id INT UNSIGNED NOT NULL,

    is_ready BOOLEAN NOT NULL DEFAULT FALSE,

    ready_at DATETIME DEFAULT NULL,

    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_readiness_member_video
        (room_member_id, video_id),

    INDEX idx_readiness_video (video_id),

    CONSTRAINT fk_readiness_member
        FOREIGN KEY (room_member_id)
        REFERENCES room_members(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_readiness_video
        FOREIGN KEY (video_id)
        REFERENCES videos(id)
        ON DELETE RESTRICT

) ENGINE=InnoDB;


-- =====================================================
-- 10. WATCH HISTORY
-- Stores each user's personal viewing history
-- =====================================================

CREATE TABLE IF NOT EXISTS watch_history (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    user_id INT UNSIGNED NOT NULL,
    video_id INT UNSIGNED DEFAULT NULL,
    source_type ENUM('uploaded', 'youtube') NOT NULL DEFAULT 'uploaded',
    external_video_id VARCHAR(64) DEFAULT NULL,
    external_url VARCHAR(1000) DEFAULT NULL,
    thumbnail_url VARCHAR(1000) DEFAULT NULL,

    last_room_id INT UNSIGNED DEFAULT NULL,
    video_title_snapshot VARCHAR(255) DEFAULT NULL,
    room_title_snapshot VARCHAR(150) DEFAULT NULL,
    room_visibility_snapshot ENUM('private', 'public') DEFAULT NULL,

    first_watched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_watched_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    duration_seconds DECIMAL(12,2) DEFAULT NULL,
    last_position_seconds DECIMAL(12,2) NOT NULL DEFAULT 0,

    total_watch_seconds BIGINT UNSIGNED NOT NULL DEFAULT 0,

    is_completed BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_history_user_video (user_id, video_id),
    UNIQUE KEY uq_history_user_youtube (user_id, external_video_id),

    INDEX idx_history_user_date (user_id, last_watched_at),

    CONSTRAINT fk_history_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_history_video
        FOREIGN KEY (video_id)
        REFERENCES videos(id)
        ON DELETE SET NULL,

    CONSTRAINT fk_history_room
        FOREIGN KEY (last_room_id)
        REFERENCES rooms(id)
        ON DELETE SET NULL

) ENGINE=InnoDB;


-- =====================================================
-- 11. WATCH PROGRESS
-- Stores individual Continue Watching progress
-- =====================================================

CREATE TABLE IF NOT EXISTS watch_progress (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    user_id INT UNSIGNED NOT NULL,
    video_id INT UNSIGNED NOT NULL,

    last_position_seconds DECIMAL(12,2) NOT NULL DEFAULT 0,
    duration_seconds DECIMAL(12,2) DEFAULT NULL,

    is_completed BOOLEAN NOT NULL DEFAULT FALSE,

    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_progress_user_video (user_id, video_id),

    INDEX idx_progress_user (user_id),
    INDEX idx_progress_completed (user_id, is_completed),

    CONSTRAINT fk_progress_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_progress_video
        FOREIGN KEY (video_id)
        REFERENCES videos(id)
        ON DELETE RESTRICT

) ENGINE=InnoDB;


-- =====================================================
-- 12. FRIENDSHIPS (BUDDIES)
-- Stores friend requests and accepted buddy pairs
-- =====================================================

CREATE TABLE IF NOT EXISTS friendships (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    user_low_id INT UNSIGNED NOT NULL,
    user_high_id INT UNSIGNED NOT NULL,

    requester_id INT UNSIGNED NOT NULL,
    addressee_id INT UNSIGNED NOT NULL,

    status ENUM('pending', 'accepted', 'rejected')
        NOT NULL DEFAULT 'pending',

    accepted_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_friendships_pair (user_low_id, user_high_id),

    INDEX idx_friendships_requester (requester_id, status),
    INDEX idx_friendships_addressee (addressee_id, status),

    CONSTRAINT fk_friendships_low
        FOREIGN KEY (user_low_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_friendships_high
        FOREIGN KEY (user_high_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_friendships_requester
        FOREIGN KEY (requester_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_friendships_addressee
        FOREIGN KEY (addressee_id)
        REFERENCES users(id)
        ON DELETE CASCADE

) ENGINE=InnoDB;


-- =====================================================
-- 13. ROOM INVITES (DIRECT BUDDY INVITES)
-- Stores direct room invitations sent to accepted buddies
-- =====================================================

CREATE TABLE IF NOT EXISTS room_invites (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,

    room_id INT UNSIGNED NOT NULL,
    sender_id INT UNSIGNED NOT NULL,
    receiver_id INT UNSIGNED NOT NULL,

    status ENUM('pending', 'accepted', 'declined', 'expired')
        NOT NULL DEFAULT 'pending',

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    responded_at DATETIME DEFAULT NULL,

    INDEX idx_room_invites_receiver (receiver_id, status, created_at),
    INDEX idx_room_invites_room (room_id, receiver_id, status),

    CONSTRAINT fk_room_invites_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_room_invites_sender
        FOREIGN KEY (sender_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_room_invites_receiver
        FOREIGN KEY (receiver_id)
        REFERENCES users(id)
        ON DELETE CASCADE

) ENGINE=InnoDB;


-- =====================================================
-- 14. CHAT MESSAGE REACTIONS
-- Stores emoji reactions on chat messages
-- =====================================================

CREATE TABLE IF NOT EXISTS chat_message_reactions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    message_id BIGINT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    emoji VARCHAR(16) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_reaction_message_user (message_id, user_id),
    INDEX idx_reaction_message (message_id),
    INDEX idx_reaction_user (user_id),

    CONSTRAINT fk_reaction_message
        FOREIGN KEY (message_id)
        REFERENCES chat_messages(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_reaction_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;


-- =====================================================
-- 15. CHAT MESSAGE READS
-- Tracks per-user last read message watermark per room
-- =====================================================

CREATE TABLE IF NOT EXISTS chat_message_reads (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    room_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    last_read_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_chat_read_room_user (room_id, user_id),
    INDEX idx_chat_read_room (room_id),

    CONSTRAINT fk_chat_read_room
        FOREIGN KEY (room_id)
        REFERENCES rooms(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_chat_read_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;


-- =====================================================
-- 16. NOTIFICATIONS
-- Persistent real-time notifications for users
-- =====================================================

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(150) NOT NULL,
    message VARCHAR(500) NOT NULL,
    link VARCHAR(300) DEFAULT NULL,
    room_id INT UNSIGNED DEFAULT NULL,
    actor_id INT UNSIGNED DEFAULT NULL,
    entity_id BIGINT UNSIGNED DEFAULT NULL,
    metadata_json TEXT DEFAULT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_notifications_user_created (user_id, created_at),
    INDEX idx_notifications_user_read (user_id, is_read),
    INDEX idx_notifications_room (room_id),

    CONSTRAINT fk_notifications_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_notifications_actor
        FOREIGN KEY (actor_id)
        REFERENCES users(id)
        ON DELETE SET NULL
) ENGINE=InnoDB;


-- =====================================================
-- 17. PASSWORD RESET TOKENS
-- Stores hashed, single-use password reset tokens
-- =====================================================

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    token_hash VARCHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_reset_token_hash (token_hash),
    INDEX idx_reset_user (user_id),
    INDEX idx_reset_expires (expires_at),

    CONSTRAINT fk_reset_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB;


-- =====================================================
-- VERIFY ALL TABLES
-- =====================================================

SHOW TABLES;

