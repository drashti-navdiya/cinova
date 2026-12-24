import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Loader2,
  RotateCcw,
  Youtube,
} from 'lucide-react';
import api from '../services/api';
import { formatDuration } from '../utils/format';
import CinemaLoader from '../components/CinemaLoader';

let ytApiPromise = null;
function loadYouTubeApi() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prev === 'function') prev();
      resolve(window.YT);
    };
    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => reject(new Error('YouTube API failed to load'));
      document.head.appendChild(tag);
    }
  });
  return ytApiPromise;
}

export default function YouTubeSoloWatchPage() {
  const { externalVideoId } = useParams();
  const [searchParams] = useSearchParams();
  const shouldResume = searchParams.get('resume') === '1';

  const hostRef = useRef(null);
  const playerRef = useRef(null);
  const lastSavedAtRef = useRef(0);
  const lastTickRef = useRef(Date.now());
  const hasPlayedRef = useRef(false);
  const titleRef = useRef('');

  const [video, setVideo] = useState(null);
  const [savedPosition, setSavedPosition] = useState(0);
  const [loading, setLoading] = useState(true);
  const [playerReady, setPlayerReady] = useState(false);
  const [embedError, setEmbedError] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .get(`/history/youtube/${externalVideoId}`)
      .then(({ data }) => {
        if (!active) return;
        setVideo(data.video);
        titleRef.current = data.video?.title || '';
        setSavedPosition(Number(data.progress?.last_position_seconds || 0));
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err.response?.data?.message || 'This YouTube video is not available in your Watch History.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [externalVideoId]);

  const sendProgress = (player, { force = false, isCompleted = false } = {}) => {
    if (!player || typeof player.getCurrentTime !== 'function' || !externalVideoId) return;
    const now = Date.now();
    if (!force && now - lastSavedAtRef.current < 10000) return;

    const pos = Number(player.getCurrentTime() || 0);
    const dur = Number(player.getDuration?.() || 0);
    const ytState = typeof player.getPlayerState === 'function' ? player.getPlayerState() : -1;
    const delta =
      ytState === 1 || isCompleted
        ? Math.max(0, Math.min(120, Math.round((now - lastTickRef.current) / 1000)))
        : 0;
    lastSavedAtRef.current = now;
    lastTickRef.current = now;

    const detectedTitle = String(player.getVideoData?.()?.title || '').trim();
    api
      .post('/history/progress', {
        sourceType: 'youtube',
        externalVideoId,
        videoTitle: titleRef.current || detectedTitle || '',
        positionSeconds: pos,
        durationSeconds: dur > 0 ? dur : null,
        watchedDeltaSeconds: delta,
        isCompleted: isCompleted || Boolean(dur > 5 && pos / dur >= 0.95),
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (!video || !externalVideoId) return undefined;
    let cancelled = false;
    setPlayerReady(false);
    setEmbedError('');
    hasPlayedRef.current = false;

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;
        if (playerRef.current?.destroy) {
          playerRef.current.destroy();
          playerRef.current = null;
        }
        hostRef.current.innerHTML = '';
        const mount = document.createElement('div');
        mount.className = 'h-full w-full';
        hostRef.current.appendChild(mount);

        const startSec = shouldResume && savedPosition > 0 ? Math.floor(savedPosition) : 0;

        playerRef.current = new YT.Player(mount, {
          videoId: externalVideoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            start: startSec,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              setPlayerReady(true);
              if (startSec > 0) {
                e.target.seekTo(startSec, true);
              }
            },
            onStateChange: (e) => {
              if (cancelled) return;
              const YTState = window.YT?.PlayerState;
              if (!YTState) return;
              if (e.data === YTState.PLAYING) {
                hasPlayedRef.current = true;
                lastTickRef.current = Date.now();
              } else if (e.data === YTState.PAUSED && hasPlayedRef.current) {
                sendProgress(e.target, { force: true });
              } else if (e.data === YTState.ENDED) {
                hasPlayedRef.current = true;
                sendProgress(e.target, { force: true, isCompleted: true });
              }
            },
            onError: () => {
              if (!cancelled) {
                setEmbedError(
                  'Embedded playback is unavailable for this YouTube video. You can open it directly on YouTube.'
                );
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setEmbedError('Unable to load the YouTube player right now.');
        }
      });

    const interval = setInterval(() => {
      const p = playerRef.current;
      if (p?.getPlayerState?.() === 1) {
        hasPlayedRef.current = true;
        sendProgress(p, { force: false });
      }
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(interval);
      if (playerRef.current) {
        if (hasPlayedRef.current) {
          sendProgress(playerRef.current, { force: true });
        }
        playerRef.current.destroy?.();
        playerRef.current = null;
      }
    };
  }, [video, externalVideoId, shouldResume, savedPosition]);

  if (loading) {
    return <CinemaLoader label="Loading YouTube replay..." />;
  }

  if (error || !video) {
    return (
      <div className="min-h-full bg-cinova-bg px-4 py-16 text-cinova-text">
        <div className="mx-auto max-w-lg rounded-2xl border border-cinova-border bg-cinova-card p-8 text-center">
          <AlertTriangle className="mx-auto h-11 w-11 text-cinova-gold" />
          <h1 className="font-display mt-4 text-xl font-bold text-cinova-text">Video Unavailable</h1>
          <p className="mt-2 text-sm text-cinova-secondary-text">{error}</p>
          <Link
            to="/history"
            className="btn-secondary mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Watch History
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full overflow-x-clip bg-cinova-bg text-cinova-text">
      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-cinova-border bg-cinova-card p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              to="/history"
              aria-label="Back to Watch History"
              className="btn-secondary inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Youtube className="h-4 w-4 shrink-0 text-cinova-danger" />
                <h1 className="font-display truncate text-base font-bold text-cinova-text sm:text-xl">
                  {video.title}
                </h1>
              </div>
              <p className="mt-0.5 truncate text-xs text-cinova-secondary-text">
                YouTube Replay · From <span className="text-cinova-text">{video.room_title}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {savedPosition > 0 && (
              <button
                type="button"
                onClick={() => playerRef.current?.seekTo?.(savedPosition, true)}
                className="btn-secondary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Jump to {formatDuration(savedPosition)}
              </button>
            )}
            <a
              href={video.external_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open on YouTube
            </a>
          </div>
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-cinova-border bg-black">
          <div ref={hostRef} className="h-full w-full" />

          {!playerReady && !embedError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-cinova-secondary p-6 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-cinova-gold" />
              <p className="mt-3 text-sm font-semibold text-cinova-text">Loading YouTube player...</p>
            </div>
          )}

          {embedError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-cinova-card p-6 text-center">
              <AlertTriangle className="h-10 w-10 text-cinova-warning" />
              <p className="mt-3 max-w-md text-sm text-cinova-secondary-text">{embedError}</p>
              <a
                href={video.external_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
              >
                <ExternalLink className="h-4 w-4" />
                Watch on YouTube
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
