import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Film,
  Globe,
  Link2,
  Loader2,
  Lock,
  Play,
  Plus,
  Radio,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import api from '../services/api';
import { getSocket } from '../services/socket';
import UserAvatar from './UserAvatar';
import { validatePlatformUrl } from '../utils/streamingPlatforms';

const MAX_CAPACITY = 5;
const MAX_INVITES = MAX_CAPACITY - 1;
const WAITING_ROOM_MS = 15 * 60 * 1000;

const getLocalDateInput = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getLocalTimeInput = (date) => {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
};

const formatCountdown = (targetMs, nowMs) => {
  const diff = Number(targetMs || 0) - nowMs;
  if (diff <= 0) return 'Ready now';
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${String(s).padStart(2, '0')}s`;
  return `${m}m ${String(s).padStart(2, '0')}s`;
};

const formatLocalDateTime = (ms) => {
  const d = new Date(Number(ms));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const getLifecycleBadge = (status) => {
  switch (status) {
    case 'live':
      return {
        label: 'Live',
        className: 'badge-success',
        dotClass: 'bg-cinova-success animate-pulse',
      };
    case 'waiting_room':
      return {
        label: 'Waiting Room',
        className: 'badge-warning',
        dotClass: 'bg-cinova-warning animate-pulse',
      };
    case 'invitations_sent':
      return {
        label: 'Invitations Sent',
        className: 'border-cinova-gold/45 bg-cinova-gold-muted text-cinova-gold-text',
        dotClass: 'bg-cinova-gold',
      };
    case 'completed':
      return {
        label: 'Completed',
        className: 'border-cinova-border bg-cinova-elevated text-cinova-secondary-text',
        dotClass: 'bg-cinova-muted',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        className: 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger',
        dotClass: 'bg-cinova-danger',
      };
    case 'expired':
      return {
        label: 'Expired',
        className: 'badge-warning',
        dotClass: 'bg-cinova-warning',
      };
    default:
      return {
        label: 'Scheduled',
        className: 'border-cinova-gold/45 bg-cinova-gold-muted text-cinova-gold-text',
        dotClass: 'bg-cinova-gold',
      };
  }
};

const getRsvpBadge = (rsvp) => {
  if (rsvp === 'accepted') {
    return { label: 'Accepted', className: 'border-cinova-success-border bg-cinova-success-bg text-cinova-success' };
  }
  if (rsvp === 'declined') {
    return { label: 'Declined', className: 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger' };
  }
  return { label: 'Pending', className: 'border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning' };
};

export default function ScheduledPartiesPanel({ buddies = [] }) {
  const navigate = useNavigate();
  const [parties, setParties] = useState([]);
  const [scope, setScope] = useState('upcoming'); // 'upcoming' | 'past'
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const [notice, setNotice] = useState({ type: '', text: '' });
  const [error, setError] = useState('');

  // Scheduling form state
  const defaultFuture = useMemo(() => new Date(Date.now() + 60 * 60 * 1000), []);
  const [title, setTitle] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [schedDate, setSchedDate] = useState(() => getLocalDateInput(defaultFuture));
  const [schedTime, setSchedTime] = useState(() => getLocalTimeInput(defaultFuture));
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Movies');
  const [visibility, setVisibility] = useState('private');
  const [remind24h, setRemind24h] = useState(true);
  const [remind15m, setRemind15m] = useState(true);
  const [remindAtStart, setRemindAtStart] = useState(true);
  const [friendSearch, setFriendSearch] = useState('');
  const [invitedIds, setInvitedIds] = useState([]);
  const [saving, setSaving] = useState(false);

  // Modals
  const [detailParty, setDetailParty] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleTitle, setRescheduleTitle] = useState('');
  const [rescheduleDesc, setRescheduleDesc] = useState('');
  const [rescheduling, setRescheduling] = useState(false);
  const [busyPartyId, setBusyPartyId] = useState(null);
  const [cancelConfirmParty, setCancelConfirmParty] = useState(null);

  const userTimezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  // Normalize buddy id cleanly (backend returns user_id)
  const normalizedBuddies = useMemo(
    () =>
      (buddies || [])
        .map((b) => ({
          id: Number(b.user_id ?? b.id),
          name: b.name || 'Friend',
          username: b.username || null,
          avatar: b.avatar || null,
          is_online: Boolean(b.is_online),
        }))
        .filter((b) => Number.isInteger(b.id) && b.id > 0),
    [buddies]
  );

  const buddyById = useMemo(
    () => new Map(normalizedBuddies.map((b) => [b.id, b])),
    [normalizedBuddies]
  );

  const filteredBuddies = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    if (!q) return normalizedBuddies;
    return normalizedBuddies.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        (b.username && b.username.toLowerCase().includes(q))
    );
  }, [normalizedBuddies, friendSearch]);

  const urlPreview = useMemo(() => {
    const trimmed = videoUrl.trim();
    if (!trimmed) return null;
    return validatePlatformUrl(trimmed);
  }, [videoUrl]);

  const loadParties = useCallback(async (targetScope = scope) => {
    try {
      const { data } = await api.get('/schedule', { params: { scope: targetScope } });
      setParties(data.parties || []);
    } catch {
      // keep existing UI stable
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    setLoading(true);
    loadParties(scope);
  }, [scope, loadParties]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    const socket = getSocket();
    const handleUpdated = () => loadParties(scope);
    socket?.on('schedule:updated', handleUpdated);
    socket?.on('schedule:reminder', handleUpdated);
    return () => {
      clearInterval(tick);
      socket?.off('schedule:updated', handleUpdated);
      socket?.off('schedule:reminder', handleUpdated);
    };
  }, [scope, loadParties]);

  useEffect(() => {
    if (!detailParty && !rescheduleTarget && !cancelConfirmParty) return undefined;
    const handleEsc = (e) => {
      if (e.key !== 'Escape') return;
      if (cancelConfirmParty && busyPartyId !== cancelConfirmParty.id) {
        setCancelConfirmParty(null);
      } else if (rescheduleTarget && !rescheduling) {
        setRescheduleTarget(null);
      } else if (detailParty) {
        setDetailParty(null);
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [detailParty, rescheduleTarget, cancelConfirmParty, rescheduling, busyPartyId]);

  const flashNotice = (type, text) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 4500);
  };

  const toggleInvite = (uid) => {
    setError('');
    setInvitedIds((prev) => {
      if (prev.includes(uid)) {
        return prev.filter((id) => id !== uid);
      }
      if (prev.length >= MAX_INVITES) {
        setError(`Room capacity is ${MAX_CAPACITY} (including you as host). You can invite up to ${MAX_INVITES} friends.`);
        return prev;
      }
      return [...prev, uid];
    });
  };

  const resetForm = () => {
    const nextFuture = new Date(Date.now() + 60 * 60 * 1000);
    setTitle('');
    setVideoTitle('');
    setVideoUrl('');
    setDescription('');
    setCategory('Movies');
    setVisibility('private');
    setSchedDate(getLocalDateInput(nextFuture));
    setSchedTime(getLocalTimeInput(nextFuture));
    setRemind24h(true);
    setRemind15m(true);
    setRemindAtStart(true);
    setFriendSearch('');
    setInvitedIds([]);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Watch party title is required.');
      return;
    }
    if (!videoTitle.trim()) {
      setError('Video title is required.');
      return;
    }
    if (!schedDate || !schedTime) {
      setError('Please choose both a date and time.');
      return;
    }
    const targetDate = new Date(`${schedDate}T${schedTime}`);
    if (Number.isNaN(targetDate.getTime()) || targetDate.getTime() <= Date.now() + 30 * 1000) {
      setError('Only future dates and times are allowed.');
      return;
    }
    if (videoUrl.trim() && urlPreview && !urlPreview.valid) {
      setError(urlPreview.error || 'Please enter a supported video URL.');
      return;
    }
    if (visibility === 'public' && videoUrl.trim() && urlPreview?.valid && !urlPreview.platform?.embedSupported) {
      setError('Public scheduled watch parties only support synchronized YouTube links.');
      return;
    }

    setSaving(true);
    try {
      const { data } = await api.post('/schedule', {
        title: title.trim(),
        videoTitle: videoTitle.trim(),
        videoUrl: videoUrl.trim(),
        description: description.trim(),
        category,
        visibility,
        scheduledAt: targetDate.toISOString(),
        timezone: userTimezone,
        remind24h,
        remind15m,
        remindAtStart,
        invitedUserIds: invitedIds,
      });
      resetForm();
      setShowForm(false);
      setScope('upcoming');
      await loadParties('upcoming');
      flashNotice('success', data?.message || 'Watch party scheduled!');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not schedule watch party.');
    } finally {
      setSaving(false);
    }
  };

  const handleRsvp = async (partyId, status) => {
    setError('');
    setBusyPartyId(partyId);
    try {
      const { data } = await api.post(`/schedule/${partyId}/rsvp`, { status });
      await loadParties(scope);
      if (detailParty?.id === partyId) {
        const res = await api.get(`/schedule/${partyId}`);
        setDetailParty(res.data.party || null);
      }
      flashNotice('success', data?.message || `Invitation ${status}.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not update RSVP status.');
    } finally {
      setBusyPartyId(null);
    }
  };

  const handleJoin = async (party) => {
    setError('');
    setBusyPartyId(party.id);
    try {
      const { data } = await api.post(`/schedule/${party.id}/join`);
      if (data?.roomId) navigate(`/room/${data.roomId}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to join scheduled party.');
    } finally {
      setBusyPartyId(null);
    }
  };

  const handleStartParty = async (party) => {
    setError('');
    setBusyPartyId(party.id);
    try {
      const { data } = await api.post(`/schedule/${party.id}/start`);
      await loadParties(scope);
      flashNotice('success', data?.message || 'Watch party is live!');
      if (data?.roomId) {
        navigate(`/room/${data.roomId}`);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to start watch party.');
    } finally {
      setBusyPartyId(null);
    }
  };

  const handleCompleteParty = async (partyId) => {
    setError('');
    setBusyPartyId(partyId);
    try {
      await api.post(`/schedule/${partyId}/complete`);
      await loadParties(scope);
      if (detailParty?.id === partyId) setDetailParty(null);
      flashNotice('success', 'Watch party marked as completed.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark party as completed.');
    } finally {
      setBusyPartyId(null);
    }
  };

  const openReschedule = (party) => {
    const d = new Date(party.scheduled_at_ms);
    setRescheduleTarget(party);
    setRescheduleDate(getLocalDateInput(d));
    setRescheduleTime(getLocalTimeInput(d));
    setRescheduleTitle(party.title || '');
    setRescheduleDesc(party.description || '');
    setError('');
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setError('');
    const nextDate = new Date(`${rescheduleDate}T${rescheduleTime}`);
    if (Number.isNaN(nextDate.getTime()) || nextDate.getTime() <= Date.now() + 30 * 1000) {
      setError('Please pick a future date and time to reschedule.');
      return;
    }
    setRescheduling(true);
    try {
      const { data } = await api.patch(`/schedule/${rescheduleTarget.id}`, {
        scheduledAt: nextDate.toISOString(),
        timezone: userTimezone,
        title: rescheduleTitle.trim() || rescheduleTarget.title,
        description: rescheduleDesc.trim(),
      });
      setRescheduleTarget(null);
      await loadParties(scope);
      flashNotice('success', data?.message || 'Watch party rescheduled.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reschedule watch party.');
    } finally {
      setRescheduling(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelConfirmParty) return;
    setBusyPartyId(cancelConfirmParty.id);
    try {
      const { data } = await api.delete(`/schedule/${cancelConfirmParty.id}`);
      setCancelConfirmParty(null);
      if (detailParty?.id === cancelConfirmParty.id) setDetailParty(null);
      await loadParties(scope);
      flashNotice('info', data?.message || 'Watch party cancelled.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to cancel watch party.');
    } finally {
      setBusyPartyId(null);
    }
  };

  const todayMinDate = getLocalDateInput(new Date());

  return (
    <section
      id="scheduled-parties"
      className="rounded-3xl border border-cinova-border bg-cinova-card p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display flex items-center gap-2 text-lg font-extrabold text-cinova-text">
            <Calendar className="h-5 w-5 text-cinova-gold" />
            Upcoming Watch Parties
          </h2>
          <p className="mt-0.5 text-xs text-cinova-muted">
            Schedule movie nights (up to {MAX_CAPACITY} participants), invite friends, and get automated reminders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-cinova-border bg-cinova-secondary p-0.5">
            {[
              { id: 'upcoming', label: 'Upcoming' },
              { id: 'past', label: 'Past' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors ${
                  scope === tab.id
                    ? 'bg-cinova-gold text-cinova-on-gold'
                    : 'text-cinova-muted hover:text-cinova-text'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setError('');
              setShowForm((v) => !v);
            }}
            className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
          >
            {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {showForm ? 'Close' : 'Schedule Party'}
          </button>
        </div>
      </div>

      {notice.text && (
        <div
          className={`mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            notice.type === 'success'
              ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
              : 'border-cinova-gold/45 bg-cinova-gold-muted text-cinova-gold-text'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice({ type: '', text: '' })} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg px-3.5 py-2.5 text-xs text-cinova-danger">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-cinova-danger" />
            {error}
          </span>
          <button type="button" onClick={() => setError('')} className="opacity-70 hover:opacity-100">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Scheduling Form */}
      {showForm && (
        <form
          onSubmit={handleCreate}
          className="animate-scale-pop mt-4 grid grid-cols-1 gap-3.5 rounded-2xl border border-cinova-gold/50 bg-cinova-secondary p-4 sm:grid-cols-2 sm:p-5"
        >
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 border-b border-cinova-border-subtle pb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-cinova-text">Schedule a Watch Party</h3>
              <p className="text-[11px] text-cinova-muted">
                Times are saved in your timezone ({userTimezone}). Playback always stays paused until you press Play.
              </p>
            </div>
            <span className="rounded-full border border-cinova-gold/40 bg-cinova-gold-muted px-2.5 py-1 text-[10px] font-bold text-cinova-gold-text">
              Capacity: {invitedIds.length + 1} / {MAX_CAPACITY}
            </span>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">
              Watch Party Title <span className="text-cinova-danger">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Friday Movie Night"
              maxLength={150}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">
              Video Title <span className="text-cinova-danger">*</span>
            </label>
            <input
              type="text"
              required
              value={videoTitle}
              onChange={(e) => setVideoTitle(e.target.value)}
              placeholder="Interstellar (Trailer / Full Movie)"
              maxLength={255}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 flex items-center justify-between text-[11px] font-bold text-cinova-secondary-text">
              <span className="inline-flex items-center gap-1">
                <Link2 className="h-3 w-3 text-cinova-gold" />
                Video URL or Supported Source (optional)
              </span>
              <span className="font-normal text-cinova-muted">
                YouTube syncs inside room; upload files after creating
              </span>
            </label>
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
            {urlPreview && (
              <p
                className={`mt-1 text-[11px] ${
                  urlPreview.valid
                    ? urlPreview.platform?.embedSupported
                      ? 'text-cinova-success'
                      : 'text-cinova-warning'
                    : 'text-cinova-danger'
                }`}
              >
                {urlPreview.valid
                  ? urlPreview.platform?.embedSupported
                    ? `Compatible: ${urlPreview.platform.name} supports synchronized in-room playback.`
                    : `${urlPreview.platform.name} link validated (opens externally on official website).`
                  : urlPreview.error}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">
              Scheduled Date <span className="text-cinova-danger">*</span>
            </label>
            <input
              type="date"
              required
              min={todayMinDate}
              value={schedDate}
              onChange={(e) => setSchedDate(e.target.value)}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">
              Scheduled Time <span className="text-cinova-danger">*</span>
            </label>
            <input
              type="time"
              required
              value={schedTime}
              onChange={(e) => setSchedTime(e.target.value)}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">Description (optional)</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Bring snacks! Waiting room opens 15 minutes before showtime."
              maxLength={500}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="input-field w-full rounded-xl px-3 py-2 text-xs"
            >
              {['Movies', 'Series', 'Anime', 'Documentary', 'Music', 'Sports', 'Other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">Visibility</label>
            <div className="grid grid-cols-2 gap-2">
              {['private', 'public'].map((vis) => (
                <button
                  key={vis}
                  type="button"
                  onClick={() => setVisibility(vis)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold capitalize transition-colors ${
                    visibility === vis
                      ? 'border-cinova-gold bg-cinova-gold-muted text-cinova-text'
                      : 'border-cinova-border bg-cinova-card text-cinova-muted'
                  }`}
                >
                  {vis === 'public' ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  {vis}
                </button>
              ))}
            </div>
          </div>

          {/* Reminder Preferences */}
          <div className="sm:col-span-2 rounded-xl border border-cinova-border-subtle bg-cinova-card p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-cinova-secondary-text">
              <Bell className="h-3.5 w-3.5 text-cinova-gold" />
              Automated Reminder Preferences (sent to invited friends &amp; host)
            </p>
            <div className="flex flex-wrap gap-3 text-xs">
              {[
                { key: 'r24', label: '24 hours before', checked: remind24h, set: setRemind24h },
                { key: 'r15', label: '15 minutes before', checked: remind15m, set: setRemind15m },
                { key: 'r0', label: 'At start time', checked: remindAtStart, set: setRemindAtStart },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${
                    opt.checked
                      ? 'border-cinova-gold/60 bg-cinova-gold-muted text-cinova-text'
                      : 'border-cinova-border bg-cinova-secondary text-cinova-muted'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#C5A45D]"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Friend Selection with Search & Selected Chips */}
          <div className="sm:col-span-2 rounded-xl border border-cinova-border-subtle bg-cinova-card p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-cinova-secondary-text">
                Select Friends to Invite ({invitedIds.length}/{MAX_INVITES} selected)
              </label>
              <span className="text-[10px] text-cinova-muted">
                Max {MAX_CAPACITY} participants incl. you as host
              </span>
            </div>

            {invitedIds.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-1.5">
                {invitedIds.map((uid) => {
                  const friend = buddyById.get(uid);
                  if (!friend) return null;
                  return (
                    <span
                      key={uid}
                      className="inline-flex items-center gap-1.5 rounded-full border border-cinova-gold/60 bg-cinova-gold/20 py-0.5 pl-1 pr-2 text-[11px] font-semibold text-cinova-gold-text"
                    >
                      <UserAvatar src={friend.avatar} name={friend.name} sizeClass="h-4 w-4" textClass="text-[8px]" />
                      {friend.name}
                      <button
                        type="button"
                        onClick={() => toggleInvite(uid)}
                        aria-label={`Remove ${friend.name}`}
                        className="rounded-full p-0.5 text-cinova-gold-text hover-tint hover:text-cinova-text"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {normalizedBuddies.length === 0 ? (
              <p className="text-[11px] text-cinova-muted">
                No connected friends yet. You can still schedule now and share the room later!
              </p>
            ) : (
              <>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-cinova-muted" />
                  <input
                    type="text"
                    value={friendSearch}
                    onChange={(e) => setFriendSearch(e.target.value)}
                    placeholder="Search friends by name..."
                    className="input-field w-full rounded-xl py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
                <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                  {filteredBuddies.map((b) => {
                    const selected = invitedIds.includes(b.id);
                    const disabled = !selected && invitedIds.length >= MAX_INVITES;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => toggleInvite(b.id)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                          selected
                            ? 'border-cinova-gold bg-cinova-gold-muted text-cinova-text'
                            : 'border-cinova-border bg-cinova-secondary text-cinova-secondary-text hover:border-cinova-gold'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <UserAvatar src={b.avatar} name={b.name} sizeClass="h-6 w-6" textClass="text-[9px]">
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-cinova-secondary ${
                                b.is_online ? 'bg-cinova-success' : 'bg-cinova-muted'
                              }`}
                            />
                          </UserAvatar>
                          <span className="truncate font-semibold">{b.name}</span>
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0 text-cinova-gold" />}
                      </button>
                    );
                  })}
                  {filteredBuddies.length === 0 && (
                    <p className="col-span-full py-2 text-center text-[11px] text-cinova-muted">
                      No friends match &quot;{friendSearch}&quot;.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="btn-secondary rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
              Schedule &amp; Send Invites
            </button>
          </div>
        </form>
      )}

      {/* Parties List */}
      <div className="mt-4">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-xs text-cinova-muted">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-cinova-gold" />
            Loading watch parties...
          </div>
        ) : parties.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-cinova-border bg-cinova-secondary p-8 text-center">
            <Calendar className="mx-auto h-8 w-8 text-cinova-muted/70" />
            <p className="mt-2 text-sm font-semibold text-cinova-text">
              {scope === 'upcoming' ? 'No upcoming watch parties yet' : 'No past watch parties yet'}
            </p>
            <p className="mt-1 text-xs text-cinova-muted">
              {scope === 'upcoming'
                ? 'Click Schedule Party above to invite friends and set automated reminders.'
                : 'Completed, cancelled, and expired parties appear here.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {parties.map((p) => {
              const lifecycle = getLifecycleBadge(p.status);
              const isTerminal = ['completed', 'cancelled', 'expired'].includes(p.status);
              const isLive = p.status === 'live';
              const waitingOpensAt = p.waiting_room_opens_at_ms || p.scheduled_at_ms - WAITING_ROOM_MS;
              const waitingOpen = nowMs >= waitingOpensAt;
              const canJoin = !isTerminal && (p.is_creator || isLive || (waitingOpen && p.my_rsvp_status !== 'declined'));
              const rsvpBadge = !p.is_creator && p.my_rsvp_status ? getRsvpBadge(p.my_rsvp_status) : null;
              const busy = busyPartyId === p.id;

              return (
                <article
                  key={p.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                    isLive
                      ? 'border-cinova-success-border bg-cinova-success-bg'
                      : p.status === 'waiting_room'
                        ? 'border-cinova-warning-border bg-cinova-warning-bg'
                        : 'border-cinova-border bg-cinova-secondary hover:border-cinova-gold/60'
                  }`}
                >
                  <div>
                    {/* Status & Countdown */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${lifecycle.className}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${lifecycle.dotClass}`} />
                          {lifecycle.label}
                        </span>
                        {rsvpBadge && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${rsvpBadge.className}`}
                          >
                            {rsvpBadge.label}
                          </span>
                        )}
                      </div>
                      {!isTerminal && !isLive && (
                        <span className="rounded-lg border border-cinova-border-subtle bg-cinova-card px-2 py-0.5 font-mono text-[10px] font-bold text-cinova-gold-text">
                          {formatCountdown(p.scheduled_at_ms, nowMs)}
                        </span>
                      )}
                    </div>

                    {/* Title & Video */}
                    <h3 className="mt-2.5 text-sm font-extrabold text-cinova-text">{p.title}</h3>
                    {p.video_title && (
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-cinova-gold-text">
                        <Film className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{p.video_title}</span>
                        {p.platform_name && (
                          <span className="shrink-0 rounded bg-cinova-gold-muted px-1.5 py-0.5 text-[9px] font-bold text-cinova-gold-text">
                            {p.platform_name}
                          </span>
                        )}
                      </p>
                    )}

                    {/* Host & Meta */}
                    <div className="mt-2.5 flex items-center gap-2">
                      <UserAvatar src={p.creator_avatar} name={p.creator_name} sizeClass="h-5 w-5" textClass="text-[9px]" />
                      <span className="text-[11px] text-cinova-secondary-text">
                        Hosted by <strong className="text-cinova-text">{p.is_creator ? 'You' : p.creator_name}</strong>
                      </span>
                      <span className="text-cinova-muted">•</span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-cinova-muted">
                        {p.visibility === 'public' ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        {p.visibility}
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-cinova-muted">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-cinova-gold" />
                        {formatLocalDateTime(p.scheduled_at_ms)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3 text-cinova-gold" />
                        {p.confirmed_participants}/{p.max_participants} confirmed
                      </span>
                      {p.room_status && (
                        <span className="capitalize">Room: {p.room_status}</span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-cinova-border-subtle pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDetailParty(p)}
                        className="inline-flex items-center gap-1 rounded-lg border border-cinova-border bg-cinova-card px-2.5 py-1.5 text-[11px] font-semibold text-cinova-secondary-text hover:border-cinova-gold hover:text-cinova-text"
                      >
                        <Eye className="h-3 w-3" />
                        Details
                      </button>

                      {!p.is_creator && !isTerminal && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRsvp(p.id, 'accepted')}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                              p.my_rsvp_status === 'accepted'
                                ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                                : 'border-cinova-border bg-cinova-card text-cinova-secondary-text hover:border-cinova-success-border hover:text-cinova-success'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRsvp(p.id, 'declined')}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                              p.my_rsvp_status === 'declined'
                                ? 'badge-danger'
                                : 'border-cinova-border bg-cinova-card text-cinova-secondary-text hover:border-cinova-danger-border hover:text-cinova-danger'
                            }`}
                          >
                            <X className="h-3 w-3" />
                            Decline
                          </button>
                        </>
                      )}

                      {p.is_creator && !isTerminal && (
                        <>
                          <button
                            type="button"
                            onClick={() => openReschedule(p)}
                            title="Reschedule party"
                            className="inline-flex items-center gap-1 rounded-lg border border-cinova-border bg-cinova-card px-2.5 py-1.5 text-[11px] font-semibold text-cinova-secondary-text hover:border-cinova-gold hover:text-cinova-text"
                          >
                            <CalendarClock className="h-3 w-3" />
                            Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={() => setCancelConfirmParty(p)}
                            title="Cancel party"
                            className="inline-flex items-center gap-1 rounded-lg border border-cinova-border bg-cinova-card p-1.5 text-cinova-muted hover:border-cinova-danger-border hover:text-cinova-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    {!isTerminal && (
                      <div className="ml-auto flex items-center gap-1.5">
                        {p.is_creator && !isLive && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleStartParty(p)}
                            className="inline-flex items-center gap-1 rounded-xl border border-cinova-success-border bg-cinova-success px-3 py-1.5 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-50"
                          >
                            <Radio className="h-3 w-3" />
                            Start
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy || !canJoin}
                          onClick={() => handleJoin(p)}
                          title={
                            !canJoin && !waitingOpen
                              ? 'Waiting room opens 15 minutes before start time'
                              : undefined
                          }
                          className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          {isLive ? 'Join Room' : waitingOpen || p.is_creator ? 'Join Room' : 'Opens in 15m'}
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* View Details Modal */}
      {detailParty && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setDetailParty(null); }}
          className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={detailParty.title}
            className="animate-scale-pop max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-cinova-border bg-cinova-card p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${getLifecycleBadge(detailParty.status).className}`}
                >
                  {getLifecycleBadge(detailParty.status).label}
                </span>
                <h3 className="font-display mt-2 text-lg font-extrabold text-cinova-text">
                  {detailParty.title}
                </h3>
                {detailParty.video_title && (
                  <p className="mt-0.5 text-xs font-medium text-cinova-gold-text">
                    {detailParty.video_title}
                    {detailParty.platform_name ? ` · ${detailParty.platform_name}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailParty(null)}
                className="rounded-lg p-1.5 text-cinova-muted hover:bg-cinova-elevated hover:text-cinova-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {detailParty.description && (
              <p className="mt-3 rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3 text-xs leading-relaxed text-cinova-secondary-text">
                {detailParty.description}
              </p>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3">
                <p className="text-[10px] font-bold uppercase text-cinova-muted">When</p>
                <p className="mt-1 font-semibold text-cinova-text">{formatLocalDateTime(detailParty.scheduled_at_ms)}</p>
              </div>
              <div className="rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3">
                <p className="text-[10px] font-bold uppercase text-cinova-muted">Capacity</p>
                <p className="mt-1 font-semibold text-cinova-text">
                  {detailParty.confirmed_participants} / {detailParty.max_participants} confirmed
                </p>
              </div>
              <div className="rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3">
                <p className="text-[10px] font-bold uppercase text-cinova-muted">Host</p>
                <p className="mt-1 font-semibold text-cinova-text">{detailParty.creator_name}</p>
              </div>
              <div className="rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3">
                <p className="text-[10px] font-bold uppercase text-cinova-muted">Reminders</p>
                <p className="mt-1 font-semibold text-cinova-text">
                  {[
                    detailParty.remind_24h && '24h',
                    detailParty.remind_15m && '15m',
                    detailParty.remind_at_start && 'Start',
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Off'}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-cinova-muted">
                Participants &amp; Invitations
              </p>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between rounded-xl border border-cinova-border-subtle bg-cinova-secondary px-3 py-2">
                  <div className="flex items-center gap-2">
                    <UserAvatar src={detailParty.creator_avatar} name={detailParty.creator_name} sizeClass="h-6 w-6" textClass="text-[9px]" />
                    <span className="text-xs font-semibold text-cinova-text">{detailParty.creator_name}</span>
                  </div>
                  <span className="rounded-full border border-cinova-gold/45 bg-cinova-gold-muted px-2 py-0.5 text-[10px] font-bold text-cinova-gold-text">
                    Host
                  </span>
                </div>
                {(detailParty.invites || []).map((inv) => {
                  const badge = getRsvpBadge(inv.rsvp_status);
                  return (
                    <div
                      key={inv.user_id}
                      className="flex items-center justify-between rounded-xl border border-cinova-border-subtle bg-cinova-secondary px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <UserAvatar src={inv.avatar} name={inv.name} sizeClass="h-6 w-6" textClass="text-[9px]" />
                        <span className="text-xs font-semibold text-cinova-text">{inv.name}</span>
                      </div>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                  );
                })}
                {(detailParty.invites || []).length === 0 && (
                  <p className="text-xs text-cinova-muted">No friends invited yet.</p>
                )}
              </div>
            </div>

            {detailParty.is_creator && detailParty.status === 'live' && (
              <div className="mt-5 flex justify-end border-t border-cinova-border-subtle pt-4">
                <button
                  type="button"
                  onClick={() => handleCompleteParty(detailParty.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-2 text-xs font-bold text-cinova-text hover:border-cinova-gold"
                >
                  <CheckCircle2 className="h-4 w-4 text-cinova-success" />
                  Mark as Completed
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget && !rescheduling) setRescheduleTarget(null); }}
          className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Reschedule Watch Party"
            onSubmit={handleRescheduleSubmit}
            className="animate-scale-pop w-full max-w-md space-y-3.5 rounded-2xl border border-cinova-border bg-cinova-card p-5 sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-cinova-text">Reschedule Watch Party</h3>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="rounded-lg p-1 text-cinova-muted hover:text-cinova-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">Title</label>
              <input
                type="text"
                value={rescheduleTitle}
                onChange={(e) => setRescheduleTitle(e.target.value)}
                className="input-field w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">New Date</label>
                <input
                  type="date"
                  required
                  min={todayMinDate}
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="input-field w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">New Time</label>
                <input
                  type="time"
                  required
                  value={rescheduleTime}
                  onChange={(e) => setRescheduleTime(e.target.value)}
                  className="input-field w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-cinova-secondary-text">Description</label>
              <textarea
                rows={2}
                value={rescheduleDesc}
                onChange={(e) => setRescheduleDesc(e.target.value)}
                className="input-field w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="btn-secondary rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rescheduling}
                className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
              >
                {rescheduling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
                Save &amp; Notify
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Party Confirmation Modal */}
      {cancelConfirmParty && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setCancelConfirmParty(null); }}
          className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Cancel Watch Party"
            className="animate-scale-pop w-full max-w-sm rounded-2xl border border-cinova-border bg-cinova-card p-6"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger">
                <XCircle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-cinova-text">Cancel Watch Party?</h3>
                <p className="mt-1 text-xs leading-relaxed text-cinova-secondary-text">
                  Cancel <strong className="text-cinova-text">{cancelConfirmParty.title}</strong>? All invited participants will be notified and reminders will be stopped.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelConfirmParty(null)}
                className="btn-secondary rounded-xl px-4 py-2 text-xs font-semibold"
              >
                Keep Party
              </button>
              <button
                type="button"
                disabled={busyPartyId === cancelConfirmParty.id}
                onClick={handleConfirmCancel}
                className="rounded-xl border border-cinova-danger-border bg-cinova-danger px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                Cancel Party
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
