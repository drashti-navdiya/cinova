import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Check,
  Clock,
  Globe,
  Loader2,
  Lock,
  Play,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import api from '../services/api';
import { getSocket } from '../services/socket';

const formatCountdown = (targetMs, nowMs) => {
  const diff = Math.max(0, Number(targetMs || 0) - nowMs);
  if (diff <= 0) return 'Starting now!';
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
};

export default function ScheduledPartiesPanel({ buddies = [] }) {
  const navigate = useNavigate();
  const [parties, setParties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Movies');
  const [visibility, setVisibility] = useState('private');
  const [scheduledAt, setScheduledAt] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setSeconds(0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [reminderMinutes, setReminderMinutes] = useState(15);
  const [invitedIds, setInvitedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadParties = async () => {
    try {
      const { data } = await api.get('/schedule');
      setParties(data.parties || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadParties();
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    const socket = getSocket();
    const handleUpdated = () => loadParties();
    socket?.on('schedule:updated', handleUpdated);
    socket?.on('schedule:reminder', handleUpdated);
    return () => {
      clearInterval(tick);
      socket?.off('schedule:updated', handleUpdated);
      socket?.off('schedule:reminder', handleUpdated);
    };
  }, []);

  const toggleInvite = (uid) => {
    setInvitedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Enter a watch party room name.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/schedule', {
        title: title.trim(),
        description: description.trim(),
        category,
        visibility,
        scheduledAt: new Date(scheduledAt).toISOString(),
        reminderMinutes: Number(reminderMinutes) || 15,
        invitedUserIds: invitedIds,
      });
      setTitle('');
      setDescription('');
      setInvitedIds([]);
      setShowForm(false);
      await loadParties();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not schedule watch party.');
    } finally {
      setSaving(false);
    }
  };

  const handleJoin = async (partyId) => {
    try {
      const { data } = await api.post(`/schedule/${partyId}/join`);
      if (data?.roomId) navigate(`/room/${data.roomId}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to join scheduled party.');
    }
  };

  const handleRsvp = async (partyId, status) => {
    try {
      await api.post(`/schedule/${partyId}/rsvp`, { status });
      await loadParties();
    } catch {
      // ignore
    }
  };

  const handleCancel = async (partyId) => {
    try {
      await api.delete(`/schedule/${partyId}`);
      setParties((prev) => prev.filter((p) => p.id !== partyId));
    } catch {
      // ignore
    }
  };

  return (
    <section className="rounded-3xl border border-[#263449] bg-[#101827] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display flex items-center gap-2 text-lg font-extrabold text-white">
            <Calendar className="h-5 w-5 text-[#00D4FF]" />
            Scheduled Watch Parties
          </h2>
          <p className="mt-0.5 text-xs text-[#8896AB]">
            Plan movie nights ahead with countdown timers and automatic reminders.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
        >
          {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showForm ? 'Cancel' : 'Schedule Party'}
        </button>
      </div>

      {error && (
        <div className="mt-3 rounded-xl border border-red-500/45 bg-[#1c090c] px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="animate-scale-pop mt-4 grid grid-cols-1 gap-3.5 rounded-2xl border border-[#008CFF]/50 bg-[#050B18] p-4 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#B0BAC9]">Room Name</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Friday Sci-Fi Marathon"
              maxLength={150}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#B0BAC9]">Date &amp; Time</label>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-bold text-[#B0BAC9]">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Bring snacks! Voting starts 10 minutes before playback."
              maxLength={500}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#B0BAC9]">Reminder</label>
            <select
              value={reminderMinutes}
              onChange={(e) => setReminderMinutes(Number(e.target.value))}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            >
              <option value={5}>5 minutes before</option>
              <option value={15}>15 minutes before</option>
              <option value={30}>30 minutes before</option>
              <option value={60}>1 hour before</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-[#B0BAC9]">Visibility</label>
            <div className="grid grid-cols-2 gap-2">
              {['private', 'public'].map((vis) => (
                <button
                  key={vis}
                  type="button"
                  onClick={() => setVisibility(vis)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold capitalize ${
                    visibility === vis
                      ? 'border-[#00B7FF] bg-[#0B1A33] text-white'
                      : 'border-[#263449] bg-[#101827] text-[#8896AB]'
                  }`}
                >
                  {vis === 'public' ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  {vis}
                </button>
              ))}
            </div>
          </div>

          {buddies.length > 0 && (
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-[11px] font-bold text-[#B0BAC9]">
                Invite Friends ({invitedIds.length} selected)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {buddies.map((b) => {
                  const sel = invitedIds.includes(b.id);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => toggleInvite(b.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                        sel
                          ? 'border-[#00D4FF] bg-[#008CFF]/25 text-white'
                          : 'border-[#263449] bg-[#101827] text-[#B0BAC9] hover:border-[#008CFF]'
                      }`}
                    >
                      {sel && <Check className="h-3 w-3 text-[#00D4FF]" />}
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bell className="h-4 w-4" />}
              Create Scheduled Party
            </button>
          </div>
        </form>
      )}

      {/* List */}
      <div className="mt-4">
        {loading ? (
          <div className="flex items-center justify-center py-8 text-xs text-[#8896AB]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#00D4FF]" />
            Loading schedule...
          </div>
        ) : parties.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#263449] bg-[#050B18] p-6 text-center text-xs text-[#8896AB]">
            No upcoming watch parties scheduled yet. Click <strong className="text-white">Schedule Party</strong> to plan your next night!
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {parties.map((p) => {
              const isLive = p.status === 'live' || p.scheduled_at_ms <= nowMs;
              return (
                <div
                  key={p.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 ${
                    isLive
                      ? 'border-emerald-500/50 bg-gradient-to-br from-[#071f17]/80 to-[#101827]'
                      : 'border-[#263449] bg-[#050B18]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                              isLive
                                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
                                : 'border-[#00B7FF]/40 bg-[#0B1A33] text-[#00D4FF]'
                            }`}
                          >
                            {isLive ? '● LIVE NOW' : `⏳ ${formatCountdown(p.scheduled_at_ms, nowMs)}`}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] text-[#8896AB]">
                            {p.visibility === 'public' ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                            {p.category || 'Movies'}
                          </span>
                        </div>
                        <h3 className="mt-1.5 truncate text-sm font-bold text-white">{p.title}</h3>
                        {p.description && (
                          <p className="mt-1 line-clamp-2 text-[11px] text-[#B0BAC9]">
                            {p.description}
                          </p>
                        )}
                      </div>
                      {p.is_creator && (
                        <button
                          type="button"
                          onClick={() => handleCancel(p.id)}
                          title="Cancel scheduled party"
                          className="rounded-lg border border-[#263449] p-1.5 text-[#8896AB] hover:border-red-500/50 hover:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[#8896AB]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#00B7FF]" />
                        {new Date(p.scheduled_at_ms).toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-[#00B7FF]" />
                        {p.accepted_count + 1} going
                      </span>
                    </div>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#1B263B] pt-3">
                    {!p.is_creator && (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRsvp(p.id, 'accepted')}
                          className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold ${
                            p.my_rsvp_status === 'accepted'
                              ? 'border-emerald-500/50 bg-[#071f17] text-emerald-300'
                              : 'border-[#263449] text-[#B0BAC9] hover:border-emerald-500/40'
                          }`}
                        >
                          Going
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRsvp(p.id, 'declined')}
                          className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold ${
                            p.my_rsvp_status === 'declined'
                              ? 'border-red-500/50 bg-[#1f0a0c] text-red-300'
                              : 'border-[#263449] text-[#B0BAC9] hover:border-red-500/40'
                          }`}
                        >
                          Can&apos;t make it
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleJoin(p.id)}
                      className="btn-primary ml-auto inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11px] font-bold"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      {isLive ? 'Join Now' : 'Open Room'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
