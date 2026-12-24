import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  AlertTriangle,
  Clock,
  RotateCcw,
  Film,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
} from 'lucide-react';
import api, { fetchSignedVideoStreamUrl } from '../services/api';
import { formatDuration, getRetentionLabel } from '../utils/format';
import CinemaLoader from '../components/CinemaLoader';
import VideoOverlayControls from '../components/VideoOverlayControls';
import { useFullscreenPlayer } from '../hooks/useFullscreenPlayer';

export default function SoloWatchPage() {
  const { videoId } = useParams();
  const [searchParams] = useSearchParams();
  const shouldResume = searchParams.get('resume') === '1';

  const videoRef = useRef(null);
  const playerContainerRef = useRef(null);
  const lastSavedAtRef = useRef(0);
  const lastTickTimeRef = useRef(Date.now());
  const appliedInitialSeekRef = useRef(false);
  const isSeekingRef = useRef(false);
  const seekPreviewRef = useRef(null);

  const [video, setVideo] = useState(null);
  const [signedStreamUrl, setSignedStreamUrl] = useState('');
  const [savedPosition, setSavedPosition] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Custom player UI state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(1);

  const {
    isFullscreen,
    controlsVisible,
    skipFeedback,
    toggleFullscreen,
    showControlsTemporarily,
    handleVideoSurfaceTap,
  } = useFullscreenPlayer(playerContainerRef, isPlaying);

  useEffect(() => {
    const fetchDetails = async () => {
      try {
        const { data } = await api.get(`/videos/${videoId}`);
        setVideo(data.video);
        setSavedPosition(Number(data.progress?.last_position_seconds || 0));
        if (data.video?.status === 'available') {
          const streamUrl = await fetchSignedVideoStreamUrl(videoId);
          setSignedStreamUrl(streamUrl);
        }
      } catch (err) {
        setError(err.response?.data?.message || 'Unable to load video.');
      } finally {
        setLoading(false);
      }
    };
    fetchDetails();
  }, [videoId]);

  const saveProgress = async (force = false) => {
    const el = videoRef.current;
    if (!el || !video || video.status !== 'available') return;

    const now = Date.now();
    if (!force && now - lastSavedAtRef.current < 8000) return;

    const delta = !el.paused
      ? Math.max(0, Math.round((now - lastTickTimeRef.current) / 1000))
      : 0;
    lastSavedAtRef.current = now;
    lastTickTimeRef.current = now;

    try {
      await api.post('/history/progress', {
        videoId: video.id,
        roomId: video.room_id,
        positionSeconds: el.currentTime || 0,
        durationSeconds: Number.isFinite(el.duration) ? el.duration : video.duration_seconds,
        watchedDeltaSeconds: delta,
        isCompleted:
          Number.isFinite(el.duration) &&
          el.duration > 5 &&
          el.currentTime / el.duration >= 0.95,
      });
    } catch {
      // Non-blocking progress save
    }
  };

  useEffect(() => {
    const el = videoRef.current;
    return () => {
      if (el && video && video.status === 'available') {
        api.post('/history/progress', {
          videoId: video.id,
          positionSeconds: el.currentTime || 0,
          durationSeconds: Number.isFinite(el.duration) ? el.duration : video.duration_seconds,
          watchedDeltaSeconds: 0,
          isCompleted:
            Number.isFinite(el.duration) && el.duration > 5 && el.currentTime / el.duration >= 0.95,
        }).catch(() => {});
      }
    };
  }, [video]);

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    setDuration(el.duration || 0);

    if (shouldResume && savedPosition > 0 && !appliedInitialSeekRef.current) {
      appliedInitialSeekRef.current = true;
      const resumeAt = Math.min(savedPosition, el.duration || savedPosition);
      el.currentTime = resumeAt;
      setCurrentTime(resumeAt);
    }

    if (video && !video.duration_seconds && Number.isFinite(el.duration) && el.duration > 0) {
      api.patch(`/videos/${video.id}/duration`, { durationSeconds: el.duration }).catch(() => {});
    }
  };

  const togglePlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    showControlsTemporarily();
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleRelativeSeek = (deltaSeconds) => {
    const el = videoRef.current;
    if (!el) return;
    const maxDur =
      Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration || 0;
    const rawTarget = (el.currentTime || 0) + deltaSeconds;
    const clampedTarget =
      maxDur > 0 ? Math.min(maxDur, Math.max(0, rawTarget)) : Math.max(0, rawTarget);
    el.currentTime = clampedTarget;
    setCurrentTime(clampedTarget);
    saveProgress(true);
  };

  if (loading) {
    return <CinemaLoader label="Charging Replay Vault stream..." />;
  }

  if (error || !video) {
    return (
      <div className="min-h-full bg-cinova-bg text-cinova-text">
        <div className="mx-auto max-w-lg px-4 py-16">
          <div className="rounded-2xl border border-cinova-border bg-cinova-card p-8 text-center">
            <AlertTriangle className="mx-auto h-11 w-11 text-cinova-gold" />
            <h1 className="font-display mt-4 text-xl font-bold text-cinova-text">Video Unavailable</h1>
            <p className="mt-2 text-sm text-cinova-secondary-text">{error || 'This video cannot be played.'}</p>
            <Link
              to="/history"
              className="btn-secondary mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Replay Vault
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isUnavailable = video.status !== 'available';

  return (
    <div className="relative min-h-full overflow-hidden bg-cinova-bg text-cinova-text">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cinova-border bg-cinova-card px-5 py-4">
          <div className="flex items-center gap-3.5">
            <Link
              to="/history"
              aria-label="Back to Watch History"
              title="Back to Watch History"
              className="btn-secondary inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl p-2.5"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-cinova-gold" />
                <h1 className="font-display text-lg font-bold text-cinova-text sm:text-xl">
                  {video.title}
                </h1>
              </div>
              <p className="mt-0.5 text-xs text-cinova-secondary-text">
                Replay Mode · From <span className="text-cinova-text">{video.room_title}</span> ·{' '}
                {video.room_status === 'active'
                  ? 'Room Active'
                  : getRetentionLabel(video.retention_expires_at)}
              </p>
            </div>
          </div>

          {savedPosition > 0 && !shouldResume && !isUnavailable && (
            <button
              onClick={() => {
                if (videoRef.current) {
                  videoRef.current.currentTime = savedPosition;
                  setCurrentTime(savedPosition);
                }
              }}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Jump to saved ({formatDuration(savedPosition)})
            </button>
          )}
        </div>

        {isUnavailable ? (
          <div className="rounded-2xl border border-cinova-border bg-cinova-card p-12 text-center">
            <Clock className="mx-auto h-11 w-11 text-cinova-muted" />
            <h2 className="font-display mt-3 text-lg font-bold text-cinova-text">
              7-Day Retention Period Expired
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-cinova-secondary-text">
              The video file was automatically deleted after retention ended. Your Watch History
              record remains preserved.
            </p>
          </div>
        ) : (
          <div
            ref={playerContainerRef}
            onMouseMove={showControlsTemporarily}
            onTouchStart={showControlsTemporarily}
            className={`cinema-player-container overflow-hidden bg-black ${
              isFullscreen
                ? 'fixed inset-0 z-[100] m-0 flex h-[100dvh] w-screen items-center justify-center rounded-none border-0'
                : 'rounded-2xl border border-cinova-border'
            }`}
          >
            <div
              className={
                isFullscreen
                  ? 'relative flex h-full w-full items-center justify-center bg-black'
                  : 'relative'
              }
            >
              <video
                ref={videoRef}
                src={signedStreamUrl || undefined}
                playsInline
                muted={isMuted}
                onLoadedMetadata={handleLoadedMetadata}
                onTimeUpdate={() => {
                  if (videoRef.current && !isSeekingRef.current) {
                    setCurrentTime(videoRef.current.currentTime);
                  }
                  saveProgress(false);
                }}
                onPause={() => {
                  setIsPlaying(false);
                  saveProgress(true);
                }}
                onEnded={() => {
                  setIsPlaying(false);
                  saveProgress(true);
                }}
                onPlay={() => {
                  setIsPlaying(true);
                  lastTickTimeRef.current = Date.now();
                }}
                onClick={(e) =>
                  handleVideoSurfaceTap(e, {
                    onSeekDelta: handleRelativeSeek,
                    onTogglePlay: togglePlayPause,
                  })
                }
                className={
                  isFullscreen
                    ? 'h-full w-full cursor-pointer bg-black object-contain select-none'
                    : 'aspect-video w-full cursor-pointer bg-black object-contain select-none'
                }
              />

              {/* YouTube-Style Center Play/Pause + Double-Tap ±10s Overlay */}
              <VideoOverlayControls
                isPlaying={isPlaying}
                controlsVisible={controlsVisible}
                skipFeedback={skipFeedback}
                onTogglePlay={togglePlayPause}
              />

              {/* Fullscreen Top Overlay (Title + Exit Full Screen) */}
              {isFullscreen && (
                <div
                  className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 border-b border-cinova-border bg-cinova-secondary/90 px-4 py-3.5 transition-opacity duration-300 ${
                    controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-cinova-text">{video.title}</p>
                    <p className="text-[11px] text-cinova-secondary-text">{video.room_title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    <Minimize className="h-3.5 w-3.5" />
                    <span>Exit Full Screen</span>
                  </button>
                </div>
              )}

              {/* Player Controls Bar (Auto-Hides When Playing) */}
              <div
                onMouseEnter={showControlsTemporarily}
                onTouchStart={(e) => {
                  e.stopPropagation();
                  showControlsTemporarily();
                }}
                onClick={(e) => e.stopPropagation()}
                className={`absolute inset-x-0 bottom-0 z-20 border-t border-cinova-border bg-cinova-secondary/90 px-3 pb-2.5 pt-3 transition-opacity duration-300 sm:px-5 sm:pb-4 sm:pt-4 ${
                  controlsVisible || !isPlaying
                    ? 'opacity-100'
                    : 'pointer-events-none opacity-0'
                }`}
              >
                {/* Progress Bar */}
                <div className="mb-2 flex items-center gap-2.5 sm:mb-3 sm:gap-3">
                  <span className="w-12 text-right font-mono text-xs text-cinova-text">
                    {formatDuration(currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 100}
                    step={0.5}
                    value={Math.min(currentTime, duration || 100)}
                    onPointerDown={() => {
                      isSeekingRef.current = true;
                    }}
                    onTouchStart={() => {
                      isSeekingRef.current = true;
                    }}
                    onChange={(e) => {
                      showControlsTemporarily();
                      isSeekingRef.current = true;
                      const target = Number(e.target.value);
                      seekPreviewRef.current = target;
                      setCurrentTime(target);
                    }}
                    onPointerUp={(e) => {
                      const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                      isSeekingRef.current = false;
                      seekPreviewRef.current = null;
                      setCurrentTime(target);
                      if (videoRef.current) videoRef.current.currentTime = target;
                      saveProgress(true);
                    }}
                    onMouseUp={(e) => {
                      if (!isSeekingRef.current) return;
                      const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                      isSeekingRef.current = false;
                      seekPreviewRef.current = null;
                      setCurrentTime(target);
                      if (videoRef.current) videoRef.current.currentTime = target;
                      saveProgress(true);
                    }}
                    onTouchEnd={(e) => {
                      const target = seekPreviewRef.current ?? Number(e.currentTarget.value);
                      isSeekingRef.current = false;
                      seekPreviewRef.current = null;
                      setCurrentTime(target);
                      if (videoRef.current) videoRef.current.currentTime = target;
                      saveProgress(true);
                    }}
                    onKeyUp={(e) => {
                      if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) {
                        const target = Number(e.currentTarget.value);
                        isSeekingRef.current = false;
                        setCurrentTime(target);
                        if (videoRef.current) videoRef.current.currentTime = target;
                        saveProgress(true);
                      }
                    }}
                    aria-label="Seek video position"
                    className="cinema-slider flex-1 cursor-pointer"
                  />
                  <span className="w-12 font-mono text-xs text-cinova-secondary-text">
                    {formatDuration(duration)}
                  </span>
                </div>

                {/* Controls Row */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlayPause}
                      className="btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-4 w-4 fill-current" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4 fill-current" />
                          <span>Play</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        showControlsTemporarily();
                        setIsMuted((m) => !m);
                      }}
                      className="rounded-xl p-2 text-cinova-secondary-text transition-colors hover:bg-cinova-elevated hover:text-cinova-text"
                      title={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isMuted ? 0 : volume}
                      onChange={(e) => {
                        showControlsTemporarily();
                        const v = Number(e.target.value);
                        setVolume(v);
                        setIsMuted(v === 0);
                        if (videoRef.current) videoRef.current.volume = v;
                      }}
                      aria-label="Volume"
                      className={`cinema-slider ${
                        isFullscreen ? 'w-16 sm:w-24' : 'hidden w-20 sm:block'
                      }`}
                    />
                  </div>

                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="btn-secondary inline-flex items-center gap-1.5 rounded-xl p-2"
                    title={isFullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen'}
                    aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
                  >
                    {isFullscreen ? (
                      <Minimize className="h-4 w-4" />
                    ) : (
                      <Maximize className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
