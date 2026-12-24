import bcrypt from 'bcryptjs';
import db from '../config/db.js';
import { env } from '../config/env.js';
import {
  formatUserPublic,
  generateResetToken,
  hashToken,
  safeDeleteFile,
  signAuthToken,
} from '../utils/helpers.js';
import { isSafeAvatarUrl, verifyImageMagicBytes } from '../utils/fileValidation.js';
import { forceDisconnectUserPresence, setUserManualStatus } from '../services/presenceService.js';
import { trackAnalyticsEvent, trackDailyActiveUser } from '../services/analyticsService.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,32}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const revokeOtherUserSessions = async (io, userId) => {
  try {
    await db.query(
      `UPDATE room_member_connections rmc
       JOIN room_members rm ON rm.id = rmc.room_member_id
       SET rmc.connection_status = 'disconnected', rmc.disconnected_at = NOW()
       WHERE rm.user_id = ? AND rmc.connection_status = 'connected'`,
      [userId]
    );
    if (io) {
      io.to(`user:${userId}`).emit('auth:session_expired', {
        message: 'Your password was changed. Please sign in again on other devices.',
      });
      await forceDisconnectUserPresence(io, userId);
    }
  } catch {
    // Non-blocking cleanup
  }
};

export const register = async (req, res) => {
  try {
    const { name, email, password, avatar = null } = req.body || {};

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Name is required.' });
    }
    if (!email || !EMAIL_REGEX.test(String(email).trim())) {
      return res.status(400).json({ success: false, message: 'A valid email is required.' });
    }
    if (!password || String(password).length < 8) {
      return res
        .status(400)
        .json({ success: false, message: 'Password must be at least 8 characters.' });
    }

    if (avatar && !isSafeAvatarUrl(avatar)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid avatar selection or URL. Use a built-in avatar or an https:// image link.',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const [existing] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [
      normalizedEmail,
    ]);
    if (existing.length > 0) {
      return res
        .status(409)
        .json({ success: false, message: 'An account with this email already exists.' });
    }

    const cleanAvatar = avatar && String(avatar).trim() ? String(avatar).trim().slice(0, 500) : null;
    const hashedPassword = await bcrypt.hash(String(password), 10);
    const [result] = await db.query(
      'INSERT INTO users (name, email, password, avatar, token_version) VALUES (?, ?, ?, ?, 0)',
      [String(name).trim().slice(0, 100), normalizedEmail, hashedPassword, cleanAvatar]
    );

    const [rows] = await db.query(
      'SELECT id, name, username, email, avatar, bio, presence_status, is_active, token_version, last_seen_at, created_at FROM users WHERE id = ?',
      [result.insertId]
    );
    const user = rows[0];
    const token = signAuthToken(user);

    trackAnalyticsEvent({
      eventType: 'user_register',
      userId: user.id,
      entityId: user.id,
      dedupKey: `register:${user.id}`,
    });
    trackDailyActiveUser(user.id);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      token,
      user: formatUserPublic(user),
    });
  } catch (error) {
    console.error('[Auth] Register error:', error);
    return res.status(500).json({ success: false, message: 'Unable to create your account right now.' });
  }
};

export const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res
        .status(400)
        .json({ success: false, message: 'Email and password are required.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const [rows] = await db.query('SELECT * FROM users WHERE email = ? LIMIT 1', [
      normalizedEmail,
    ]);
    const user = rows[0];

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'Account is deactivated.' });
    }

    const isMatch = await bcrypt.compare(String(password), user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const token = signAuthToken(user);

    trackAnalyticsEvent({
      eventType: 'user_login',
      userId: user.id,
      entityId: user.id,
    });
    trackDailyActiveUser(user.id);

    return res.json({
      success: true,
      message: 'Login successful.',
      token,
      user: formatUserPublic(user),
    });
  } catch (error) {
    console.error('[Auth] Login error:', error);
    return res.status(500).json({ success: false, message: 'Unable to sign you in right now.' });
  }
};

