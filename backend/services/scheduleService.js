import db from '../config/db.js';
import { createNotificationsForUsers } from './notificationService.js';

let reminderTimer = null;

export const startScheduledPartySweep = (io) => {
  if (reminderTimer) clearInterval(reminderTimer);

  reminderTimer = setInterval(async () => {
    try {
      // 1. Send upcoming party reminders within each party's reminder_minutes window
      const [dueReminders] = await db.query(
        `SELECT sp.*, UNIX_TIMESTAMP(sp.scheduled_at) * 1000 AS scheduled_at_ms
         FROM scheduled_parties sp
         WHERE sp.status = 'scheduled'
           AND sp.reminder_sent = FALSE
           AND sp.scheduled_at <= DATE_ADD(NOW(), INTERVAL sp.reminder_minutes MINUTE)
           AND sp.scheduled_at > DATE_SUB(NOW(), INTERVAL 30 MINUTE)
         LIMIT 20`
      );

      for (const party of dueReminders) {
        const [invites] = await db.query(
          `SELECT user_id FROM scheduled_party_invites WHERE party_id = ? AND rsvp_status != 'declined'`,
          [party.id]
        );
        const recipientSet = new Set([
          Number(party.creator_id),
          ...invites.map((i) => Number(i.user_id)),
        ]);
        const minsLeft = Math.max(
          0,
          Math.round((Number(party.scheduled_at_ms) - Date.now()) / 60000)
        );
        const link = party.room_id ? `/room/${party.room_id}` : '/dashboard?tab=schedule';

        await createNotificationsForUsers(
          Array.from(recipientSet),
          {
            type: 'scheduled_party_reminder',
            title: minsLeft <= 1 ? 'Watch Party Starting Now!' : `Watch Party in ${minsLeft} min`,
            message: `"${party.title}" starts ${minsLeft <= 1 ? 'shortly' : `in about ${minsLeft} minutes`}. Get your popcorn ready!`,
            link,
            roomId: party.room_id || null,
            actorId: party.creator_id,
            entityId: party.id,
            metadata: { partyId: party.id, roomId: party.room_id },
          },
          { io }
        );

        await db.query(`UPDATE scheduled_parties SET reminder_sent = TRUE WHERE id = ?`, [party.id]);
        await db.query(
          `UPDATE scheduled_party_invites SET reminder_sent = TRUE WHERE party_id = ?`,
          [party.id]
        );

        if (io) {
          for (const uid of recipientSet) {
            io.to(`user:${uid}`).emit('schedule:reminder', {
              partyId: Number(party.id),
              roomId: party.room_id ? Number(party.room_id) : null,
              title: party.title,
              minutesLeft: minsLeft,
              scheduledAt: party.scheduled_at,
            });
          }
        }
      }

      // 2. Flip parties whose start time has arrived to 'live'
      await db.query(
        `UPDATE scheduled_parties
         SET status = 'live'
         WHERE status = 'scheduled'
           AND scheduled_at <= NOW()
           AND scheduled_at >= DATE_SUB(NOW(), INTERVAL 6 HOUR)`
      );
    } catch {
      // Non-blocking background job
    }
  }, 30 * 1000);

  reminderTimer.unref?.();
  return reminderTimer;
};
