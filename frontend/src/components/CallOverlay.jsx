import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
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

    // Only swap srcObject when the actual audio track changes so video updates
    // or renegotiations never interrupt or duplicate active audio playback.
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

  // Guaranteed unmount cleanup so remote audio NEVER continues after leaving a call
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

  // Avoid display:none so mobile browsers/WebViews do not deprioritize remote audio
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

const NOISE_MODE_OPTIONS = [
  { id: 'natural', label: 'Natural', hint: 'Minimal filtering for quiet rooms' },
  { id: 'balanced', label: 'Balanced', hint: 'Best for laptops & mobile calls' },
  { id: 'strong', label: 'Strong', hint: 'Extra reduction for fans & crowds' },
];

function MicLevelMeter({ stream, muted }) {
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (!stream || muted || typeof window === 'undefined') {
      setLevel(0);
      return undefined;
    }
    const audioTrack = stream.getAudioTracks?.().find((t) => t.readyState === 'live');
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!audioTrack || !AudioCtx) {
      setLevel(0);
      return undefined;
    }

    let ctx = null;
    let timer = null;
    try {
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      timer = setInterval(() => {
        if (ctx.state !== 'running') return;
        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i += 1) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        setLevel(Math.min(100, Math.round(rms * 380)));
      }, 60);

      return () => {
        if (timer) clearInterval(timer);
        try {
          source.disconnect();
          analyser.disconnect();
        } catch {
          // ignore
        }
        ctx.close().catch(() => {});
      };
    } catch {
      ctx?.close?.().catch(() => {});
      return undefined;
    }
  }, [stream, muted]);

  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[10px]">
        <span className="text-[#8896AB]">Mic Input Level</span>
        <span className="font-mono text-[#A1AAB8]">{muted ? 'Muted' : `${level}%`}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#131D2D]">
        <div
          className={`h-full rounded-full transition-all duration-75 ${
            muted ? 'bg-red-500/50' : level > 80 ? 'bg-amber-400' : 'bg-emerald-400'
          }`}
          style={{ width: `${muted ? 0 : level}%` }}
        />
      </div>
    </div>
  );
}

function AvatarBadge({ src, name, sizeClass = 'h-16 w-16 text-lg' }) {
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#263449] bg-[#131D2D] font-bold text-[#FFFFFF] ${sizeClass}`}
    >
      {src ? (
        <img src={src} alt={name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        getInitials(name)
      )}
    </div>
  );
}