export const logout = async (req, res) => {
  try {
    const io = req.app.get('io');
    if (req.user?.id) {
      await db.query(
        `UPDATE room_member_connections rmc
         JOIN room_members rm ON rm.id = rmc.room_member_id
         SET rmc.connection_status = 'disconnected',
             rmc.disconnected_at = NOW()
         WHERE rm.user_id = ? AND rmc.connection_status = 'connected'`,
        [req.user.id]
      );
      await forceDisconnectUserPresence(io, req.user.id);
    }

    return res.json({ success: true, message: 'Logged out successfully.' });
  } catch (error) {
    console.error('[Auth] Logout error:', error);
    return res.status(500).json({ success: false, message: 'Logout failed.' });
  }
};

export const getMe = async (req, res) => {
  return res.json({
    success: true,
    user: formatUserPublic(req.user),
  });
};

export const updateProfile = async (req, res) => {
  const conn = await db.getConnection();
  try {
    const { name, username, avatar, bio, currentPassword, newPassword } = req.body || {};
    const wantsPasswordChange = typeof newPassword === 'string' && newPassword.trim().length > 0;

    await conn.beginTransaction();

    const [rows] = await conn.query('SELECT * FROM users WHERE id = ? LIMIT 1 FOR UPDATE', [
      req.user.id,
    ]);
    const user = rows[0];
    if (!user) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const updatedName = name !== undefined ? String(name).trim() : user.name;
    if (!updatedName) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: 'Name cannot be empty.' });
    }

    let updatedUsername = user.username || null;
    if (username !== undefined) {
      const cleaned = String(username || '').trim().toLowerCase().replace(/^@+/, '');
      if (!cleaned) {
        updatedUsername = null;
      } else {
        if (!USERNAME_REGEX.test(cleaned)) {
          await conn.rollback();
          return res.status(400).json({
            success: false,
            message:
              'Username must be 3-32 characters and contain only letters, numbers, underscores, dots, or hyphens.',
          });
        }
        const [dup] = await conn.query(
          'SELECT id FROM users WHERE LOWER(username) = ? AND id != ? LIMIT 1',
          [cleaned, req.user.id]
        );
        if (dup.length > 0) {
          await conn.rollback();
          return res.status(409).json({
            success: false,
            message: 'That username is already taken. Please choose another.',
          });
        }
        updatedUsername = cleaned;
      }
    }

    if (avatar !== undefined && avatar !== null && String(avatar).trim() !== '' && !isSafeAvatarUrl(avatar)) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'Invalid avatar URL. Use a built-in avatar or an https:// image link.',
      });
    }

    // Validate password change BEFORE committing ANY profile update!
    let nextHashedPassword = null;
    if (wantsPasswordChange) {
      if (!currentPassword) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: 'Current password is required to set a new password.',
        });
      }
      if (String(newPassword).length < 8) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: 'New password must be at least 8 characters.',
        });
      }
      const isMatch = await bcrypt.compare(String(currentPassword), user.password);
      if (!isMatch) {
        await conn.rollback();
        return res.status(401).json({
          success: false,
          message: 'Current password is incorrect.',
        });
      }
      nextHashedPassword = await bcrypt.hash(String(newPassword), 10);
    }

    const updatedBio =
      bio !== undefined ? String(bio || '').trim().slice(0, 280) || null : user.bio || null;

    const updatedAvatar =
      avatar !== undefined ? (avatar ? String(avatar).trim().slice(0, 500) : null) : user.avatar;

    if (nextHashedPassword) {
      await conn.query(
        `UPDATE users
         SET name = ?, username = ?, avatar = ?, bio = ?, password = ?, token_version = token_version + 1
         WHERE id = ?`,
        [
          updatedName.slice(0, 100),
          updatedUsername,
          updatedAvatar,
          updatedBio,
          nextHashedPassword,
          req.user.id,
        ]
      );
    } else {
      await conn.query(
        'UPDATE users SET name = ?, username = ?, avatar = ?, bio = ? WHERE id = ?',
        [updatedName.slice(0, 100), updatedUsername, updatedAvatar, updatedBio, req.user.id]
      );
    }

    const [updatedRows] = await conn.query(
      'SELECT id, name, username, email, avatar, bio, presence_status, is_active, token_version, last_seen_at, created_at FROM users WHERE id = ?',
      [req.user.id]
    );

    await conn.commit();

    const updatedUser = updatedRows[0];
    let freshToken = null;
    if (nextHashedPassword) {
      await revokeOtherUserSessions(req.app.get('io'), req.user.id);
      freshToken = signAuthToken(updatedUser);
    }

    return res.json({
      success: true,
      message: nextHashedPassword
        ? 'Profile and password updated. Other active sessions have been signed out.'
        : 'Profile updated successfully.',
      ...(freshToken ? { token: freshToken } : {}),
      user: formatUserPublic(updatedUser),
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[Auth] Update profile error:', error);
    return res.status(500).json({ success: false, message: 'Failed to update profile.' });
  } finally {
    conn.release();
  }
};

