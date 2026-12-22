import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  GripHorizontal,
  Headphones,
  Maximize,
  Maximize2,
  Mic,
  MicOff,
  Minimize,
  Minimize2,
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
    // (minimize/maximize/navigation) and renegotiations never interrupt audio sync.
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

  // Guaranteed unmount cleanup so remote audio never continues after leaving a call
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
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#263449] bg-[#131D2D] font-bold text-white ${sizeClass}`}
    >
      {src ? (
        <img src={src} alt={name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        getInitials(name)
      )}
    </div>
  );
}

/**
 * Clean, minimal audio settings popover.
 * Only exposes essential device selection and call volume without duplicate
 * speaker toggles or technical DSP debug badges.
 */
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
      className={`animate-scale-pop z-40 rounded-2xl border border-[#263449] bg-[#101827] p-3.5 shadow-2xl ${
        compact
          ? 'mb-2 w-full'
          : 'absolute bottom-20 left-1/2 w-[calc(100%-1.5rem)] max-w-[280px] -translate-x-1/2'
      }`}
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#1B263B] pb-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Headphones className="h-3.5 w-3.5 text-[#00D4FF]" />
          Audio Settings
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close audio settings"
          className="rounded-md p-1 text-[#8896AB] transition-colors hover:bg-[#131D2D] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-3">
        {audioInputDevices?.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#B0BAC9]">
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
            <label className="mb-1 block text-[11px] font-medium text-[#B0BAC9]">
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
            <span className="font-medium text-[#B0BAC9]">Volume</span>
            <span className="font-mono text-[#00D4FF]">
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
          <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-amber-200">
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
    <div className="animate-scale-pop border-t border-[#263449] bg-[#050B18]/98 px-3 py-3 sm:px-5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-[#00D4FF]" />
          <span className="text-xs font-bold text-white">Filters &amp; Effects</span>
          <button
            type="button"
            onClick={() => onUpdateAdjustments?.({ enabled: !enabled })}
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition-colors ${
              enabled
                ? 'border-emerald-500/50 bg-[#071f17] text-emerald-300'
                : 'border-[#263449] bg-[#131D2D] text-[#8896AB]'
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
              className="rounded-lg border border-[#263449] bg-[#131D2D] px-2 py-1 text-[10px] font-semibold text-[#B0BAC9] hover:border-[#008CFF] hover:text-white"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSliders((p) => !p)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
              showSliders
                ? 'border-[#00B7FF] bg-[#0B1A33] text-[#00D4FF]'
                : 'border-[#263449] bg-[#131D2D] text-[#B0BAC9] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            Tune
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="rounded-lg p-1 text-[#A1AAB8] hover:bg-[#131D2D] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-0.5">
        {FILTER_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold transition-colors ${
              category === cat.id
                ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                : 'border-[#263449] bg-[#101827] text-[#8896AB] hover:border-[#008CFF] hover:text-white'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1.5">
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
              className={`group relative flex w-[74px] shrink-0 flex-col items-center overflow-hidden rounded-xl border p-1.5 text-center transition-all ${
                selected
                  ? 'border-[#00D4FF] bg-[#0B1A33]'
                  : 'border-[#263449] bg-[#101827] hover:border-[#008CFF]'
              }`}
            >
              <div
                className="relative flex h-11 w-full items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-[#0B1A33] via-[#131D2D] to-[#1e293b]"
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
                  <span className="text-xl leading-none">{f.emoji}</span>
                )}
                {selected && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#00D4FF] shadow" />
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
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#1B263B] pt-2">
          <span className="text-[10px] font-semibold text-[#8896AB]">Backdrop:</span>
          {BACKGROUND_PRESETS.map((p) => {
            const active = (filterAdjustments?.bgPreset || 'cyber') === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateAdjustments?.({ bgPreset: p.id })}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-semibold transition-colors ${
                  active
                    ? 'border-[#00D4FF] bg-[#0B1A33] text-white'
                    : 'border-[#263449] bg-[#101827] text-[#B0BAC9]'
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
        <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#1B263B] pt-2.5 sm:grid-cols-4">
          {[
            { label: 'Intensity', min: 0.15, max: 1, step: 0.05, val: filterIntensity ?? 0.8, fmt: (v) => `${Math.round(v * 100)}%`, onChange: (v) => onIntensityChange(v) },
            { label: 'Brightness', min: 60, max: 145, step: 1, val: filterAdjustments?.brightness ?? 100, fmt: (v) => `${v}%`, onChange: (v) => onUpdateAdjustments?.({ brightness: v }) },
            { label: 'Contrast', min: 60, max: 150, step: 1, val: filterAdjustments?.contrast ?? 100, fmt: (v) => `${v}%`, onChange: (v) => onUpdateAdjustments?.({ contrast: v }) },
            { label: 'Saturation', min: 0, max: 180, step: 1, val: filterAdjustments?.saturation ?? 100, fmt: (v) => `${v}%`, onChange: (v) => onUpdateAdjustments?.({ saturation: v }) },
          ].map((s) => (
            <div key={s.label}>
              <div className="mb-1 flex justify-between text-[10px] text-[#B0BAC9]">
                <span>{s.label}</span>
                <span className="font-mono text-[#00D4FF]">{s.fmt(s.val)}</span>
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

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  const [floatingPos, setFloatingPos] = useState(null); // { left, top } once dragged; null = default bottom-right
  const videoModalRef = useRef(null);
  const floatingRef = useRef(null);
  const dragStateRef = useRef(null);

  useEffect(() => {
    if (callState === 'idle') {
      setIsFullscreen(false);
      setAudioSettingsOpen(false);
      setFloatingPos(null);
    }
  }, [callState]);

  useEffect(() => {
    setAudioSettingsOpen(false);
  }, [theaterMinimized, widgetCollapsed]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Clamp dragged floating window back into viewport on window resize
  useEffect(() => {
    const handleResize = () => {
      setFloatingPos((prev) => {
        if (!prev || !floatingRef.current) return prev;
        const rect = floatingRef.current.getBoundingClientRect();
        const maxLeft = Math.max(8, window.innerWidth - rect.width - 8);
        const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
        return {
          left: Math.min(Math.max(8, prev.left), maxLeft),
          top: Math.min(Math.max(8, prev.top), maxTop),
        };
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleDragPointerDown = useCallback((e) => {
    // Ignore drags starting on interactive buttons/controls
    if (e.target.closest('button, select, input, a')) return;
    const node = floatingRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }, []);

  const handleDragPointerMove = useCallback((e) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const nextLeft = drag.originLeft + (e.clientX - drag.startX);
    const nextTop = drag.originTop + (e.clientY - drag.startY);
    const maxLeft = Math.max(8, window.innerWidth - drag.width - 8);
    const maxTop = Math.max(8, window.innerHeight - drag.height - 8);
    setFloatingPos({
      left: Math.min(Math.max(8, nextLeft), maxLeft),
      top: Math.min(Math.max(8, nextTop), maxTop),
    });
  }, []);

  const handleDragPointerUp = useCallback((e) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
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

  const handleMinimizeToFloating = async () => {
    await exitBrowserFullscreenIfNeeded();
    setIsFullscreen(false);
    setFilterPanelOpen(false);
    setAudioSettingsOpen(false);
    setWidgetCollapsed(false);
    setTheaterMinimized(true);
  };

  const handleMaximizeToTheater = () => {
    setAudioSettingsOpen(false);
    setWidgetCollapsed(false);
    setTheaterMinimized(false);
    if (activeCallRoomId && location.pathname !== `/room/${activeCallRoomId}`) {
      navigate(`/room/${activeCallRoomId}`);
    }
  };

  const toggleBrowserFullscreen = async () => {
    const el = videoModalRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  };

  const isCallActive = ACTIVE_CALL_STATES.includes(callState);
  const isOnCallRoom =
    Boolean(activeCallRoomId) && location.pathname === `/room/${activeCallRoomId}`;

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

  const showTheaterModal =
    isCallActive &&
    callType === 'video' &&
    isOnCallRoom &&
    !theaterMinimized &&
    !isRoomFullscreen;

  const showFloatingWidget =
    isCallActive && !showTheaterModal && !(isOnCallRoom && isRoomFullscreen);

  const floatingStyle = floatingPos
    ? { left: `${floatingPos.left}px`, top: `${floatingPos.top}px`, right: 'auto', bottom: 'auto' }
    : undefined;

  const participantCount = Math.max(1, participants.length || 1);

  return (
    <>
      {/* Persistent root remote audio elements — never unmounted during minimize/maximize/navigation */}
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
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs">
          <div className="animate-scale-pop relative w-full max-w-sm overflow-hidden rounded-2xl border border-[#263449] bg-[#101827] p-7 text-center shadow-2xl">
            <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#263449] bg-[#131D2D] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white">
              {incomingCall.callType === 'video' ? (
                <Video className="h-3.5 w-3.5 text-[#00B7FF]" />
              ) : (
                <PhoneIncoming className="h-3.5 w-3.5 animate-pulse text-emerald-300" />
              )}
              Incoming {incomingCall.callType === 'video' ? 'Video' : 'Voice'} Call
            </div>

            <div className="relative mx-auto my-4 flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-[#008CFF]/25" />
              <AvatarBadge
                src={incomingCall.caller?.avatar}
                name={incomingCall.caller?.name}
                sizeClass="relative h-22 w-22 text-2xl"
              />
            </div>

            <h2 className="font-display text-xl font-bold text-white">
              {incomingCall.caller?.name || 'Room Member'}
            </h2>
            <p className="mt-1 text-xs text-[#A1AAB8]">
              In <span className="font-medium text-white">{incomingCall.roomTitle || 'Watch Room'}</span>
            </p>

            <div className="mt-7 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onRejectIncoming}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-red-500/50 bg-[#1c090c] px-4 py-3 text-xs font-bold text-red-200 transition-colors hover:bg-[#2a0d12]"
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
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-600 px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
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

      {/* Full Video Call Layout (positioned cleanly above navbar & room UI) */}
      {showTheaterModal && (
        <div
          ref={videoModalRef}
          className={`fixed inset-0 z-[65] flex flex-col bg-[#050911]/95 backdrop-blur-sm ${
            isFullscreen ? 'p-0' : 'p-2.5 sm:p-5'
          }`}
        >
          <div
            className={`relative flex flex-1 flex-col overflow-hidden border border-[#263449] bg-[#0B1220] shadow-2xl ${
              isFullscreen ? 'rounded-none border-0' : 'mx-auto w-full max-w-6xl rounded-2xl'
            }`}
          >
            {/* Clean Header Bar */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#1B263B] bg-[#070B14] px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#263449] bg-[#101827] text-[#00D4FF]">
                  <Video className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-display truncate text-sm font-bold text-white">
                    {activeCallRoomTitle || 'Video Call'}
                  </p>
                  <p className="flex items-center gap-2 text-[11px] text-[#8896AB]">
                    <span
                      className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                        effectiveStatus === 'connected'
                          ? 'bg-emerald-400'
                          : effectiveStatus === 'reconnecting'
                          ? 'animate-ping bg-amber-400'
                          : 'animate-pulse bg-[#00B7FF]'
                      }`}
                    />
                    <span className="font-mono text-[#B0BAC9]">{statusLabel}</span>
                    <span>· {participantCount} in call</span>
                    {isScreenSharing && (
                      <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Sharing Screen
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleMinimizeToFloating}
                  title="Minimize to floating window"
                  aria-label="Minimize video call"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#263449] bg-[#101827] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:border-[#008CFF] hover:bg-[#131D2D]"
                >
                  <Minimize2 className="h-3.5 w-3.5 text-[#00D4FF]" />
                  <span className="hidden sm:inline">Minimize</span>
                </button>
                <button
                  type="button"
                  onClick={toggleBrowserFullscreen}
                  title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-[#263449] bg-[#101827] p-2 text-[#B0BAC9] transition-colors hover:border-[#008CFF] hover:bg-[#131D2D] hover:text-white"
                >
                  {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {audioBlocked && (
              <button
                type="button"
                onClick={unlockAudio}
                className="flex shrink-0 items-center justify-center gap-2 border-b border-amber-500/35 bg-[#291b06] px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-[#3a2608]"
              >
                <Volume2 className="h-4 w-4" />
                Audio paused by browser — Tap to enable call audio
              </button>
            )}

            {callError && (
              <div className="flex shrink-0 items-center gap-2 border-b border-red-500/35 bg-[#1c090c] px-4 py-2 text-xs text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{callError}</span>
              </div>
            )}

            {/* Video Stage */}
            <div className="relative flex-1 overflow-hidden p-3 sm:p-4">
              {remoteParticipants.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <div className="relative flex h-24 w-24 items-center justify-center">
                    <span className="absolute inset-0 animate-ping rounded-full bg-[#008CFF]/25" />
                    <AvatarBadge
                      src={user?.avatar}
                      name={user?.name}
                      sizeClass="relative h-20 w-20 text-xl"
                    />
                  </div>
                  <p className="font-display mt-4 text-base font-bold text-white">
                    {statusNote || 'Waiting for participants to join...'}
                  </p>
                  <p className="mt-1 text-xs text-[#8896AB]">
                    Minimize anytime to keep browsing CINOVA while waiting.
                  </p>
                </div>
              ) : (
                <div
                  className={`grid h-full gap-3 ${
                    remoteParticipants.length === 1
                      ? 'grid-cols-1'
                      : remoteParticipants.length === 2
                      ? 'grid-cols-1 md:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2'
                  }`}
                >
                  {remoteParticipants.map((peer) => {
                    const peerStream = remoteStreams[peer.id];
                    const hasLiveVideo =
                      peerStream &&
                      peerStream.getVideoTracks().some((t) => t.readyState === 'live') &&
                      (!peer.videoOff || Boolean(peer.screenSharing));

                    return (
                      <div
                        key={peer.id}
                        className="relative flex h-full min-h-[200px] items-center justify-center overflow-hidden rounded-2xl border border-[#1B263B] bg-[#050B18]"
                      >
                        {hasLiveVideo ? (
                          <StreamVideo
                            stream={peerStream}
                            muted
                            className={`h-full w-full ${
                              peer.screenSharing ? 'bg-black object-contain' : 'object-cover'
                            }`}
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center p-6 text-center">
                            <AvatarBadge
                              src={peer.avatar}
                              name={peer.name}
                              sizeClass="h-20 w-20 text-xl"
                            />
                            <p className="mt-3 text-sm font-bold text-white">{peer.name}</p>
                            <p className="mt-1 text-xs text-[#8896AB]">
                              {peer.videoOff ? 'Camera off' : 'Connecting video...'}
                            </p>
                          </div>
                        )}

                        <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg border border-white/10 bg-[#070B14]/85 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-xs">
                          <span>{peer.name}</span>
                          {peer.screenSharing && (
                            <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                              Screen
                            </span>
                          )}
                          {peer.muted && <MicOff className="h-3.5 w-3.5 text-red-400" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Local Self-Preview PiP — positioned top-right so it never blocks remote name badges */}
              <div className="absolute right-5 top-5 z-20 h-28 w-20 overflow-hidden rounded-xl border border-[#008CFF]/80 bg-[#050B18] shadow-xl sm:h-32 sm:w-48">
                {localStream && (!isVideoOff || isScreenSharing) ? (
                  <StreamVideo
                    stream={localStream}
                    muted
                    mirrored={!isScreenSharing && facingMode === 'user'}
                    className={`h-full w-full ${isScreenSharing ? 'object-contain' : 'object-cover'}`}
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-[#101827] p-2 text-center">
                    <AvatarBadge
                      src={user?.avatar}
                      name={user?.name}
                      sizeClass="h-9 w-9 text-[11px]"
                    />
                    <span className="mt-1 text-[10px] font-medium text-[#8896AB]">
                      Cam off
                    </span>
                  </div>
                )}
                <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded bg-[#050B18]/85 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  <span>{isScreenSharing ? 'Screen' : 'You'}</span>
                  {isMuted && <MicOff className="h-2.5 w-2.5 text-red-400" />}
                </div>
              </div>

              {audioSettingsOpen && (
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

            {filterPanelOpen && !isScreenSharing && (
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

            {/* Clean Essential Call Controls Bar */}
            <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-[#1B263B] bg-[#070B14] px-3 py-3 sm:gap-2.5 sm:py-3.5">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isMuted
                    ? 'border-red-500/50 bg-[#1c090c] text-red-200 hover:bg-[#2a0d12]'
                    : 'border-[#263449] bg-[#101827] text-white hover:border-[#008CFF] hover:bg-[#131D2D]'
                }`}
              >
                {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span className="hidden sm:inline">{isMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleVideo}
                aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isVideoOff
                    ? 'border-red-500/50 bg-[#1c090c] text-red-200 hover:bg-[#2a0d12]'
                    : 'border-[#263449] bg-[#101827] text-white hover:border-[#008CFF] hover:bg-[#131D2D]'
                }`}
              >
                {isVideoOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                <span className="hidden sm:inline">{isVideoOff ? 'Cam On' : 'Cam Off'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleSpeaker}
                title={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                aria-label={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                  isSpeakerOff
                    ? 'border-red-500/50 bg-[#1c090c] text-red-200 hover:bg-[#2a0d12]'
                    : 'border-[#263449] bg-[#101827] text-white hover:border-[#008CFF] hover:bg-[#131D2D]'
                }`}
              >
                {isSpeakerOff ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                <span className="hidden sm:inline">{isSpeakerOff ? 'Spk Off' : 'Speaker'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleScreenShare}
                title={isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  isScreenSharing
                    ? 'border-emerald-500/50 bg-[#071f17] text-emerald-200'
                    : 'border-[#263449] bg-[#101827] text-white hover:border-[#008CFF] hover:bg-[#131D2D]'
                }`}
              >
                {isScreenSharing ? <MonitorOff className="h-4 w-4" /> : <MonitorUp className="h-4 w-4" />}
                <span className="hidden md:inline">{isScreenSharing ? 'Stop Share' : 'Share'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAudioSettingsOpen(false);
                  setFilterPanelOpen((v) => !v);
                }}
                disabled={isScreenSharing}
                title="Video filters"
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-40 ${
                  filterPanelOpen || activeFilter !== 'none'
                    ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                    : 'border-[#263449] bg-[#101827] text-white hover:border-[#008CFF] hover:bg-[#131D2D]'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                <span className="hidden md:inline">Filters</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFilterPanelOpen(false);
                  setAudioSettingsOpen((v) => !v);
                }}
                title="Audio device settings"
                aria-label="Audio settings"
                className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  audioSettingsOpen
                    ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                    : 'border-[#263449] bg-[#101827] text-[#B0BAC9] hover:border-[#008CFF] hover:bg-[#131D2D] hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              {canSwitchCamera && !isScreenSharing && (
                <button
                  type="button"
                  onClick={onSwitchCamera}
                  title="Switch camera"
                  aria-label="Switch camera"
                  className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#263449] bg-[#101827] px-3 py-2 text-[#B0BAC9] transition-colors hover:border-[#008CFF] hover:bg-[#131D2D] hover:text-white"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onEndCall}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-red-500"
              >
                <PhoneOff className="h-4 w-4" />
                <span>End</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Error / Ended Status Banner */}
      {(callState === 'error' || callState === 'disconnected') && (callError || statusNote) && (
        <div className="fixed bottom-4 right-4 z-[75] w-[calc(100vw-2rem)] max-w-sm animate-scale-pop pb-[env(safe-area-inset-bottom)]">
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-2xl border p-4 shadow-2xl ${
              callState === 'error'
                ? 'border-red-500/50 bg-[#1c090c] text-red-100'
                : 'border-[#263449] bg-[#101827] text-white'
            }`}
          >
            <div className="flex min-w-0 items-start gap-2.5">
              {callState === 'error' ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              ) : (
                <PhoneOff className="mt-0.5 h-4 w-4 shrink-0 text-[#00D4FF]" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">
                  {callState === 'error' ? 'Call Could Not Connect' : 'Call Ended'}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed opacity-90">
                  {callError || statusNote}
                </p>
                {callState === 'error' && (
                  <button
                    type="button"
                    onClick={() => {
                      onDismissBanner();
                      retryLastCall?.();
                    }}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg border border-red-400/50 bg-red-900/40 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-red-800/60"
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
              className="rounded-lg p-1 text-white/70 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Persistent Draggable Floating Window (Voice Calls & Minimized Video Calls across all routes) */}
      {showFloatingWidget && (
        <div
          ref={floatingRef}
          style={floatingStyle}
          className="fixed bottom-4 right-4 z-[65] max-w-[calc(100vw-1.5rem)] pb-[env(safe-area-inset-bottom)]"
        >
          {widgetCollapsed ? (
            <div
              onPointerDown={handleDragPointerDown}
              onPointerMove={handleDragPointerMove}
              onPointerUp={handleDragPointerUp}
              onPointerCancel={handleDragPointerUp}
              className="animate-scale-pop flex cursor-grab items-center gap-2 rounded-2xl border border-[#008CFF]/80 bg-[#101827] px-3 py-2 shadow-2xl active:cursor-grabbing"
            >
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  effectiveStatus === 'connected'
                    ? 'bg-emerald-400'
                    : effectiveStatus === 'reconnecting'
                    ? 'animate-ping bg-amber-400'
                    : 'animate-pulse bg-[#00B7FF]'
                }`}
              />
              <button
                type="button"
                onClick={() => setWidgetCollapsed(false)}
                className="min-w-0 text-left"
                title="Expand floating window"
              >
                <p className="truncate text-[11px] font-bold text-white">
                  {callType === 'video' ? 'Video' : 'Voice'} · {statusLabel}
                </p>
                <p className="truncate text-[10px] text-[#8896AB]">
                  {activeCallRoomTitle || 'Active Call'}
                </p>
              </button>

              <div className="ml-1 flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                    isMuted
                      ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                      : 'border-[#263449] bg-[#131D2D] text-white'
                  }`}
                >
                  {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={callType === 'video' ? handleMaximizeToTheater : () => setWidgetCollapsed(false)}
                  title={callType === 'video' ? 'Maximize video call' : 'Expand voice call'}
                  aria-label={callType === 'video' ? 'Maximize video call' : 'Expand voice call'}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#008CFF]/60 bg-[#0B1A33] text-[#00D4FF] hover:bg-[#008CFF] hover:text-white"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onEndCall}
                  aria-label="End call"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/50 bg-red-600 text-white hover:bg-red-500"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="animate-scale-pop relative w-[300px] max-w-full overflow-hidden rounded-2xl border border-[#008CFF]/80 bg-[#101827] p-3 shadow-2xl sm:w-[324px] sm:p-3.5">
              {/* Drag Handle Header */}
              <div
                onPointerDown={handleDragPointerDown}
                onPointerMove={handleDragPointerMove}
                onPointerUp={handleDragPointerUp}
                onPointerCancel={handleDragPointerUp}
                className="flex cursor-grab items-center justify-between gap-2 select-none active:cursor-grabbing"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#5B6B84]" />
                  <div className="relative flex shrink-0 items-center -space-x-2">
                    {(remoteParticipants.length > 0 ? remoteParticipants : [user])
                      .slice(0, 2)
                      .map((p) => (
                        <AvatarBadge
                          key={p?.id || 'me'}
                          src={p?.avatar}
                          name={p?.name}
                          sizeClass="h-8 w-8 text-[10px] ring-2 ring-[#101827]"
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
                            : 'animate-pulse bg-[#00B7FF]'
                        }`}
                      />
                      <p className="truncate text-xs font-bold text-white">
                        {remoteParticipants.length > 0
                          ? remoteParticipants.map((p) => p.name).join(', ')
                          : activeCallRoomTitle || 'Active Call'}
                      </p>
                    </div>
                    <p className="flex items-center gap-1 truncate font-mono text-[10px] text-[#00D4FF]">
                      {effectiveStatus === 'reconnecting' && (
                        <RefreshCw className="h-2.5 w-2.5 shrink-0 animate-spin text-amber-300" />
                      )}
                      <span>{statusLabel}</span>
                      {activeCallRoomTitle && remoteParticipants.length > 0 && (
                        <span className="truncate font-sans text-[#8896AB]">
                          · {activeCallRoomTitle}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {callType === 'video' && (
                    <button
                      type="button"
                      onClick={handleMaximizeToTheater}
                      title="Maximize video call"
                      aria-label="Maximize video call"
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#008CFF]/60 bg-[#0B1A33] text-[#00D4FF] transition-colors hover:bg-[#008CFF] hover:text-white"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWidgetCollapsed(true)}
                    title="Collapse to mini bar"
                    aria-label="Collapse call window"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#263449] bg-[#131D2D] text-[#A1AAB8] transition-colors hover:border-[#008CFF] hover:text-white"
                  >
                    <Minimize2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {audioBlocked && (
                <button
                  type="button"
                  onClick={unlockAudio}
                  className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-[#291b06] px-2.5 py-1.5 text-[11px] font-semibold text-amber-200"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Tap to enable call audio
                </button>
              )}

              {/* Floating Video Preview */}
              {callType === 'video' && (
                <div
                  onClick={handleMaximizeToTheater}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') handleMaximizeToTheater();
                  }}
                  title="Click to maximize video call"
                  className="group relative mt-2.5 aspect-video w-full cursor-pointer overflow-hidden rounded-xl border border-[#263449] bg-[#050B18]"
                >
                  {primaryRemoteHasVideo ? (
                    <StreamVideo
                      stream={primaryRemoteStream}
                      muted
                      className={`h-full w-full ${
                        primaryRemotePeer?.screenSharing ? 'object-contain bg-black' : 'object-cover'
                      }`}
                    />
                  ) : localStream && (!isVideoOff || isScreenSharing) ? (
                    <StreamVideo
                      stream={localStream}
                      muted
                      mirrored={!isScreenSharing && facingMode === 'user'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center">
                      <AvatarBadge
                        src={primaryRemotePeer?.avatar || user?.avatar}
                        name={primaryRemotePeer?.name || user?.name}
                        sizeClass="h-12 w-12 text-sm"
                      />
                      <span className="mt-1 text-[10px] text-[#8896AB]">Camera off</span>
                    </div>
                  )}

                  {/* Self mini-PiP inside floating window when remote video is shown */}
                  {primaryRemoteHasVideo && localStream && (!isVideoOff || isScreenSharing) && (
                    <div className="absolute bottom-1.5 right-1.5 h-10 w-16 overflow-hidden rounded-md border border-[#008CFF]/80 bg-[#050B18] shadow">
                      <StreamVideo
                        stream={localStream}
                        muted
                        mirrored={!isScreenSharing && facingMode === 'user'}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/25">
                    <span className="rounded-lg bg-[#070B14]/85 px-2 py-1 text-[10px] font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100">
                      Click to maximize
                    </span>
                  </div>
                </div>
              )}

              {(callError || (statusNote && effectiveStatus !== 'connected')) && (
                <p className="mt-2 rounded-lg border border-[#1B263B] bg-[#050B18] px-2.5 py-1.5 text-[11px] text-[#A1AAB8]">
                  {callError || statusNote}
                </p>
              )}

              {/* Compact Audio Settings Popover (only when user opens it) */}
              {audioSettingsOpen && (
                <div className="mt-2.5">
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

              {/* Essential Controls Row (no duplicate speaker/volume controls) */}
              <div className="mt-2.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    isMuted
                      ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                      : 'border-[#263449] bg-[#131D2D] text-white hover:border-[#008CFF]'
                  }`}
                >
                  {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>{isMuted ? 'Unmute' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  title={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                  aria-label={isSpeakerOff ? 'Turn speaker on' : 'Mute speaker'}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                    isSpeakerOff
                      ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                      : 'border-[#263449] bg-[#131D2D] text-white hover:border-[#008CFF]'
                  }`}
                >
                  {isSpeakerOff ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                  <span>{isSpeakerOff ? 'Off' : 'Spk'}</span>
                </button>

                {callType === 'video' && (
                  <button
                    type="button"
                    onClick={onToggleVideo}
                    title={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                    aria-label={isVideoOff ? 'Turn camera on' : 'Turn camera off'}
                    className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                      isVideoOff
                        ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                        : 'border-[#263449] bg-[#131D2D] text-white hover:border-[#008CFF]'
                    }`}
                  >
                    {isVideoOff ? <VideoOff className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
                    <span>Cam</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setAudioSettingsOpen((v) => !v)}
                  title="Audio device settings"
                  aria-label="Audio settings"
                  className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                    audioSettingsOpen
                      ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                      : 'border-[#263449] bg-[#131D2D] text-[#B0BAC9] hover:border-[#008CFF] hover:text-white'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  onClick={onEndCall}
                  title="End call"
                  aria-label="End call"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/50 bg-red-600 text-white transition-colors hover:bg-red-500"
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
