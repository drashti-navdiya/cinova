import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  FastForward,
  Loader2,
  Maximize,
  MessageSquare,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Rewind,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatDuration } from '../utils/format';
import { copyToClipboard } from '../utils/clipboard';
import PlatformLogo from './PlatformLogo';
import PlayerSyncBadge, { resolvePlaybackSyncStatus } from './PlayerSyncBadge';

let youtubeApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[src*="youtube.com/iframe_api"]');
    const prevCallback = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === 'function') prevCallback();
      resolve(window.YT);
    };

    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
      document.head.appendChild(tag);
    }
  });

  return youtubeApiPromise;
}

export default function YouTubeSyncPlayer({
  videoId,
  externalUrl,
  title,
  playbackState,
  onPlaybackAction,
  onSyncRequest,
  isFullscreen,
  onToggleFullscreen,
  syncNotice,
  socketConnected = true,
  fullscreenChatOpen = false,
  onToggleFullscreenChat,
  unreadChat = 0,
  onProgress,
}) {
  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const playbackStateRef = useRef(playbackState);
  const onProgressRef = useRef(onProgress);
  const titleRef = useRef(title);
  const lastProgressSaveRef = useRef(0);
  const lastWatchTickRef = useRef(Date.now());
  const hasPlayedRef = useRef(false);
  const suppressLocalEventRef = useRef(false);
  const autoplayCheckTimerRef = useRef(null);
  const syncPendingTimerRef = useRef(null);

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  const emitProgress = (player, { force = false, isCompleted = false } = {}) => {
    if (!onProgressRef.current || !player || typeof player.getCurrentTime !== 'function') return;
    if (!hasPlayedRef.current && !isCompleted && !force) return;
    const now = Date.now();
    if (!force && now - lastProgressSaveRef.current < 10000) return;

    const pos = Number(player.getCurrentTime() || 0);
    const dur = Number(player.getDuration?.() || 0);
    if (!Number.isFinite(pos) || (pos <= 0 && !isCompleted)) return;

    const ytState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
    const delta =
      ytState === 1 || isCompleted
        ? Math.max(0, Math.min(120, Math.round((now - lastWatchTickRef.current) / 1000)))
        : 0;
    lastProgressSaveRef.current = now;
    lastWatchTickRef.current = now;

    const detectedTitle = String(player.getVideoData?.()?.title || '').trim();
    const resolvedTitle = titleRef.current || detectedTitle || '';
    const completedFlag =
      isCompleted || Boolean(dur > 5 && pos / dur >= 0.95);

    onProgressRef.current({
      positionSeconds: pos,
      durationSeconds: dur > 0 ? dur : null,
      watchedDeltaSeconds: delta,
      isCompleted: completedFlag,
      videoTitle: resolvedTitle,
    });
  };

  const isSeekingRef = useRef(false);
  const seekPreviewRef = useRef(null);
  const seekLockUntilRef = useRef(0);
  const lastCommittedSeekAtRef = useRef(0);
  const lastYtTimeRef = useRef(0);
  const lastYtPollTsRef = useRef(Date.now());
  const lastAppliedVersionRef = useRef(-1);

  const [playerReady, setPlayerReady] = useState(false);
  const [embedError, setEmbedError] = useState('');
  const [isBuffering, setIsBuffering] = useState(false);
  const [isDriftHigh, setIsDriftHigh] = useState(false);
  const [syncPending, setSyncPending] = useState(false);
  const [retrySeed, setRetrySeed] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!playbackState) {
      playbackStateRef.current = playbackState;
      return;
    }
    const incomingVer = Number(playbackState.version ?? -1);
    const isManualSync = playbackState.action === 'sync';
    // Ignore stale playback echoes older than our latest applied/optimistic state
    if (!isManualSync && incomingVer >= 0 && lastAppliedVersionRef.current > incomingVer) {
      return;
    }
    if (incomingVer >= 0) {
      lastAppliedVersionRef.current = incomingVer;
    }
    playbackStateRef.current = playbackState;
    setSyncPending(false);
    if (!playbackState?.is_playing) {
      setIsDriftHigh(false);
    }
  }, [playbackState]);

  const applyPlaybackToYouTube = (state) => {
    const player = playerRef.current;
    if (!player || typeof player.getCurrentTime !== 'function' || !state) return;

    // Never fight the user while they are dragging the seek bar or during an active local seek
    if (isSeekingRef.current || Date.now() < seekLockUntilRef.current) {
      return;
    }

    const basePos =
      state.computed_position_seconds !== undefined
        ? Number(state.computed_position_seconds)
        : Number(state.position_seconds || 0);
    const serverTs = Number(state.server_timestamp || Date.now());
    const lag = state.is_playing ? Math.max(0, (Date.now() - serverTs) / 1000) : 0;
    const targetPos = Math.max(0, basePos + lag);

    const ytDuration = typeof player.getDuration === 'function' ? Number(player.getDuration() || 0) : 0;
    if (ytDuration > 0) setDuration(ytDuration);

    const clampedTarget = ytDuration > 0 ? Math.min(targetPos, ytDuration) : targetPos;
    const ytCurrent = Number(player.getCurrentTime() || 0);

    suppressLocalEventRef.current = true;

    if (Number.isFinite(clampedTarget) && Math.abs(ytCurrent - clampedTarget) > 1.5) {
      player.seekTo(clampedTarget, true);
      setCurrentTime(clampedTarget);
      lastYtTimeRef.current = clampedTarget;
      lastYtPollTsRef.current = Date.now();
    }

    const ytState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
    if (state.is_playing) {
      if (ytState !== 1 && ytState !== 3) {
        player.playVideo();
        if (autoplayCheckTimerRef.current) clearTimeout(autoplayCheckTimerRef.current);
        autoplayCheckTimerRef.current = setTimeout(() => {
          const stNow = playerRef.current?.getPlayerState?.();
          if (playbackStateRef.current?.is_playing && stNow !== 1 && stNow !== 3) {
            setAutoplayBlocked(true);
          }
        }, 1200);
      }
    } else if (ytState === 1 || ytState === 3) {
      player.pauseVideo();
      setAutoplayBlocked(false);
    }

    setTimeout(() => {
      suppressLocalEventRef.current = false;
    }, 350);
  };

  // Initialize / re-initialize YouTube Player when videoId changes
  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;

    setPlayerReady(false);
    setEmbedError('');
    setIsBuffering(false);
    setIsDriftHigh(false);
    setAutoplayBlocked(false);
    setCurrentTime(0);
    setDuration(0);
    hasPlayedRef.current = false;
    lastProgressSaveRef.current = 0;
    lastWatchTickRef.current = Date.now();
    isSeekingRef.current = false;
    seekPreviewRef.current = null;
    seekLockUntilRef.current = 0;
    lastYtTimeRef.current = 0;
    lastYtPollTsRef.current = Date.now();

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;

        if (playerRef.current && typeof playerRef.current.destroy === 'function') {
          playerRef.current.destroy();
          playerRef.current = null;
        }

        hostRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.className = 'h-full w-full';
        hostRef.current.appendChild(mountNode);

        playerRef.current = new YT.Player(mountNode, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              setPlayerReady(true);
              const dur = Number(event.target.getDuration() || 0);
              if (dur > 0) setDuration(dur);
              applyPlaybackToYouTube(playbackStateRef.current);
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;

              if (event.data === YTState.BUFFERING) {
                setIsBuffering(true);
              } else if (
                event.data === YTState.PLAYING ||
                event.data === YTState.PAUSED ||
                event.data === YTState.ENDED ||
                event.data === YTState.CUED
              ) {
                setIsBuffering(false);
              }

              const currentPos = Number(event.target.getCurrentTime?.() || 0);
              if (event.data === YTState.PLAYING) {
                hasPlayedRef.current = true;
                lastWatchTickRef.current = Date.now();
                emitProgress(event.target, { force: true });
              } else if (event.data === YTState.PAUSED && hasPlayedRef.current) {
                emitProgress(event.target, { force: true });
              } else if (event.data === YTState.ENDED) {
                hasPlayedRef.current = true;
                emitProgress(event.target, { force: true, isCompleted: true });
              }

              if (suppressLocalEventRef.current) return;

              if (event.data === YTState.PLAYING) {
                setAutoplayBlocked(false);
                if (!playbackStateRef.current?.is_playing) {
                  onPlaybackAction('play', currentPos);
                }
              } else if (event.data === YTState.PAUSED) {
                if (playbackStateRef.current?.is_playing) {
                  onPlaybackAction('pause', currentPos);
                }
              }
            },
            onError: (event) => {
              if (cancelled) return;
              setIsBuffering(false);
              const code = Number(event.data);
              if (code === 101 || code === 150) {
                setEmbedError(
                  'The video owner has disabled external embedding for this YouTube video. Use "Open on YouTube" below to watch it officially.'
                );
              } else if (code === 100) {
                setEmbedError(
                  'This YouTube video is private or unavailable. Check the link or open it directly on YouTube.'
                );
              } else {
                setEmbedError(
                  'YouTube could not load embedded playback for this video. You can still open it directly on YouTube.'
                );
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setIsBuffering(false);
          setEmbedError(
            'Unable to load the YouTube IFrame Player API (check internet connection or ad-blocker). Use "Open on YouTube" instead.'
          );
        }
      });

    return () => {
      cancelled = true;
      if (autoplayCheckTimerRef.current) clearTimeout(autoplayCheckTimerRef.current);
      if (syncPendingTimerRef.current) clearTimeout(syncPendingTimerRef.current);
      if (playerRef.current) {
        if (hasPlayedRef.current) {
          emitProgress(playerRef.current, { force: true });
        }
        if (typeof playerRef.current.destroy === 'function') {
          playerRef.current.destroy();
        }
        playerRef.current = null;
      }
    };
  }, [videoId, retrySeed]);

  // Apply incoming Socket.IO playback updates
  useEffect(() => {
    if (!playerReady || !playbackState) return;
    applyPlaybackToYouTube(playbackState);
  }, [playerReady, playbackState]);

  // Keep UI progress bar & periodic drift check updated
  useEffect(() => {
    if (!playerReady) return;
    lastYtPollTsRef.current = Date.now();
    const timer = setInterval(() => {
      const player = playerRef.current;
      if (!player || typeof player.getCurrentTime !== 'function') return;

      const now = Date.now();
      const dt = Math.max(0, (now - lastYtPollTsRef.current) / 1000);
      const t = Number(player.getCurrentTime() || 0);
      const d = Number(player.getDuration?.() || 0);
      const ytStateNow = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;

      if (d > 0) setDuration(d);

      // Don't overwrite the slider UI while the user is dragging it
      if (!isSeekingRef.current) {
        setCurrentTime(t);
      }

      if (ytStateNow === 1) {
        hasPlayedRef.current = true;
        emitProgress(player, { force: false });
      }

      // Detect user seeking directly inside the native YouTube iframe scrubber
      if (
        !isSeekingRef.current &&
        !suppressLocalEventRef.current &&
        now >= seekLockUntilRef.current
      ) {
        const expectedLocal = lastYtTimeRef.current + (ytStateNow === 1 ? dt : 0);
        const jumpDelta = Math.abs(t - expectedLocal);
        if (lastYtPollTsRef.current > 0 && dt < 2.5 && jumpDelta > 2.0) {
          const clamped = d > 0 ? Math.min(d, Math.max(0, t)) : Math.max(0, t);
          lastYtTimeRef.current = clamped;
          lastYtPollTsRef.current = now;
          seekLockUntilRef.current = now + 1800;
          if (playbackStateRef.current) {
            playbackStateRef.current = {
              ...playbackStateRef.current,
              position_seconds: clamped,
              computed_position_seconds: clamped,
              server_timestamp: now,
            };
          }
          setIsDriftHigh(false);
          onPlaybackAction('seek', clamped);
          return;
        }
      }

      lastYtTimeRef.current = t;
      lastYtPollTsRef.current = now;

      // Skip drift correction while user is seeking or buffering the new seek timestamp
      if (isSeekingRef.current || now < seekLockUntilRef.current || suppressLocalEventRef.current) {
        setIsDriftHigh(false);
        return;
      }

      const st = playbackStateRef.current;
      if (st?.is_playing) {
        const basePos =
          st.computed_position_seconds !== undefined
            ? Number(st.computed_position_seconds)
            : Number(st.position_seconds || 0);
        const elapsed = Math.max(0, (now - Number(st.server_timestamp || now)) / 1000);
        const expected = basePos + elapsed;
        const drift = Math.abs(t - expected);
        setIsDriftHigh(drift > 2.2);
        if (drift > 2.2) {
          suppressLocalEventRef.current = true;
          const clamped = d > 0 ? Math.min(expected, d) : expected;
          player.seekTo(clamped, true);
          lastYtTimeRef.current = clamped;
          setTimeout(() => {
            suppressLocalEventRef.current = false;
            setIsDriftHigh(false);
          }, 350);
        }
      } else {
        setIsDriftHigh(false);
      }
    }, 450);
    return () => clearInterval(timer);
  }, [playerReady, onPlaybackAction]);

  const handleSeekTo = (targetSec) => {
    const now = Date.now();
    // Dedupe rapid pointerUp + mouseUp + touchEnd events for the same release
    if (now - lastCommittedSeekAtRef.current < 120) return;
    lastCommittedSeekAtRef.current = now;

    const player = playerRef.current;
    const ytDur = player?.getDuration ? Number(player.getDuration() || 0) : 0;
    const effectiveDur = ytDur > 0 ? ytDur : duration;
    const clamped = effectiveDur > 0 ? Math.min(effectiveDur, Math.max(0, targetSec)) : Math.max(0, targetSec);

    isSeekingRef.current = false;
    seekPreviewRef.current = null;
    seekLockUntilRef.current = now + 2200;
    lastYtTimeRef.current = clamped;
    lastYtPollTsRef.current = now;

    // Optimistically update local playback reference so the 450ms timer never snaps back
    if (playbackStateRef.current) {
      playbackStateRef.current = {
        ...playbackStateRef.current,
        position_seconds: clamped,
        computed_position_seconds: clamped,
        server_timestamp: now,
      };
    }

    setCurrentTime(clamped);
    setIsDriftHigh(false);

    if (player && typeof player.seekTo === 'function') {
      suppressLocalEventRef.current = true;
      player.seekTo(clamped, true);
      setTimeout(() => {
        suppressLocalEventRef.current = false;
      }, 450);
    }
    onPlaybackAction('seek', clamped);
  };

  const handleRelativeSkip = (deltaSeconds) => {
    const player = playerRef.current;
    const nowPos = player?.getCurrentTime ? Number(player.getCurrentTime() || 0) : currentTime;
    handleSeekTo(nowPos + deltaSeconds);
  };

  const handleManualPlay = () => {
    const player = playerRef.current;
    if (!player) return;
    setAutoplayBlocked(false);
    player.playVideo?.();
    onSyncRequest?.();
  };

  const handleCopyUrl = async () => {
    if (!externalUrl) return;
    const ok = await copyToClipboard(externalUrl);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleRetryEmbed = () => {
    setEmbedError('');
    setPlayerReady(false);
    setIsBuffering(false);
    setRetrySeed((n) => n + 1);
  };

  const handleSyncClick = () => {
    if (socketConnected) {
      setSyncPending(true);
      if (syncPendingTimerRef.current) clearTimeout(syncPendingTimerRef.current);
      syncPendingTimerRef.current = setTimeout(() => setSyncPending(false), 3500);
    }
    onSyncRequest?.();
  };

  const ytSyncStatus = resolvePlaybackSyncStatus({
    hasMedia: Boolean(videoId),
    socketConnected,
    hasError: Boolean(embedError),
    isLoading: !playerReady,
    autoplayBlocked,
    isBuffering,
    isSyncing: syncPending || isDriftHigh,
    isPlaying: Boolean(playbackState?.is_playing),
  });

  const ytBadgeOverride =
    ytSyncStatus === 'error'
      ? 'Embed Error'
      : ytSyncStatus === 'loading'
      ? 'Loading YouTube'
      : ytSyncStatus === 'syncing' && isDriftHigh
      ? 'Catching Up'
      : '';

  return (
    <div
      className={
        isFullscreen
          ? 'relative flex h-full w-full flex-col bg-black'
          : 'relative flex w-full flex-col bg-cinova-secondary'
      }
    >
      {/* Top Platform Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-cinova-border bg-cinova-card px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <PlatformLogo platformId="youtube" compact />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-xs font-bold text-[#F5F3EE]">
                {title || 'YouTube Watch Party'}
              </p>
              <PlayerSyncBadge status={ytSyncStatus} labelOverride={ytBadgeOverride} />
            </div>
            <p className="mt-0.5 truncate text-[11px] text-cinova-secondary-text">
              {!socketConnected
                ? 'Room socket disconnected — waiting to re-establish sync'
                : embedError
                ? 'Embedded playback blocked or unavailable'
                : !playerReady
                ? 'Initializing YouTube IFrame player...'
                : 'YouTube IFrame synchronized across room members'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isFullscreen && onToggleFullscreenChat && (
            <button
              type="button"
              onClick={onToggleFullscreenChat}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition-colors ${
                fullscreenChatOpen
                  ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                  : 'border-cinova-border bg-cinova-elevated text-[#F5F3EE] hover:border-cinova-gold hover:bg-cinova-gold-muted'
              }`}
              title={fullscreenChatOpen ? 'Hide chat dashboard' : 'Open chat dashboard'}
            >
              <MessageSquare className="h-3.5 w-3.5 text-cinova-gold" />
              <span>Chat</span>
              {unreadChat > 0 && !fullscreenChatOpen && (
                <span className="rounded-full bg-cinova-gold px-1.5 py-0.5 font-mono text-[10px] font-bold text-cinova-on-gold">
                  {unreadChat}
                </span>
              )}
            </button>
          )}
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-3 py-1.5 text-[11px] font-semibold text-[#F5F3EE] transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted"
          >
            <ExternalLink className="h-3.5 w-3.5 text-cinova-gold" />
            <span>Open Platform</span>
          </a>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-3 py-1.5 text-[11px] font-semibold text-[#F5F3EE] transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-cinova-success" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-cinova-secondary-text" />
            )}
            <span>{copied ? 'Copied!' : 'Copy Link'}</span>
          </button>
        </div>
      </div>

      {/* 16:9 Video Surface */}
      <div className={isFullscreen ? 'relative flex-1 bg-black' : 'relative aspect-video w-full bg-black'}>
        <div ref={hostRef} className="h-full w-full" />

        {/* Loading Overlay while YouTube IFrame initializes */}
        {!playerReady && !embedError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-cinova-secondary p-6 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-cinova-border bg-cinova-elevated text-cinova-gold">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <p className="font-display mt-4 text-sm font-bold text-[#F5F3EE]">
              Loading YouTube Player...
            </p>
            <p className="mt-1 max-w-sm truncate text-xs text-cinova-secondary-text">
              {title || 'Preparing synchronized stream'}
            </p>
          </div>
        )}

        {/* Buffering Status Pill */}
        {playerReady && isBuffering && !embedError && !autoplayBlocked && (
          <div className="pointer-events-none absolute right-4 top-4 z-20 inline-flex items-center gap-2 rounded-full border border-cinova-gold bg-cinova-card px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE]">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-cinova-gold" />
            <span>Buffering...</span>
          </div>
        )}

        {syncNotice && (
          <div className="pointer-events-none absolute left-4 top-4 z-20 rounded-full border border-cinova-border bg-cinova-card px-3.5 py-1.5 text-xs font-semibold text-[#F5F3EE]">
            {syncNotice}
          </div>
        )}

        {autoplayBlocked && !embedError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 p-5 text-center">
            <div className="max-w-sm rounded-2xl border border-cinova-border bg-cinova-card p-6">
              <p className="font-display text-sm font-bold text-[#F5F3EE]">
                Browser Paused Autoplay
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-cinova-secondary-text">
                Tap below to start YouTube playback and align with your room.
              </p>
              <button
                type="button"
                onClick={handleManualPlay}
                className="btn-primary mt-4 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                <Play className="h-4 w-4 fill-current" />
                Play &amp; Sync YouTube
              </button>
            </div>
          </div>
        )}

        {embedError && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-cinova-card p-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-cinova-warning-border bg-cinova-warning-bg text-cinova-warning">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h3 className="font-display text-base font-bold text-[#F5F3EE]">
              Embedded Playback Not Permitted
            </h3>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-cinova-secondary-text">{embedError}</p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleRetryEmbed}
                className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5 text-cinova-gold" />
                Retry Embed
              </button>
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open on YouTube
              </a>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-cinova-success" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-cinova-secondary-text" />
                )}
                {copied ? 'Copied!' : 'Copy Link'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Synchronized Room Controls Bar */}
      {!embedError && (
        <div className="border-t border-cinova-border bg-cinova-card px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="mb-2 flex items-center gap-2 sm:mb-2.5 sm:gap-3">
            <span className="w-10 text-right font-mono text-[11px] text-[#F5F3EE] sm:w-12 sm:text-xs">
              {formatDuration(currentTime)}
            </span>
            <input
              type="range"
              aria-label="Seek video timeline"
              min={0}
              max={duration || 100}
              step={0.5}
              disabled={!playerReady}
              value={Math.min(currentTime, duration || 100)}
              style={{
                background: `linear-gradient(to right, #C5A45D 0%, #C5A45D ${
                  duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0
                }%, #34312A ${
                  duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0
                }%, #34312A 100%)`,
              }}
              onPointerDown={() => {
                isSeekingRef.current = true;
                seekLockUntilRef.current = Date.now() + 5000;
              }}
              onTouchStart={() => {
                isSeekingRef.current = true;
                seekLockUntilRef.current = Date.now() + 5000;
              }}
              onChange={(e) => {
                isSeekingRef.current = true;
                seekLockUntilRef.current = Date.now() + 5000;
                const val = Number(e.target.value);
                seekPreviewRef.current = val;
                setCurrentTime(val);
              }}
              onPointerUp={(e) => {
                const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                handleSeekTo(target);
              }}
              onMouseUp={(e) => {
                const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                handleSeekTo(target);
              }}
              onTouchEnd={(e) => {
                const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                handleSeekTo(target);
              }}
              onKeyUp={(e) => {
                if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
                  handleSeekTo(Number(e.currentTarget.value));
                }
              }}
              className="cinema-slider flex-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            />
            <span className="w-10 font-mono text-[11px] text-cinova-secondary-text sm:w-12 sm:text-xs">
              {formatDuration(duration)}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                disabled={!playerReady}
                onClick={() =>
                  onPlaybackAction(playbackState?.is_playing ? 'pause' : 'play', currentTime)
                }
                className="btn-primary inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
              >
                {playbackState?.is_playing ? (
                  <>
                    <Pause className="h-3.5 w-3.5 fill-current" />
                    <span className="sm:hidden">Pause</span>
                    <span className="hidden sm:inline">Pause All</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span className="sm:hidden">Play</span>
                    <span className="hidden sm:inline">Play All</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!playerReady}
                onClick={() => handleRelativeSkip(-10)}
                title="Backward 10 seconds for all"
                aria-label="Rewind 10 seconds"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-cinova-border bg-cinova-elevated px-2.5 py-2 text-xs font-semibold text-[#F5F3EE] transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
              >
                <Rewind className="h-3.5 w-3.5 text-cinova-gold" />
                <span>-10s</span>
              </button>

              <button
                type="button"
                disabled={!playerReady}
                onClick={() => handleRelativeSkip(10)}
                title="Forward 10 seconds for all"
                aria-label="Forward 10 seconds"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-cinova-border bg-cinova-elevated px-2.5 py-2 text-xs font-semibold text-[#F5F3EE] transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
              >
                <span>+10s</span>
                <FastForward className="h-3.5 w-3.5 text-cinova-gold" />
              </button>

              <button
                type="button"
                disabled={!playerReady || !socketConnected}
                onClick={handleSyncClick}
                title={socketConnected ? 'Resync with room' : 'Waiting for room socket connection'}
                aria-label="Resync with room"
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated px-2.5 py-2 text-xs font-semibold text-[#F5F3EE] transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted disabled:cursor-not-allowed disabled:opacity-50 sm:px-3"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-cinova-gold ${syncPending ? 'animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">{syncPending ? 'Syncing...' : 'Sync'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  const player = playerRef.current;
                  const nextMuted = !isMuted;
                  setIsMuted(nextMuted);
                  if (nextMuted) player?.mute?.();
                  else {
                    player?.unMute?.();
                    player?.setVolume?.(volume || 100);
                  }
                }}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-transparent p-2 text-cinova-secondary-text transition-colors hover:border-cinova-border hover:bg-cinova-elevated hover:text-[#F5F3EE]"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={100}
                step={5}
                value={isMuted ? 0 : volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setIsMuted(v === 0);
                  const player = playerRef.current;
                  if (v === 0) player?.mute?.();
                  else {
                    player?.unMute?.();
                    player?.setVolume?.(v);
                  }
                }}
                className="cinema-slider hidden w-20 md:block"
              />
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
                className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-xl border border-cinova-border bg-cinova-elevated p-2 text-[#F5F3EE] transition-colors hover:border-cinova-gold hover:bg-cinova-gold-muted"
                title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
              >
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
