import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Inbox,
  MoreHorizontal,
  Send,
  UserCheck,
  UserMinus,
  X,
} from 'lucide-react';
import AssetSvgIcon from '../components/AssetSvgIcon';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useBuddies } from '../context/BuddyContext';
import { formatDateTime, formatLastSeen } from '../utils/format';
import { copyToClipboard } from '../utils/clipboard';
import UserAvatar from '../components/UserAvatar';

function SquadAvatar({ avatar, name, isOnline, showStatus = false, sizeClass = 'h-10 w-10' }) {
  return (
    <UserAvatar src={avatar} name={name} sizeClass={sizeClass} textClass="text-xs">
      {showStatus && (
        <span
          aria-label={isOnline ? 'Online' : 'Offline'}
          className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-cinova-card ${
            isOnline ? 'bg-cinova-success' : 'bg-[#AAA69C]'
          }`}
        />
      )}
    </UserAvatar>
  );
}

function RemoveFriendModal({ buddy, removing, onCancel, onConfirm }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!buddy) return undefined;
    const frameId = requestAnimationFrame(() => cancelRef.current?.focus());
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !removing) {
        e.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [buddy, removing, onCancel]);

  if (!buddy) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !removing) onCancel();
      }}
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-friend-title"
        aria-describedby="remove-friend-desc"
        className="w-full max-w-sm rounded-2xl border border-cinova-border bg-cinova-card p-6 text-center"
      >
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-cinova-border bg-cinova-elevated text-cinova-danger">
          <UserMinus className="h-4 w-4" />
        </div>
        <h2 id="remove-friend-title" className="font-display text-lg font-bold text-cinova-text">
          Remove Friend
        </h2>
        <p id="remove-friend-desc" className="mt-2 text-sm text-cinova-secondary-text">
          Are you sure you want to remove this friend?
        </p>
        <p className="mt-1 text-xs text-cinova-muted">
          {buddy.name} (#{buddy.user_id})
        </p>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-center">
          <button
            ref={cancelRef}
            type="button"
            disabled={removing}
            onClick={onCancel}
            className="min-h-[44px] w-full rounded-xl border border-cinova-border bg-transparent px-4 py-2.5 text-xs font-semibold text-cinova-text transition-colors hover:bg-cinova-elevated disabled:opacity-50 sm:w-auto sm:min-w-[110px]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={removing}
            onClick={onConfirm}
            className="min-h-[44px] w-full rounded-xl border border-cinova-danger-border bg-cinova-danger px-4 py-2.5 text-xs font-semibold text-cinova-text transition-colors hover:opacity-90 disabled:opacity-50 sm:w-auto sm:min-w-[128px]"
          >
            {removing ? 'Removing...' : 'Remove Friend'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function BuddiesPage() {
  const { user } = useAuth();
  const {
    buddies,
    incomingRequests,
    outgoingRequests,
    roomInvites,
    loading,
    sendBuddyRequest,
    respondBuddyRequest,
    cancelBuddyRequest,
    removeBuddy,
    inviteBuddyToRoom,
    respondRoomInvite,
    getRelationshipWith,
  } = useBuddies();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [busyKey, setBusyKey] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  // Squad room invite + options menu state
  const [activeRooms, setActiveRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [inviteOpenForId, setInviteOpenForId] = useState(null);
  const [selectedRoomByBuddy, setSelectedRoomByBuddy] = useState({});
  const [menuOpenForId, setMenuOpenForId] = useState(null);
  const [buddyToRemove, setBuddyToRemove] = useState(null);

  const searchInputRef = useRef(null);
  const squadSectionRef = useRef(null);

  const showFeedback = useCallback((type, text) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 4500);
  }, []);

  // Load user's active rooms so friends can be invited directly from My Squad
  const loadActiveRooms = useCallback(async () => {
    setRoomsLoading(true);
    try {
      const { data } = await api.get('/rooms');
      const active = (data.rooms || []).filter((r) => r.status === 'active');
      setActiveRooms(active);
    } catch {
      setActiveRooms([]);
    } finally {
      setRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActiveRooms();
  }, [loadActiveRooms]);

  // Close per-card More menu on outside click or Escape
  useEffect(() => {
    if (menuOpenForId === null) return undefined;

    const handlePointerDown = (e) => {
      if (squadSectionRef.current && !e.target.closest('[data-squad-menu]')) {
        setMenuOpenForId(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMenuOpenForId(null);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpenForId]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchError('');
      setHasSearched(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError('');
      try {
        const { data } = await api.get('/buddies/search', { params: { q: trimmed } });
        if (!cancelled) {
          setSearchResults(data.users || []);
          setHasSearched(true);
        }
      } catch (err) {
        if (!cancelled) {
          const msg = err.response?.data?.message || 'Search failed.';
          setSearchError(msg);
          showFeedback('error', msg);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, showFeedback]);

  const handleCopyBuddyId = async () => {
    if (!user?.id) return;
    const ok = await copyToClipboard(`#${user.id}`);
    if (ok) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const handleCopySpecificId = async (targetUserId, targetName) => {
    const ok = await copyToClipboard(`#${targetUserId}`);
    setMenuOpenForId(null);
    if (ok) {
      showFeedback('success', `Copied ${targetName}'s Buddy ID (#${targetUserId}).`);
    }
  };

  const handleSendRequest = async (targetUser) => {
    if (busyKey === `req-${targetUser.id}`) return;
    setBusyKey(`req-${targetUser.id}`);
    try {
      const res = await sendBuddyRequest(targetUser.id);
      showFeedback('success', res.message || `Friend request sent to ${targetUser.name}.`);
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'Failed to send friend request.');
    } finally {
      setBusyKey('');
    }
  };

  const handleRespondRequest = async (friendshipId, action) => {
    setBusyKey(`resp-${friendshipId}`);
    try {
      const res = await respondBuddyRequest(friendshipId, action);
      showFeedback('success', res.message || 'Updated friend request.');
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'Failed to respond to request.');
    } finally {
      setBusyKey('');
    }
  };

  const handleCancelRequest = async (friendshipId) => {
    setBusyKey(`cancel-${friendshipId}`);
    try {
      await cancelBuddyRequest(friendshipId);
      showFeedback('success', 'Friend request cancelled.');
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'Failed to cancel request.');
    } finally {
      setBusyKey('');
    }
  };

  const handleConfirmRemoveBuddy = async () => {
    if (!buddyToRemove) return;
    const buddy = buddyToRemove;
    setBusyKey(`remove-${buddy.user_id}`);
    try {
      await removeBuddy(buddy.user_id);
      showFeedback('success', `${buddy.name} removed from your squad.`);
      setBuddyToRemove(null);
      if (inviteOpenForId === buddy.user_id) setInviteOpenForId(null);
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'Failed to remove friend.');
    } finally {
      setBusyKey('');
    }
  };

  const handleToggleInvitePanel = (buddyUserId) => {
    setMenuOpenForId(null);
    if (inviteOpenForId === buddyUserId) {
      setInviteOpenForId(null);
      return;
    }
    setInviteOpenForId(buddyUserId);
    if (activeRooms.length > 0 && !selectedRoomByBuddy[buddyUserId]) {
      setSelectedRoomByBuddy((prev) => ({
        ...prev,
        [buddyUserId]: String(activeRooms[0].id),
      }));
    }
    loadActiveRooms();
  };

  const handleSendRoomInvite = async (buddy) => {
    const roomId = Number(selectedRoomByBuddy[buddy.user_id] || activeRooms[0]?.id);
    if (!roomId) {
      showFeedback('error', 'Select an active watch room first.');
      return;
    }

    setBusyKey(`room-inv-${buddy.user_id}`);
    try {
      const res = await inviteBuddyToRoom(roomId, buddy.user_id);
      showFeedback('success', res.message || `Room invite sent to ${buddy.name}.`);
      setInviteOpenForId(null);
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'Unable to send room invite.');
    } finally {
      setBusyKey('');
    }
  };

  const handleRespondInvite = async (inviteId, action) => {
    setBusyKey(`inv-${inviteId}`);
    try {
      await respondRoomInvite(inviteId, action);
    } catch (err) {
      showFeedback('error', err.response?.data?.message || 'Failed to handle room invite.');
    } finally {
      setBusyKey('');
    }
  };

  const focusSearchInput = () => {
    searchInputRef.current?.focus();
    searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const onlineCount = buddies.filter((b) => b.is_online).length;
  const totalRequests = incomingRequests.length + outgoingRequests.length;

  return (
    <div className="min-h-full overflow-x-clip bg-cinova-bg text-cinova-text">
      <div className="mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-7">
        {/* Friends Page Header */}
        <header className="mb-5 rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:mb-7 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="mb-2.5 inline-flex items-center gap-2 rounded-full border border-cinova-border bg-cinova-elevated px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-cinova-gold-text">
                <AssetSvgIcon name="twopeople" className="h-3.5 w-3.5 text-cinova-gold-text" />
                Watch Party Social Hub
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-cinova-text sm:text-3xl">
                Your <span className="text-cinova-gold-text">Inner Circle</span>
              </h1>
              <p className="mt-1.5 max-w-xl text-sm text-cinova-secondary-text">
                Your private squad for watching, sharing and connecting together.
              </p>

              {/* Real Stats Pills */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs">
                <span className="inline-flex items-center gap-2 rounded-full border border-cinova-border bg-cinova-secondary px-3.5 py-1.5 font-medium text-cinova-text">
                  <AssetSvgIcon name="twopeople" className="h-3.5 w-3.5 text-cinova-gold-text" />
                  {buddies.length} {buddies.length === 1 ? 'Friend' : 'Friends'}
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-cinova-border bg-cinova-secondary px-3.5 py-1.5 font-medium text-cinova-text">
                  <span className="h-2 w-2 rounded-full bg-cinova-success" />
                  {onlineCount} Online
                </span>
                {incomingRequests.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cinova-gold bg-cinova-gold-muted px-3.5 py-1.5 font-medium text-cinova-text">
                    {incomingRequests.length} Pending{' '}
                    {incomingRequests.length === 1 ? 'Request' : 'Requests'}
                  </span>
                )}
              </div>
            </div>

            {/* Prominent Buddy ID Card */}
            <div className="flex flex-col gap-3 rounded-2xl border border-cinova-border bg-cinova-elevated p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 lg:shrink-0">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                  Your Buddy ID
                </p>
                <p className="font-mono mt-0.5 text-lg font-bold tracking-tight text-cinova-text">
                  #{user?.id}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyBuddyId}
                className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C5A45D] sm:w-auto ${
                  copiedId
                    ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                    : 'btn-primary'
                }`}
              >
                {copiedId ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <AssetSvgIcon name="paste" className="h-3.5 w-3.5 text-cinova-text" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Inline Feedback Banner */}
        {feedback.text && (
          <div
            role="status"
            className={`mb-6 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
              feedback.type === 'error'
                ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                : 'border-cinova-border bg-cinova-elevated text-cinova-text'
            }`}
          >
            <div className="flex items-center gap-2.5">
              {feedback.type === 'error' ? (
                <AssetSvgIcon name="info" className="h-4 w-4 text-cinova-danger" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-cinova-gold-text" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback({ type: '', text: '' })}
              aria-label="Dismiss message"
              className="rounded-lg p-1 text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Pending Direct Room Invites */}
        {roomInvites.length > 0 && (
          <section className="mb-7">
            <h2 className="font-display mb-3.5 flex items-center gap-2 text-base font-bold text-cinova-text sm:text-lg">
              <AssetSvgIcon name="video" className="h-5 w-5 text-cinova-gold-text" />
              Direct Room Invites ({roomInvites.length})
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {roomInvites.map((inv) => {
                const isBusy = busyKey === `inv-${inv.id}`;
                return (
                  <div
                    key={inv.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-cinova-border bg-cinova-card p-5"
                  >
                    <div className="flex items-start gap-3">
                      <SquadAvatar
                        avatar={inv.sender_avatar}
                        name={inv.sender_name}
                        sizeClass="h-11 w-11"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-cinova-gold-text">
                          <span className="font-semibold">{inv.sender_name}</span> invited you
                        </p>
                        <h3 className="mt-0.5 truncate text-base font-bold text-cinova-text">
                          {inv.room_title}
                        </h3>
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-cinova-secondary-text">
                          <span className="inline-flex items-center gap-1">
                            <AssetSvgIcon name="twopeople" className="h-3.5 w-3.5" />
                            {inv.active_member_count}/{inv.max_members} seats
                          </span>
                          <span className="text-cinova-muted">•</span>
                          <span>{formatDateTime(inv.created_at)}</span>
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
                      <button
                        type="button"
                        onClick={() => handleRespondInvite(inv.id, 'accept')}
                        disabled={isBusy}
                        className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50 sm:flex-1"
                      >
                        <Check className="h-4 w-4" />
                        {isBusy ? 'Joining...' : 'Join Room'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespondInvite(inv.id, 'decline')}
                        disabled={isBusy}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-2.5 text-xs font-medium text-cinova-secondary-text transition-colors hover:text-cinova-text disabled:opacity-50"
                      >
                        <X className="h-4 w-4" />
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* PHASE 8 — Responsive Two-Column Grid */}
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Find & Add Friends + Friend Requests */}
          <div className="space-y-6 lg:col-span-5">
            {/* Find & Add Friends */}
            <section className="rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:p-6">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
                  <AssetSvgIcon name="addfriend" className="h-4 w-4 text-cinova-gold-text" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-cinova-text">
                    Find &amp; Add Friends
                  </h2>
                </div>
              </div>
              <p className="mt-2 text-xs text-cinova-secondary-text">
                Search for people using their name, email or Buddy ID.
              </p>

              <div className="relative mt-4">
                <AssetSvgIcon
                  name="search"
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-muted"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, email or Buddy ID..."
                  aria-label="Search username, email or Buddy ID"
                  className="min-h-[44px] w-full rounded-xl border border-cinova-border bg-cinova-secondary py-2.5 pl-10 pr-11 text-base text-cinova-text placeholder:text-cinova-muted transition-colors focus:border-cinova-gold focus:outline-none sm:text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {searchError && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg p-3 text-xs text-cinova-danger">
                  <AssetSvgIcon name="info" className="h-4 w-4 text-cinova-danger" />
                  <span>{searchError}</span>
                </div>
              )}

              <div className="mt-4 space-y-2.5">
                {searching ? (
                  <div className="space-y-2.5">
                    {[1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-14 animate-pulse rounded-xl border border-cinova-border-subtle bg-cinova-elevated"
                      />
                    ))}
                  </div>
                ) : hasSearched && searchResults.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-cinova-border-subtle bg-cinova-secondary px-4 py-6 text-center">
                    <p className="text-xs font-medium text-cinova-secondary-text">
                      No users matched &ldquo;{searchQuery.trim()}&rdquo;.
                    </p>
                  </div>
                ) : (
                  searchResults.map((result) => {
                    const rel = getRelationshipWith(result.id);
                    const status = rel.status !== 'none' ? rel.status : result.relationship;
                    const friendshipId = rel.friendshipId || result.friendship_id;

                    return (
                      <div
                        key={result.id}
                        className="flex flex-col gap-3 rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3.5 transition-colors hover:border-cinova-border"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <SquadAvatar
                            avatar={result.avatar}
                            name={result.name}
                            isOnline={Boolean(result.is_online)}
                            showStatus
                            sizeClass="h-10 w-10"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="break-words text-sm font-semibold text-cinova-text">
                                {result.name}
                              </p>
                              {result.username && (
                                <span className="break-all text-xs text-cinova-gold-text">
                                  @{result.username}
                                </span>
                              )}
                              <span className="font-mono text-[11px] text-cinova-muted">
                                #{result.id}
                              </span>
                            </div>
                            <p
                              className={`mt-0.5 text-[11px] ${
                                result.is_online ? 'font-medium text-cinova-success' : 'text-cinova-muted'
                              }`}
                            >
                              {formatLastSeen(result.last_seen_at, Boolean(result.is_online))}
                            </p>
                            <p className="mt-0.5 break-all text-[11px] text-cinova-secondary-text">
                              {result.email}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {status === 'accepted' ? (
                            <span className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-3 py-2 text-xs font-semibold text-cinova-text sm:w-auto">
                              <UserCheck className="h-4 w-4 text-cinova-gold-text" />
                              Friends
                            </span>
                          ) : status === 'pending_outgoing' ? (
                            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                              <span className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated px-3 py-2 text-xs font-medium text-cinova-secondary-text">
                                Request Sent
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCancelRequest(friendshipId)}
                                disabled={busyKey === `cancel-${friendshipId}`}
                                className="min-h-[44px] rounded-xl border border-cinova-border bg-transparent px-3 py-2 text-xs font-medium text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : status === 'pending_incoming' ? (
                            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
                              <button
                                type="button"
                                onClick={() => handleRespondRequest(friendshipId, 'accept')}
                                disabled={busyKey === `resp-${friendshipId}`}
                                className="min-h-[44px] rounded-xl bg-cinova-gold px-3 py-2 text-xs font-semibold text-cinova-on-gold transition-colors hover:bg-cinova-gold disabled:opacity-50"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRespondRequest(friendshipId, 'decline')}
                                disabled={busyKey === `resp-${friendshipId}`}
                                className="min-h-[44px] rounded-xl border border-cinova-border bg-transparent px-3 py-2 text-xs text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSendRequest(result)}
                              disabled={busyKey === `req-${result.id}`}
                              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-cinova-gold px-4 py-2 text-xs font-semibold text-cinova-on-gold transition-colors hover:bg-cinova-gold disabled:opacity-50 sm:w-auto"
                            >
                              <AssetSvgIcon name="addfriend" className="h-4 w-4 text-cinova-text" />
                              {busyKey === `req-${result.id}` ? 'Sending...' : 'Add Friend'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Friend Requests */}
            <section className="rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
                    <AssetSvgIcon name="time" className="h-4 w-4 text-cinova-gold-text" />
                  </div>
                  <h2 className="font-display text-base font-bold text-cinova-text">
                    Friend Requests
                  </h2>
                </div>
                {totalRequests > 0 && (
                  <span className="rounded-full bg-cinova-gold px-2.5 py-0.5 text-[11px] font-semibold text-cinova-on-gold">
                    {incomingRequests.length > 0
                      ? `${incomingRequests.length} incoming`
                      : `${outgoingRequests.length} sent`}
                  </span>
                )}
              </div>

              {loading && totalRequests === 0 ? (
                <div className="mt-4 space-y-2.5">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-14 animate-pulse rounded-xl border border-cinova-border-subtle bg-cinova-elevated"
                    />
                  ))}
                </div>
              ) : totalRequests === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-cinova-border-subtle bg-cinova-secondary px-4 py-8 text-center">
                  <Inbox className="mx-auto h-7 w-7 text-cinova-muted" />
                  <p className="mt-2.5 text-sm font-semibold text-cinova-text">
                    No pending friend requests
                  </p>
                  <p className="mt-1 text-xs text-cinova-secondary-text">
                    When someone sends you a friend request, it will appear here.
                  </p>
                </div>
              ) : (
                <div className="mt-4 space-y-5">
                  {incomingRequests.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                        Incoming Requests ({incomingRequests.length})
                      </p>
                      {incomingRequests.map((req) => (
                        <div
                          key={req.friendship_id}
                          className="flex flex-col gap-3 rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3.5"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <SquadAvatar
                              avatar={req.avatar}
                              name={req.name}
                              sizeClass="h-10 w-10"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <p className="break-words text-sm font-semibold text-cinova-text">
                                  {req.name}
                                </p>
                                <span className="font-mono text-[11px] text-cinova-muted">
                                  #{req.user_id}
                                </span>
                              </div>
                              <p className="mt-0.5 break-all text-[11px] text-cinova-secondary-text">
                                {req.created_at ? formatDateTime(req.created_at) : req.email}
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                            <button
                              type="button"
                              onClick={() => handleRespondRequest(req.friendship_id, 'accept')}
                              disabled={busyKey === `resp-${req.friendship_id}`}
                              className="min-h-[44px] flex-1 rounded-xl bg-cinova-gold px-4 py-2 text-xs font-semibold text-cinova-on-gold transition-colors hover:bg-cinova-gold disabled:opacity-50"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRespondRequest(req.friendship_id, 'decline')}
                              disabled={busyKey === `resp-${req.friendship_id}`}
                              className="min-h-[44px] flex-1 rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-2 text-xs font-medium text-cinova-secondary-text transition-colors hover:text-cinova-text disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {outgoingRequests.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                        Outgoing Requests ({outgoingRequests.length})
                      </p>
                      {outgoingRequests.map((req) => (
                        <div
                          key={req.friendship_id}
                          className="flex flex-col gap-3 rounded-xl border border-cinova-border-subtle bg-cinova-secondary p-3.5"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <SquadAvatar
                              avatar={req.avatar}
                              name={req.name}
                              sizeClass="h-10 w-10"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <p className="break-words text-sm font-semibold text-cinova-text">
                                  {req.name}
                                </p>
                                <span className="font-mono text-[11px] text-cinova-muted">
                                  #{req.user_id}
                                </span>
                                <span className="rounded-full border border-cinova-border bg-cinova-elevated px-2 py-0.5 text-[10px] font-medium text-cinova-secondary-text">
                                  Pending
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-cinova-muted">
                                {req.created_at
                                  ? `Sent ${formatDateTime(req.created_at)}`
                                  : 'Awaiting acceptance'}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCancelRequest(req.friendship_id)}
                            disabled={busyKey === `cancel-${req.friendship_id}`}
                            className="min-h-[44px] w-full rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-2 text-xs font-medium text-cinova-secondary-text transition-colors hover:text-cinova-text disabled:opacity-50 sm:w-auto sm:self-end"
                          >
                            {busyKey === `cancel-${req.friendship_id}`
                              ? 'Cancelling...'
                              : 'Cancel Request'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: My Squad */}
          <section
            ref={squadSectionRef}
            className="rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:p-6 lg:col-span-7"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-cinova-border-subtle pb-4">
              <h2 className="font-display flex items-center gap-2.5 text-lg font-bold text-cinova-text">
                <AssetSvgIcon name="twopeople" className="h-5 w-5 text-cinova-gold-text" />
                My Squad ({buddies.length})
              </h2>
              <span className="inline-flex items-center gap-2 rounded-full border border-cinova-border bg-cinova-secondary px-3.5 py-1 text-xs font-semibold text-cinova-text">
                <span className="h-2 w-2 rounded-full bg-cinova-success" />
                {onlineCount} Online
              </span>
            </div>

            {loading && buddies.length === 0 ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-20 animate-pulse rounded-xl border border-cinova-border-subtle bg-cinova-elevated"
                  />
                ))}
              </div>
            ) : buddies.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-cinova-border bg-cinova-secondary px-6 py-12 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
                  <AssetSvgIcon name="twopeople" className="h-6 w-6 text-cinova-gold-text" />
                </div>
                <p className="font-display mt-4 text-base font-bold text-cinova-text">
                  Your squad is waiting!
                </p>
                <p className="mx-auto mt-1.5 max-w-sm text-xs text-cinova-secondary-text">
                  Find and add friends to start watching together.
                </p>
                <button
                  type="button"
                  onClick={focusSearchInput}
                  className="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  <AssetSvgIcon name="search" className="h-3.5 w-3.5 text-cinova-text" />
                  Find &amp; Add Friends
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {buddies.map((buddy) => {
                  const isInviteOpen = inviteOpenForId === buddy.user_id;
                  const isMenuOpen = menuOpenForId === buddy.user_id;
                  const isInviting = busyKey === `room-inv-${buddy.user_id}`;

                  return (
                    <div
                      key={buddy.user_id}
                      className="rounded-2xl border border-cinova-border-subtle bg-cinova-secondary p-4 transition-colors hover:border-cinova-border"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-3.5">
                          <SquadAvatar
                            avatar={buddy.avatar}
                            name={buddy.name}
                            isOnline={Boolean(buddy.is_online)}
                            showStatus
                            sizeClass="h-11 w-11"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="break-words text-sm font-semibold text-cinova-text">
                                {buddy.name}
                              </p>
                              {buddy.username && (
                                <span className="break-all text-xs text-cinova-gold-text">
                                  @{buddy.username}
                                </span>
                              )}
                              <span className="font-mono rounded-md border border-cinova-border-subtle bg-cinova-elevated px-1.5 py-0.5 text-[11px] text-cinova-secondary-text">
                                #{buddy.user_id}
                              </span>
                            </div>
                            <p
                              className={`mt-0.5 text-xs ${
                                buddy.is_online ? 'font-medium text-cinova-success' : 'text-cinova-muted'
                              }`}
                            >
                              {formatLastSeen(buddy.last_seen_at, Boolean(buddy.is_online))}
                            </p>
                            <p className="mt-0.5 break-all text-xs text-cinova-secondary-text sm:truncate">
                              {buddy.email}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 sm:shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleInvitePanel(buddy.user_id)}
                            aria-expanded={isInviteOpen}
                            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-colors sm:flex-initial ${
                              isInviteOpen
                                ? 'border-cinova-gold bg-cinova-gold-muted text-cinova-text'
                                : 'border-cinova-gold bg-cinova-gold text-cinova-on-gold hover:border-cinova-gold hover:bg-cinova-gold'
                            }`}
                          >
                            <AssetSvgIcon name="tv" className="h-4 w-4 text-cinova-text" />
                            <span>Invite to Room</span>
                          </button>

                          <div className="relative" data-squad-menu>
                            <button
                              type="button"
                              onClick={() =>
                                setMenuOpenForId((prev) =>
                                  prev === buddy.user_id ? null : buddy.user_id
                                )
                              }
                              aria-haspopup="menu"
                              aria-expanded={isMenuOpen}
                              aria-label={`More options for ${buddy.name}`}
                              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:text-cinova-text"
                            >
                              <MoreHorizontal className="h-5 w-5" />
                            </button>

                            {isMenuOpen && (
                              <div
                                role="menu"
                                aria-label={`Actions for ${buddy.name}`}
                                className="absolute right-0 top-full z-30 mt-1.5 w-52 max-w-[calc(100vw-2.5rem)] rounded-xl border border-cinova-border bg-cinova-elevated py-1 shadow-xl"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => handleToggleInvitePanel(buddy.user_id)}
                                  className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-cinova-on-gold transition-colors hover:bg-cinova-gold"
                                >
                                  <AssetSvgIcon name="tv" className="h-4 w-4 text-cinova-gold-text" />
                                  <span>Invite to Room</span>
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => handleCopySpecificId(buddy.user_id, buddy.name)}
                                  className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-cinova-on-gold transition-colors hover:bg-cinova-gold"
                                >
                                  <AssetSvgIcon name="paste" className="h-4 w-4 text-cinova-secondary-text" />
                                  <span>Copy Buddy ID</span>
                                </button>
                                <div className="my-1 border-t border-cinova-border-subtle" />
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setMenuOpenForId(null);
                                    setBuddyToRemove(buddy);
                                  }}
                                  className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-cinova-danger transition-colors hover:bg-cinova-danger-bg"
                                >
                                  <UserMinus className="h-4 w-4" />
                                  <span>Remove Friend</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Inline Active Room Picker */}
                      {isInviteOpen && (
                        <div className="mt-3 border-t border-cinova-border-subtle pt-3">
                          {roomsLoading && activeRooms.length === 0 ? (
                            <p className="text-xs text-cinova-secondary-text">Loading your active rooms...</p>
                          ) : activeRooms.length === 0 ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cinova-border-subtle bg-cinova-elevated px-3.5 py-2.5 text-xs">
                              <span className="text-cinova-secondary-text">
                                No active watch rooms available right now.
                              </span>
                              <Link
                                to="/dashboard"
                                className="font-semibold text-cinova-gold-text hover:text-cinova-text"
                              >
                                Create a Room →
                              </Link>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                              <select
                                aria-label={`Select room to invite ${buddy.name}`}
                                value={
                                  selectedRoomByBuddy[buddy.user_id] || String(activeRooms[0].id)
                                }
                                onChange={(e) =>
                                  setSelectedRoomByBuddy((prev) => ({
                                    ...prev,
                                    [buddy.user_id]: e.target.value,
                                  }))
                                }
                                className="min-h-[44px] w-full flex-1 rounded-xl border border-cinova-border bg-cinova-elevated px-3 py-2 text-sm text-cinova-text focus:border-cinova-gold focus:outline-none sm:text-xs"
                              >
                                {activeRooms.map((room) => (
                                  <option key={room.id} value={String(room.id)}>
                                    {room.title} ({room.active_member_count}/{room.max_members}{' '}
                                    seats)
                                  </option>
                                ))}
                              </select>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isInviting}
                                  onClick={() => handleSendRoomInvite(buddy)}
                                  className="btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 sm:flex-initial"
                                >
                                  <Send className="h-3.5 w-3.5" />
                                  <span>{isInviting ? 'Sending...' : 'Send Invite'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInviteOpenForId(null)}
                                  aria-label="Cancel invite"
                                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:text-cinova-text"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Explicit Remove Friend Confirmation Dialog */}
      <RemoveFriendModal
        buddy={buddyToRemove}
        removing={Boolean(buddyToRemove && busyKey === `remove-${buddyToRemove.user_id}`)}
        onCancel={() => setBuddyToRemove(null)}
        onConfirm={handleConfirmRemoveBuddy}
      />
    </div>
  );
}