export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required.',
      });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters.',
      });
    }
    if (confirmPassword !== undefined && String(newPassword) !== String(confirmPassword)) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirmation do not match.',
      });
    }

    const [rows] = await db.query(
      'SELECT id, name, email, password, token_version FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );
    const user = rows[0];
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const isMatch = await bcrypt.compare(String(currentPassword), user.password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect.',
      });
    }

    const hashed = await bcrypt.hash(String(newPassword), 10);
    await db.query(
      'UPDATE users SET password = ?, token_version = token_version + 1 WHERE id = ?',
      [hashed, req.user.id]
    );

    const [updatedRows] = await db.query(
      'SELECT id, name, email, token_version FROM users WHERE id = ? LIMIT 1',
      [req.user.id]
    );
    const freshToken = signAuthToken(updatedRows[0]);

    await revokeOtherUserSessions(req.app.get('io'), req.user.id);

    return res.json({
      success: true,
      token: freshToken,
      message: 'Password updated! Other devices have been signed out for security.',
    });
  } catch (error) {
    console.error('[Auth] Change password error:', error);
    return res.status(500).json({ success: false, message: 'Failed to change password.' });
  }
};

export const uploadAvatar = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Please choose an image file.' });
    }

    // Verify real image magic bytes — reject disguised non-image files
    const sigCheck = await verifyImageMagicBytes(req.file.path);
    if (!sigCheck.valid) {
      await safeDeleteFile(req.file.path).catch(() => {});
      return res.status(400).json({
        success: false,
        message: 'Uploaded file is not a valid JPG, PNG, WebP, or GIF image.',
      });
    }

    const baseUrl = env.apiPublicUrl || `${req.protocol}://${req.get('host')}`;
    const publicUrl = `${baseUrl}/uploads/avatars/${req.file.filename}`;
    await db.query('UPDATE users SET avatar = ? WHERE id = ?', [publicUrl, req.user.id]);

    const [rows] = await db.query(
      'SELECT id, name, username, email, avatar, bio, presence_status, is_active, token_version, last_seen_at, created_at FROM users WHERE id = ?',
      [req.user.id]
    );

    return res.json({
      success: true,
      message: 'Profile picture updated successfully.',
      avatarUrl: publicUrl,
      user: formatUserPublic(rows[0]),
    });
  } catch (error) {
    if (req.file?.path) {
      await safeDeleteFile(req.file.path).catch(() => {});
    }
    console.error('[Auth] Avatar upload error:', error);
    return res.status(500).json({ success: false, message: 'Failed to upload profile picture.' });
  }
};

/**
 * Forgot Password request.
 * Always returns a generic success message to prevent email enumeration.
 * Note: Sending emails requires SMTP_* environment variables to be configured.
 */
