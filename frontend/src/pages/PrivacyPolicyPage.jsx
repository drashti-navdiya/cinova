import { Shield } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-full bg-cinova-bg px-4 py-10 text-cinova-text sm:px-6">
      <article className="mx-auto max-w-3xl rounded-2xl border border-cinova-border bg-cinova-card p-6 sm:p-10">
        <div className="mb-6 border-b border-cinova-border-subtle pb-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-cinova-border bg-cinova-secondary px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-cinova-gold-text">
            <Shield className="h-3.5 w-3.5" />
            Legal
          </div>
          <h1 className="font-display text-3xl font-bold text-cinova-text">Privacy Policy</h1>
          <p className="mt-2 text-xs text-cinova-muted">Last updated: December 20, 2026</p>
        </div>

        <div className="space-y-6 text-sm leading-relaxed text-cinova-secondary-text">
          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-cinova-text">1. Information We Collect</h2>
            <p>
              When you use CINOVA, we store the information needed to operate your account and watch
              parties: your display name, email address, optional username, bio, avatar selection or
              uploaded image, hashed password (never stored in plain text), friendships, room
              memberships, chat messages, emoji reactions, notifications, and personal watch history
              and progress.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-cinova-text">2. Uploaded Videos &amp; Retention</h2>
            <p>
              Video files uploaded inside Private Rooms are restricted to active room members while
              the room is open. When a room closes or expires after inactivity, uploaded videos stay
              replayable to eligible former members for a limited retention period (default: 7 days),
              after which the physical file is scheduled for automatic deletion. Personal watch
              history metadata (titles, timestamps, and completion state) is preserved unless you
              delete it from Watch History.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-cinova-text">3. Public vs. Private Rooms</h2>
            <p>
              If you create a Public Room, its room name, category, optional description, host
              display name and avatar, participant count, and active YouTube title/thumbnail may be
              visible to visitors browsing Public Rooms. Private Rooms are excluded from public
              listings and require an invitation link or room code.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-cinova-text">4. Voice &amp; Video Calls</h2>
            <p>
              Real-time voice and video calls use WebRTC peer-to-peer connections brokered through
              signaling servers (and optional STUN/TURN relays). CINOVA does not record or store
              call audio or video streams.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-cinova-text">5. Sessions &amp; Security</h2>
            <p>
              CINOVA uses signed authentication tokens stored in your browser to keep you signed
              in. Changing or resetting your password revokes tokens issued to other devices. Video
              playback uses short-lived, single-video stream links.
            </p>
          </section>

          <section>
            <h2 className="font-display mb-2 text-lg font-bold text-cinova-text">6. Your Controls</h2>
            <p>
              You can update your profile details, remove individual watch history items, clear all
              watch history, remove friends, leave rooms, or permanently delete rooms you host at
              any time inside the app.
            </p>
          </section>
        </div>

        <div className="mt-8 border-t border-cinova-border-subtle pt-5 text-xs text-cinova-muted">
          See also:{' '}
          <Link to="/terms" className="font-semibold text-cinova-gold-text hover:underline">
            Terms of Service
          </Link>{' '}
          ·{' '}
          <Link to="/dmca" className="font-semibold text-cinova-gold-text hover:underline">
            Copyright / DMCA Policy
          </Link>
        </div>
      </article>
    </div>
  );
}
