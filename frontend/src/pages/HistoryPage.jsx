import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Globe,
  Lock,
  MoreHorizontal,
  RotateCcw,
  Trash2,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import AssetSvgIcon from '../components/AssetSvgIcon';
import api from '../services/api';
import { getRoomCoverFallback } from '../assets/images';
import { formatDateTime, formatDuration, getRetentionLabel } from '../utils/format';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_HASH_REGEX = /^[0-9a-f]{24,}$/i;
const VIDEO_EXT_REGEX = /\.(mp4|webm|mov|mkv|m4v|ogv)$/i;

function stripVideoExtension(name) {
  return String(name || '').trim().replace(VIDEO_EXT_REGEX, '');
}

function getReadableVideoTitle(item) {
  if (item?.source_type === 'youtube') {
    const ytTitle = String(item?.video_title || '').trim();
    if (ytTitle) return ytTitle;
    return item?.room_title ? `${item.room_title} — YouTube Video` : 'YouTube Video';
  }

  const rawTitle = String(item?.video_title || '').trim();
  const rawFilename = String(item?.original_filename || '').trim();

  const titleStem = stripVideoExtension(rawTitle);
  const fileStem = stripVideoExtension(rawFilename);

  const isMachineId = (val) => !val || UUID_REGEX.test(val) || HEX_HASH_REGEX.test(val);

  if (titleStem && !isMachineId(titleStem)) {
    return titleStem.includes('_') && !titleStem.includes(' ')
      ? titleStem.replace(/_+/g, ' ').trim()
      : titleStem;
  }

  if (fileStem && !isMachineId(fileStem)) {
    return fileStem.includes('_') && !fileStem.includes(' ')
      ? fileStem.replace(/_+/g, ' ').trim()
      : fileStem;
  }

  const fallbackRoom = String(item?.room_title || '').trim();
  return fallbackRoom ? `${fallbackRoom} — Watch Recording` : 'Recorded Watch Video';
}

function getFileAvailabilityMeta(item) {
  if (item?.source_type === 'youtube') {
    return {
      key: 'available',
      label: 'Available',
      detail: 'YouTube stream',
      expiringSoon: false,
    };
  }

  if (item?.is_available && item?.can_watch_again) {
    const detail =
      item.room_status === 'active'
        ? 'Room Active'
        : getRetentionLabel(item.retention_expires_at);
    const expiringSoon =
      item.room_status !== 'active' &&
      item.retention_expires_at &&
      new Date(item.retention_expires_at).getTime() - Date.now() <= 24 * 60 * 60 * 1000;

    return {
      key: 'available',
      label: 'Available',
      detail,
      expiringSoon,
    };
  }

  if (item?.video_status === 'deleted' || item?.deleted_at) {
    return {
      key: 'deleted',
      label: 'Deleted',
      detail: 'File removed after retention window',
      expiringSoon: false,
    };
  }

  if (
    item?.room_status !== 'active' &&
    item?.retention_expires_at &&
    new Date(item.retention_expires_at).getTime() <= Date.now()
  ) {
    return {
      key: 'expired',
      label: 'Expired',
      detail: '7-day retention expired',
      expiringSoon: false,
    };
  }

  return {
    key: 'unavailable',
    label: 'Unavailable',
    detail: 'Original file unavailable',
    expiringSoon: false,
  };
}

