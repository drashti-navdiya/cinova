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

  // 9. CINOVA Advanced Upgrade Migrations (idempotent, MySQL & TiDB safe)
  // 9a. User manual presence preference ('online' | 'busy')
  if (!userCols.has('presence_status')) {
    try {
      await db.query(
        `ALTER TABLE users ADD COLUMN presence_status ENUM('online', 'busy') NOT NULL DEFAULT 'online' AFTER is_active`
      );
    } catch (err) {
      console.warn('[Schema] Could not add users.presence_status:', err.message);
    }
  }

  // 9b. Remove fixed 5-member cap on rooms & add continuous playlist flags
  try {
    const [checks] = await db.query(
      `SELECT CONSTRAINT_NAME
       FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'rooms'
         AND CONSTRAINT_TYPE = 'CHECK'`
    );
    for (const c of checks) {
      try {
        await db.query(`ALTER TABLE rooms DROP CHECK \`${c.CONSTRAINT_NAME}\``);
      } catch {
        // Ignore if engine does not support DROP CHECK or constraint already dropped
      }
    }
  } catch {
    // Ignore on engines without TABLE_CONSTRAINTS CHECK support
  }

  try {
    await db.query(
      `ALTER TABLE rooms MODIFY COLUMN max_members INT UNSIGNED DEFAULT NULL`
    );
  } catch (err) {
    console.warn('[Schema] Could not widen rooms.max_members:', err.message);
  }

  if (!roomCols.has('auto_play_next')) {
    try {
      await db.query(
        `ALTER TABLE rooms ADD COLUMN auto_play_next BOOLEAN NOT NULL DEFAULT TRUE AFTER visibility`
      );
    } catch (err) {
      console.warn('[Schema] Could not add rooms.auto_play_next:', err.message);
    }
  }

  if (!roomCols.has('playlist_completed')) {
    try {
      await db.query(
        `ALTER TABLE rooms ADD COLUMN playlist_completed BOOLEAN NOT NULL DEFAULT FALSE AFTER auto_play_next`
      );
    } catch (err) {
      console.warn('[Schema] Could not add rooms.playlist_completed:', err.message);
    }
  }

  // 9c. Videos: playlist_order & thumbnail_url / thumbnail_path
  const videoCols = await getExistingColumns('videos');
  if (!videoCols.has('playlist_order')) {
    try {
      await db.query(
        `ALTER TABLE videos ADD COLUMN playlist_order INT UNSIGNED NOT NULL DEFAULT 1 AFTER duration_seconds`
      );
      // Backfill sequential order per room based on upload time
      const [roomIds] = await db.query(`SELECT DISTINCT room_id FROM videos`);
      for (const r of roomIds) {
        const [vids] = await db.query(
          `SELECT id FROM videos WHERE room_id = ? AND status = 'available' ORDER BY uploaded_at ASC, id ASC`,
          [r.room_id]
        );
        for (let i = 0; i < vids.length; i += 1) {
          await db.query(`UPDATE videos SET playlist_order = ? WHERE id = ?`, [i + 1, vids[i].id]);
        }
      }
    } catch (err) {
      console.warn('[Schema] Could not add videos.playlist_order:', err.message);
    }
  }
  if (!videoCols.has('thumbnail_url')) {
    try {
      await db.query(
        `ALTER TABLE videos ADD COLUMN thumbnail_url VARCHAR(1000) DEFAULT NULL AFTER playlist_order`
      );
    } catch (err) {
      console.warn('[Schema] Could not add videos.thumbnail_url:', err.message);
    }
  }
  if (!videoCols.has('thumbnail_path')) {
    try {
      await db.query(
        `ALTER TABLE videos ADD COLUMN thumbnail_path VARCHAR(1000) DEFAULT NULL AFTER thumbnail_url`
      );
    } catch (err) {
      console.warn('[Schema] Could not add videos.thumbnail_path:', err.message);
    }
  }

  // 9d. Live Room Polls
  await db.query(`
    CREATE TABLE IF NOT EXISTS room_polls (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      room_id INT UNSIGNED NOT NULL,
      created_by INT UNSIGNED NOT NULL,
      question VARCHAR(300) NOT NULL,
      poll_type ENUM('video', 'general', 'tiebreaker') NOT NULL DEFAULT 'general',
      parent_poll_id BIGINT UNSIGNED DEFAULT NULL,
      duration_seconds INT UNSIGNED NOT NULL DEFAULT 60,
      status ENUM('active', 'closed', 'tied') NOT NULL DEFAULT 'active',
      ends_at DATETIME NOT NULL,
      closed_at DATETIME DEFAULT NULL,
      winning_option_id BIGINT UNSIGNED DEFAULT NULL,
      auto_play_winner BOOLEAN NOT NULL DEFAULT TRUE,
      winner_started_at DATETIME DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_polls_room_status (room_id, status),
      INDEX idx_polls_ends (status, ends_at),
      CONSTRAINT fk_polls_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      CONSTRAINT fk_polls_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS room_poll_options (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      poll_id BIGINT UNSIGNED NOT NULL,
      label VARCHAR(180) NOT NULL,
      video_id INT UNSIGNED DEFAULT NULL,
      sort_order TINYINT UNSIGNED NOT NULL DEFAULT 0,
      INDEX idx_poll_opts_poll (poll_id),
      CONSTRAINT fk_poll_opts_poll FOREIGN KEY (poll_id) REFERENCES room_polls(id) ON DELETE CASCADE,
      CONSTRAINT fk_poll_opts_video FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS room_poll_votes (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      poll_id BIGINT UNSIGNED NOT NULL,
      option_id BIGINT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_poll_user_vote (poll_id, user_id),
      INDEX idx_poll_votes_poll (poll_id),
      INDEX idx_poll_votes_option (option_id),
      CONSTRAINT fk_poll_votes_poll FOREIGN KEY (poll_id) REFERENCES room_polls(id) ON DELETE CASCADE,
      CONSTRAINT fk_poll_votes_option FOREIGN KEY (option_id) REFERENCES room_poll_options(id) ON DELETE CASCADE,
      CONSTRAINT fk_poll_votes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  // 9e. Scheduled Watch Parties
  await db.query(`
    CREATE TABLE IF NOT EXISTS scheduled_parties (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      creator_id INT UNSIGNED NOT NULL,
      room_id INT UNSIGNED DEFAULT NULL,
      title VARCHAR(150) NOT NULL,
      description VARCHAR(500) DEFAULT NULL,
      category VARCHAR(50) DEFAULT 'Movies',
      visibility ENUM('private', 'public') NOT NULL DEFAULT 'private',
      scheduled_at DATETIME NOT NULL,
      reminder_minutes INT UNSIGNED NOT NULL DEFAULT 15,
      reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
      status ENUM('scheduled', 'live', 'completed', 'cancelled') NOT NULL DEFAULT 'scheduled',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_sched_status_time (status, scheduled_at),
      INDEX idx_sched_creator (creator_id),
      CONSTRAINT fk_sched_creator FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_sched_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS scheduled_party_invites (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      party_id BIGINT UNSIGNED NOT NULL,
      user_id INT UNSIGNED NOT NULL,
      rsvp_status ENUM('invited', 'accepted', 'declined') NOT NULL DEFAULT 'invited',
      reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uq_party_invite (party_id, user_id),
      INDEX idx_party_invite_user (user_id),
      CONSTRAINT fk_party_invite_party FOREIGN KEY (party_id) REFERENCES scheduled_parties(id) ON DELETE CASCADE,
      CONSTRAINT fk_party_invite_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB
  `);

  // 9f. Watch Sessions (actual playback analytics per session/day/group)
  await db.query(`
    CREATE TABLE IF NOT EXISTS watch_sessions (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      room_id INT UNSIGNED DEFAULT NULL,
      video_id INT UNSIGNED DEFAULT NULL,
      source_type ENUM('uploaded', 'youtube') NOT NULL DEFAULT 'uploaded',
      external_video_id VARCHAR(64) DEFAULT NULL,
      video_title_snapshot VARCHAR(255) DEFAULT NULL,
      room_title_snapshot VARCHAR(150) DEFAULT NULL,
      watched_seconds BIGINT UNSIGNED NOT NULL DEFAULT 0,
      session_date DATE NOT NULL,
      started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_activity_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      completed BOOLEAN NOT NULL DEFAULT FALSE,
      INDEX idx_ws_user_date (user_id, session_date),
      INDEX idx_ws_room (room_id),
      INDEX idx_ws_video (video_id),
      CONSTRAINT fk_ws_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_ws_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL,
      CONSTRAINT fk_ws_video FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE SET NULL
    ) ENGINE=InnoDB
  `);
};
