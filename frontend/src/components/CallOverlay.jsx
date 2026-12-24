import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CornerUpRight,
  GripHorizontal,
  Headphones,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneIncoming,
  PhoneOff,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ACTIVE_CALL_STATES, useCall } from '../context/CallContext';
import { formatDuration, getInitials } from '../utils/format';
import { BACKGROUND_PRESETS, FILTER_CATEGORIES, VIDEO_FILTERS } from '../utils/videoFilters';

const FLOATING_POS_STORAGE_KEY = 'cinova_call_floating_pos';
const CORNER_ORDER = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];

const CORNER_LABELS = {
  'bottom-right': 'Bottom right',
  'bottom-left': 'Bottom left',
  'top-right': 'Top right',
  'top-left': 'Top left',
};

const loadSavedFloatingState = () => {
  try {
    const raw = sessionStorage.getItem(FLOATING_POS_STORAGE_KEY);
    if (!raw) return { corner: 'bottom-right', customPos: null };
    const parsed = JSON.parse(raw);
    const corner = CORNER_ORDER.includes(parsed?.corner) ? parsed.corner : 'bottom-right';
    const customPos =
      parsed?.customPos &&
      Number.isFinite(Number(parsed.customPos.left)) &&
      Number.isFinite(Number(parsed.customPos.top))
        ? { left: Number(parsed.customPos.left), top: Number(parsed.customPos.top) }
        : null;
    return { corner, customPos };
  } catch {
    return { corner: 'bottom-right', customPos: null };
  }
};

const saveFloatingState = (corner, customPos) => {
  try {
    sessionStorage.setItem(FLOATING_POS_STORAGE_KEY, JSON.stringify({ corner, customPos }));
  } catch {
    // ignore storage errors
  }
};

const getViewportMetrics = () => {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  const width = vv ? vv.width : typeof window !== 'undefined' ? window.innerWidth : 1024;
  const height = vv ? vv.height : typeof window !== 'undefined' ? window.innerHeight : 768;
  return { width, height };
};

const clampFloatingPos = (pos, elWidth, elHeight) => {
  const { width, height } = getViewportMetrics();
  const marginX = 8;
  const topSafe = Math.min(72, Math.max(8, height * 0.08)); // keep clear of top navbar in portrait
  const bottomSafe = 12;
  const maxLeft = Math.max(marginX, width - elWidth - marginX);
  const maxTop = Math.max(topSafe, height - elHeight - bottomSafe);
  return {
    left: Math.round(Math.min(Math.max(marginX, pos.left), maxLeft)),
    top: Math.round(Math.min(Math.max(topSafe, pos.top), maxTop)),
  };
};

const getFloatingDimensions = (vw, vh) => {
  const isMobile = vw < 640;
  const pad = isMobile ? 8 : 10;
  const headerH = isMobile ? 42 : 44;
  const controlsH = isMobile ? 46 : 48;
  const baseW = isMobile ? Math.min(284, Math.max(220, vw - 16)) : Math.min(340, vw - 24);
  const maxVideoH = Math.max(96, Math.min(Math.round(vh * 0.36), 210));
  const idealVideoH = Math.round(((baseW - pad * 2) * 9) / 16);
  const videoH = Math.min(idealVideoH, maxVideoH);
  const videoW = Math.min(baseW - pad * 2, Math.round((videoH * 16) / 9));
  const width = videoW + pad * 2;
  const height = headerH + videoH + controlsH + pad * 2;
  return { width, height, headerH, controlsH, pad, videoW, videoH };
};

const getFloatingCornerPos = (corner, elWidth, elHeight, viewport) => {
  const { width: vw, height: vh } = viewport || getViewportMetrics();
  const isMobile = vw < 640;
  const marginX = isMobile ? 8 : 16;
  const topSafe = Math.min(72, Math.max(8, vh * 0.08));
  const bottomSafe = isMobile ? 12 : 16;
  switch (corner) {
    case 'bottom-left':
      return { left: marginX, top: Math.round(Math.max(topSafe, vh - elHeight - bottomSafe)) };
    case 'top-right':
      return { left: Math.round(Math.max(marginX, vw - elWidth - marginX)), top: Math.round(topSafe) };
    case 'top-left':
      return { left: marginX, top: Math.round(topSafe) };
    case 'bottom-right':
    default:
      return {
        left: Math.round(Math.max(marginX, vw - elWidth - marginX)),
        top: Math.round(Math.max(topSafe, vh - elHeight - bottomSafe)),
      };
  }
};

function YouTubeMaximizeIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9" />
      <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9" />
      <path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15" />
      <path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    </svg>
  );
}

function YouTubeMinimizeIcon({ className = 'h-4 w-4' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4" />
      <path d="M15 4v3.5A1.5 1.5 0 0 0 16.5 9H20" />
      <path d="M20 15h-3.5a1.5 1.5 0 0 0-1.5 1.5V20" />
      <path d="M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20" />
    </svg>
  );
}

const getCornerPositionClass = (corner) => {
  switch (corner) {
    case 'bottom-left':
      return 'bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))]';
    case 'top-right':
      return 'top-[calc(4.5rem+env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))]';
    case 'top-left':
      return 'top-[calc(4.5rem+env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))]';
    case 'bottom-right':
    default:
      return 'bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))]';
  }
};

function StreamVideo({ stream, muted = false, mirrored = false, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream || null;
    }
    if (stream) {
      el.play().catch(() => {});
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${className} ${mirrored ? '-scale-x-100' : ''}`}
    />
  );
}

function RemoteAudioPlayer({
  stream,
  speakerOff,
  volume,
  outputDeviceId,
  onAutoplayBlocked,
}) {
  const ref = useRef(null);
  const boundTrackIdRef = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;

    const audioTrack = stream?.getAudioTracks?.().find((t) => t.readyState !== 'ended') || null;
    const nextTrackId = audioTrack?.id || null;

    const attemptPlay = () => {
      el.play().catch((err) => {
        if (err?.name === 'NotAllowedError') {
          onAutoplayBlocked?.();
        }
      });
    };

    // Only swap srcObject when the actual audio track changes so UI transitions
    // (minimize/maximize/reposition/navigation) never interrupt audio sync.
    if (nextTrackId !== boundTrackIdRef.current) {
      boundTrackIdRef.current = nextTrackId;
      el.srcObject = audioTrack ? new MediaStream([audioTrack]) : null;
      if (audioTrack) {
        attemptPlay();
      }
    }

    if (audioTrack) {
      const handleUnmute = () => {
        if (el.paused) attemptPlay();
      };
      audioTrack.addEventListener?.('unmute', handleUnmute);
      return () => {
        audioTrack.removeEventListener?.('unmute', handleUnmute);
      };
    }
    return undefined;
  }, [stream, onAutoplayBlocked]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = Boolean(speakerOff);
    el.volume = Math.max(0, Math.min(1, Number(volume) ?? 1));
  }, [speakerOff, volume]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !outputDeviceId || typeof el.setSinkId !== 'function') return;
    el.setSinkId(outputDeviceId).catch(() => {});
  }, [outputDeviceId]);

  useEffect(() => {
    const el = ref.current;
    return () => {
      boundTrackIdRef.current = null;
      if (el) {
        try {
          el.pause();
          el.srcObject = null;
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return (
    <audio
      ref={ref}
      autoPlay
      playsInline
      aria-hidden="true"
      data-cinova-call-audio="true"
      style={{
        position: 'fixed',
        width: 0,
        height: 0,
        opacity: 0,
        pointerEvents: 'none',
      }}
    />
  );
}

function AvatarBadge({ src, name, sizeClass = 'h-16 w-16 text-lg' }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-cinova-border bg-cinova-elevated font-bold text-white ${sizeClass}`}
    >
      {src ? (
        <img src={src} alt={name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        getInitials(name)
      )}
    </div>
  );
}