function HistoryConfirmModal({
  open,
  title,
  description,
  itemSubtitle = '',
  confirmLabel,
  submittingLabel,
  submitting,
  onCancel,
  onConfirm,
}) {
  const cancelBtnRef = useRef(null);
  const confirmBtnRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frameId = requestAnimationFrame(() => cancelBtnRef.current?.focus());

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        onCancelRef.current();
      } else if (e.key === 'Tab') {
        const focusable = [cancelBtnRef.current, confirmBtnRef.current].filter(
          (el) => el && !el.disabled
        );
        if (!focusable.length) return;
        const idx = focusable.indexOf(document.activeElement);
        e.preventDefault();
        if (e.shiftKey) {
          focusable[idx <= 0 ? focusable.length - 1 : idx - 1]?.focus();
        } else {
          focusable[idx >= focusable.length - 1 ? 0 : idx + 1]?.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, submitting]);

  if (!open) return null;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onCancel();
      }}
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-confirm-title"
        aria-describedby="history-confirm-desc"
        className="w-full max-w-sm rounded-2xl border border-cinova-border bg-cinova-card p-6 text-center"
      >
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-cinova-border bg-cinova-elevated text-cinova-danger">
          <Trash2 className="h-4 w-4" />
        </div>
        <h2 id="history-confirm-title" className="font-display text-lg font-bold text-cinova-text">
          {title}
        </h2>
        <p id="history-confirm-desc" className="mt-2 text-sm text-cinova-secondary-text">
          {description}
        </p>
        {itemSubtitle && (
          <p className="mt-2 truncate rounded-lg border border-cinova-border bg-cinova-elevated px-3 py-1.5 text-xs font-medium text-cinova-text">
            {itemSubtitle}
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-center">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="w-full rounded-xl border border-cinova-border bg-transparent px-4 py-2.5 text-xs font-semibold text-cinova-text transition-colors hover:bg-cinova-elevated disabled:opacity-50 sm:w-auto sm:min-w-[110px]"
          >
            Cancel
          </button>
          <button
            ref={confirmBtnRef}
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="w-full rounded-lg border border-cinova-danger-border bg-cinova-danger px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 sm:w-auto sm:min-w-[126px]"
          >
            {submitting ? submittingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function HistoryPage() {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Search, Filter & Sort state
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'in_progress' | 'completed' | 'replayable' | 'expired'
  const [sortOrder, setSortOrder] = useState('newest'); // 'newest' | 'oldest'

  // Action menu & confirmation dialogs state
  const [openMenuId, setOpenMenuId] = useState(null);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const showFeedback = useCallback((type, text) => {
    setFeedback({ type, text });
    setTimeout(() => {
      setFeedback((prev) => (prev.text === text ? { type: '', text: '' } : prev));
    }, 4500);
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadError('');
    try {
      const { data } = await api.get('/history');
      setHistory(data.history || []);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load watch history.';
      setLoadError(msg);
      console.error('Failed to load watch history:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Close open item action menu on outside click or Escape
  useEffect(() => {
    if (openMenuId === null) return undefined;
    const handlePointerDown = (e) => {
      if (!e.target.closest('[data-history-menu]')) {
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

  const handleConfirmDeleteItem = async () => {
    if (!itemToDelete || deletingItem) return;
    setDeletingItem(true);
    try {
      await api.delete(`/history/${itemToDelete.id}`);
      setHistory((prev) => prev.filter((item) => item.id !== itemToDelete.id));
      showFeedback('success', 'Removed item from your personal watch history.');
      setItemToDelete(null);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to delete history item.';
      showFeedback('error', msg);
      console.error('Delete history item failed:', err);
    } finally {
      setDeletingItem(false);
    }
  };

  const handleConfirmClearAll = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      await api.delete('/history');
      setHistory([]);
      setClearDialogOpen(false);
      showFeedback('success', 'Your personal watch history has been cleared.');
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to clear watch history.';
      showFeedback('error', msg);
      console.error('Clear history failed:', err);
    } finally {
      setClearing(false);
    }
  };

  // Real backend-derived stats
  const totalWatched = history.length;
  const completedCount = useMemo(
    () => history.filter((item) => Boolean(item.is_completed)).length,
    [history]
  );
  const replayableCount = useMemo(
    () => history.filter((item) => Boolean(item.can_watch_again)).length,
    [history]
  );

  // Client-side search across real available metadata
  const searchMatched = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter((item) => {
      const readable = getReadableVideoTitle(item).toLowerCase();
      const rawTitle = String(item.video_title || '').toLowerCase();
      const rawFile = String(item.original_filename || '').toLowerCase();
      const roomName = String(item.room_title || '').toLowerCase();
      return (
        readable.includes(q) ||
        rawTitle.includes(q) ||
        rawFile.includes(q) ||
        roomName.includes(q)
      );
    });
  }, [history, searchQuery]);

  // Tab counts scoped to current search
  const tabCounts = useMemo(
    () => ({
      all: searchMatched.length,
      in_progress: searchMatched.filter((i) => !i.is_completed).length,
      completed: searchMatched.filter((i) => Boolean(i.is_completed)).length,
      youtube: searchMatched.filter((i) => i.source_type === 'youtube').length,
      uploaded: searchMatched.filter((i) => i.source_type !== 'youtube').length,
      replayable: searchMatched.filter((i) => Boolean(i.can_watch_again)).length,
      expired: searchMatched.filter((i) => !i.is_available).length,
    }),
    [searchMatched]
  );

  const displayedHistory = useMemo(() => {
    const filtered = searchMatched.filter((item) => {
      if (activeTab === 'in_progress') return !item.is_completed;
      if (activeTab === 'completed') return Boolean(item.is_completed);
      if (activeTab === 'youtube') return item.source_type === 'youtube';
      if (activeTab === 'uploaded') return item.source_type !== 'youtube';
      if (activeTab === 'replayable') return Boolean(item.can_watch_again);
      if (activeTab === 'expired') return !item.is_available;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'progress') {
        const pA = a.is_completed ? 1 : Number(a.duration_seconds) > 0 ? Number(a.last_position_seconds || 0) / Number(a.duration_seconds) : 0;
        const pB = b.is_completed ? 1 : Number(b.duration_seconds) > 0 ? Number(b.last_position_seconds || 0) / Number(b.duration_seconds) : 0;
        return pB - pA;
      }
      const tA = new Date(a.last_watched_at || 0).getTime();
      const tB = new Date(b.last_watched_at || 0).getTime();
      return sortOrder === 'oldest' ? tA - tB : tB - tA;
    });
  }, [searchMatched, activeTab, sortOrder]);

  const filterTabs = [
    { id: 'all', label: 'Recently Watched', count: tabCounts.all },
    { id: 'in_progress', label: 'Continue Watching', count: tabCounts.in_progress },
    { id: 'completed', label: 'Completed', count: tabCounts.completed },
    { id: 'youtube', label: 'YouTube', count: tabCounts.youtube },
    { id: 'uploaded', label: 'Uploaded', count: tabCounts.uploaded },
    { id: 'replayable', label: 'Replayable', count: tabCounts.replayable },
    { id: 'expired', label: 'Expired', count: tabCounts.expired },
  ];

  return (
    <div className="min-h-full overflow-x-clip bg-cinova-bg text-cinova-text">
      <div className="mx-auto max-w-6xl px-4 py-7 sm:px-6">
        {/* PHASE 3 — Replay Vault Header Redesign */}
        <header className="mb-7 rounded-2xl border border-cinova-border bg-cinova-card p-5 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-cinova-border bg-cinova-elevated px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-cinova-gold-text">
                <AssetSvgIcon name="watchhistory" className="h-3.5 w-3.5 text-cinova-gold-text" />
                Personal Archive
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-cinova-text sm:text-3xl">
                The <span className="text-cinova-gold-text">Replay Vault</span>
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-cinova-secondary-text">
                Your personal watch history, all in one place. Continue where you left off or
                revisit your completed sessions.
              </p>
              <p className="mt-1.5 text-xs text-cinova-muted">
                Videos remain streamable for 7 days after a room closes. Your personal history logs
                stay saved even after video files expire.
              </p>
            </div>

            {history.length > 0 && (
              <button
                type="button"
                onClick={() => setClearDialogOpen(true)}
                disabled={clearing}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-cinova-danger-border bg-cinova-elevated px-4 py-2.5 text-xs font-semibold text-cinova-danger transition-colors hover:border-[#EF4444]/70 hover:bg-cinova-danger-bg disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5 text-cinova-danger" />
                Clear All History
              </button>
            )}
          </div>

          {/* Three Compact Statistic Cards */}
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex items-center justify-between rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                  Total Watched
                </p>
                <p className="font-display mt-1 text-2xl font-bold text-cinova-text">
                  {loading ? '—' : totalWatched}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cinova-border bg-cinova-secondary text-cinova-secondary-text">
                <AssetSvgIcon name="movie" className="h-4 w-4 text-cinova-secondary-text" />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                  Completed
                </p>
                <p className="font-display mt-1 text-2xl font-bold text-cinova-success">
                  {loading ? '—' : completedCount}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cinova-success-border bg-cinova-success-bg text-cinova-success">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-3.5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cinova-secondary-text">
                  Replayable
                </p>
                <p className="font-display mt-1 text-2xl font-bold text-cinova-gold-text">
                  {loading ? '—' : replayableCount}
                </p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cinova-gold bg-cinova-gold-muted text-cinova-gold-text">
                <AssetSvgIcon name="play" className="h-4 w-4 text-cinova-gold-text" />
              </div>
            </div>
          </div>
        </header>

        {/* Inline Feedback / Load Error */}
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
                <CheckCircle2 className="h-4 w-4 shrink-0 text-cinova-success" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback({ type: '', text: '' })}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {loadError && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg px-4 py-3 text-sm text-cinova-danger">
            <div className="flex items-center gap-2">
              <AssetSvgIcon name="info" className="h-4 w-4 text-cinova-danger" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={loadHistory}
              className="rounded-lg border border-cinova-border bg-cinova-elevated px-3 py-1.5 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
            >
              Retry
            </button>
          </div>
        )}

        {/* PHASE 4 — Watch History Section Controls */}
        <section>
          <div className="mb-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-cinova-text sm:text-xl">
                Your Viewing History
              </h2>
              <p className="mt-0.5 text-xs text-cinova-secondary-text">
                All your recently watched videos and watch-party sessions.
              </p>
            </div>

            {history.length > 0 && (
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="relative w-full sm:w-64 md:w-72">
                  <AssetSvgIcon
                    name="search"
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cinova-muted"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search videos or room names..."
                    aria-label="Search videos or room names"
                    className="w-full rounded-xl border border-cinova-border bg-cinova-card py-2 pl-10 pr-8 text-xs text-cinova-text placeholder:text-cinova-muted transition-colors focus:border-cinova-gold focus:outline-none sm:text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-cinova-secondary-text hover:text-cinova-text"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="relative flex items-center">
                  <AssetSvgIcon
                    name="filter"
                    className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-cinova-secondary-text"
                  />
                  <select
                    aria-label="Sort watch history"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="w-full rounded-xl border border-cinova-border bg-cinova-card py-2 pl-8 pr-4 text-xs font-medium text-cinova-text focus:border-cinova-gold focus:outline-none sm:w-auto sm:text-sm"
                  >
                    <option value="newest">Recently Watched</option>
                    <option value="oldest">Oldest First</option>
                    <option value="progress">Highest Progress</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Horizontal Filter Tabs */}
          {history.length > 0 && (
            <div className="mb-5 overflow-x-auto pb-1">
              <div
                role="tablist"
                aria-label="Filter watch history"
                className="inline-flex min-w-max items-center gap-2"
              >
                {filterTabs.map((tab) => {
                  const selected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                          : 'border-cinova-border bg-cinova-card text-cinova-secondary-text hover:border-cinova-gold hover:text-cinova-text'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                          selected ? 'bg-black/35 text-cinova-text' : 'bg-cinova-elevated text-cinova-secondary-text'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* PHASE 9 & PHASE 5 — Loading, Empty, No Search Results & History Cards */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="flex flex-col gap-4 rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:flex-row sm:items-center sm:p-5"
                >
                  <div className="aspect-video w-full animate-pulse rounded-xl bg-cinova-elevated sm:w-44 sm:shrink-0" />
                  <div className="flex-1 space-y-2.5">
                    <div className="h-5 w-2/3 animate-pulse rounded-lg bg-cinova-elevated" />
                    <div className="h-3.5 w-1/2 animate-pulse rounded-lg bg-cinova-elevated" />
                    <div className="h-2 w-full max-w-md animate-pulse rounded-full bg-cinova-elevated" />
                  </div>
                </div>
              ))}
            </div>
          ) : history.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-cinova-border bg-cinova-card px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold-text">
                <AssetSvgIcon name="movie" className="h-6 w-6 text-cinova-gold-text" />
              </div>
              <h3 className="font-display mt-4 text-lg font-bold text-cinova-text">
                Your watch history is empty
              </h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm text-cinova-secondary-text">
                Start a watch party with your friends. Your viewing sessions will appear here.
              </p>
              <Link
                to="/dashboard"
                className="btn-primary mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                Go to Dashboard
              </Link>
            </div>
          ) : displayedHistory.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-cinova-border bg-cinova-card px-6 py-12 text-center">
              <AssetSvgIcon name="search" className="mx-auto block h-9 w-9 text-cinova-muted" />
              <h3 className="font-display mt-3 text-base font-bold text-cinova-text">
                No matching videos found
              </h3>
              <p className="mt-1 text-xs text-cinova-secondary-text">
                Try searching with a different video title or room name.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="btn-primary rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    Clear Search
                  </button>
                )}
                {activeTab !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('all')}
                    className="rounded-xl border border-cinova-border bg-cinova-elevated px-4 py-2 text-xs font-semibold text-cinova-text transition-colors hover:border-cinova-gold"
                  >
                    Show All History
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {displayedHistory.map((item) => {
                const dur = Number(item.duration_seconds || 0);
                const pos = Number(item.last_position_seconds || 0);
                const pct = item.is_completed
                  ? 100
                  : dur > 0
                  ? Math.min(100, Math.round((pos / dur) * 100))
                  : 0;

                const displayTitle = getReadableVideoTitle(item);
                const rawTooltipTitle = String(
                  item.video_title || item.original_filename || displayTitle
                );
                const isYouTube = item.source_type === 'youtube' && Boolean(item.external_video_id);
                const availability = getFileAvailabilityMeta(item);
                const canPlay = Boolean(item.can_watch_again);
                const isResume = !item.is_completed;
                const watchHref = isYouTube
                  ? `/watch/yt/${item.external_video_id}${isResume && pos > 0 ? '?resume=1' : ''}`
                  : `/watch/${item.video_id}${isResume && pos > 0 ? '?resume=1' : ''}`;
                const restartHref = isYouTube
                  ? `/watch/yt/${item.external_video_id}`
                  : `/watch/${item.video_id}`;
                const canViewRoom = Boolean(
                  item.last_room_id &&
                    item.room_status === 'active' &&
                    item.membership_status !== 'removed'
                );
                const isMenuOpen = openMenuId === item.id;

                return (
                  <article
                    key={item.id}
                    className="flex flex-col gap-4 rounded-2xl border border-cinova-border bg-cinova-card p-4 transition-colors hover:border-cinova-gold sm:p-5 lg:flex-row lg:items-center lg:justify-between"
                  >
                    {/* LEFT: 16:9 Video Thumbnail (Real YouTube Thumbnail or Fallback) */}
                    <div className="relative flex aspect-video w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-cinova-border bg-cinova-elevated sm:w-48 lg:w-44">
                      {item.thumbnail_url ? (
                        <img
                          src={item.thumbnail_url}
                          alt={displayTitle}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <>
                          <img
                            src={getRoomCoverFallback(item.room_title || '', item.video_id || item.id)}
                            alt={displayTitle}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover opacity-80"
                          />
                          <div className="absolute inset-0 bg-black/35" />
                          {canPlay ? (
                            <div className="absolute flex h-9 w-9 items-center justify-center rounded-full border border-[#C5A45D]/70 bg-black/60 text-[#C5A45D]">
                              <AssetSvgIcon name="play" className="ml-0.5 h-3.5 w-3.5 text-[#C5A45D]" />
                            </div>
                          ) : (
                            <AssetSvgIcon name="movie" className="absolute h-6 w-6 text-[#F5F3EE]/80" />
                          )}
                        </>
                      )}

                      {isYouTube && (
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-cinova-danger-border bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-cinova-danger">
                          <Youtube className="h-3 w-3" />
                          YT
                        </span>
                      )}

                      {dur > 0 && (
                        <span className="font-mono absolute bottom-2 right-2 rounded-md border border-cinova-border bg-cinova-secondary/90 px-1.5 py-0.5 text-[10px] font-semibold text-cinova-text">
                          {formatDuration(dur)}
                        </span>
                      )}

                      {/* Bottom Progress Strip Inside Thumbnail */}
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-cinova-border-subtle">
                        <div
                          className={`h-full ${item.is_completed ? 'bg-cinova-success' : 'bg-cinova-gold'}`}
                          style={{ width: `${item.is_completed ? 100 : pct}%` }}
                        />
                      </div>
                    </div>

                    {/* CENTER: Title, Separate Statuses & Playback Progress */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h3
                          title={rawTooltipTitle}
                          className="font-display line-clamp-2 text-sm font-bold leading-snug text-cinova-text sm:text-base"
                        >
                          {displayTitle}
                        </h3>
                      </div>

                      {/* Source + Playback Status + Availability Badges */}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {isYouTube ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-cinova-danger-border bg-cinova-danger-bg px-2.5 py-0.5 text-[11px] font-semibold text-cinova-danger">
                            <Youtube className="h-3 w-3 text-cinova-danger" />
                            YouTube
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-cinova-border bg-cinova-elevated px-2.5 py-0.5 text-[11px] font-semibold text-cinova-secondary-text">
                            <Upload className="h-3 w-3 text-cinova-gold-text" />
                            Uploaded
                          </span>
                        )}

                        {item.room_visibility && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              item.room_visibility === 'public'
                                ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                                : 'border-cinova-border bg-cinova-secondary text-cinova-secondary-text'
                            }`}
                          >
                            {item.room_visibility === 'public' ? (
                              <Globe className="h-2.5 w-2.5" />
                            ) : (
                              <Lock className="h-2.5 w-2.5" />
                            )}
                            {item.room_visibility === 'public' ? 'Public Room' : 'Private Room'}
                          </span>
                        )}

                        {item.is_completed ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-cinova-success-border bg-cinova-success-bg px-2.5 py-0.5 text-[11px] font-semibold text-cinova-success">
                            <CheckCircle2 className="h-3 w-3" />
                            Completed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-cinova-gold bg-cinova-gold-muted px-2.5 py-0.5 text-[11px] font-semibold text-cinova-gold-text">
                            <AssetSvgIcon name="time" className="h-3 w-3 text-cinova-gold-text" />
                            In Progress
                          </span>
                        )}

                        {availability.key === 'available' ? (
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                              availability.expiringSoon
                                ? 'border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning'
                                : 'border-cinova-border bg-cinova-elevated text-cinova-text'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                availability.expiringSoon ? 'bg-cinova-warning' : 'bg-cinova-success'
                              }`}
                            />
                            {availability.label} · {availability.detail}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-cinova-border bg-cinova-elevated px-2.5 py-0.5 text-[11px] font-medium text-cinova-muted">
                            {availability.label}
                          </span>
                        )}
                      </div>

                      {/* Metadata Row */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-cinova-secondary-text">
                        <span>
                          Room:{' '}
                          <span className="font-medium text-cinova-text">
                            {item.room_title || 'Private Room'}
                          </span>
                        </span>
                        <span className="text-[#34312A]">•</span>
                        <span>Last watched: {formatDateTime(item.last_watched_at)}</span>
                      </div>

                      {/* Playback Progress Details + Bar */}
                      <div className="mt-3 max-w-lg">
                        <div className="mb-1.5 flex items-center justify-between text-[11px]">
                          <span className="font-mono text-cinova-secondary-text">
                            <span className="text-cinova-text">{formatDuration(pos)}</span>
                            {dur > 0 ? ` / ${formatDuration(dur)}` : ''}
                          </span>
                          <span
                            className={`font-mono font-semibold ${
                              item.is_completed ? 'text-cinova-success' : 'text-cinova-gold-text'
                            }`}
                          >
                            {item.is_completed ? '100%' : `${pct}%`}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-cinova-elevated">
                          <div
                            className={`h-full rounded-full ${
                              item.is_completed ? 'bg-cinova-success' : 'bg-cinova-gold'
                            }`}
                            style={{ width: `${item.is_completed ? 100 : pct || 3}%` }}
                          />
                        </div>
                      </div>

                      {!canPlay && (
                        <p className="mt-2 text-[11px] text-cinova-muted">
                          {availability.detail} — your viewing record stays saved.
                        </p>
                      )}
                    </div>

                    {/* RIGHT: Availability-Aware Actions & Compact Action Menu */}
                    <div className="flex shrink-0 items-center justify-between gap-2.5 border-t border-cinova-border pt-3 lg:justify-end lg:border-t-0 lg:pt-0">
                      {canPlay ? (
                        <Link
                          to={isResume ? watchHref : restartHref}
                          className="btn-primary inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold lg:flex-initial"
                        >
                          {isResume ? (
                            <>
                              <AssetSvgIcon name="play" className="h-3.5 w-3.5 text-cinova-text" />
                              Resume Watching
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restart
                            </>
                          )}
                        </Link>
                      ) : (
                        <span className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated px-3.5 py-2 text-xs font-medium text-cinova-muted lg:flex-initial">
                          {availability.label}
                        </span>
                      )}

                      <div className="relative" data-history-menu>
                        <button
                          type="button"
                          onClick={() =>
                            setOpenMenuId((prev) => (prev === item.id ? null : item.id))
                          }
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          aria-label={`Actions for ${displayTitle}`}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:text-cinova-text"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>

                        {isMenuOpen && (
                          <div
                            role="menu"
                            aria-label={`Options for ${displayTitle}`}
                            className="absolute right-0 top-full z-30 mt-1.5 w-48 rounded-xl border border-cinova-border bg-cinova-elevated py-1"
                          >
                            {canPlay && (
                              <Link
                                to={watchHref}
                                role="menuitem"
                                onClick={() => setOpenMenuId(null)}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-cinova-on-gold transition-colors hover:bg-cinova-gold"
                              >
                                {isResume ? (
                                  <>
                                    <AssetSvgIcon name="play" className="h-3.5 w-3.5 text-cinova-gold-text" />
                                    <span>Resume Watching</span>
                                  </>
                                ) : (
                                  <>
                                    <RotateCcw className="h-3.5 w-3.5 text-cinova-gold-text" />
                                    <span>Replay</span>
                                  </>
                                )}
                              </Link>
                            )}

                            {canViewRoom && (
                              <Link
                                to={`/room/${item.last_room_id}`}
                                role="menuitem"
                                onClick={() => setOpenMenuId(null)}
                                className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-cinova-on-gold transition-colors hover:bg-cinova-gold"
                              >
                                <AssetSvgIcon name="sitenavigate" className="h-3.5 w-3.5 text-cinova-secondary-text" />
                                <span>View Room Details</span>
                              </Link>
                            )}

                            {(canPlay || canViewRoom) && (
                              <div className="my-1 border-t border-cinova-border" />
                            )}

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                setItemToDelete({ id: item.id, displayTitle });
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-cinova-danger transition-colors hover:bg-cinova-danger-bg"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-cinova-danger" />
                              <span>Delete History</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Individual History Item Delete Confirmation */}
      <HistoryConfirmModal
        open={Boolean(itemToDelete)}
        title="Delete Watch History?"
        description="Are you sure you want to remove this item from your personal watch history?"
        itemSubtitle={itemToDelete?.displayTitle || ''}
        confirmLabel="Delete"
        submittingLabel="Deleting..."
        submitting={deletingItem}
        onCancel={() => {
          if (!deletingItem) setItemToDelete(null);
        }}
        onConfirm={handleConfirmDeleteItem}
      />

      {/* Clear All Watch History Confirmation */}
      <HistoryConfirmModal
        open={clearDialogOpen}
        title="Clear All Watch History?"
        description="This action will remove all your saved watch history records. This cannot be undone."
        confirmLabel="Clear History"
        submittingLabel="Clearing..."
        submitting={clearing}
        onCancel={() => {
          if (!clearing) setClearDialogOpen(false);
        }}
        onConfirm={handleConfirmClearAll}
      />
    </div>
  );
}
