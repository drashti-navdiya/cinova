import {
  AlertTriangle,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  WifiOff,
} from 'lucide-react';

const STATUS_META = {
  error: {
    label: 'Playback Error',
    className: 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger',
    dotClass: 'bg-cinova-danger',
    icon: AlertTriangle,
    spin: false,
  },
  reconnecting: {
    label: 'Reconnecting',
    className: 'border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning',
    dotClass: 'bg-cinova-warning',
    icon: WifiOff,
    spin: false,
  },
  loading: {
    label: 'Loading Media',
    className: 'border-cinova-border bg-cinova-elevated text-cinova-gold',
    dotClass: 'bg-cinova-gold',
    icon: Loader2,
    spin: true,
  },
  blocked: {
    label: 'Tap Play to Sync',
    className: 'border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning',
    dotClass: 'bg-cinova-warning',
    icon: Play,
    spin: false,
  },
  buffering: {
    label: 'Buffering',
    className: 'border-cinova-gold bg-cinova-gold-muted text-cinova-gold',
    dotClass: 'bg-cinova-gold',
    icon: Loader2,
    spin: true,
  },
  syncing: {
    label: 'Syncing',
    className: 'border-cinova-gold bg-cinova-gold-muted text-cinova-gold',
    dotClass: 'bg-cinova-gold',
    icon: RefreshCw,
    spin: true,
  },
  synced: {
    label: 'Synced Live',
    className: 'border-cinova-success-border bg-cinova-success-bg text-cinova-success',
    dotClass: 'bg-cinova-success',
    icon: Radio,
    spin: false,
  },
  paused: {
    label: 'Paused • In Sync',
    className: 'border-cinova-border bg-cinova-elevated text-cinova-text',
    dotClass: 'bg-cinova-gold',
    icon: Pause,
    spin: false,
  },
  idle: {
    label: 'Room Ready',
    className: 'border-cinova-border bg-cinova-elevated text-cinova-secondary-text',
    dotClass: 'bg-cinova-gold',
    icon: Radio,
    spin: false,
  },
};

/**
 * Compute real playback synchronization status without faking Synced state.
 */
export function resolvePlaybackSyncStatus({
  hasMedia = false,
  socketConnected = false,
  hasError = false,
  isLoading = false,
  autoplayBlocked = false,
  isBuffering = false,
  isSyncing = false,
  isPlaying = false,
}) {
  if (!hasMedia) return socketConnected ? 'idle' : 'reconnecting';
  if (hasError) return 'error';
  if (!socketConnected) return 'reconnecting';
  if (isLoading) return 'loading';
  if (autoplayBlocked) return 'blocked';
  if (isBuffering) return 'buffering';
  if (isSyncing) return 'syncing';
  return isPlaying ? 'synced' : 'paused';
}

/**
 * Shared real-time playback synchronization status pill.
 * Only renders 'Synced Live' when Socket.IO is connected, media is ready,
 * playback is active, and drift is within tolerance.
 */
export default function PlayerSyncBadge({ status = 'idle', labelOverride = '' }) {
  const meta = STATUS_META[status] || STATUS_META.idle;
  const Icon = meta.icon;

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${meta.className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      <Icon className={`h-3 w-3 shrink-0 ${meta.spin ? 'animate-spin' : ''}`} />
      <span>{labelOverride || meta.label}</span>
    </span>
  );
}