function AudioSettingsPopover({
  isSpeakerOff,
  onToggleSpeaker,
  remoteVolume,
  onVolumeChange,
  audioInputDevices,
  selectedAudioInputId,
  onSelectAudioInput,
  audioOutputDevices,
  selectedAudioOutputId,
  onSelectAudioOutput,
  audioOutputSupported,
  audioProcessingInfo,
  onClose,
  compact = false,
}) {
  const showEchoWarning =
    audioProcessingInfo?.available && !audioProcessingInfo.echoCancellation;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`theater-scope animate-scale-pop z-40 rounded-xl border border-[#34312A] bg-[#202020] p-3.5 shadow-xl ${
        compact
          ? 'w-full'
          : 'absolute bottom-3 left-1/2 w-[calc(100%-1.5rem)] max-w-[290px] -translate-x-1/2'
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-cinova-border-subtle pb-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Headphones className="h-3.5 w-3.5 text-cinova-gold" />
          Audio Settings
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close audio settings"
          className="rounded-md p-1 text-cinova-muted transition-colors hover:bg-cinova-elevated hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-3">
        {audioInputDevices?.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-cinova-secondary-text">
              Microphone
            </label>
            <select
              aria-label="Select microphone"
              value={selectedAudioInputId}
              onChange={(e) => onSelectAudioInput?.(e.target.value)}
              className="input-field w-full rounded-xl px-2.5 py-2 text-xs"
            >
              <option value="">Default Microphone</option>
              {audioInputDevices.map((dev, idx) => (
                <option key={dev.deviceId || idx} value={dev.deviceId}>
                  {dev.label || `Microphone ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}

        {audioOutputSupported && audioOutputDevices?.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-cinova-secondary-text">
              Speaker Output
            </label>
            <select
              aria-label="Select speaker output"
              value={selectedAudioOutputId}
              onChange={(e) => onSelectAudioOutput?.(e.target.value)}
              className="input-field w-full rounded-xl px-2.5 py-2 text-xs"
            >
              <option value="">Default Speaker</option>
              {audioOutputDevices.map((dev, idx) => (
                <option key={dev.deviceId || idx} value={dev.deviceId}>
                  {dev.label || `Speaker ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-medium text-cinova-secondary-text">Volume</span>
            <span className="font-mono text-cinova-gold">
              {isSpeakerOff ? 'Muted' : `${Math.round((Number(remoteVolume) ?? 1) * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            aria-label="Call volume"
            min={0}
            max={1}
            step={0.05}
            value={isSpeakerOff ? 0 : remoteVolume}
            onChange={(e) => {
              const v = Number(e.target.value);
              onVolumeChange?.(v);
              if (v > 0 && isSpeakerOff) onToggleSpeaker?.();
            }}
            className="cinema-slider w-full cursor-pointer"
          />
        </div>

        {showEchoWarning && (
          <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-cinova-warning">
            Echo cancellation is unavailable on this device. Headphones are recommended.
          </p>
        )}
      </div>
    </div>
  );
}

function FilterPickerPanel({
  activeFilter,
  filterIntensity,
  filterAdjustments,
  localStream,
  onSelectFilter,
  onIntensityChange,
  onUpdateAdjustments,
  onClose,
}) {
  const [category, setCategory] = useState('all');
  const [showSliders, setShowSliders] = useState(false);

  const filtered =
    category === 'all'
      ? VIDEO_FILTERS
      : VIDEO_FILTERS.filter((f) => f.category === category || f.id === 'none');

  const enabled = filterAdjustments?.enabled !== false;

  return (
    <div className="animate-scale-pop max-h-[38dvh] shrink-0 overflow-y-auto border-t border-cinova-border bg-cinova-secondary/98 px-3 py-2.5 sm:px-5 sm:py-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-cinova-gold" />
          <span className="text-xs font-bold text-white">Filters &amp; Effects</span>
          <button
            type="button"
            onClick={() => onUpdateAdjustments?.({ enabled: !enabled })}
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
              enabled
                ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                : 'border-cinova-border bg-cinova-elevated text-cinova-muted'
            }`}
          >
            {enabled ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {(activeFilter !== 'none' ||
            (filterAdjustments?.brightness ?? 100) !== 100 ||
            (filterAdjustments?.contrast ?? 100) !== 100 ||
            (filterAdjustments?.saturation ?? 100) !== 100) && (
            <button
              type="button"
              onClick={() => {
                onSelectFilter('none');
                onUpdateAdjustments?.({
                  brightness: 100,
                  contrast: 100,
                  saturation: 100,
                  intensity: 0.8,
                  enabled: true,
                });
              }}
              className="rounded-lg border border-cinova-border bg-cinova-elevated px-2 py-1 text-[10px] font-semibold text-cinova-secondary-text hover:border-cinova-gold hover:text-white"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSliders((p) => !p)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
              showSliders
                ? 'border-cinova-gold bg-cinova-gold-muted text-cinova-gold'
                : 'border-cinova-border bg-cinova-elevated text-cinova-secondary-text hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Tune
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="rounded-lg p-1 text-cinova-secondary-text hover:bg-cinova-elevated hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
        {FILTER_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors ${
              category === cat.id
                ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                : 'border-cinova-border bg-cinova-card text-cinova-muted hover:border-cinova-gold hover:text-white'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {filtered.map((f) => {
          const selected = activeFilter === f.id && enabled;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                onUpdateAdjustments?.({ enabled: true });
                onSelectFilter(f.id);
              }}
              title={f.description}
              className={`group relative flex w-[72px] shrink-0 flex-col items-center overflow-hidden rounded-xl border p-1.5 text-center transition-all ${
                selected
                  ? 'border-cinova-gold bg-cinova-gold-muted'
                  : 'border-cinova-border bg-cinova-card hover:border-cinova-gold'
              }`}
            >
              <div
                className="relative flex h-10 w-full items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-[#1E1B14] via-[#262626] to-[#1e293b]"
                style={{ filter: f.cssPreview || 'none' }}
              >
                {localStream && f.category !== 'ar' && f.id !== 'bg_replace' ? (
                  <StreamVideo
                    stream={localStream}
                    muted
                    mirrored
                    className="h-full w-full object-cover opacity-90"
                  />
                ) : (
                  <span className="text-lg leading-none">{f.emoji}</span>
                )}
                {selected && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-cinova-gold shadow" />
                )}
              </div>
              <span className="mt-1 w-full truncate text-[10px] font-semibold text-white">
                {f.label}
              </span>
            </button>
          );
        })}
      </div>

      {activeFilter === 'bg_replace' && enabled && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-cinova-border-subtle pt-2">
          <span className="text-[10px] font-semibold text-cinova-muted">Backdrop:</span>
          {BACKGROUND_PRESETS.map((p) => {
            const active = (filterAdjustments?.bgPreset || 'cyber') === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateAdjustments?.({ bgPreset: p.id })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                  active
                    ? 'border-cinova-gold bg-cinova-gold-muted text-white'
                    : 'border-cinova-border bg-cinova-card text-cinova-secondary-text'
                }`}
              >
                <span
                  className="h-3 w-3 rounded-full border border-white/25"
                  style={{ background: `linear-gradient(135deg, ${p.colors[1]}, ${p.colors[2]})` }}
                />
                {p.label}
              </button>
            );
          })}
        </div>
      )}

      {showSliders && (
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-cinova-border-subtle pt-2 sm:grid-cols-4">
          {[
            { label: 'Intensity', min: 0.15, max: 1, step: 0.05, val: filterIntensity ?? 0.8, fmt: (v) => `${Math.round(v * 100)}%`, onChange: (v) => onIntensityChange(v) },
            { label: 'Brightness', min: 60, max: 145, step: 1, val: filterAdjustments?.brightness ?? 100, fmt: (v) => `${v}%`, onChange: (v) => onUpdateAdjustments?.({ brightness: v }) },
            { label: 'Contrast', min: 60, max: 150, step: 1, val: filterAdjustments?.contrast ?? 100, fmt: (v) => `${v}%`, onChange: (v) => onUpdateAdjustments?.({ contrast: v }) },
            { label: 'Saturation', min: 0, max: 180, step: 1, val: filterAdjustments?.saturation ?? 100, fmt: (v) => `${v}%`, onChange: (v) => onUpdateAdjustments?.({ saturation: v }) },
          ].map((s) => (
            <div key={s.label}>
              <div className="mb-1 flex justify-between text-[10px] text-cinova-secondary-text">
                <span>{s.label}</span>
                <span className="font-mono text-cinova-gold">{s.fmt(s.val)}</span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={s.val}
                onChange={(e) => s.onChange(Number(e.target.value))}
                className="cinema-slider w-full cursor-pointer"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CallOverlay() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const {
    callState,
    callType,
    activeCallRoomId,
    activeCallRoomTitle,
    incomingCall,
    participants,
    remoteStreams,
    localStream,
    isMuted,
    isVideoOff,
    isSpeakerOff,
    remoteVolume,
    setRemoteVolume,
    audioOutputDevices,
    selectedAudioOutputId,
    setSelectedAudioOutputId,
    audioOutputSupported,
    audioInputDevices,
    selectedAudioInputId,
    switchAudioInput,
    audioProcessingInfo,
    audioBlocked,
    setAudioBlocked,
    unlockAudio,
    isScreenSharing,
    activeFilter,
    filterIntensity,
    filterAdjustments,
    filterPanelOpen,
    setFilterPanelOpen,
    setVideoFilter,
    setFilterIntensity,
    updateFilterAdjustments,
    facingMode,
    canSwitchCamera,
    callDuration,
    callError,
    statusNote,
    socketConnected,
    theaterMinimized,
    setTheaterMinimized,
    widgetCollapsed,
    setWidgetCollapsed,
    isRoomFullscreen,
    acceptIncomingCall: onAcceptIncoming,
    rejectIncomingCall: onRejectIncoming,
    endCall: onEndCall,
    toggleMute: onToggleMute,
    toggleSpeaker: onToggleSpeaker,
    toggleVideo: onToggleVideo,
    toggleScreenShare: onToggleScreenShare,
    switchCamera: onSwitchCamera,
    dismissCallBanner: onDismissBanner,
    retryLastCall,
  } = useCall();

  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  const [floatingCorner, setFloatingCorner] = useState(() => loadSavedFloatingState().corner);
  const [floatingPos, setFloatingPos] = useState(() => loadSavedFloatingState().customPos);
  const [isDraggingFloating, setIsDraggingFloating] = useState(false);
  const [viewport, setViewport] = useState(() => getViewportMetrics());

  const videoContainerRef = useRef(null);
  const floatingRef = useRef(null);
  const dragStateRef = useRef(null);
  const dragMovedRef = useRef(false);
  const savedWindowSnapshotRef = useRef(null); // preserves floating corner/pos across maximize

  const isCallActive = ACTIVE_CALL_STATES.includes(callState);
  const isOnCallRoom =
    Boolean(activeCallRoomId) && location.pathname === `/room/${activeCallRoomId}`;

  const isRoomOverlayHidden = isOnCallRoom && isRoomFullscreen;
  const showVideoCall = isCallActive && callType === 'video' && !isRoomOverlayHidden;
  const isVideoMinimized = theaterMinimized || !isOnCallRoom;
  const showVoiceWidget = isCallActive && callType !== 'video' && !isRoomOverlayHidden;

  // Reset call overlay UI state when call returns to idle
  useEffect(() => {
    if (callState === 'idle') {
      setAudioSettingsOpen(false);
      savedWindowSnapshotRef.current = null;
    }
  }, [callState]);

  useEffect(() => {
    setAudioSettingsOpen(false);
  }, [theaterMinimized, widgetCollapsed, isOnCallRoom]);

  // Ensure video calls never get stuck in collapsed text-only bar mode
  useEffect(() => {
    if (callType === 'video' && widgetCollapsed) {
      setWidgetCollapsed(false);
    }
  }, [callType, widgetCollapsed, setWidgetCollapsed]);

  // Prevent background page scrolling while video call is in full-screen mode
  useEffect(() => {
    if (!showVideoCall || isVideoMinimized) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [showVideoCall, isVideoMinimized]);

  // Persist floating window corner & custom position cleanly across pages
  useEffect(() => {
    saveFloatingState(floatingCorner, floatingPos);
  }, [floatingCorner, floatingPos]);

  // Track viewport metrics & re-clamp dragged floating window on resize, keyboard, or orientation change
  useEffect(() => {
    const handleViewportUpdate = () => {
      const next = getViewportMetrics();
      setViewport(next);
      setFloatingPos((prev) => {
        if (!prev) return prev;
        if (callType === 'video') {
          const dims = getFloatingDimensions(next.width, next.height);
          return clampFloatingPos(prev, dims.width, dims.height);
        }
        if (!floatingRef.current) return prev;
        const rect = floatingRef.current.getBoundingClientRect();
        return clampFloatingPos(prev, rect.width || 300, rect.height || 180);
      });
    };
    window.addEventListener('resize', handleViewportUpdate);
    window.addEventListener('orientationchange', handleViewportUpdate);
    window.visualViewport?.addEventListener?.('resize', handleViewportUpdate);
    return () => {
      window.removeEventListener('resize', handleViewportUpdate);
      window.removeEventListener('orientationchange', handleViewportUpdate);
      window.visualViewport?.removeEventListener?.('resize', handleViewportUpdate);
    };
  }, [callType]);

  // Re-clamp whenever voice floating widget toggles between expanded & mini bar or route changes
  useEffect(() => {
    if (!showVoiceWidget || !floatingPos) return;
    const id = requestAnimationFrame(() => {
      if (!floatingRef.current) return;
      const rect = floatingRef.current.getBoundingClientRect();
      setFloatingPos((prev) => (prev ? clampFloatingPos(prev, rect.width, rect.height) : prev));
    });
    return () => cancelAnimationFrame(id);
  }, [showVoiceWidget, widgetCollapsed, location.pathname, floatingPos]);

  // Pointer drag handlers supporting both Desktop mouse AND Mobile touch cleanly
  const handleDragPointerDown = useCallback((e) => {
    if (e.target.closest('button, select, input, a')) return;
    const node = floatingRef.current || videoContainerRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    dragMovedRef.current = false;
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
    };
    setIsDraggingFloating(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  }, []);

  const handleDragPointerMove = useCallback((e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!dragMovedRef.current && Math.hypot(dx, dy) < 6) return;
    dragMovedRef.current = true;
    const clamped = clampFloatingPos(
      { left: drag.originLeft + dx, top: drag.originTop + dy },
      drag.width,
      drag.height
    );
    setFloatingPos(clamped);
  }, []);

  const handleDragPointerUp = useCallback((e) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    setIsDraggingFloating(false);
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }

    const node = floatingRef.current || videoContainerRef.current;
    // Snap corner label to nearest screen quadrant if user dragged significantly
    if (dragMovedRef.current && node) {
      const rect = node.getBoundingClientRect();
      const { width, height } = getViewportMetrics();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const horiz = cx < width / 2 ? 'left' : 'right';
      const vert = cy < height / 2 ? 'top' : 'bottom';
      setFloatingCorner(`${vert}-${horiz}`);
      // Clear accidental click lock shortly after pointer release
      setTimeout(() => {
        dragMovedRef.current = false;
      }, 60);
    } else {
      dragMovedRef.current = false;
    }
  }, []);

  const handleCycleCorner = useCallback((e) => {
    e?.stopPropagation?.();
    setFloatingPos(null); // snap cleanly to corner
    setFloatingCorner((prev) => {
      const idx = CORNER_ORDER.indexOf(prev);
      return CORNER_ORDER[(idx + 1) % CORNER_ORDER.length];
    });
  }, []);

  if (!user) return null;

  const exitBrowserFullscreenIfNeeded = async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore fullscreen exit error
      }
    }
  };

  // Single toggle handler switching video call cleanly between Full Screen and Minimized floating window
  const handleToggleVideoCallSize = async () => {
    if (dragMovedRef.current) return;

    if (!isVideoMinimized) {
      // Minimize: exit native fullscreen if active, close popovers, shrink into floating video window
      await exitBrowserFullscreenIfNeeded();
      setFilterPanelOpen(false);
      setAudioSettingsOpen(false);
      if (savedWindowSnapshotRef.current) {
        setFloatingCorner(savedWindowSnapshotRef.current.corner);
        setFloatingPos(savedWindowSnapshotRef.current.customPos);
      }
      setWidgetCollapsed(false);
      setTheaterMinimized(true);
    } else {
      // Maximize: save current floating position and smoothly restore full-screen view
      savedWindowSnapshotRef.current = {
        corner: floatingCorner,
        customPos: floatingPos,
      };
      setAudioSettingsOpen(false);
      setWidgetCollapsed(false);
      setTheaterMinimized(false);
      if (activeCallRoomId && location.pathname !== `/room/${activeCallRoomId}`) {
        navigate(`/room/${activeCallRoomId}`);
      }
    }
  };

  const remoteParticipants = participants.filter((p) => Number(p.id) !== Number(user?.id));
  const remoteEntries = Object.entries(remoteStreams);
  const effectiveStatus = !socketConnected && isCallActive ? 'reconnecting' : callState;

  const statusLabel =
    effectiveStatus === 'calling'
      ? 'Calling...'
      : effectiveStatus === 'ringing'
      ? 'Ringing...'
      : effectiveStatus === 'connecting'
      ? 'Connecting...'
      : effectiveStatus === 'reconnecting'
      ? 'Reconnecting...'
      : effectiveStatus === 'connected'
      ? formatDuration(callDuration)
      : effectiveStatus === 'disconnected'
      ? 'Disconnected'
      : '';

  const primaryRemotePeer =
    remoteParticipants.find((peer) => {
      const st = remoteStreams[peer.id];
      return st && st.getVideoTracks().some((t) => t.readyState === 'live') && (!peer.videoOff || Boolean(peer.screenSharing));
    }) ||
    remoteParticipants[0] ||
    null;

  const primaryRemoteStream = primaryRemotePeer ? remoteStreams[primaryRemotePeer.id] : null;
  const primaryRemoteHasVideo =
    Boolean(primaryRemoteStream) &&
    primaryRemoteStream.getVideoTracks().some((t) => t.readyState === 'live') &&
    (!primaryRemotePeer?.videoOff || Boolean(primaryRemotePeer?.screenSharing));

  const localHasVideo = Boolean(localStream && (!isVideoOff || isScreenSharing));

  // Concrete pixel dimensions & coordinates for smooth CSS morph between Full Screen and Minimized floating video
  const floatingDims = getFloatingDimensions(viewport.width, viewport.height);
  const minPos = floatingPos
    ? clampFloatingPos(floatingPos, floatingDims.width, floatingDims.height)
    : getFloatingCornerPos(floatingCorner, floatingDims.width, floatingDims.height, viewport);

  const videoContainerStyle = isVideoMinimized
    ? {
        top: `${minPos.top}px`,
        left: `${minPos.left}px`,
        width: `${floatingDims.width}px`,
        height: `${floatingDims.height}px`,
        borderRadius: '16px',
        boxShadow: '0 22px 54px -12px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(0, 140, 255, 0.6)',
      }
    : {
        top: '0px',
        left: '0px',
        width: `${viewport.width}px`,
        height: `${viewport.height}px`,
        borderRadius: '0px',
        boxShadow: '0 0 0 0 rgba(0, 0, 0, 0)',
      };

  // Concrete pixel coordinates for smooth local camera PiP transition inside the video stage
  const isLocalExpandedInMini = isVideoMinimized && !primaryRemoteHasVideo && localHasVideo;
  const fullPipWidth = viewport.width < 640 ? 100 : viewport.width < 768 ? 160 : 192;
  const fullPipHeight = Math.round((fullPipWidth * 9) / 16);
  const fullPipInset = viewport.width < 640 ? 12 : 18;
  const miniPipWidth = 72;
  const miniPipHeight = Math.round((miniPipWidth * 9) / 16);

  const localPipStyle = isLocalExpandedInMini
    ? {
        top: '0px',
        right: '0px',
        width: `${floatingDims.videoW}px`,
        height: `${floatingDims.videoH}px`,
        borderRadius: '10px',
        borderWidth: '0px',
      }
    : isVideoMinimized
    ? {
        top: '6px',
        right: '6px',
        width: `${miniPipWidth}px`,
        height: `${miniPipHeight}px`,
        borderRadius: '8px',
        borderWidth: '1px',
      }
    : {
        top: `${fullPipInset}px`,
        right: `${fullPipInset}px`,
        width: `${fullPipWidth}px`,
        height: `${fullPipHeight}px`,
        borderRadius: '12px',
        borderWidth: '1px',
      };

  const isFloatingInTopHalf = minPos.top + floatingDims.height / 2 < viewport.height / 2;

  const floatingStyle = floatingPos
    ? { left: `${floatingPos.left}px`, top: `${floatingPos.top}px`, right: 'auto', bottom: 'auto' }
    : undefined;

  const cornerClass = floatingPos ? '' : getCornerPositionClass(floatingCorner);
  const participantCount = Math.max(1, participants.length || 1);

  return (
    <>
      {/* Persistent root remote audio elements — never unmounted during UI changes */}
      {remoteEntries.map(([uid, stream]) => (
        <RemoteAudioPlayer
          key={`audio-${uid}`}
          stream={stream}
          speakerOff={isSpeakerOff}
          volume={remoteVolume}
          outputDeviceId={selectedAudioOutputId}
          onAutoplayBlocked={() => setAudioBlocked(true)}
        />
      ))}

      {/* Incoming Call Modal */}
      {incomingCall && (
        <div className="modal-backdrop fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="theater-scope animate-scale-pop relative w-full max-w-sm overflow-hidden rounded-2xl border border-[#34312A] bg-[#181818] p-6 text-center shadow-2xl sm:p-7">
            <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#34312A] bg-[#202020] px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-[#F5F3EE]">
              {incomingCall.callType === 'video' ? (
                <Video className="h-3.5 w-3.5 text-cinova-gold" />
              ) : (
                <PhoneIncoming className="h-3.5 w-3.5 animate-pulse text-cinova-success" />
              )}
              Incoming {incomingCall.callType === 'video' ? 'Video' : 'Voice'} Call
            </div>

            <div className="relative mx-auto my-4 flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-cinova-gold/25" />
              <AvatarBadge
                src={incomingCall.caller?.avatar}
                name={incomingCall.caller?.name}
                sizeClass="relative h-22 w-22 text-2xl"
              />
            </div>

            <h2 className="font-display text-xl font-bold text-[#F5F3EE]">
              {incomingCall.caller?.name || 'Room Member'}
            </h2>
            <p className="mt-1 text-xs text-cinova-secondary-text">
              In <span className="font-medium text-[#F5F3EE]">{incomingCall.roomTitle || 'Watch Room'}</span>
            </p>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onRejectIncoming}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-cinova-danger-border bg-cinova-danger-bg px-4 py-3 text-xs font-bold text-cinova-danger transition-colors hover:bg-cinova-danger-bg"
              >
                <PhoneOff className="h-4 w-4" />
                Decline
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  onAcceptIncoming();
                }}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border border-cinova-success-border bg-emerald-600 px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
              >
                {incomingCall.callType === 'video' ? (
                  <Video className="h-4 w-4" />
                ) : (
                  <Phone className="h-4 w-4" />
                )}
                Accept
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Video Call Window — NEVER unmounts video streams across Minimize / Maximize */}
      {showVideoCall && (
        <>
          {/* Smoothly fading backdrop behind full-screen video call */}
          <div
            aria-hidden="true"
            className={`call-backdrop-transition fixed inset-0 z-[64] bg-black/92 backdrop-blur-sm ${
              isVideoMinimized ? 'pointer-events-none opacity-0' : 'opacity-100'
            }`}
          />

          <div
            ref={videoContainerRef}
            style={videoContainerStyle}
            className={`fixed z-[65] ${
              isDraggingFloating ? 'select-none transition-none' : 'call-window-transition'
            } ${isVideoMinimized ? 'overflow-visible' : 'overflow-hidden'}`}
          >
            {/* Inner Rounded Surface */}
            <div
              className={`theater-scope relative flex h-full w-full flex-col overflow-hidden bg-[#101010] ${
                isVideoMinimized
                  ? 'rounded-2xl border border-cinova-gold/75 bg-cinova-card/96 backdrop-blur-sm'
                  : 'rounded-none border-0'
              }`}
            >
              {/* Single Unified Header Bar (Drag handle when minimized) */}
              <div
                onPointerDown={isVideoMinimized ? handleDragPointerDown : undefined}
                onPointerMove={isVideoMinimized ? handleDragPointerMove : undefined}
                onPointerUp={isVideoMinimized ? handleDragPointerUp : undefined}
                onPointerCancel={isVideoMinimized ? handleDragPointerUp : undefined}
                title={isVideoMinimized ? 'Drag to move call window' : undefined}
                style={isVideoMinimized ? { height: `${floatingDims.headerH}px` } : undefined}
                className={`flex shrink-0 items-center justify-between gap-2 border-b border-cinova-border-subtle bg-cinova-bg transition-colors ${
                  isVideoMinimized
                    ? 'cursor-grab touch-none select-none px-2 py-1 active:cursor-grabbing'
                    : 'px-3 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-5 sm:py-3'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
                  {isVideoMinimized ? (
                    <>
                      <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-cinova-muted" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              effectiveStatus === 'connected'
                                ? 'bg-emerald-400'
                                : effectiveStatus === 'reconnecting'
                                ? 'animate-ping bg-amber-400'
                                : 'animate-pulse bg-cinova-gold'
                            }`}
                          />
                          <p className="truncate text-[11px] font-bold text-white">
                            {remoteParticipants.length > 0
                              ? remoteParticipants.map((p) => p.name).join(', ')
                              : activeCallRoomTitle || 'Video Call'}
                          </p>
                        </div>
                        <p className="flex items-center gap-1 truncate font-mono text-[9.5px] leading-tight text-cinova-gold">
                          {effectiveStatus === 'reconnecting' && (
                            <RefreshCw className="h-2.5 w-2.5 shrink-0 animate-spin text-cinova-warning" />
                          )}
                          <span>{statusLabel}</span>
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cinova-border bg-cinova-card text-cinova-gold">
                        <Video className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-display truncate text-xs font-bold text-white sm:text-sm">
                          {activeCallRoomTitle || 'Video Call'}
                        </p>
                        <p className="flex items-center gap-1.5 truncate text-[11px] text-cinova-muted">
                          <span
                            className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                              effectiveStatus === 'connected'
                                ? 'bg-emerald-400'
                                : effectiveStatus === 'reconnecting'
                                ? 'animate-ping bg-amber-400'
                                : 'animate-pulse bg-cinova-gold'
                            }`}
                          />
                          <span className="font-mono text-cinova-secondary-text">{statusLabel}</span>
                          <span className="hidden sm:inline">· {participantCount} in call</span>
                          {isScreenSharing && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cinova-success">
                              Sharing
                            </span>
                          )}
                        </p>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {isVideoMinimized && (
                    <button
                      type="button"
                      onClick={handleCycleCorner}
                      title={`Move call window (${CORNER_LABELS[floatingCorner]})`}
                      aria-label="Move floating call window to another corner"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-white"
                    >
                      <CornerUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {/* ONE Single Minimize / Maximize Toggle Button with YouTube-style Corner Square Icon */}
                  <button
                    type="button"
                    onClick={handleToggleVideoCallSize}
                    title={isVideoMinimized ? 'Maximize video call' : 'Minimize video call'}
                    aria-label={isVideoMinimized ? 'Maximize video call' : 'Minimize video call'}
                    aria-pressed={isVideoMinimized}
                    className={`group inline-flex items-center justify-center gap-1.5 font-semibold text-white transition-all duration-200 active:scale-95 ${
                      isVideoMinimized
                        ? 'h-7 rounded-lg border border-cinova-gold/70 bg-cinova-gold-muted px-2 text-[11px] hover:border-cinova-gold hover:bg-cinova-gold'
                        : 'min-h-[38px] rounded-xl border border-cinova-border bg-cinova-card px-3 py-1.5 text-xs hover:border-cinova-gold hover:bg-cinova-elevated'
                    }`}
                  >
                    {isVideoMinimized ? (
                      <>
                        <YouTubeMaximizeIcon className="h-3.5 w-3.5 shrink-0 text-cinova-gold transition-colors group-hover:text-white" />
                        <span>Maximize</span>
                      </>
                    ) : (
                      <>
                        <YouTubeMinimizeIcon className="h-4 w-4 shrink-0 text-cinova-gold transition-colors group-hover:text-white" />
                        <span>Minimize</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {!isVideoMinimized && audioBlocked && (
                <button
                  type="button"
                  onClick={unlockAudio}
                  className="flex shrink-0 items-center justify-center gap-2 border-b border-amber-500/35 bg-cinova-warning-bg px-4 py-2 text-xs font-semibold text-cinova-warning hover:bg-cinova-warning-bg"
                >
                  <Volume2 className="h-4 w-4" />
                  Audio paused by browser — Tap to enable call audio
                </button>
              )}

              {!isVideoMinimized && callError && (
                <div className="flex shrink-0 items-center gap-2 border-b border-red-500/35 bg-cinova-danger-bg px-4 py-2 text-xs text-cinova-danger">
                  <AlertCircle className="h-4 w-4 shrink-0 text-cinova-danger" />
                  <span className="min-w-0 break-words">{callError}</span>
                </div>
              )}

              {/* Video Stage — Same persistent DOM tree in both Full Screen & Minimized */}
              <div
                style={isVideoMinimized ? { padding: `${floatingDims.pad}px` } : undefined}
                className={`relative min-h-0 flex-1 overflow-hidden ${
                  isVideoMinimized ? 'bg-cinova-bg' : 'p-2 sm:p-3.5'
                }`}
              >
                <div
                  onClick={isVideoMinimized ? handleToggleVideoCallSize : undefined}
                  role={isVideoMinimized ? 'presentation' : undefined}
                  title={isVideoMinimized ? 'Click to maximize video call' : undefined}
                  className={`group relative h-full w-full overflow-hidden ${
                    isVideoMinimized
                      ? 'cursor-pointer rounded-[10px] border border-cinova-border bg-cinova-secondary'
                      : ''
                  }`}
                >
                  {remoteParticipants.length === 0 ? (
                    <div
                      className={`flex h-full flex-col items-center justify-center px-4 text-center transition-opacity duration-200 ${
                        isLocalExpandedInMini ? 'pointer-events-none opacity-0' : 'opacity-100'
                      }`}
                    >
                      <div
                        className={`relative flex items-center justify-center ${
                          isVideoMinimized ? 'h-12 w-12' : 'h-20 w-20 sm:h-24 sm:w-24'
                        }`}
                      >
                        <span className="absolute inset-0 animate-ping rounded-full bg-cinova-gold/25" />
                        <AvatarBadge
                          src={user?.avatar}
                          name={user?.name}
                          sizeClass={
                            isVideoMinimized
                              ? 'relative h-11 w-11 text-sm'
                              : 'relative h-16 w-16 text-lg sm:h-20 sm:w-20 sm:text-xl'
                          }
                        />
                      </div>
                      <p
                        className={`font-display font-bold text-white ${
                          isVideoMinimized ? 'mt-2 text-[11px]' : 'mt-3 text-sm sm:text-base'
                        }`}
                      >
                        {isVideoMinimized
                          ? isVideoOff
                            ? 'Camera off'
                            : 'Waiting for others...'
                          : statusNote || 'Waiting for participants to join...'}
                      </p>
                      {!isVideoMinimized && (
                        <p className="mt-1 max-w-xs text-xs text-cinova-muted">
                          Minimize anytime to keep watching while staying on the call.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div
                      className={`grid h-full min-h-0 ${
                        isVideoMinimized
                          ? 'grid-cols-1 gap-0'
                          : remoteParticipants.length === 1
                          ? 'grid-cols-1 gap-2 sm:gap-3'
                          : 'grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3'
                      }`}
                    >
                      {remoteParticipants.map((peer) => {
                        const peerStream = remoteStreams[peer.id];
                        const hasLiveVideo =
                          peerStream &&
                          peerStream.getVideoTracks().some((t) => t.readyState === 'live') &&
                          (!peer.videoOff || Boolean(peer.screenSharing));
                        const isPrimary = primaryRemotePeer?.id === peer.id;

                        return (
                          <div
                            key={peer.id}
                            className={`relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden bg-cinova-secondary ${
                              isVideoMinimized
                                ? isPrimary
                                  ? `rounded-[10px] border-0 ${
                                      isLocalExpandedInMini ? 'pointer-events-none opacity-0' : ''
                                    }`
                                  : 'hidden'
                                : 'rounded-xl border border-cinova-border-subtle sm:rounded-2xl'
                            }`}
                          >
                            {hasLiveVideo ? (
                              <StreamVideo
                                stream={peerStream}
                                muted
                                className="h-full w-full bg-black object-contain"
                              />
                            ) : (
                              <div className="flex flex-col items-center justify-center p-3 text-center">
                                <AvatarBadge
                                  src={peer.avatar}
                                  name={peer.name}
                                  sizeClass={
                                    isVideoMinimized
                                      ? 'h-11 w-11 text-sm'
                                      : 'h-16 w-16 text-lg sm:h-20 sm:w-20 sm:text-xl'
                                  }
                                />
                                <p
                                  className={`font-bold text-white ${
                                    isVideoMinimized ? 'mt-1.5 text-xs' : 'mt-2.5 text-sm'
                                  }`}
                                >
                                  {peer.name}
                                </p>
                                <p
                                  className={`mt-0.5 text-cinova-muted ${
                                    isVideoMinimized ? 'text-[10px]' : 'text-xs'
                                  }`}
                                >
                                  {peer.videoOff ? 'Camera off' : 'Connecting video...'}
                                </p>
                              </div>
                            )}

                            <div
                              className={`absolute flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-lg border border-white/10 bg-cinova-bg/85 font-medium text-white backdrop-blur-xs ${
                                isVideoMinimized
                                  ? 'bottom-1.5 left-1.5 px-1.5 py-0.5 text-[10px]'
                                  : 'bottom-2.5 left-2.5 px-2.5 py-1 text-[11px] sm:bottom-3 sm:left-3 sm:text-xs'
                              }`}
                            >
                              <span className="truncate">{peer.name}</span>
                              {peer.screenSharing && (
                                <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-cinova-success">
                                  Screen
                                </span>
                              )}
                              {peer.muted && <MicOff className="h-3 w-3 shrink-0 text-cinova-danger" />}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Single Persistent Local Self-Preview PiP — smoothly morphs size & corner */}
                  {!(isVideoMinimized && primaryRemoteHasVideo && !localHasVideo) && (
                    <div
                      style={localPipStyle}
                      className={`call-pip-transition absolute z-20 overflow-hidden border-cinova-gold/80 bg-cinova-secondary shadow-xl ${
                        isVideoMinimized && !primaryRemoteHasVideo && !localHasVideo
                          ? 'pointer-events-none opacity-0'
                          : 'opacity-100'
                      }`}
                    >
                      {localHasVideo ? (
                        <StreamVideo
                          stream={localStream}
                          muted
                          mirrored={!isScreenSharing && facingMode === 'user'}
                          className={`h-full w-full ${isScreenSharing ? 'object-contain' : 'object-cover'}`}
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-cinova-card p-1 text-center">
                          <AvatarBadge
                            src={user?.avatar}
                            name={user?.name}
                            sizeClass="h-7 w-7 text-[9px] sm:h-9 sm:w-9 sm:text-[11px]"
                          />
                          <span className="mt-0.5 hidden text-[9px] font-medium text-cinova-muted sm:inline">
                            Cam off
                          </span>
                        </div>
                      )}
                      <div className="absolute bottom-1 left-1 flex items-center gap-1 rounded bg-cinova-secondary/85 px-1.5 py-0.5 text-[9px] font-medium text-white sm:text-[10px]">
                        <span>{isScreenSharing ? 'Screen' : 'You'}</span>
                        {isMuted && <MicOff className="h-2.5 w-2.5 text-cinova-danger" />}
                      </div>
                    </div>
                  )}

                  {/* Compact Audio-Blocked / Error overlays when minimized so video never shrinks */}
                  {isVideoMinimized && audioBlocked && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        unlockAudio();
                      }}
                      className="absolute inset-x-1.5 top-1.5 z-30 flex items-center justify-center gap-1 rounded-lg border border-cinova-warning-border bg-cinova-warning-bg/95 px-2 py-1 text-[10px] font-semibold text-cinova-warning shadow-lg"
                    >
                      <Volume2 className="h-3 w-3 shrink-0" />
                      <span className="truncate">Tap to enable audio</span>
                    </button>
                  )}

                  {/* Subtle hover affordance on minimized video preview */}
                  {isVideoMinimized && (
                    <div className="pointer-events-none absolute inset-0 z-[25] flex items-center justify-center bg-black/0 transition-colors duration-200 group-hover:bg-black/25">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-cinova-bg/80 text-cinova-gold opacity-0 shadow-lg backdrop-blur-xs transition-opacity duration-200 group-hover:opacity-100">
                        <YouTubeMaximizeIcon className="h-4 w-4" />
                      </span>
                    </div>
                  )}

                  {/* Full-screen Audio Settings Popover */}
                  {!isVideoMinimized && audioSettingsOpen && (
                    <AudioSettingsPopover
                      isSpeakerOff={isSpeakerOff}
                      onToggleSpeaker={onToggleSpeaker}
                      remoteVolume={remoteVolume}
                      onVolumeChange={setRemoteVolume}
                      audioInputDevices={audioInputDevices}
                      selectedAudioInputId={selectedAudioInputId}
                      onSelectAudioInput={switchAudioInput}
                      audioOutputDevices={audioOutputDevices}
                      selectedAudioOutputId={selectedAudioOutputId}
                      onSelectAudioOutput={setSelectedAudioOutputId}
                      audioOutputSupported={audioOutputSupported}
                      audioProcessingInfo={audioProcessingInfo}
                      onClose={() => setAudioSettingsOpen(false)}
                    />
                  )}
                </div>
              </div>

              {!isVideoMinimized && filterPanelOpen && !isScreenSharing && (
                <FilterPickerPanel
                  activeFilter={activeFilter}
                  filterIntensity={filterIntensity}
                  filterAdjustments={filterAdjustments}
                  localStream={localStream}
                  onSelectFilter={(fid) => setVideoFilter(fid, filterIntensity)}
                  onIntensityChange={setFilterIntensity}
                  onUpdateAdjustments={updateFilterAdjustments}
                  onClose={() => setFilterPanelOpen(false)}
                />
              )}

              {/* Call Controls Dock — full controls in Full Screen, compact single row in Minimized */}
              <div
                style={isVideoMinimized ? { height: `${floatingDims.controlsH}px` } : undefined}
                className={`flex shrink-0 items-center justify-center border-t border-cinova-border-subtle bg-cinova-bg ${
                  isVideoMinimized
                    ? 'flex-nowrap gap-1 px-2 py-1'
                    : 'flex-wrap gap-1.5 px-2.5 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:gap-2.5 sm:px-4 sm:py-3'
                }`}
              >
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition-colors ${
                    isVideoMinimized
                      ? 'h-8 flex-1 px-2 text-[11px]'
                      : 'min-h-[42px] min-w-[42px] px-3 py-2 text-xs'
                  } ${
                    isMuted
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger hover:bg-cinova-danger-bg'
                      : 'border-cinova-border bg-cinova-card text-white hover:border-cinova-gold hover:bg-cinova-elevated'
                  }`}
                >
                  {isMuted ? <MicOff className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} /> : <Mic className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
                  {!isVideoMinimized && <span className="hidden sm:inline">{isMuted ? 'Unmute' : 'Mute'}</span>}
                </button>

                <button
                  type="button"
                  onClick={onToggleVideo}
                  title={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                  aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition-colors ${
                    isVideoMinimized
                      ? 'h-8 flex-1 px-2 text-[11px]'
                      : 'min-h-[42px] min-w-[42px] px-3 py-2 text-xs'
                  } ${
                    isVideoOff
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger hover:bg-cinova-danger-bg'
                      : 'border-cinova-border bg-cinova-card text-white hover:border-cinova-gold hover:bg-cinova-elevated'
                  }`}
                >
                  {isVideoOff ? <VideoOff className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} /> : <Video className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
                  {!isVideoMinimized && <span className="hidden sm:inline">{isVideoOff ? 'Cam On' : 'Cam Off'}</span>}
                </button>

                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  title={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                  aria-label={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border font-semibold transition-colors ${
                    isVideoMinimized
                      ? 'h-8 flex-1 px-2 text-[11px]'
                      : 'min-h-[42px] min-w-[42px] px-3 py-2 text-xs'
                  } ${
                    isSpeakerOff
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger hover:bg-cinova-danger-bg'
                      : 'border-cinova-border bg-cinova-card text-white hover:border-cinova-gold hover:bg-cinova-elevated'
                  }`}
                >
                  {isSpeakerOff ? <VolumeX className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} /> : <Volume2 className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} />}
                  {!isVideoMinimized && <span className="hidden sm:inline">{isSpeakerOff ? 'Spk Off' : 'Speaker'}</span>}
                </button>

                {!isVideoMinimized && (
                  <button
                    type="button"
                    onClick={onToggleScreenShare}
                    title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
                    aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
                    className={`hidden min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors sm:inline-flex ${
                      isScreenSharing
                        ? 'border-cinova-success-border bg-cinova-success-bg text-cinova-success'
                        : 'border-cinova-border bg-cinova-card text-white hover:border-cinova-gold hover:bg-cinova-elevated'
                    }`}
                  >
                    {isScreenSharing ? <MonitorOff className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />}
                    <span className="hidden md:inline">{isScreenSharing ? 'Stop Share' : 'Share'}</span>
                  </button>
                )}

                {!isVideoMinimized && (
                  <button
                    type="button"
                    onClick={() => {
                      setAudioSettingsOpen(false);
                      setFilterPanelOpen((v) => !v);
                    }}
                    disabled={isScreenSharing}
                    title="Video filters"
                    aria-label="Video filters"
                    className={`inline-flex min-h-[42px] min-w-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
                      filterPanelOpen || activeFilter !== 'none'
                        ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                        : 'border-cinova-border bg-cinova-card text-white hover:border-cinova-gold hover:bg-cinova-elevated'
                    }`}
                  >
                    <Sparkles className="h-4 w-4" />
                    <span className="hidden md:inline">Filters</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setFilterPanelOpen(false);
                    setAudioSettingsOpen((v) => !v);
                  }}
                  title="Audio settings"
                  aria-label="Audio settings"
                  className={`inline-flex items-center justify-center rounded-xl border font-semibold transition-colors ${
                    isVideoMinimized
                      ? 'h-8 w-8 shrink-0'
                      : 'min-h-[42px] min-w-[42px] px-3 py-2 text-xs'
                  } ${
                    audioSettingsOpen
                      ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                      : 'border-cinova-border bg-cinova-card text-cinova-secondary-text hover:border-cinova-gold hover:bg-cinova-elevated hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
                </button>

                {!isVideoMinimized && canSwitchCamera && !isScreenSharing && (
                  <button
                    type="button"
                    onClick={onSwitchCamera}
                    title="Switch camera"
                    aria-label="Switch camera"
                    className="inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-cinova-border bg-cinova-card px-3 py-2 text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:bg-cinova-elevated hover:text-white"
                  >
                    <SwitchCamera className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onEndCall}
                  title="End call"
                  aria-label="End call"
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-cinova-danger-border bg-red-600 font-bold text-white transition-colors hover:bg-red-500 ${
                    isVideoMinimized
                      ? 'h-8 w-8 shrink-0'
                      : 'min-h-[42px] px-3.5 py-2 text-xs sm:px-4'
                  }`}
                >
                  <PhoneOff className={isVideoMinimized ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
                  {!isVideoMinimized && <span className="hidden sm:inline">End</span>}
                </button>
              </div>
            </div>

            {/* Minimized Audio Settings Popover — floats cleanly outside video box so video never clips */}
            {isVideoMinimized && audioSettingsOpen && (
              <div
                className={`absolute right-0 z-50 w-[min(280px,calc(100vw-1rem))] ${
                  isFloatingInTopHalf ? 'top-full mt-2' : 'bottom-full mb-2'
                }`}
              >
                <AudioSettingsPopover
                  compact
                  isSpeakerOff={isSpeakerOff}
                  onToggleSpeaker={onToggleSpeaker}
                  remoteVolume={remoteVolume}
                  onVolumeChange={setRemoteVolume}
                  audioInputDevices={audioInputDevices}
                  selectedAudioInputId={selectedAudioInputId}
                  onSelectAudioInput={switchAudioInput}
                  audioOutputDevices={audioOutputDevices}
                  selectedAudioOutputId={selectedAudioOutputId}
                  onSelectAudioOutput={setSelectedAudioOutputId}
                  audioOutputSupported={audioOutputSupported}
                  audioProcessingInfo={audioProcessingInfo}
                  onClose={() => setAudioSettingsOpen(false)}
                />
              </div>
            )}
          </div>
        </>
      )}

      {/* Single Error / Ended Status Banner */}
      {(callState === 'error' || callState === 'disconnected') && (callError || statusNote) && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-[max(1rem,env(safe-area-inset-right))] z-[75] w-[calc(100vw-2rem)] max-w-sm animate-scale-pop">
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-2xl border p-4 shadow-2xl ${
              callState === 'error'
                ? 'border-cinova-danger-border bg-cinova-card text-cinova-danger'
                : 'border-cinova-border bg-cinova-card text-cinova-text'
            }`}
          >
            <div className="flex min-w-0 items-start gap-2.5">
              {callState === 'error' ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-cinova-danger" />
              ) : (
                <PhoneOff className="mt-0.5 h-4 w-4 shrink-0 text-cinova-gold-text" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-cinova-text">
                  {callState === 'error' ? 'Call Could Not Connect' : 'Call Ended'}
                </p>
                <p className="mt-0.5 break-words text-[11px] leading-relaxed text-cinova-secondary-text">
                  {callError || statusNote}
                </p>
                {callState === 'error' && (
                  <button
                    type="button"
                    onClick={() => {
                      onDismissBanner();
                      retryLastCall?.();
                    }}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg border border-cinova-danger-border bg-cinova-danger-bg px-2.5 py-1 text-[10px] font-bold text-cinova-danger hover:opacity-85"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Try Again
                  </button>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissBanner}
              aria-label="Dismiss call notice"
              className="rounded-lg p-1 text-cinova-secondary-text hover:bg-cinova-elevated hover:text-cinova-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Persistent Draggable Floating Voice Call Window (Desktop Mouse + Mobile Touch Drag + Corner Snap) */}
      {showVoiceWidget && (
        <div
          ref={floatingRef}
          style={floatingStyle}
          className={`fixed z-[65] max-w-[calc(100vw-1rem)] ${cornerClass} ${
            isDraggingFloating ? 'select-none transition-none' : 'transition-[left,top] duration-150 ease-out'
          }`}
        >
          {widgetCollapsed ? (
            <div
              onPointerDown={handleDragPointerDown}
              onPointerMove={handleDragPointerMove}
              onPointerUp={handleDragPointerUp}
              onPointerCancel={handleDragPointerUp}
              className="animate-scale-pop flex cursor-grab touch-none items-center gap-2 rounded-2xl border border-cinova-gold/80 bg-cinova-card/95 px-2.5 py-2 shadow-2xl backdrop-blur-sm active:cursor-grabbing"
            >
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  effectiveStatus === 'connected'
                    ? 'bg-emerald-400'
                    : effectiveStatus === 'reconnecting'
                    ? 'animate-ping bg-amber-400'
                    : 'animate-pulse bg-cinova-gold'
                }`}
              />
              <button
                type="button"
                onClick={() => setWidgetCollapsed(false)}
                className="min-w-0 max-w-[120px] text-left sm:max-w-[150px]"
                title="Expand floating call window"
              >
                <p className="truncate text-[11px] font-bold text-white">
                  {callType === 'video' ? 'Video' : 'Voice'} · {statusLabel}
                </p>
                <p className="truncate text-[10px] text-cinova-muted">
                  {activeCallRoomTitle || 'Active Call'}
                </p>
              </button>

              <div className="ml-0.5 flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleCycleCorner}
                  title={`Move window (${CORNER_LABELS[floatingCorner]})`}
                  aria-label="Move floating call window to another corner"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated text-cinova-secondary-text hover:border-cinova-gold hover:text-white"
                >
                  <CornerUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                    isMuted
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                      : 'border-cinova-border bg-cinova-elevated text-white'
                  }`}
                >
                  {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setWidgetCollapsed(false)}
                  title="Expand voice call"
                  aria-label="Expand voice call"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-cinova-gold/60 bg-cinova-gold-muted text-cinova-gold hover:bg-cinova-gold hover:text-cinova-on-gold"
                >
                  <YouTubeMaximizeIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onEndCall}
                  title="End call"
                  aria-label="End call"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-cinova-danger-border bg-red-600 text-white hover:bg-red-500"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="animate-scale-pop relative w-[268px] max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-cinova-gold/80 bg-cinova-card/96 p-2.5 shadow-2xl backdrop-blur-sm sm:w-[316px] sm:p-3">
              {/* Touch-Friendly Drag Handle Header (touch-none stops page scroll while dragging) */}
              <div
                onPointerDown={handleDragPointerDown}
                onPointerMove={handleDragPointerMove}
                onPointerUp={handleDragPointerUp}
                onPointerCancel={handleDragPointerUp}
                title="Drag to move call window"
                className="flex cursor-grab touch-none items-center justify-between gap-1.5 select-none active:cursor-grabbing"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <GripHorizontal className="h-4 w-4 shrink-0 text-cinova-muted" />
                  <div className="relative flex shrink-0 items-center -space-x-2">
                    {(remoteParticipants.length > 0 ? remoteParticipants : [user])
                      .slice(0, 2)
                      .map((p) => (
                        <AvatarBadge
                          key={p?.id || 'me'}
                          src={p?.avatar}
                          name={p?.name}
                          sizeClass="h-7 w-7 text-[10px] ring-2 ring-cinova-card"
                        />
                      ))}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          effectiveStatus === 'connected'
                            ? 'bg-emerald-400'
                            : effectiveStatus === 'reconnecting'
                            ? 'animate-ping bg-amber-400'
                            : 'animate-pulse bg-cinova-gold'
                        }`}
                      />
                      <p className="truncate text-xs font-bold text-white">
                        {remoteParticipants.length > 0
                          ? remoteParticipants.map((p) => p.name).join(', ')
                          : activeCallRoomTitle || 'Active Call'}
                      </p>
                    </div>
                    <p className="flex items-center gap-1 truncate font-mono text-[10px] text-cinova-gold">
                      {effectiveStatus === 'reconnecting' && (
                        <RefreshCw className="h-2.5 w-2.5 shrink-0 animate-spin text-cinova-warning" />
                      )}
                      <span>{statusLabel}</span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleCycleCorner}
                    title={`Move call window (${CORNER_LABELS[floatingCorner]})`}
                    aria-label="Move floating call window to another corner"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-white"
                  >
                    <CornerUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWidgetCollapsed(true)}
                    title="Minimize call window"
                    aria-label="Minimize call window to compact bar"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-cinova-border bg-cinova-elevated text-cinova-secondary-text transition-colors hover:border-cinova-gold hover:text-white"
                  >
                    <YouTubeMinimizeIcon className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {audioBlocked && (
                <button
                  type="button"
                  onClick={unlockAudio}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-cinova-warning-border bg-cinova-warning-bg px-2.5 py-1.5 text-[11px] font-semibold text-cinova-warning"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Tap to enable call audio
                </button>
              )}

              {(callError || (statusNote && effectiveStatus !== 'connected')) && (
                <p className="mt-2 break-words rounded-lg border border-cinova-border-subtle bg-cinova-secondary px-2.5 py-1.5 text-[11px] text-cinova-secondary-text">
                  {callError || statusNote}
                </p>
              )}

              {audioSettingsOpen && (
                <div className="mt-2">
                  <AudioSettingsPopover
                    compact
                    isSpeakerOff={isSpeakerOff}
                    onToggleSpeaker={onToggleSpeaker}
                    remoteVolume={remoteVolume}
                    onVolumeChange={setRemoteVolume}
                    audioInputDevices={audioInputDevices}
                    selectedAudioInputId={selectedAudioInputId}
                    onSelectAudioInput={switchAudioInput}
                    audioOutputDevices={audioOutputDevices}
                    selectedAudioOutputId={selectedAudioOutputId}
                    onSelectAudioOutput={setSelectedAudioOutputId}
                    audioOutputSupported={audioOutputSupported}
                    audioProcessingInfo={audioProcessingInfo}
                    onClose={() => setAudioSettingsOpen(false)}
                  />
                </div>
              )}

              {/* Compact Essential Controls Row */}
              <div className="mt-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-semibold transition-colors ${
                    isMuted
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                      : 'border-cinova-border bg-cinova-elevated text-white hover:border-cinova-gold'
                  }`}
                >
                  {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{isMuted ? 'Unmute' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  title={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                  aria-label={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                  className={`inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-semibold transition-colors ${
                    isSpeakerOff
                      ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                      : 'border-cinova-border bg-cinova-elevated text-white hover:border-cinova-gold'
                  }`}
                >
                  {isSpeakerOff ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{isSpeakerOff ? 'Off' : 'Spk'}</span>
                </button>

                {callType === 'video' && (
                  <button
                    type="button"
                    onClick={onToggleVideo}
                    title={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                    aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                    className={`inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-semibold transition-colors ${
                      isVideoOff
                        ? 'border-cinova-danger-border bg-cinova-danger-bg text-cinova-danger'
                        : 'border-cinova-border bg-cinova-elevated text-white hover:border-cinova-gold'
                    }`}
                  >
                    {isVideoOff ? <VideoOff className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                    <span className="hidden sm:inline">Cam</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setAudioSettingsOpen((v) => !v)}
                  title="Audio settings"
                  aria-label="Audio settings"
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                    audioSettingsOpen
                      ? 'border-cinova-gold bg-cinova-gold text-cinova-on-gold'
                      : 'border-cinova-border bg-cinova-elevated text-cinova-secondary-text hover:border-cinova-gold hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onEndCall}
                  title="End call"
                  aria-label="End call"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cinova-danger-border bg-red-600 text-white transition-colors hover:bg-red-500"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
