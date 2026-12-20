import db from '../config/db.js';

const getExistingColumns = async (tableName) => {
  const [cols] = await db.query(
    `SELECT COLUMN_NAME, IS_NULLABLE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName]
  );
  return new Map(cols.map((c) => [c.COLUMN_NAME, c]));
};

const getExistingIndexes = async (tableName) => {
  const [rows] = await db.query(
    `SELECT DISTINCT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName]
  );
  return new Set(rows.map((r) => r.INDEX_NAME));
};

const getForeignKeys = async (tableName) => {
  const [rows] = await db.query(
    `SELECT CONSTRAINT_NAME, COLUMN_NAME
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND REFERENCED_TABLE_NAME IS NOT NULL`,
    [tableName]
  );
  return rows;
};

export const ensureUpgradeSchema = async () => {
  // 1. Users table additions: username, bio, last_seen_at, token_version
  const userCols = await getExistingColumns('users');
  const userIndexes = await getExistingIndexes('users');

  if (!userCols.has('username')) {
    await db.query(
      `ALTER TABLE users ADD COLUMN username VARCHAR(50) DEFAULT NULL AFTER name`
    );
  }
  if (!userCols.has('bio')) {
    await db.query(
      `ALTER TABLE users ADD COLUMN bio VARCHAR(280) DEFAULT NULL AFTER avatar`
    );
  }
  if (!userCols.has('last_seen_at')) {
    await db.query(
      `ALTER TABLE users ADD COLUMN last_seen_at DATETIME DEFAULT NULL AFTER is_active`
    );
  }
  if (!userCols.has('token_version')) {
    await db.query(
      `ALTER TABLE users ADD COLUMN token_version INT UNSIGNED NOT NULL DEFAULT 0 AFTER is_active`
    );
  }
  if (!userIndexes.has('uq_users_username')) {
    try {
      await db.query(`ALTER TABLE users ADD UNIQUE KEY uq_users_username (username)`);
    } catch {
      // Ignore if index already exists or TiDB reports duplicate key metadata
    }
  }

  // 2. Rooms table additions: visibility ('private' | 'public'), category, description
  const roomCols = await getExistingColumns('rooms');
  const roomIndexes = await getExistingIndexes('rooms');

  if (!roomCols.has('visibility')) {
    await db.query(
      `ALTER TABLE rooms ADD COLUMN visibility ENUM('private', 'public') NOT NULL DEFAULT 'private' AFTER status`
    );
  }
  if (!roomCols.has('category')) {
    await db.query(
      `ALTER TABLE rooms ADD COLUMN category VARCHAR(50) DEFAULT NULL AFTER title`
    );
  }
  if (!roomCols.has('description')) {
    await db.query(
      `ALTER TABLE rooms ADD COLUMN description VARCHAR(400) DEFAULT NULL AFTER category`
    );
  }
  if (!roomIndexes.has('idx_rooms_visibility_status')) {
    try {
      await db.query(
        `ALTER TABLE rooms ADD INDEX idx_rooms_visibility_status (visibility, status)`
      );
    } catch {
      // Ignore if already present
    }
  }

  // 3. Watch history preservation snapshots & unified YouTube + uploaded video support
  const historyCols = await getExistingColumns('watch_history');
  const historyIndexes = await getExistingIndexes('watch_history');
  if (!historyCols.has('video_title_snapshot')) {
    await db.query(
      `ALTER TABLE watch_history ADD COLUMN video_title_snapshot VARCHAR(255) DEFAULT NULL AFTER last_room_id`
    );
  }
  if (!historyCols.has('room_title_snapshot')) {
    await db.query(
      `ALTER TABLE watch_history ADD COLUMN room_title_snapshot VARCHAR(150) DEFAULT NULL AFTER video_title_snapshot`
    );
  }
  if (!historyCols.has('source_type')) {
    await db.query(
      `ALTER TABLE watch_history ADD COLUMN source_type ENUM('uploaded', 'youtube') NOT NULL DEFAULT 'uploaded' AFTER video_id`
    );
  }
  if (!historyCols.has('external_video_id')) {
    await db.query(
      `ALTER TABLE watch_history ADD COLUMN external_video_id VARCHAR(64) DEFAULT NULL AFTER source_type`
    );
  }
  if (!historyCols.has('external_url')) {
    await db.query(
      `ALTER TABLE watch_history ADD COLUMN external_url VARCHAR(1000) DEFAULT NULL AFTER external_video_id`
    );
  }
  if (!historyCols.has('thumbnail_url')) {
    await db.query(
      `ALTER TABLE watch_history ADD COLUMN thumbnail_url VARCHAR(1000) DEFAULT NULL AFTER external_url`
    );
  }
  if (!historyCols.has('room_visibility_snapshot')) {
    await db.query(
      `ALTER TABLE watch_history ADD COLUMN room_visibility_snapshot ENUM('private', 'public') DEFAULT NULL AFTER room_title_snapshot`
    );
  }
  if (!historyIndexes.has('uq_history_user_youtube')) {
    try {
      await db.query(
        `ALTER TABLE watch_history ADD UNIQUE KEY uq_history_user_youtube (user_id, external_video_id)`
      );
    } catch {
      // Ignore if index already exists
    }
  }
  if (historyCols.get('video_id')?.IS_NULLABLE === 'NO') {
    try {
      const fks = await getForeignKeys('watch_history');
      const videoFk = fks.find((fk) => fk.COLUMN_NAME === 'video_id');
      if (videoFk) {
        await db.query(
          `ALTER TABLE watch_history DROP FOREIGN KEY \`${videoFk.CONSTRAINT_NAME}\``
        );
      }
      await db.query(
        `ALTER TABLE watch_history MODIFY COLUMN video_id INT UNSIGNED DEFAULT NULL`
      );
      await db.query(
        `ALTER TABLE watch_history
         ADD CONSTRAINT fk_history_video
         FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE SET NULL`
      );
    } catch (err) {
      console.warn('[Schema] Could not alter watch_history.video_id FK automatically:', err.message);
    }
  }

  // 4. Chat messages reply_to_message_id addition
  const chatCols = await getExistingColumns('chat_messages');
  const chatIndexes = await getExistingIndexes('chat_messages');

  if (!chatCols.has('reply_to_message_id')) {
    await db.query(
      `ALTER TABLE chat_messages ADD COLUMN reply_to_message_id BIGINT UNSIGNED DEFAULT NULL AFTER sender_id`
    );
  }
  if (!chatIndexes.has('idx_chat_reply_to')) {
    try {
      await db.query(`ALTER TABLE chat_messages ADD INDEX idx_chat_reply_to (reply_to_message_id)`);
    } catch {
      // ignore if already present
    }
  }

  // 5. Password reset tokens table (hashed single-use reset tokens)
  await db.query(`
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
      CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  // 6. Chat message reactions table (one reaction per user per message, changeable/removable)
  await db.query(`
    CREATE TABLE IF NOT EXISTS chat_message_reactions (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      message_id BIGINT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      emoji VARCHAR(16) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_reaction_message_user (message_id, user_id),
      INDEX idx_reaction_message (message_id),
      INDEX idx_reaction_user (user_id),
      CONSTRAINT fk_reaction_message FOREIGN KEY (message_id) REFERENCES chat_messages(id) ON DELETE CASCADE,
      CONSTRAINT fk_reaction_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  // 7. Chat message reads table (per-room read receipt watermark per user)
  await db.query(`
    CREATE TABLE IF NOT EXISTS chat_message_reads (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      room_id INT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      last_read_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uq_chat_read_room_user (room_id, user_id),
      INDEX idx_chat_read_room (room_id),
      CONSTRAINT fk_chat_read_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      CONSTRAINT fk_chat_read_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  // 8. Persistent notifications table
  await db.query(`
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
      CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_notifications_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
  `);
};
