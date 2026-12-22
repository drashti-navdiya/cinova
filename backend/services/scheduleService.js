import db from '../config/db.js';
import { createNotificationsForUsers } from './notificationService.js';

let reminderTimer = null;
let sweepRunning = false;

export const MAX_PARTY_CAPACITY = 5;
export const WAITING_ROOM_WINDOW_MINUTES = 15;
export const HOST_NO_SHOW_MINUTES = 60;
export const AUTO_COMPLETE_HOURS = 6;

export const formatPartyTimeForZone = (epochMs, timeZone = 'UTC') => {
  const date = new Date(Number(epochMs));
  if (Number.isNaN(date.getTime())) return 'soon';
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timeZone || 'UTC',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
    }).format(date);
  }
};

export const formatPartyDateForZone = (epochMs, timeZone = 'UTC') => {
  const date = new Date(Number(epochMs));
  if (Number.isNaN(date.getTime())) return 'soon';
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: timeZone || 'UTC',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  }
};

export const formatPartyDateTimeForZone = (epochMs, timeZone = 'UTC') => {
  const date = new Date(Number(epochMs));
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timeZone || 'UTC',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'UTC',
    }).format(date);
  }
};

/**
 * Returns all invited friends who have NOT declined PLUS the host for reminders.
 * Unselected users and declined invitees are strictly excluded.
 */
const getReminderRecipients = async (party) => {
  const [invited] = await db.query(
    `SELECT user_id
     FROM scheduled_party_invites
     WHERE party_id = ? AND rsvp_status IN ('invited', 'accepted')`,
    [party.id]
  );
  const recipients = new Set([Number(party.creator_id)]);
  for (const row of invited) {
    recipients.add(Number(row.user_id));
  }
  return Array.from(recipients);
};

/**
 * Atomically records a reminder row before emitting the notification so
 * duplicates are impossible across restarts or overlapping sweeps.
 */
const tryDeliverReminder = async (io, party, reminderType, { title, message, minutesLeft }) => {
  const recipients = await getReminderRecipients(party);
  const deliveredTo = [];
  const link = party.room_id ? `/room/${party.room_id}` : '/dashboard#scheduled-parties';
  const dateStr = formatPartyDateForZone(party.scheduled_at_ms, party.timezone);
  const timeStr = formatPartyTimeForZone(party.scheduled_at_ms, party.timezone);

  for (const uid of recipients) {
    const [ins] = await db.query(
      `INSERT IGNORE INTO scheduled_party_reminders
         (party_id, user_id, reminder_type, scheduled_for, sent_at, status)
       VALUES (?, ?, ?, ?, NOW(), 'sent')`,
      [party.id, uid, reminderType, party.scheduled_at]
    );
    if (ins.affectedRows > 0) {
      deliveredTo.push(uid);
    }
  }

  if (deliveredTo.length === 0) return 0;

  await createNotificationsForUsers(
    deliveredTo,
    {
      type: 'scheduled_party_reminder',
      title,
      message,
      link,
      roomId: party.room_id || null,
      actorId: party.creator_id,
      entityId: null, // Deduplication is guaranteed persistently by scheduled_party_reminders
      metadata: {
        partyId: Number(party.id),
        roomId: party.room_id ? Number(party.room_id) : null,
        reminderType,
        scheduledAtMs: Number(party.scheduled_at_ms),
        scheduledDate: dateStr,
        scheduledTime: timeStr,
        partyTitle: party.title,
      },
    },
    { io }
  );

  if (io) {
    for (const uid of deliveredTo) {
      io.to(`user:${uid}`).emit('schedule:reminder', {
        partyId: Number(party.id),
        roomId: party.room_id ? Number(party.room_id) : null,
        title: party.title,
        reminderType,
        minutesLeft,
        scheduledAtMs: Number(party.scheduled_at_ms),
      });
    }
  }

  return deliveredTo.length;
};