function AudioControlsPanel({
  isSpeakerOff,
  onToggleSpeaker,
  remoteVolume,
  onVolumeChange,
  audioInputDevices,
  selectedAudioInputId,
  onSelectAudioInput,
  noiseReductionMode,
  onChangeNoiseReductionMode,
  audioProcessingInfo,
  localStream,
  isMuted,
  audioOutputDevices,
  selectedAudioOutputId,
  onSelectAudioOutput,
  audioOutputSupported,
  onClose,
}) {
  const activeBadges = [
    { label: 'Echo Cancel', active: audioProcessingInfo?.echoCancellation },
    { label: 'Noise Suppress', active: audioProcessingInfo?.noiseSuppression },
    { label: 'Auto Gain', active: audioProcessingInfo?.autoGainControl },
  ];
  if (audioProcessingInfo?.supportedFlags?.voiceIsolation) {
    activeBadges.push({ label: 'Voice Isolation', active: audioProcessingInfo.voiceIsolation });
  }
  if (audioProcessingInfo?.highPassActive) {
    activeBadges.push({ label: 'Voice Filter', active: true });
  }

  return (
    <div className="animate-scale-pop absolute bottom-20 left-1/2 z-30 w-[calc(100%-1.5rem)] max-w-xs -translate-x-1/2 rounded-2xl border border-[#008CFF] bg-[#101827] p-4 shadow-xl">
      <div className="mb-3 flex items-center justify-between border-b border-[#263449] pb-2">
        <span className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Headphones className="h-3.5 w-3.5 text-[#00B7FF]" />
          Audio &amp; Microphone
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-[#A1AAB8] hover:bg-[#131D2D] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#8896AB]">
            Noise Suppression Mode
          </p>
          <div className="grid grid-cols-3 gap-1">
            {NOISE_MODE_OPTIONS.map((opt) => {
              const selected = noiseReductionMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.hint}
                  onClick={() => onChangeNoiseReductionMode?.(opt.id)}
                  className={`rounded-lg border px-2 py-1.5 text-[10px] font-bold transition-colors ${
                    selected
                      ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                      : 'border-[#263449] bg-[#050B18] text-[#A1AAB8] hover:border-[#008CFF] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-[10px] text-[#8896AB]">
            {NOISE_MODE_OPTIONS.find((o) => o.id === noiseReductionMode)?.hint}
          </p>
        </div>

        {audioProcessingInfo?.available && (
          <div className="rounded-xl border border-[#1B263B] bg-[#050B18] p-2.5 space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#8896AB]">
              Active Voice Processing
            </p>
            <div className="flex flex-wrap gap-1.5">
              {activeBadges.map((item) => (
                <span
                  key={item.label}
                  className={`rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                    item.active
                      ? 'border-emerald-500/45 bg-[#071f17] text-emerald-300'
                      : 'border-[#263449] bg-[#101827] text-[#8896AB]'
                  }`}
                >
                  {item.label}: {item.active ? 'ON' : 'N/A'}
                </span>
              ))}
            </div>
            <MicLevelMeter stream={localStream} muted={isMuted} />
            {audioProcessingInfo.warnings?.length > 0 && (
              <p className="text-[10px] leading-snug text-amber-300">
                {audioProcessingInfo.warnings[0]}
              </p>
            )}
          </div>
        )}

        {audioInputDevices?.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] text-[#A1AAB8]">Microphone Input</label>
            <select
              value={selectedAudioInputId}
              onChange={(e) => onSelectAudioInput?.(e.target.value)}
              className="input-field w-full rounded-xl px-2.5 py-2 text-[11px]"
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

        <button
          type="button"
          onClick={onToggleSpeaker}
          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
            isSpeakerOff
              ? 'border-red-500/50 bg-[#1c090c] text-red-200'
              : 'border-[#263449] bg-[#050B18] text-white hover:border-[#008CFF]'
          }`}
        >
          <span className="flex items-center gap-2">
            {isSpeakerOff ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4 text-emerald-400" />}
            Speaker Output
          </span>
          <span className="text-[11px] font-bold">{isSpeakerOff ? 'OFF' : 'ON'}</span>
        </button>

        <div>
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className="text-[#A1AAB8]">Call Volume</span>
            <span className="font-mono text-white">
              {isSpeakerOff ? '0%' : `${Math.round(remoteVolume * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isSpeakerOff ? 0 : remoteVolume}
            onChange={(e) => {
              const v = Number(e.target.value);
              onVolumeChange(v);
              if (v > 0 && isSpeakerOff) onToggleSpeaker();
            }}
            className="cinema-slider w-full cursor-pointer"
          />
        </div>

        {audioOutputSupported && audioOutputDevices.length > 0 && (
          <div>
            <label className="mb-1 block text-[11px] text-[#A1AAB8]">Output Device</label>
            <select
              value={selectedAudioOutputId}
              onChange={(e) => onSelectAudioOutput(e.target.value)}
              className="input-field w-full rounded-xl px-2.5 py-2 text-[11px]"
            >
              <option value="">Default Speaker / Headphones</option>
              {audioOutputDevices.map((dev, idx) => (
                <option key={dev.deviceId || idx} value={dev.deviceId}>
                  {dev.label || `Audio Output ${idx + 1}`}
                </option>
              ))}
            </select>
          </div>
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
          <span className="text-xs font-bold text-white">Studio Filters &amp; AR</span>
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

      {/* Category Pills */}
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

      {/* Live Preview Filter Cards */}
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
              className={`group relative flex w-[76px] shrink-0 flex-col items-center overflow-hidden rounded-xl border p-1.5 text-center transition-all ${
                selected
                  ? 'border-[#00D4FF] bg-[#0B1A33] shadow-[0_0_16px_-4px_rgba(0,183,255,0.6)]'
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

      {/* Virtual Background Preset Picker */}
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

      {/* Fine-Tuning Sliders (Intensity / Brightness / Contrast / Saturation) */}
      {showSliders && (
        <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[#1B263B] pt-2.5 sm:grid-cols-4">
          <div>
            <div className="mb-1 flex justify-between text-[10px] text-[#B0BAC9]">
              <span>Intensity</span>
              <span className="font-mono text-[#00D4FF]">{Math.round((filterIntensity ?? 0.8) * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={filterIntensity ?? 0.8}
              onChange={(e) => onIntensityChange(Number(e.target.value))}
              className="cinema-slider w-full cursor-pointer"
            />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-[10px] text-[#B0BAC9]">
              <span>Brightness</span>
              <span className="font-mono text-[#00D4FF]">{filterAdjustments?.brightness ?? 100}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={145}
              step={1}
              value={filterAdjustments?.brightness ?? 100}
              onChange={(e) => onUpdateAdjustments?.({ brightness: Number(e.target.value) })}
              className="cinema-slider w-full cursor-pointer"
            />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-[10px] text-[#B0BAC9]">
              <span>Contrast</span>
              <span className="font-mono text-[#00D4FF]">{filterAdjustments?.contrast ?? 100}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={150}
              step={1}
              value={filterAdjustments?.contrast ?? 100}
              onChange={(e) => onUpdateAdjustments?.({ contrast: Number(e.target.value) })}
              className="cinema-slider w-full cursor-pointer"
            />
          </div>
          <div>
            <div className="mb-1 flex justify-between text-[10px] text-[#B0BAC9]">
              <span>Saturation</span>
              <span className="font-mono text-[#00D4FF]">{filterAdjustments?.saturation ?? 100}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={180}
              step={1}
              value={filterAdjustments?.saturation ?? 100}
              onChange={(e) => onUpdateAdjustments?.({ saturation: Number(e.target.value) })}
              className="cinema-slider w-full cursor-pointer"
            />
          </div>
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
    noiseReductionMode,
    setNoiseReductionMode,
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
  const videoModalRef = useRef(null);

  useEffect(() => {
    if (callState === 'idle') {
      setIsFullscreen(false);
      setAudioSettingsOpen(false);
    }
  }, [callState]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  if (!user) return null;

  const toggleFullscreen = async () => {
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

  const effectiveStatus =
    !socketConnected && isCallActive ? 'reconnecting' : callState;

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

  const handleReturnToCall = () => {
    if (!activeCallRoomId) return;
    setTheaterMinimized(false);
    setWidgetCollapsed(false);
    if (!isOnCallRoom) {
      navigate(`/room/${activeCallRoomId}`);
    }
  };

  const primaryRemotePeer =
    remoteParticipants.find((peer) => {
      const st = remoteStreams[peer.id];
      return st && st.getVideoTracks().some((t) => t.readyState === 'live') && !peer.videoOff;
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

  return (
    <>
      {/* Persistent root remote audio elements */}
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
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4">
          <div className="animate-scale-pop relative w-full max-w-sm overflow-hidden rounded-2xl border border-[#263449] bg-[#101827] p-7 text-center">
            <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#263449] bg-[#131D2D] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#FFFFFF]">
              {incomingCall.callType === 'video' ? (
                <Video className="h-3.5 w-3.5 text-[#00B7FF]" />
              ) : (
                <PhoneIncoming className="h-3.5 w-3.5 animate-pulse text-emerald-300" />
              )}
              Incoming {incomingCall.callType === 'video' ? 'Video' : 'Voice'} Call
            </div>

            <div className="relative mx-auto my-4 flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-[#008CFF]/30" />
              <AvatarBadge
                src={incomingCall.caller?.avatar}
                name={incomingCall.caller?.name}
                sizeClass="relative h-22 w-22 text-2xl"
              />
            </div>

            <h2 className="font-display text-xl font-bold text-[#FFFFFF]">
              {incomingCall.caller?.name || 'Room Member'}
            </h2>
            <p className="mt-1 text-xs text-[#A1AAB8]">
              In <span className="text-[#FFFFFF]">{incomingCall.roomTitle || 'Watch Room'}</span>
            </p>

            <div className="mt-7 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onRejectIncoming}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-red-500/50 bg-[#1c090c] px-4 py-3 text-xs font-bold text-red-200 transition-colors hover:bg-[#2a0d12]"
              >
                <PhoneOff className="h-4 w-4" />
                Reject
              </button>
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  onAcceptIncoming();
                }}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-500/50 bg-emerald-600 px-4 py-3 text-xs font-bold text-[#FFFFFF] transition-colors hover:bg-emerald-500"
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

      {/* Error / Disconnected Notification Toast */}
      {(callState === 'error' || callState === 'disconnected') && (
        <div className="fixed bottom-4 right-4 z-[65] w-[calc(100%-2rem)] max-w-sm pb-[env(safe-area-inset-bottom)]">
          <div
            className={`animate-scale-pop flex items-start gap-3 rounded-2xl border bg-[#101827] p-4 ${
              callState === 'error' ? 'border-red-500/50' : 'border-[#008CFF]'
            }`}
          >
            {callState === 'error' ? (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            ) : (
              <PhoneOff className="mt-0.5 h-5 w-5 shrink-0 text-[#00B7FF]" />
            )}
            <div className="flex-1 text-xs">
              <p className="font-bold text-[#FFFFFF]">
                {callState === 'error' ? 'Call Unavailable' : 'Call Disconnected'}
              </p>
              <p className="mt-0.5 leading-relaxed text-[#A1AAB8]">
                {callError || statusNote || 'The call has ended.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissBanner}
              aria-label="Dismiss call status"
              className="rounded-lg p-1 text-[#A1AAB8] transition-colors hover:bg-[#131D2D] hover:text-[#FFFFFF]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Full Video Call Theater Modal */}
      {showTheaterModal && (
        <div
          ref={videoModalRef}
          className={`fixed inset-0 z-[65] flex flex-col bg-[#070B14] ${
            isFullscreen ? 'p-0' : 'p-2 sm:p-5'
          }`}
        >
          <div
            className={`relative flex flex-1 flex-col overflow-hidden border border-[#263449] bg-[#101827] ${
              isFullscreen ? 'rounded-none border-0' : 'mx-auto w-full max-w-5xl rounded-2xl'
            }`}
          >
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#263449] bg-[#050B18] px-4 py-3 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#263449] bg-[#131D2D] text-[#00B7FF]">
                  <Video className="h-4 w-4" />
                </span>
                <div>
                  <p className="font-display text-sm font-bold text-[#FFFFFF]">
                    {activeCallRoomTitle || 'Live Video Call'}
                  </p>
                  <p className="flex items-center gap-2 text-[11px] text-[#A1AAB8]">
                    <span
                      className={`inline-block h-2 w-2 rounded-full ${
                        effectiveStatus === 'connected'
                          ? 'bg-emerald-400'
                          : effectiveStatus === 'reconnecting'
                          ? 'animate-ping bg-amber-400'
                          : 'animate-pulse bg-[#00B7FF]'
                      }`}
                    />
                    <span className="font-mono text-[#FFFFFF]">{statusLabel}</span>
                    {activeFilter !== 'none' && !isScreenSharing && (
                      <span className="rounded bg-[#0B1A33] px-1.5 py-0.5 text-[10px] font-semibold text-[#00D4FF]">
                        Filter: {VIDEO_FILTERS.find((f) => f.id === activeFilter)?.label || activeFilter}
                      </span>
                    )}
                    {isScreenSharing && (
                      <span className="rounded bg-[#071f17] px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Sharing Screen
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWidgetCollapsed(false);
                    setTheaterMinimized(true);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#263449] bg-[#131D2D] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] transition-colors hover:border-[#008CFF] hover:bg-[#0B1A33]"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Minimize</span>
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-[#263449] bg-[#131D2D] p-2 text-[#FFFFFF] transition-colors hover:border-[#008CFF] hover:bg-[#0B1A33]"
                >
                  {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {audioBlocked && (
              <button
                type="button"
                onClick={unlockAudio}
                className="flex items-center justify-center gap-2 border-b border-amber-500/40 bg-[#291b06] px-4 py-2 text-xs font-semibold text-amber-200 hover:bg-[#3a2608]"
              >
                <Volume2 className="h-4 w-4" />
                Audio was paused by your browser — Tap here to hear call participants
              </button>
            )}

            {callError && (
              <div className="flex items-center gap-2 border-b border-red-500/40 bg-[#1c090c] px-4 py-2 text-xs text-red-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
                <span>{callError}</span>
              </div>
            )}

            {/* Stage */}
            <div className="relative flex-1 overflow-hidden p-3 sm:p-5">
              {remoteParticipants.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <div className="relative flex h-24 w-24 items-center justify-center">
                    <span className="absolute inset-0 animate-ping rounded-full bg-[#008CFF]/30" />
                    <AvatarBadge
                      src={user?.avatar}
                      name={user?.name}
                      sizeClass="relative h-20 w-20 text-xl"
                    />
                  </div>
                  <p className="font-display mt-4 text-base font-bold text-[#FFFFFF]">
                    {statusNote || 'Waiting for participant to answer...'}
                  </p>
                  <p className="mt-1 text-xs text-[#A1AAB8]">
                    Preview filters below while ringing!
                  </p>
                </div>
              ) : (
                <div
                  className={`grid h-full gap-3 ${
                    remoteParticipants.length === 1
                      ? 'grid-cols-1'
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
                        className="relative flex h-full min-h-[220px] items-center justify-center overflow-hidden rounded-2xl border border-[#263449] bg-[#050B18]"
                      >
                        {hasLiveVideo ? (
                          <StreamVideo
                            stream={peerStream}
                            muted
                            className={`h-full w-full ${peer.screenSharing ? 'object-contain bg-black' : 'object-cover'}`}
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center p-6 text-center">
                            <AvatarBadge
                              src={peer.avatar}
                              name={peer.name}
                              sizeClass="h-24 w-24 text-2xl"
                            />
                            <p className="mt-3 text-sm font-bold text-[#FFFFFF]">{peer.name}</p>
                            <p className="mt-1 text-xs text-[#A1AAB8]">
                              {peer.videoOff ? 'Camera Off' : 'Connecting video...'}
                            </p>
                          </div>
                        )}

                        <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-xl border border-[#263449] bg-[#101827]/95 px-3 py-1.5 text-xs font-semibold text-[#FFFFFF]">
                          <AvatarBadge
                            src={peer.avatar}
                            name={peer.name}
                            sizeClass="h-5 w-5 text-[9px]"
                          />
                          <span>{peer.name}</span>
                          {peer.screenSharing && (
                            <span className="rounded bg-[#071f17] px-1.5 py-0.5 text-[9px] text-emerald-300">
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

              {/* Local Self-Preview PiP */}
              <div className="absolute bottom-4 right-4 z-20 h-32 w-24 overflow-hidden rounded-2xl border-2 border-[#008CFF] bg-[#050B18] shadow-xl sm:h-40 sm:w-56">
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
                      sizeClass="h-11 w-11 text-xs"
                    />
                    <span className="mt-1.5 text-[10px] font-semibold text-[#A1AAB8]">
                      Camera Off
                    </span>
                  </div>
                )}
                <div className="absolute bottom-1.5 left-2 flex items-center gap-1 rounded-md border border-[#263449] bg-[#050B18]/95 px-1.5 py-0.5 text-[10px] font-semibold text-[#FFFFFF]">
                  <span>{isScreenSharing ? 'Screen' : 'You'}</span>
                  {isMuted && <MicOff className="h-2.5 w-2.5 text-red-400" />}
                </div>
              </div>

              {audioSettingsOpen && (
                <AudioControlsPanel
                  isSpeakerOff={isSpeakerOff}
                  onToggleSpeaker={onToggleSpeaker}
                  remoteVolume={remoteVolume}
                  onVolumeChange={setRemoteVolume}
                  audioInputDevices={audioInputDevices}
                  selectedAudioInputId={selectedAudioInputId}
                  onSelectAudioInput={switchAudioInput}
                  noiseReductionMode={noiseReductionMode}
                  onChangeNoiseReductionMode={setNoiseReductionMode}
                  audioProcessingInfo={audioProcessingInfo}
                  localStream={localStream}
                  isMuted={isMuted}
                  audioOutputDevices={audioOutputDevices}
                  selectedAudioOutputId={selectedAudioOutputId}
                  onSelectAudioOutput={setSelectedAudioOutputId}
                  audioOutputSupported={audioOutputSupported}
                  onClose={() => setAudioSettingsOpen(false)}
                />
              )}
            </div>

            {/* Live Video Call Filter Picker Panel */}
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

            {/* Bottom Call Controls */}
            <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[#263449] bg-[#050B18] px-3 py-3 sm:gap-2.5 sm:py-3.5">
              <button
                type="button"
                onClick={onToggleMute}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  isMuted
                    ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                    : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF] hover:bg-[#0B1A33]'
                }`}
              >
                {isMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                <span className="hidden sm:inline">{isMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleVideo}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  isVideoOff
                    ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                    : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF] hover:bg-[#0B1A33]'
                }`}
              >
                {isVideoOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
                <span className="hidden sm:inline">{isVideoOff ? 'Cam On' : 'Cam Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => setFilterPanelOpen((v) => !v)}
                disabled={isScreenSharing}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors disabled:opacity-40 ${
                  filterPanelOpen || activeFilter !== 'none'
                    ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                    : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF] hover:bg-[#0B1A33]'
                }`}
                title="Video filters & face effects"
              >
                <Sparkles className="h-4 w-4 text-[#00D4FF]" />
                <span className="hidden sm:inline">Filters</span>
              </button>

              <button
                type="button"
                onClick={onToggleScreenShare}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  isScreenSharing
                    ? 'border-emerald-500/50 bg-[#071f17] text-emerald-200'
                    : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF] hover:bg-[#0B1A33]'
                }`}
                title={isScreenSharing ? 'Stop Sharing Screen' : 'Share Screen'}
              >
                {isScreenSharing ? (
                  <MonitorOff className="h-4 w-4" />
                ) : (
                  <MonitorUp className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {isScreenSharing ? 'Stop Share' : 'Share'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleSpeaker}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  isSpeakerOff
                    ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                    : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF] hover:bg-[#0B1A33]'
                }`}
                title={isSpeakerOff ? 'Turn Speaker On' : 'Mute Speaker'}
              >
                {isSpeakerOff ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => setAudioSettingsOpen((v) => !v)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  audioSettingsOpen
                    ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                    : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF] hover:bg-[#0B1A33]'
                }`}
                title="Audio device & volume controls"
              >
                <SlidersHorizontal className="h-4 w-4" />
              </button>

              {canSwitchCamera && !isScreenSharing && (
                <button
                  type="button"
                  onClick={onSwitchCamera}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#263449] bg-[#131D2D] px-3 py-2 text-xs font-bold text-[#FFFFFF] transition-colors hover:border-[#008CFF] hover:bg-[#0B1A33]"
                  title="Switch Front/Back Camera"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={onEndCall}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-700 px-4 py-2 text-xs font-bold text-[#FFFFFF] transition-colors hover:bg-red-600"
              >
                <PhoneOff className="h-4 w-4" />
                <span>End</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Call Error / Ended Status Banner (always visible for BOTH voice & video!) */}
      {(callState === 'error' || callState === 'disconnected') && (callError || statusNote) && (
        <div className="fixed bottom-4 right-4 z-[75] w-[calc(100vw-2rem)] max-w-sm animate-scale-pop">
          <div
            role="alert"
            className={`flex items-start justify-between gap-3 rounded-2xl border p-4 shadow-2xl ${
              callState === 'error'
                ? 'border-red-500/55 bg-[#1c090c] text-red-100'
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

      {/* Persistent Floating Call Widget (Voice Calls & Minimized Video Calls) */}
      {showFloatingWidget && (
        <div className="fixed bottom-3 right-3 z-[65] max-w-[calc(100vw-1.5rem)] pb-[env(safe-area-inset-bottom)] sm:bottom-4 sm:right-4 sm:max-w-sm">
          {widgetCollapsed ? (
            <div className="animate-scale-pop flex items-center gap-2 rounded-2xl border border-[#008CFF] bg-[#101827] px-3 py-2.5">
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
              >
                <p className="truncate text-[11px] font-bold text-[#FFFFFF]">
                  {callType === 'video' ? 'Video' : 'Voice'} · {statusLabel}
                </p>
                <p className="truncate text-[10px] text-[#A1AAB8]">
                  {activeCallRoomTitle || 'Active Call'}
                </p>
              </button>

              <div className="ml-1 flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                    isMuted
                      ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                      : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF]'
                  }`}
                >
                  {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border ${
                    isSpeakerOff
                      ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                      : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF]'
                  }`}
                >
                  {isSpeakerOff ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
                {activeCallRoomId && (!isOnCallRoom || theaterMinimized) && (
                  <button
                    type="button"
                    onClick={handleReturnToCall}
                    className="btn-primary inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold"
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWidgetCollapsed(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#263449] bg-[#131D2D] text-[#A1AAB8]"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onEndCall}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/50 bg-red-700 text-white"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="animate-scale-pop relative w-[308px] max-w-full overflow-hidden rounded-2xl border border-[#008CFF] bg-[#101827] p-3.5 sm:w-[348px] sm:p-4">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative flex shrink-0 items-center -space-x-2">
                    {(remoteParticipants.length > 0 ? remoteParticipants : [user])
                      .slice(0, 3)
                      .map((p) => (
                        <AvatarBadge
                          key={p?.id || 'me'}
                          src={p?.avatar}
                          name={p?.name}
                          sizeClass="h-9 w-9 text-xs ring-2 ring-[#101827]"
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
                      <p className="truncate text-xs font-bold text-[#FFFFFF]">
                        {remoteParticipants.length > 0
                          ? remoteParticipants.map((p) => p.name).join(', ')
                          : 'Calling squad...'}
                      </p>
                    </div>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-[11px] text-[#00B7FF]">
                      {effectiveStatus === 'reconnecting' && (
                        <RefreshCw className="h-3 w-3 shrink-0 animate-spin text-amber-300" />
                      )}
                      <span>{statusLabel}</span>
                      {activeCallRoomTitle && (
                        <span className="truncate font-sans text-[#A1AAB8]">
                          · {activeCallRoomTitle}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {activeCallRoomId && (!isOnCallRoom || theaterMinimized) && callType === 'video' && (
                    <button
                      type="button"
                      onClick={handleReturnToCall}
                      title="Expand Video Call"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#263449] bg-[#131D2D] text-[#00D4FF] hover:border-[#008CFF] hover:text-white"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWidgetCollapsed(true)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#263449] bg-[#131D2D] text-[#A1AAB8] hover:border-[#008CFF] hover:text-white"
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

              {callType === 'video' && (
                <div className="relative mt-3 aspect-video w-full overflow-hidden rounded-xl border border-[#263449] bg-[#050B18]">
                  {primaryRemoteHasVideo ? (
                    <StreamVideo
                      stream={primaryRemoteStream}
                      muted
                      className="h-full w-full object-cover"
                    />
                  ) : localStream && !isVideoOff ? (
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
                    </div>
                  )}
                </div>
              )}

              {/* Voice Call Volume & Audio Device Controls */}
              {callType === 'voice' && (
                <div className="mt-3 space-y-2 rounded-xl border border-[#1B263B] bg-[#050B18] p-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onToggleSpeaker}
                      className="text-[#A1AAB8] hover:text-white"
                      title={isSpeakerOff ? 'Unmute speaker' : 'Mute speaker'}
                    >
                      {isSpeakerOff ? (
                        <VolumeX className="h-4 w-4 text-red-400" />
                      ) : (
                        <Volume2 className="h-4 w-4 text-emerald-400" />
                      )}
                    </button>
                    <input
                      type="range"
                      aria-label="Call speaker volume"
                      min={0}
                      max={1}
                      step={0.05}
                      value={isSpeakerOff ? 0 : remoteVolume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setRemoteVolume(v);
                        if (v > 0 && isSpeakerOff) onToggleSpeaker();
                      }}
                      className="cinema-slider flex-1 cursor-pointer"
                    />
                    <span className="w-8 text-right font-mono text-[10px] text-[#A1AAB8]">
                      {isSpeakerOff ? '0%' : `${Math.round(remoteVolume * 100)}%`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {NOISE_MODE_OPTIONS.map((opt) => {
                      const selected = noiseReductionMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.hint}
                          onClick={() => setNoiseReductionMode?.(opt.id)}
                          className={`rounded-lg border px-1.5 py-1 text-[9px] font-bold transition-colors ${
                            selected
                              ? 'border-[#00B7FF] bg-[#008CFF] text-white'
                              : 'border-[#263449] bg-[#101827] text-[#A1AAB8] hover:border-[#008CFF] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {audioProcessingInfo?.available && (
                    <div className="flex flex-wrap gap-1">
                      {[
                        { label: 'AEC', title: 'Echo Cancellation', active: audioProcessingInfo.echoCancellation },
                        { label: 'NS', title: 'Noise Suppression', active: audioProcessingInfo.noiseSuppression },
                        { label: 'AGC', title: 'Auto Gain Control', active: audioProcessingInfo.autoGainControl },
                        ...(audioProcessingInfo.highPassActive
                          ? [{ label: 'Filter', title: 'Voice-Band Filter & Soft Expander', active: true }]
                          : []),
                      ].map((item) => (
                        <span
                          key={item.label}
                          title={`${item.title}: ${item.active ? 'ON' : 'Unavailable'}`}
                          className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${
                            item.active
                              ? 'border-emerald-500/45 bg-[#071f17] text-emerald-300'
                              : 'border-[#263449] bg-[#101827] text-[#8896AB]'
                          }`}
                        >
                          {item.label}: {item.active ? 'ON' : 'N/A'}
                        </span>
                      ))}
                    </div>
                  )}

                  {audioProcessingInfo?.warnings?.length > 0 && (
                    <p className="text-[10px] leading-snug text-amber-300">
                      {audioProcessingInfo.warnings[0]}
                    </p>
                  )}

                  {audioInputDevices?.length > 0 && (
                    <select
                      aria-label="Select microphone input device"
                      value={selectedAudioInputId}
                      onChange={(e) => switchAudioInput?.(e.target.value)}
                      className="input-field w-full rounded-lg px-2 py-1.5 text-[10px]"
                    >
                      <option value="">Default Microphone</option>
                      {audioInputDevices.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Mic ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  )}

                  {audioOutputSupported && audioOutputDevices.length > 0 && (
                    <select
                      aria-label="Select audio output device"
                      value={selectedAudioOutputId}
                      onChange={(e) => setSelectedAudioOutputId(e.target.value)}
                      className="input-field w-full rounded-lg px-2 py-1.5 text-[10px]"
                    >
                      <option value="">Default Audio Output</option>
                      {audioOutputDevices.map((dev, idx) => (
                        <option key={dev.deviceId || idx} value={dev.deviceId}>
                          {dev.label || `Speaker ${idx + 1}`}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {(callError || (statusNote && effectiveStatus !== 'connected')) && (
                <p className="mt-2.5 rounded-lg border border-[#263449] bg-[#050B18] px-2.5 py-1.5 text-[11px] text-[#A1AAB8]">
                  {callError || statusNote}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                    isMuted
                      ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                      : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF]'
                  }`}
                >
                  {isMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>{isMuted ? 'Unmute' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                    isSpeakerOff
                      ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                      : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF]'
                  }`}
                >
                  {isSpeakerOff ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  <span>{isSpeakerOff ? 'Spk Off' : 'Speaker'}</span>
                </button>

                {callType === 'video' && (
                  <button
                    type="button"
                    onClick={onToggleVideo}
                    className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                      isVideoOff
                        ? 'border-red-500/50 bg-[#1c090c] text-red-200'
                        : 'border-[#263449] bg-[#131D2D] text-[#FFFFFF] hover:border-[#008CFF]'
                    }`}
                  >
                    {isVideoOff ? (
                      <VideoOff className="h-3.5 w-3.5" />
                    ) : (
                      <Video className="h-3.5 w-3.5" />
                    )}
                    <span>{isVideoOff ? 'Cam On' : 'Cam Off'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onEndCall}
                  className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl border border-red-500/50 bg-red-700 px-2.5 py-1.5 text-[11px] font-bold text-[#FFFFFF] hover:bg-red-600"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                  <span>End</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
