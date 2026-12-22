import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  DoorClosed,
  DoorOpen,
  MessageSquare,
  PhoneCall,
  PhoneMissed,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { formatRelativeTime, getInitials } from '../utils/format';

const getNotificationMeta = (type) => {
  switch (type) {
    case 'buddy_request':
      return { Icon: UserPlus, color: 'text-[#00D4FF] bg-[#0B1A33] border-[#008CFF]' };
    case 'buddy_accepted':
      return { Icon: UserCheck, color: 'text-emerald-300 bg-[#071f17] border-emerald-500/40' };
    case 'voice_call_incoming':
      return { Icon: PhoneCall, color: 'text-emerald-300 bg-[#071f17] border-emerald-500/40' };
    case 'video_call_incoming':
      return { Icon: Video, color: 'text-[#00D4FF] bg-[#0B1A33] border-[#008CFF]' };
    case 'missed_voice_call':
    case 'missed_video_call':
      return { Icon: PhoneMissed, color: 'text-red-300 bg-[#1c090c] border-red-500/40' };
    case 'room_invite':
      return { Icon: DoorOpen, color: 'text-[#00D4FF] bg-[#0B1A33] border-[#00B7FF]' };
    case 'rejoin_request':
      return { Icon: ShieldAlert, color: 'text-amber-200 bg-[#291b06] border-amber-500/45' };
    case 'rejoin_approved':
      return { Icon: Check, color: 'text-emerald-300 bg-[#071f17] border-emerald-500/40' };
    case 'rejoin_rejected':
    case 'room_removed':
    case 'room_deleted':
    case 'room_closed':
      return { Icon: DoorClosed, color: 'text-red-300 bg-[#1c090c] border-red-500/40' };
    case 'chat_message':
      return { Icon: MessageSquare, color: 'text-[#00B7FF] bg-[#0B1A33] border-[#263449]' };
    case 'poll_created':
      return { Icon: BarChart3, color: 'text-purple-300 bg-[#1a0b2e] border-purple-500/45' };
    case 'scheduled_party_invite':
    case 'scheduled_party_reminder':
    case 'scheduled_party_rescheduled':
    case 'scheduled_party_rsvp':
    case 'scheduled_party_live':
      return { Icon: Calendar, color: 'text-[#00D4FF] bg-[#0B1A33] border-[#008CFF]' };
    case 'scheduled_party_cancelled':
    case 'scheduled_party_expired':
      return { Icon: DoorClosed, color: 'text-red-300 bg-[#1c090c] border-red-500/40' };
    default:
      return { Icon: Bell, color: 'text-[#00B7FF] bg-[#131D2D] border-[#263449]' };
  }
};