export const runScheduledPartySweep = async (io) => {
  if (sweepRunning) return;
  sweepRunning = true;
  try {
    // 1. Load active upcoming/ongoing parties with exact epoch ms
    const [parties] = await db.query(
      `SELECT sp.*, UNIX_TIMESTAMP(sp.scheduled_at) * 1000 AS scheduled_at_ms
       FROM scheduled_parties sp
       WHERE sp.status IN ('scheduled', 'invitations_sent', 'waiting_room', 'live')
         AND sp.scheduled_at >= DATE_SUB(NOW(), INTERVAL 8 HOUR)
         AND sp.scheduled_at <= DATE_ADD(NOW(), INTERVAL 25 HOUR)
       LIMIT 100`
    );

    const nowMs = Date.now();

    for (const party of parties) {
      const schedMs = Number(party.scheduled_at_ms || 0);
      const diffMs = schedMs - nowMs;
      const diffMinutes = diffMs / 60000;
      const isActivePreLive = ['scheduled', 'invitations_sent', 'waiting_room'].includes(party.status);

      // 1a. 24-hour reminder (between 24h and 22h before start)
      if (isActivePreLive && Boolean(party.remind_24h) && diffMinutes <= 1440 && diffMinutes > 1320) {
        const dateStr = formatPartyDateForZone(schedMs, party.timezone);
        const timeStr = formatPartyTimeForZone(schedMs, party.timezone);
        await tryDeliverReminder(io, party, '24h', {
          title: `Reminder: ${party.title} tomorrow`,
          message: `Your watch party "${party.title}" is scheduled for ${dateStr} at ${timeStr}.`,
          minutesLeft: Math.round(diffMinutes),
        });
      }

      // 1b. 15-minute reminder (between 15m and start time, catches restarts cleanly)
      if (isActivePreLive && Boolean(party.remind_15m) && diffMinutes <= 15 && diffMinutes > 0) {
        const minsLeft = Math.max(1, Math.round(diffMinutes));
        const dateStr = formatPartyDateForZone(schedMs, party.timezone);
        const timeStr = formatPartyTimeForZone(schedMs, party.timezone);
        await tryDeliverReminder(io, party, '15m', {
          title: `Starting in ${minsLeft} min: ${party.title}`,
          message: `Watch party "${party.title}" starts on ${dateStr} at ${timeStr} (in ${minsLeft} min). Get ready!`,
          minutesLeft: minsLeft,
        });
      }

      // 1c. Start-time reminder (from 0m up to +15m after start)
      if (isActivePreLive && Boolean(party.remind_at_start) && diffMinutes <= 0 && diffMinutes >= -15) {
        const dateStr = formatPartyDateForZone(schedMs, party.timezone);
        const timeStr = formatPartyTimeForZone(schedMs, party.timezone);
        await tryDeliverReminder(io, party, 'start', {
          title: `Watch Party Starting: ${party.title}`,
          message: `Your watch party "${party.title}" (${dateStr} at ${timeStr}) is ready. Join the room now!`,
          minutesLeft: 0,
        });
        await db.query(
          `UPDATE scheduled_parties SET reminder_sent = TRUE WHERE id = ?`,
          [party.id]
        );
      }

      // 2. Waiting Room transition (15 minutes before scheduled start)
      if (
        (party.status === 'scheduled' || party.status === 'invitations_sent') &&
        diffMinutes <= WAITING_ROOM_WINDOW_MINUTES &&
        diffMinutes > -HOST_NO_SHOW_MINUTES
      ) {
        await db.query(
          `UPDATE scheduled_parties SET status = 'waiting_room' WHERE id = ? AND status IN ('scheduled', 'invitations_sent')`,
          [party.id]
        );
        if (io) {
          const recipients = await getReminderRecipients(party);
          for (const uid of recipients) {
            io.to(`user:${uid}`).emit('schedule:updated', {
              partyId: Number(party.id),
              status: 'waiting_room',
            });
          }
        }
      }

      // 3. Host no-show expiration (host never started/joined within grace window)
      if (
        isActivePreLive &&
        !party.host_joined_at &&
        diffMinutes <= -HOST_NO_SHOW_MINUTES
      ) {
        await db.query(
          `UPDATE scheduled_parties
           SET status = 'expired', expired_at = NOW()
           WHERE id = ? AND status IN ('scheduled', 'invitations_sent', 'waiting_room')`,
          [party.id]
        );
        const recipients = await getReminderRecipients(party);
        await createNotificationsForUsers(
          recipients,
          {
            type: 'scheduled_party_expired',
            title: 'Watch Party Expired',
            message: `"${party.title}" expired because the host did not start the session within ${HOST_NO_SHOW_MINUTES} minutes.`,
            link: '/dashboard#scheduled-parties',
            roomId: party.room_id || null,
            actorId: party.creator_id,
            metadata: { partyId: Number(party.id), status: 'expired' },
          },
          { io }
        );
        if (io) {
          for (const uid of recipients) {
            io.to(`user:${uid}`).emit('schedule:updated', {
              partyId: Number(party.id),
              status: 'expired',
            });
          }
        }
      }

      // 4. Auto-complete long-running live parties after 6 hours
      if (party.status === 'live') {
        const startedRef = party.started_at ? new Date(party.started_at).getTime() : schedMs;
        if (nowMs - startedRef >= AUTO_COMPLETE_HOURS * 3600 * 1000) {
          await db.query(
            `UPDATE scheduled_parties SET status = 'completed', completed_at = NOW() WHERE id = ? AND status = 'live'`,
            [party.id]
          );
          if (io) {
            const recipients = await getReminderRecipients(party);
            for (const uid of recipients) {
              io.to(`user:${uid}`).emit('schedule:updated', {
                partyId: Number(party.id),
                status: 'completed',
              });
            }
          }
        }
      }
    }

    // 5. Catch any older un-expired past parties missed while backend was down
    await db.query(
      `UPDATE scheduled_parties
       SET status = 'expired', expired_at = COALESCE(expired_at, NOW())
       WHERE status IN ('scheduled', 'invitations_sent', 'waiting_room')
         AND host_joined_at IS NULL
         AND scheduled_at < DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
      [HOST_NO_SHOW_MINUTES]
    );
  } catch (err) {
    console.warn('[ScheduleSweep] Error:', err.message);
  } finally {
    sweepRunning = false;
  }
};

export const markScheduledPartyHostJoined = async (roomId, userId, io = null) => {
  try {
    const [rows] = await db.query(
      `SELECT id, status, creator_id
       FROM scheduled_parties
       WHERE room_id = ?
         AND creator_id = ?
         AND status IN ('scheduled', 'invitations_sent', 'waiting_room', 'live')
         AND host_joined_at IS NULL
       LIMIT 1`,
      [Number(roomId), Number(userId)]
    );
    if (!rows[0]) return;
    await db.query(
      `UPDATE scheduled_parties SET host_joined_at = NOW() WHERE id = ?`,
      [rows[0].id]
    );
    if (io) {
      io.to(`user:${Number(userId)}`).emit('schedule:updated', {
        partyId: Number(rows[0].id),
        hostJoined: true,
      });
    }
  } catch {
    // Non-blocking
  }
};

export const startScheduledPartySweep = (io) => {
  if (reminderTimer) clearInterval(reminderTimer);

  // Run once immediately on boot so reminders missed during restart fire promptly
  setTimeout(() => runScheduledPartySweep(io), 2500).unref?.();

  reminderTimer = setInterval(() => {
    runScheduledPartySweep(io);
  }, 30 * 1000);

  reminderTimer.unref?.();
  return reminderTimer;
};