export const forgotPassword = async (req, res) => {
  const genericMessage =
    'If an account exists with that email, password reset instructions have been prepared.';

  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email || !EMAIL_REGEX.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    const smtpConfigured = Boolean(env.smtpHost && env.smtpUser && env.smtpPass && env.smtpFrom);

    const [rows] = await db.query(
      'SELECT id, name, email, is_active FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    const user = rows[0];

    if (user && user.is_active) {
      const rawToken = generateResetToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      // Invalidate any previous unused reset tokens for this user
      await db.query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL',
        [user.id]
      );
      await db.query(
        'INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
        [user.id, tokenHash, expiresAt]
      );

      const primaryClientOrigin = String(env.clientUrl || '').split(',')[0].trim().replace(/\/+$/, '');
      const resetLink = `${primaryClientOrigin || 'http://localhost:5173'}/reset-password?token=${rawToken}`;

      if (!smtpConfigured && !env.isProduction) {
        console.info(`[Auth][Dev Only] Password reset link for ${email}: ${resetLink}`);
      } else if (!smtpConfigured) {
        console.warn(
          '[Auth] Password reset requested but SMTP is not configured. Configure SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM to deliver emails.'
        );
      }
      // Note: Email transport integration (e.g., Nodemailer/Resend) can dispatch `resetLink` when SMTP_* is configured.
    }

    return res.json({
      success: true,
      emailDeliveryConfigured: smtpConfigured,
      message: smtpConfigured
        ? genericMessage
        : 'Password reset is currently awaiting email service setup on the server. If you need urgent access, contact the site administrator.',
    });
  } catch (error) {
    console.error('[Auth] Forgot password error:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to process your request right now. Please try again later.',
    });
  }
};

export const resetPassword = async (req, res) => {
  const conn = await db.getConnection();
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    const confirmPassword = req.body?.confirmPassword;

    if (!token) {
      return res.status(400).json({ success: false, message: 'Reset token is missing.' });
    }
    if (newPassword.length < 8) {
      return res
        .status(400)
        .json({ success: false, message: 'New password must be at least 8 characters.' });
    }
    if (confirmPassword !== undefined && newPassword !== String(confirmPassword)) {
      return res
        .status(400)
        .json({ success: false, message: 'Passwords do not match.' });
    }

    const tokenHash = hashToken(token);
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT id, user_id, expires_at, used_at
       FROM password_reset_tokens
       WHERE token_hash = ?
       LIMIT 1
       FOR UPDATE`,
      [tokenHash]
    );
    const record = rows[0];
    if (!record || record.used_at || new Date(record.expires_at).getTime() <= Date.now()) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: 'This password reset link is invalid or has expired.',
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await conn.query(
      'UPDATE users SET password = ?, token_version = token_version + 1 WHERE id = ?',
      [hashedPassword, record.user_id]
    );
    await conn.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL',
      [record.user_id]
    );

    await conn.commit();

    await revokeOtherUserSessions(req.app.get('io'), record.user_id);

    return res.json({
      success: true,
      message: 'Your password has been reset. You can now sign in with your new password.',
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('[Auth] Reset password error:', error);
    return res.status(500).json({
      success: false,
      message: 'Unable to reset your password right now.',
    });
  } finally {
    conn.release();
  }
};

export const updatePresenceStatus = async (req, res) => {
  try {
    const raw = String(req.body?.status || '').trim().toLowerCase();
    if (!['online', 'busy'].includes(raw)) {
      return res.status(400).json({
        success: false,
        message: 'Status must be either "online" or "busy".',
      });
    }
    const io = req.app.get('io');
    const snapshot = await setUserManualStatus(io, req.user.id, raw);
    return res.json({
      success: true,
      presence_status: snapshot.manualStatus,
      effective_status: snapshot.effectiveStatus,
      activity: snapshot.activity,
    });
  } catch (error) {
    console.error('[Auth] Update presence error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to update presence status.',
    });
  }
};