export default function NotificationBell() {
  const {
    notifications,
    unreadCount,
    loading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    clearRead,
    openNotification,
    reviewRejoinFromNotification,
    respondScheduledPartyFromNotification,
  } = useNotifications();

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all' | 'unread' | 'read'
  const [busyId, setBusyId] = useState(null);
  const [actionMsg, setActionMsg] = useState('');
  const wrapperRef = useRef(null);
  const listContainerRef = useRef(null);
  const seenTimersRef = useRef(new Map());

  // Auto-mark visible unread items as READ after 1.2s ONLY in the 'All' view
  // (keeps items stable while browsing the dedicated 'Unread' tab).
  useEffect(() => {
    if (!open || filter !== 'all' || !listContainerRef.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') return undefined;

    const container = listContainerRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-notif-id');
          if (!id) continue;
          const isUnread = entry.target.getAttribute('data-notif-unread') === 'true';
          if (entry.isIntersecting && isUnread) {
            if (!seenTimersRef.current.has(id)) {
              const t = setTimeout(() => {
                seenTimersRef.current.delete(id);
                markAsRead(Number(id));
              }, 1200);
              seenTimersRef.current.set(id, t);
            }
          } else {
            const existing = seenTimersRef.current.get(id);
            if (existing) {
              clearTimeout(existing);
              seenTimersRef.current.delete(id);
            }
          }
        }
      },
      { root: container, threshold: 0.6 }
    );

    container.querySelectorAll('[data-notif-id][data-notif-unread="true"]').forEach((el) => {
      observer.observe(el);
    });

    return () => {
      observer.disconnect();
      for (const t of seenTimersRef.current.values()) clearTimeout(t);
      seenTimersRef.current.clear();
    };
  }, [open, notifications, filter, markAsRead]);

  useEffect(() => {
    if (!open) return undefined;
    refreshNotifications();

    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, refreshNotifications]);

  const readCount = notifications.filter((n) => n.is_read).length;
  const filtered =
    filter === 'unread'
      ? notifications.filter((n) => !n.is_read)
      : filter === 'read'
        ? notifications.filter((n) => n.is_read)
        : notifications;

  const handleRejoinDecision = async (e, notification, decision) => {
    e.stopPropagation();
    setBusyId(notification.id);
    setActionMsg('');
    try {
      await reviewRejoinFromNotification(notification, decision);
      setActionMsg(
        decision === 'approved' ? 'Rejoin request approved!' : 'Rejoin request rejected.'
      );
      setTimeout(() => setActionMsg(''), 2500);
    } catch (err) {
      setActionMsg(err.response?.data?.message || 'Unable to process request.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePartyRsvp = async (e, notification, status) => {
    e.stopPropagation();
    setBusyId(notification.id);
    setActionMsg('');
    try {
      const res = await respondScheduledPartyFromNotification(notification, status);
      setActionMsg(
        res?.message || (status === 'accepted' ? 'Watch party accepted!' : 'Watch party declined.')
      );
      setTimeout(() => setActionMsg(''), 2800);
    } catch (err) {
      setActionMsg(err.response?.data?.message || 'Unable to respond to invitation.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
          open
            ? 'border-[#00B7FF] bg-[#008CFF] text-[#FFFFFF]'
            : 'border-[#263449] bg-[#101827] text-[#A1AAB8] hover:border-[#008CFF] hover:text-[#FFFFFF]'
        }`}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#008CFF] px-1 py-0.5 font-mono text-[10px] font-bold leading-none text-white ring-2 ring-[#050B18]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications panel"
          className="animate-scale-pop fixed left-3 right-3 top-[4.25rem] z-50 flex max-h-[75vh] flex-col overflow-hidden rounded-2xl border border-[#263449] bg-[#101827] sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-[390px] sm:max-h-[520px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#263449] bg-[#050B18] px-4 py-3">
            <div className="flex items-center gap-2">
              <Bell className="h-4 w-4 text-[#00B7FF]" />
              <h3 className="font-display text-sm font-bold text-white">Notifications</h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-[#008CFF] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-[#00D4FF] transition-colors hover:bg-[#131D2D] hover:text-white"
                  title="Mark all as read"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Mark all read</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="rounded-lg p-1 text-[#A1AAB8] transition-colors hover:bg-[#131D2D] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filter & Clear Bar */}
          <div className="flex items-center justify-between gap-2 border-b border-[#263449] bg-[#050B18] px-4 py-2">
            <div className="inline-flex gap-1 rounded-lg border border-[#263449] bg-[#101827] p-0.5">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  filter === 'all' ? 'bg-[#008CFF] text-white' : 'text-[#A1AAB8] hover:text-white'
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  filter === 'unread' ? 'bg-[#008CFF] text-white' : 'text-[#A1AAB8] hover:text-white'
                }`}
              >
                Unread ({unreadCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter('read')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  filter === 'read' ? 'bg-[#008CFF] text-white' : 'text-[#A1AAB8] hover:text-white'
                }`}
              >
                Read ({readCount})
              </button>
            </div>

            {notifications.some((n) => n.is_read) && (
              <button
                type="button"
                onClick={clearRead}
                className="text-[11px] font-medium text-[#718096] transition-colors hover:text-red-300"
              >
                Clear read
              </button>
            )}
          </div>

          {actionMsg && (
            <div className="border-b border-[#263449] bg-[#0B1A33] px-4 py-2 text-[11px] font-semibold text-[#00D4FF]">
              {actionMsg}
            </div>
          )}

          {/* List */}
          <div ref={listContainerRef} className="flex-1 divide-y divide-[#1B263B] overflow-y-auto">
            {loading && notifications.length === 0 ? (
              <div className="space-y-2 p-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-16 animate-pulse rounded-xl border border-[#263449] bg-[#131D2D]"
                  />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <Bell className="h-8 w-8 text-[#718096]" />
                <p className="mt-3 text-sm font-semibold text-white">
                  {filter === 'unread'
                    ? 'All caught up!'
                    : filter === 'read'
                      ? 'No read notifications'
                      : 'No notifications yet'}
                </p>
                <p className="mt-1 text-xs text-[#A1AAB8]">
                  {filter === 'unread'
                    ? 'You have no unread notifications.'
                    : filter === 'read'
                      ? 'Notifications you open or read appear here.'
                      : 'Buddy requests, invites, calls, and room alerts appear here.'}
                </p>
              </div>
            ) : (
              filtered.map((n) => {
                const { Icon, color } = getNotificationMeta(n.type);
                const isRejoinPending =
                  n.type === 'rejoin_request' && !n.metadata?.resolvedDecision;
                const isPartyInvitePending =
                  n.type === 'scheduled_party_invite' && !n.metadata?.resolvedRsvp;
                const isBusy = busyId === n.id;

                return (
                  <div
                    key={n.id}
                    data-notif-id={n.id}
                    data-notif-unread={!n.is_read ? 'true' : 'false'}
                    onClick={() => {
                      openNotification(n);
                      setOpen(false);
                    }}
                    className={`group relative flex cursor-pointer items-start gap-3 px-4 py-3.5 transition-colors hover:bg-[#131D2D] ${
                      !n.is_read ? 'bg-[#0B1A33]/75' : ''
                    }`}
                  >
                    {!n.is_read && (
                      <span className="absolute bottom-3 left-1 top-3 w-0.5 rounded-full bg-[#00B7FF]" />
                    )}

                    {/* Avatar or Icon */}
                    <div className="relative shrink-0">
                      {n.actor_avatar ? (
                        <img
                          src={n.actor_avatar}
                          alt={n.actor_name || ''}
                          className="h-9 w-9 rounded-full border border-[#263449] object-cover"
                        />
                      ) : n.actor_name && n.type !== 'room_deleted' ? (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#263449] bg-[#131D2D] text-[11px] font-bold text-white">
                          {getInitials(n.actor_name)}
                        </div>
                      ) : (
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-xl border ${color}`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                      )}
                      {(n.actor_avatar || n.actor_name) && (
                        <span
                          className={`absolute -bottom-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full border ${color}`}
                        >
                          <Icon className="h-2.5 w-2.5" />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-bold text-white">{n.title}</p>
                        <span className="shrink-0 font-mono text-[10px] text-[#718096]">
                          {formatRelativeTime(n.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#A1AAB8]">
                        {n.message}
                      </p>

                      {n.metadata?.resolvedDecision && (
                        <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-[#263449] bg-[#050B18] px-2 py-0.5 text-[10px] font-semibold text-[#00D4FF]">
                          {n.metadata.resolvedDecision === 'approved' ? 'Approved' : 'Rejected'}
                        </p>
                      )}

                      {n.metadata?.resolvedRsvp && (
                        <p
                          className={`mt-1.5 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${
                            n.metadata.resolvedRsvp === 'accepted'
                              ? 'border-emerald-500/40 bg-[#071f17] text-emerald-300'
                              : 'border-red-500/40 bg-[#1f0a0c] text-red-300'
                          }`}
                        >
                          {n.metadata.resolvedRsvp === 'accepted' ? 'Accepted' : 'Declined'}
                        </p>
                      )}

                      {isPartyInvitePending && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => handlePartyRsvp(e, n, 'accepted')}
                            className="btn-primary rounded-lg px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                          >
                            {isBusy ? '...' : 'Accept'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => handlePartyRsvp(e, n, 'declined')}
                            className="rounded-lg border border-[#263449] bg-[#131D2D] px-2.5 py-1 text-[11px] font-medium text-[#A1AAB8] transition-colors hover:border-red-500/45 hover:text-red-200 disabled:opacity-50"
                          >
                            Decline
                          </button>
                        </div>
                      )}

                      {isRejoinPending && (
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => handleRejoinDecision(e, n, 'approved')}
                            className="btn-primary rounded-lg px-2.5 py-1 text-[11px] font-bold disabled:opacity-50"
                          >
                            {isBusy ? '...' : 'Accept'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={(e) => handleRejoinDecision(e, n, 'rejected')}
                            className="rounded-lg border border-[#263449] bg-[#131D2D] px-2.5 py-1 text-[11px] font-medium text-[#A1AAB8] transition-colors hover:border-[#008CFF] hover:text-white disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      )}

                      <div className="mt-1.5 flex items-center gap-3 opacity-90 sm:opacity-0 sm:group-hover:opacity-100">
                        {!n.is_read && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              markAsRead(n.id);
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#00D4FF] hover:text-white"
                          >
                            <Check className="h-3 w-3" />
                            Mark read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteNotification(n.id);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-[#718096] hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
