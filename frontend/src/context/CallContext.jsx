import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import api from '../services/api';
import { getSocket } from '../services/socket';
import { useAuth } from './AuthContext';
import { createVideoFilterProcessor, DEFAULT_FILTER_ADJUSTMENTS } from '../utils/videoFilters';
import {
  DEFAULT_NOISE_REDUCTION_MODE,
  NOISE_REDUCTION_MODES,
  acquireOptimizedCallMedia,
  acquireProcessedAudioStream,
  configureAudioSenderParameters,
  createVoiceAudioProcessor,
  findSenderByKind,
  getAudioProcessingStatus,
  mergeUniqueTrackIntoStream,
  stopMediaStreamTracks,
  tuneOpusAudioSdp,
  verifyAndEnforceAudioConstraints,
} from '../utils/audioUtils';

const NOISE_MODE_STORAGE_KEY = 'cinova_noise_reduction_mode';

const loadSavedNoiseReductionMode = () => {
  try {
    const saved = localStorage.getItem(NOISE_MODE_STORAGE_KEY);
    if (saved && NOISE_REDUCTION_MODES.includes(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_NOISE_REDUCTION_MODE;
};

const CallContext = createContext(null);

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

const getInitialIceServers = () => {
  const servers = [...DEFAULT_ICE_SERVERS];
  const turnUrl = import.meta.env.VITE_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: import.meta.env.VITE_TURN_USERNAME || undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
};

const getMediaErrorMessage = (err, callType) => {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'Camera/microphone access requires a secure connection (HTTPS or localhost) in your browser.';
  }

  const name = err?.name || '';
  const deviceLabel = callType === 'video' ? 'camera and microphone' : 'microphone';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return `Permission to access your ${deviceLabel} was denied. Click the lock/site-settings icon in your browser address bar to allow access and try again.`;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return `No ${deviceLabel} was found on this device. Connect a device and try again.`;
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return `Your ${deviceLabel} is currently busy in another app or tab. Close the other app and try again.`;
  }
  if (name === 'OverconstrainedError') {
    return 'Selected camera settings are not supported on this device.';
  }
  return err?.message || `Unable to access your ${deviceLabel}.`;
};

const startToneLoop = (mode) => {
  if (typeof window === 'undefined') return () => {};
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return () => {};

  let stopped = false;
  let timer = null;
  let ctx = null;

  const playPulse = () => {
    if (stopped) return;
    try {
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(mode === 'incoming' ? 520 : 440, now);
      if (mode === 'incoming') {
        osc.frequency.setValueAtTime(660, now + 0.16);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.035, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    } catch {
      // Ignore autoplay-blocked audio context
    }
  };

  playPulse();
  timer = setInterval(playPulse, mode === 'incoming' ? 1800 : 2400);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (ctx) {
      ctx.close().catch(() => {});
    }
  };
};

export const ACTIVE_CALL_STATES = [
  'calling',
  'ringing',
  'connecting',
  'connected',
  'reconnecting',
];

export function CallProvider({ children }) {
  const { user } = useAuth();

  const [callState, setCallState] = useState('idle');
  const [callType, setCallType] = useState('voice'); // 'voice' | 'video'
  const [activeCallId, setActiveCallId] = useState(null);
  const [activeCallRoomId, setActiveCallRoomId] = useState(null);
  const [activeCallRoomTitle, setActiveCallRoomTitle] = useState('');
  const [incomingCall, setIncomingCall] = useState(null);
  const [activeCallsByRoom, setActiveCallsByRoom] = useState({});
  const [participants, setParticipants] = useState([]);
  const [remoteStreams, setRemoteStreams] = useState({});
  const [localStream, setLocalStream] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoOff, setIsVideoOff] = useState(false);
  const [isSpeakerOff, setIsSpeakerOff] = useState(false);
  const [remoteVolume, setRemoteVolume] = useState(1);
  const [audioOutputDevices, setAudioOutputDevices] = useState([]);
  const [selectedAudioOutputId, setSelectedAudioOutputId] = useState('');
  const [audioOutputSupported, setAudioOutputSupported] = useState(false);
  const [audioInputDevices, setAudioInputDevices] = useState([]);
  const [selectedAudioInputId, setSelectedAudioInputId] = useState('');
  const [noiseReductionMode, setNoiseReductionModeState] = useState(loadSavedNoiseReductionMode);
  const [audioProcessingInfo, setAudioProcessingInfo] = useState(() =>
    getAudioProcessingStatus(null, { noiseReductionMode: loadSavedNoiseReductionMode() })
  );
  const [audioBlocked, setAudioBlocked] = useState(false);

  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [activeFilter, setActiveFilter] = useState('none');
  const [filterIntensity, setFilterIntensityState] = useState(0.8);
  const [filterAdjustments, setFilterAdjustmentsState] = useState({ ...DEFAULT_FILTER_ADJUSTMENTS });
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);

  const [facingMode, setFacingMode] = useState('user');
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [callError, setCallError] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [socketConnected, setSocketConnected] = useState(() =>
    Boolean(getSocket()?.connected)
  );
  const [theaterMinimized, setTheaterMinimized] = useState(false);
  const [widgetCollapsed, setWidgetCollapsed] = useState(false);
  const [isRoomFullscreen, setIsRoomFullscreen] = useState(false);

  const activeCallIdRef = useRef(null);
  const activeCallRoomIdRef = useRef(null);
  const callStateRef = useRef('idle');
  const callTypeRef = useRef('voice');
  const rawCameraStreamRef = useRef(null); // Original getUserMedia stream
  const localStreamRef = useRef(null); // Stream currently displayed/sent (camera or filtered or screen)
  const screenStreamRef = useRef(null);
  const filterProcessorRef = useRef(null);
  const audioProcessorRef = useRef(null);
  const cleaningUpRef = useRef(false);
  const recoverMicRef = useRef(null);
  const activeFilterRef = useRef('none');
  const filterIntensityRef = useRef(0.8);
  const filterAdjustmentsRef = useRef({ ...DEFAULT_FILTER_ADJUSTMENTS });
  const isMutedRef = useRef(false);
  const isVideoOffRef = useRef(false);
  const isScreenSharingRef = useRef(false);
  const selectedAudioInputIdRef = useRef('');
  const noiseReductionModeRef = useRef(loadSavedNoiseReductionMode());
  const iceServersRef = useRef(getInitialIceServers());
  const peersRef = useRef(new Map());
  const pendingIceRef = useRef(new Map());
  const pendingSignalsRef = useRef([]); // Buffers early offers/answers/ICE before callId ack finishes
  const iceRestartTimersRef = useRef(new Map());
  const connectedAtRef = useRef(null);
  const disconnectResetTimerRef = useRef(null);
  const startingCallLockRef = useRef(false);
  const lastCallRequestRef = useRef(null);

  useEffect(() => { activeCallIdRef.current = activeCallId; }, [activeCallId]);
  useEffect(() => { activeCallRoomIdRef.current = activeCallRoomId; }, [activeCallRoomId]);
  useEffect(() => { callStateRef.current = callState; }, [callState]);
  useEffect(() => { callTypeRef.current = callType; }, [callType]);
  useEffect(() => { activeFilterRef.current = activeFilter; }, [activeFilter]);
  useEffect(() => { filterIntensityRef.current = filterIntensity; }, [filterIntensity]);
  useEffect(() => { filterAdjustmentsRef.current = filterAdjustments; }, [filterAdjustments]);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  useEffect(() => { isVideoOffRef.current = isVideoOff; }, [isVideoOff]);
  useEffect(() => { isScreenSharingRef.current = isScreenSharing; }, [isScreenSharing]);
  useEffect(() => { selectedAudioInputIdRef.current = selectedAudioInputId; }, [selectedAudioInputId]);
  useEffect(() => { noiseReductionModeRef.current = noiseReductionMode; }, [noiseReductionMode]);

  // Fetch server-configured ICE/TURN servers when logged in
  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .get('/calls/ice-servers')
      .then(({ data }) => {
        if (active && Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          iceServersRef.current = data.iceServers;
        }
      })
      .catch(() => {
        // Fallback STUN servers remain active
      });
    return () => {
      active = false;
    };
  }, [user]);

  const refreshMediaDevices = useCallback(async () => {
    const isTouchMobile =
      typeof navigator !== 'undefined' &&
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

    const canSetSink =
      typeof HTMLMediaElement !== 'undefined' &&
      typeof HTMLMediaElement.prototype.setSinkId === 'function';
    setAudioOutputSupported(canSetSink);

    try {
      const devices = await navigator.mediaDevices?.enumerateDevices?.();
      const videoInputs = (devices || []).filter((d) => d.kind === 'videoinput');
      const audioInputs = (devices || []).filter((d) => d.kind === 'audioinput');
      const audioOutputs = (devices || []).filter((d) => d.kind === 'audiooutput');
      setCanSwitchCamera(videoInputs.length > 1 || isTouchMobile);
      setAudioInputDevices(audioInputs);
      setAudioOutputDevices(audioOutputs);
      // Clear stale selected microphone ID if that device (e.g. Bluetooth headset) disconnected
      if (
        selectedAudioInputIdRef.current &&
        audioInputs.length > 0 &&
        !audioInputs.some((d) => d.deviceId === selectedAudioInputIdRef.current)
      ) {
        selectedAudioInputIdRef.current = '';
        setSelectedAudioInputId('');
      }
    } catch {
      setCanSwitchCamera(isTouchMobile);
    }
  }, []);

  useEffect(() => {
    refreshMediaDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshMediaDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshMediaDevices);
    };
  }, [refreshMediaDevices]);

  // Call duration timer while connected
  useEffect(() => {
    if (callState !== 'connected' && callState !== 'reconnecting') {
      if (callState === 'idle' || callState === 'calling' || callState === 'ringing') {
        connectedAtRef.current = null;
        setCallDuration(0);
      }
      return;
    }

    if (!connectedAtRef.current) {
      connectedAtRef.current = Date.now();
    }

    const interval = setInterval(() => {
      setCallDuration(Math.floor((Date.now() - connectedAtRef.current) / 1000));
    }, 1000);

    return () => clearInterval(interval);
  }, [callState]);

  // Audio ringtones
  useEffect(() => {
    if (incomingCall) {
      return startToneLoop('incoming');
    }
    if (callState === 'calling' || callState === 'ringing') {
      return startToneLoop('outgoing');
    }
    return undefined;
  }, [incomingCall, callState]);

  const destroyAudioProcessor = useCallback(() => {
    if (audioProcessorRef.current) {
      audioProcessorRef.current.destroy();
      audioProcessorRef.current = null;
    }
  }, []);

  const getActiveAudioTracks = useCallback(() => {
    if (audioProcessorRef.current?.outputTrack?.readyState === 'live') {
      return [audioProcessorRef.current.outputTrack];
    }
    return rawCameraStreamRef.current?.getAudioTracks?.().filter((t) => t.readyState !== 'ended') || [];
  }, []);

  const replaceAudioTrackOnPeers = useCallback(async (track) => {
    const voiceOnly = callTypeRef.current !== 'video';
    for (const pc of peersRef.current.values()) {
      try {
        const sender = findSenderByKind(pc, 'audio');
        if (sender && track) {
          await sender.replaceTrack(track);
        } else if (!sender && track && localStreamRef.current) {
          pc.addTrack(track, localStreamRef.current);
        }
        await configureAudioSenderParameters(pc, { voiceOnly });
      } catch (err) {
        console.warn('[WebRTC] replaceAudioTrack warning:', err?.message);
      }
    }
  }, []);

  const replaceVideoTrackOnPeers = useCallback(async (track) => {
    for (const pc of peersRef.current.values()) {
      try {
        const sender = findSenderByKind(pc, 'video');
        if (sender && track) {
          await sender.replaceTrack(track);
        }
      } catch (err) {
        console.warn('[WebRTC] replaceTrack warning:', err?.message);
      }
    }
  }, []);

  const attachAudioRecoveryListener = useCallback((rawTrack) => {
    if (!rawTrack) return;
    rawTrack.onended = () => {
      if (cleaningUpRef.current) return;
      if (!ACTIVE_CALL_STATES.includes(callStateRef.current)) return;
      // Microphone unexpectedly ended (e.g. Bluetooth headset disconnected on mobile)
      selectedAudioInputIdRef.current = '';
      setSelectedAudioInputId('');
      recoverMicRef.current?.('');
    };
  }, []);

  const buildProcessedLocalStream = useCallback(
    async (rawStream, modeOverride = null) => {
      const mode = modeOverride || noiseReductionModeRef.current;
      destroyAudioProcessor();

      const rawAudioTrack = rawStream?.getAudioTracks?.()[0];
      if (rawAudioTrack) {
        rawAudioTrack.enabled = !isMutedRef.current;
        attachAudioRecoveryListener(rawAudioTrack);
      }

      let outgoingAudioTrack = rawAudioTrack || null;
      let highPassActive = false;
      let softExpanderActive = false;

      if (rawAudioTrack) {
        const proc = await createVoiceAudioProcessor(rawStream, { noiseReductionMode: mode });
        if (proc && proc.outputTrack) {
          proc.setEnabled(!isMutedRef.current);
          audioProcessorRef.current = proc;
          outgoingAudioTrack = proc.outputTrack;
          highPassActive = true;
          softExpanderActive = true;
        }
      }

      const videoTracks = rawStream?.getVideoTracks?.() || [];
      const outgoingTracks = [];
      if (outgoingAudioTrack) outgoingTracks.push(outgoingAudioTrack);
      videoTracks.forEach((t) => outgoingTracks.push(t));

      const outgoingStream = new MediaStream(outgoingTracks);
      // Read hardware/browser settings from rawStream (destination tracks do not expose EC/NS/AGC)
      const status = getAudioProcessingStatus(rawStream, {
        noiseReductionMode: mode,
        highPassActive,
        softExpanderActive,
      });

      return { outgoingStream, status };
    },
    [attachAudioRecoveryListener, destroyAudioProcessor]
  );

  const destroyFilterProcessor = useCallback(() => {
    if (filterProcessorRef.current) {
      filterProcessorRef.current.destroy();
      filterProcessorRef.current = null;
    }
  }, []);

  const cleanupMediaAndPeers = useCallback(() => {
    cleaningUpRef.current = true;
    for (const timer of iceRestartTimersRef.current.values()) {
      clearTimeout(timer);
    }
    iceRestartTimersRef.current.clear();

    for (const pc of peersRef.current.values()) {
      try {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.onnegotiationneeded = null;
        pc.getSenders?.().forEach((sender) => {
          try {
            sender.track?.stop?.();
          } catch {
            // ignore
          }
        });
        pc.close();
      } catch {
        // ignore
      }
    }
    peersRef.current.clear();
    pendingIceRef.current.clear();
    pendingSignalsRef.current = [];

    destroyFilterProcessor();
    destroyAudioProcessor();

    if (screenStreamRef.current) {
      stopMediaStreamTracks(screenStreamRef.current);
      screenStreamRef.current = null;
    }

    if (rawCameraStreamRef.current) {
      rawCameraStreamRef.current.getAudioTracks().forEach((t) => {
        t.onended = null;
      });
      stopMediaStreamTracks(rawCameraStreamRef.current);
      rawCameraStreamRef.current = null;
    }

    if (localStreamRef.current) {
      stopMediaStreamTracks(localStreamRef.current);
      localStreamRef.current = null;
    }

    // Stop any remaining remote media tracks so no audio can leak after leaving a call
    setRemoteStreams((prev) => {
      Object.values(prev || {}).forEach((st) => stopMediaStreamTracks(st));
      return {};
    });

    setLocalStream(null);
    setAudioProcessingInfo(
      getAudioProcessingStatus(null, { noiseReductionMode: noiseReductionModeRef.current })
    );
    setParticipants([]);
    setIsMuted(false);
    setIsVideoOff(false);
    setIsScreenSharing(false);
    setActiveFilter('none');
    setFilterPanelOpen(false);
    setAudioBlocked(false);
    setTheaterMinimized(false);
    setWidgetCollapsed(false);
    startingCallLockRef.current = false;
  }, [destroyAudioProcessor, destroyFilterProcessor]);

  const scheduleIdleReset = useCallback((delayMs = 2800) => {
    if (disconnectResetTimerRef.current) {
      clearTimeout(disconnectResetTimerRef.current);
    }
    disconnectResetTimerRef.current = setTimeout(() => {
      setCallState((prev) => (prev === 'disconnected' || prev === 'error' ? 'idle' : prev));
      setCallError('');
      setStatusNote('');
      setActiveCallId(null);
      setActiveCallRoomId(null);
      setActiveCallRoomTitle('');
    }, delayMs);
  }, []);

  useEffect(() => {
    if (!user) {
      if (disconnectResetTimerRef.current) clearTimeout(disconnectResetTimerRef.current);
      cleanupMediaAndPeers();
      setActiveCallId(null);
      setActiveCallRoomId(null);
      setActiveCallRoomTitle('');
      setIncomingCall(null);
      setActiveCallsByRoom({});
      setCallState('idle');
      setCallError('');
      setStatusNote('');
    }
  }, [user, cleanupMediaAndPeers]);

  useEffect(() => {
    return () => {
      if (disconnectResetTimerRef.current) clearTimeout(disconnectResetTimerRef.current);
      if (activeCallIdRef.current) {
        getSocket()?.emit('call:end', { callId: activeCallIdRef.current });
      }
      cleanupMediaAndPeers();
    };
  }, [cleanupMediaAndPeers]);

  const acquireLocalMedia = useCallback(
    async (type, requestedFacing = 'user') => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera/microphone access requires HTTPS or localhost.');
      }

      cleaningUpRef.current = true;
      destroyAudioProcessor();

      // Stop any stale local tracks before acquiring a fresh stream (prevents duplicate mic captures)
      if (rawCameraStreamRef.current) {
        rawCameraStreamRef.current.getAudioTracks().forEach((t) => {
          t.onended = null;
        });
        stopMediaStreamTracks(rawCameraStreamRef.current);
        rawCameraStreamRef.current = null;
      }
      if (localStreamRef.current) {
        stopMediaStreamTracks(localStreamRef.current);
        localStreamRef.current = null;
      }

      const { stream: rawStream, fallbackNotice } = await acquireOptimizedCallMedia(type, {
        requestedFacing,
        deviceId: selectedAudioInputIdRef.current,
        noiseReductionMode: noiseReductionModeRef.current,
      });

      if (fallbackNotice) {
        setCallError(fallbackNotice);
      }

      cleaningUpRef.current = false;

      const { outgoingStream, status } = await buildProcessedLocalStream(
        rawStream,
        noiseReductionModeRef.current
      );

      const hasVideo = rawStream.getVideoTracks().length > 0;
      rawCameraStreamRef.current = rawStream;
      localStreamRef.current = outgoingStream;
      setLocalStream(outgoingStream);
      setAudioProcessingInfo(status);
      setIsMuted(Boolean(isMutedRef.current));
      setIsVideoOff(!hasVideo);

      refreshMediaDevices();
      return outgoingStream;
    },
    [buildProcessedLocalStream, destroyAudioProcessor, refreshMediaDevices]
  );

  const flushPendingIceCandidates = useCallback(async (peerUserId, pc) => {
    const queue = pendingIceRef.current.get(peerUserId);
    if (!queue || queue.length === 0) return;
    pendingIceRef.current.delete(peerUserId);

    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    }
  }, []);

  const triggerIceRestart = useCallback(async (peerUserId, pc, callIdForPc) => {
    const socket = getSocket();
    if (!socket?.connected || !pc || pc.signalingState !== 'stable') return;
    try {
      const voiceOnly = callTypeRef.current !== 'video';
      const offer = await pc.createOffer({
        iceRestart: true,
        offerToReceiveAudio: true,
        offerToReceiveVideo: !voiceOnly,
      });
      const tunedOffer = {
        type: offer.type,
        sdp: tuneOpusAudioSdp(offer.sdp, { voiceOnly }),
      };
      await pc.setLocalDescription(tunedOffer);
      socket.emit('call:offer', {
        callId: callIdForPc,
        targetUserId: Number(peerUserId),
        sdp: tunedOffer,
        iceRestart: true,
      });
    } catch (err) {
      console.warn('[WebRTC] ICE restart offer failed:', err?.message);
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerUserId, callIdForPc) => {
      const uid = Number(peerUserId);
      const existing = peersRef.current.get(uid);
      if (existing) {
        return existing;
      }

      const pc = new RTCPeerConnection({
        iceServers: iceServersRef.current,
        iceCandidatePoolSize: 4,
      });

      if (localStreamRef.current) {
        const addedKinds = new Set();
        localStreamRef.current.getTracks().forEach((track) => {
          // Guarantee at most one track per kind (prevents duplicate audio transmission)
          if (addedKinds.has(track.kind)) return;
          if (track.kind === 'audio') {
            track.enabled = !isMutedRef.current;
          }
          addedKinds.add(track.kind);
          pc.addTrack(track, localStreamRef.current);
        });
        configureAudioSenderParameters(pc, { voiceOnly: callTypeRef.current !== 'video' });
      }

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const socket = getSocket();
        socket?.emit('call:ice_candidate', {
          callId: callIdForPc,
          targetUserId: uid,
          candidate: event.candidate,
        });
      };

      pc.ontrack = (event) => {
        const track = event.track;
        if (!track) return;
        // Deduplicate by track kind so renegotiation never plays duplicate remote audio
        setRemoteStreams((prev) => ({
          ...prev,
          [uid]: mergeUniqueTrackIntoStream(prev[uid], track),
        }));
      };

      const clearRestartTimer = () => {
        const t = iceRestartTimersRef.current.get(uid);
        if (t) {
          clearTimeout(t);
          iceRestartTimersRef.current.delete(uid);
        }
      };

      const handleConnState = () => {
        const pcState = pc.connectionState;
        const iceState = pc.iceConnectionState;
        const isConnected =
          pcState === 'connected' || iceState === 'connected' || iceState === 'completed';
        const isFailed = pcState === 'failed' || iceState === 'failed';
        const isDisconnected = pcState === 'disconnected' || iceState === 'disconnected';

        if (isConnected) {
          clearRestartTimer();
          const sock = getSocket();
          if (sock && !sock.connected) {
            setCallState('reconnecting');
            setStatusNote('Signaling offline — reconnecting...');
          } else {
            setCallState('connected');
            setStatusNote('');
            setCallError((prev) =>
              prev?.includes('Connection lost') || prev?.includes('Network interruption') ? '' : prev
            );
          }
        } else if (isDisconnected) {
          // Grace period: brief network jitter often self-recovers without needing ICE restart
          if (!iceRestartTimersRef.current.has(uid)) {
            const t = setTimeout(() => {
              iceRestartTimersRef.current.delete(uid);
              const curPc = pc.connectionState;
              const curIce = pc.iceConnectionState;
              if (
                curPc === 'disconnected' ||
                curPc === 'failed' ||
                curIce === 'disconnected' ||
                curIce === 'failed'
              ) {
                setCallState('reconnecting');
                setStatusNote('Network unstable — reconnecting call...');
                triggerIceRestart(uid, pc, callIdForPc);
              }
            }, 2200);
            iceRestartTimersRef.current.set(uid, t);
          }
        } else if (isFailed) {
          clearRestartTimer();
          setCallState('reconnecting');
          setStatusNote('Connection interrupted — attempting ICE restart...');
          setCallError('Network interruption detected. Attempting to reconnect...');
          triggerIceRestart(uid, pc, callIdForPc);
        }
      };

      pc.onconnectionstatechange = handleConnState;
      pc.oniceconnectionstatechange = handleConnState;

      peersRef.current.set(uid, pc);
      return pc;
    },
    [triggerIceRestart]
  );

  // Socket.IO signaling listeners
  useEffect(() => {
    if (!user) return undefined;
    const socket = getSocket();
    if (!socket) return undefined;

    setSocketConnected(Boolean(socket.connected));

    const handleConnect = () => {
      setSocketConnected(true);
      if (activeCallIdRef.current && callStateRef.current === 'reconnecting') {
        const hasConnectedPeer = Array.from(peersRef.current.values()).some((pc) => {
          const st = pc.connectionState || pc.iceConnectionState;
          return st === 'connected' || st === 'completed';
        });
        if (hasConnectedPeer) {
          setCallState('connected');
          setStatusNote('');
        }
      }
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
      if (activeCallIdRef.current && ACTIVE_CALL_STATES.includes(callStateRef.current)) {
        setCallState('reconnecting');
        setStatusNote('Signaling disconnected — attempting to reconnect...');
      }
    };

    const handleRoomStatus = (payload) => {
      const rid = Number(payload?.roomId);
      if (!rid) return;
      setActiveCallsByRoom((prev) => ({
        ...prev,
        [rid]: payload.activeCall || null,
      }));
    };

    const handleIncoming = (payload) => {
      if (!payload?.callId) return;

      if (ACTIVE_CALL_STATES.includes(callStateRef.current) || startingCallLockRef.current) {
        socket.emit('call:reject', { callId: payload.callId, reason: 'busy' });
        return;
      }

      if (disconnectResetTimerRef.current) {
        clearTimeout(disconnectResetTimerRef.current);
      }

      setIncomingCall(payload);
      socket.emit('call:ringing', { callId: payload.callId });
    };

    const handleRinging = (payload) => {
      if (payload?.callId !== activeCallIdRef.current) return;
      setCallState((prev) => (prev === 'calling' ? 'ringing' : prev));
      setStatusNote(payload.userName ? `Ringing ${payload.userName}...` : 'Ringing...');
    };

    const handleParticipantJoined = (payload) => {
      if (payload?.callId !== activeCallIdRef.current) return;
      setParticipants(payload.participants || []);
      setCallState((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
      setStatusNote(`Connecting with ${payload.participant?.name || 'participant'}...`);
    };

    const ensureLocalTracksAttached = (pc) => {
      if (!localStreamRef.current) return;
      const existingSenders = pc.getSenders();
      for (const track of localStreamRef.current.getTracks()) {
        if (!existingSenders.some((s) => s.track && s.track.id === track.id)) {
          const sameKindSender = existingSenders.find((s) => s.track && s.track.kind === track.kind);
          if (!sameKindSender) {
            try {
              pc.addTrack(track, localStreamRef.current);
            } catch {
              // ignore duplicate track error
            }
          }
        }
      }
    };

    const handleOffer = async ({ callId, fromUserId, sdp }) => {
      if (!activeCallIdRef.current && startingCallLockRef.current) {
        pendingSignalsRef.current.push({ kind: 'offer', callId, fromUserId, sdp });
        return;
      }
      if (callId !== activeCallIdRef.current) return;
      try {
        const pc = createPeerConnection(fromUserId, callId);
        ensureLocalTracksAttached(pc);
        // Handle glare safely (rollback if we also sent an offer simultaneously)
        if (pc.signalingState === 'have-local-offer') {
          try {
            await pc.setLocalDescription({ type: 'rollback' });
          } catch {
            // ignore if rollback unsupported
          }
        }
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushPendingIceCandidates(Number(fromUserId), pc);
        const answer = await pc.createAnswer();
        const tunedAnswer = {
          type: answer.type,
          sdp: tuneOpusAudioSdp(answer.sdp, { voiceOnly: callTypeRef.current !== 'video' }),
        };
        await pc.setLocalDescription(tunedAnswer);
        configureAudioSenderParameters(pc, { voiceOnly: callTypeRef.current !== 'video' });
        socket.emit('call:answer', {
          callId,
          targetUserId: Number(fromUserId),
          sdp: tunedAnswer,
        });
      } catch (err) {
        console.error('[WebRTC] Failed to handle offer:', err);
        setCallError('Unable to establish media connection. Please retry.');
      }
    };

    const handleAnswer = async ({ callId, fromUserId, sdp }) => {
      if (!activeCallIdRef.current && startingCallLockRef.current) {
        pendingSignalsRef.current.push({ kind: 'answer', callId, fromUserId, sdp });
        return;
      }
      if (callId !== activeCallIdRef.current) return;
      const pc = peersRef.current.get(Number(fromUserId));
      if (!pc || pc.signalingState === 'stable') return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushPendingIceCandidates(Number(fromUserId), pc);
      } catch (err) {
        console.error('[WebRTC] Failed to handle answer:', err);
      }
    };

    const handleIceCandidate = async ({ callId, fromUserId, candidate }) => {
      if (!candidate) return;
      if (!activeCallIdRef.current && startingCallLockRef.current) {
        pendingSignalsRef.current.push({ kind: 'ice', callId, fromUserId, candidate });
        return;
      }
      if (callId !== activeCallIdRef.current) return;
      const uid = Number(fromUserId);
      const pc = peersRef.current.get(uid);
      if (!pc || !pc.remoteDescription) {
        const list = pendingIceRef.current.get(uid) || [];
        list.push(candidate);
        pendingIceRef.current.set(uid, list);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE candidate
      }
    };

    const handleMediaState = ({ callId, userId: peerUid, muted, videoOff, screenSharing }) => {
      if (callId !== activeCallIdRef.current) return;
      setParticipants((prev) =>
        prev.map((p) =>
          Number(p.id) === Number(peerUid)
            ? {
                ...p,
                muted: muted !== undefined ? Boolean(muted) : p.muted,
                videoOff: videoOff !== undefined ? Boolean(videoOff) : p.videoOff,
                screenSharing:
                  screenSharing !== undefined ? Boolean(screenSharing) : p.screenSharing,
              }
            : p
        )
      );
    };

    const handleRejected = ({ callId, userName, reason }) => {
      if (callId !== activeCallIdRef.current) return;
      if (reason === 'busy') {
        setStatusNote(`${userName || 'User'} is in another call.`);
      } else {
        setStatusNote(`${userName || 'Participant'} declined the call.`);
      }
    };

    const handleParticipantLeft = ({
      callId,
      userId: leftUid,
      userName,
      participants: nextList,
    }) => {
      if (callId !== activeCallIdRef.current) return;
      const uid = Number(leftUid);
      const restartT = iceRestartTimersRef.current.get(uid);
      if (restartT) {
        clearTimeout(restartT);
        iceRestartTimersRef.current.delete(uid);
      }
      pendingIceRef.current.delete(uid);

      const pc = peersRef.current.get(uid);
      if (pc) {
        pc.ontrack = null;
        pc.onicecandidate = null;
        pc.onconnectionstatechange = null;
        pc.oniceconnectionstatechange = null;
        pc.close();
        peersRef.current.delete(uid);
      }
      setRemoteStreams((prev) => {
        const next = { ...prev };
        if (next[uid]) stopMediaStreamTracks(next[uid]);
        delete next[uid];
        return next;
      });
      setParticipants(nextList || []);
      setStatusNote(`${userName || 'Participant'} left the call.`);
    };

    const handleEnded = ({ callId, roomId: endedRoomId, reason, endedBy }) => {
      setIncomingCall((prev) => (prev?.callId === callId ? null : prev));
      if (endedRoomId) {
        setActiveCallsByRoom((prev) => ({
          ...prev,
          [Number(endedRoomId)]: null,
        }));
      }

      if (callId !== activeCallIdRef.current) return;
      cleanupMediaAndPeers();
      setCallState('disconnected');

      if (reason === 'no_answer') {
        setStatusNote('No answer — call timed out.');
      } else if (reason === 'declined') {
        setStatusNote(`${endedBy?.name || 'Participant'} declined the call.`);
      } else if (reason === 'busy') {
        setStatusNote('Participant is busy on another call.');
      } else if (reason === 'room_deleted') {
        setStatusNote('Call ended because the room was deleted.');
      } else if (reason === 'room_closed') {
        setStatusNote('Call ended because the room was closed.');
      } else if (reason === 'disconnected') {
        setStatusNote('Call disconnected.');
      } else {
        setStatusNote(endedBy?.name ? `Call ended by ${endedBy.name}.` : 'Call ended.');
      }
      scheduleIdleReset(3000);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('call:room_status', handleRoomStatus);
    socket.on('call:incoming', handleIncoming);
    socket.on('call:ringing', handleRinging);
    socket.on('call:participant_joined', handleParticipantJoined);
    socket.on('call:offer', handleOffer);
    socket.on('call:answer', handleAnswer);
    socket.on('call:ice_candidate', handleIceCandidate);
    socket.on('call:media_state', handleMediaState);
    socket.on('call:rejected', handleRejected);
    socket.on('call:participant_left', handleParticipantLeft);
    socket.on('call:ended', handleEnded);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('call:room_status', handleRoomStatus);
      socket.off('call:incoming', handleIncoming);
      socket.off('call:ringing', handleRinging);
      socket.off('call:participant_joined', handleParticipantJoined);
      socket.off('call:offer', handleOffer);
      socket.off('call:answer', handleAnswer);
      socket.off('call:ice_candidate', handleIceCandidate);
      socket.off('call:media_state', handleMediaState);
      socket.off('call:rejected', handleRejected);
      socket.off('call:participant_left', handleParticipantLeft);
      socket.off('call:ended', handleEnded);
    };
  }, [
    user,
    cleanupMediaAndPeers,
    createPeerConnection,
    flushPendingIceCandidates,
    scheduleIdleReset,
  ]);

  const setRoomActiveCall = useCallback((targetRoomId, activeCall) => {
    const rid = Number(targetRoomId);
    if (!rid) return;
    setActiveCallsByRoom((prev) => ({
      ...prev,
      [rid]: activeCall || null,
    }));
  }, []);

  const getRoomActiveCall = useCallback(
    (targetRoomId) => activeCallsByRoom[Number(targetRoomId)] || null,
    [activeCallsByRoom]
  );

  const startCall = useCallback(
    async ({ roomId, roomTitle = '', type = 'voice', targetUserId = null }) => {
      if (ACTIVE_CALL_STATES.includes(callStateRef.current) || startingCallLockRef.current) {
        setCallError('You already have an active call. End it before starting a new one.');
        return;
      }

      const socket = getSocket();
      if (!socket || !socket.connected) {
        setCallError('Real-time connection is offline. Please wait for sync to reconnect.');
        setCallState('error');
        scheduleIdleReset(4000);
        return;
      }

      lastCallRequestRef.current = { roomId, roomTitle, type, targetUserId };
      startingCallLockRef.current = true;
      if (disconnectResetTimerRef.current) clearTimeout(disconnectResetTimerRef.current);
      setCallError('');
      setStatusNote('');
      setTheaterMinimized(false);
      setWidgetCollapsed(false);
      setCallType(type);
      setActiveCallRoomId(Number(roomId));
      setActiveCallRoomTitle(roomTitle || 'Watch Room');
      setCallState('calling');

      try {
        await acquireLocalMedia(type, 'user');
      } catch (err) {
        startingCallLockRef.current = false;
        setCallError(getMediaErrorMessage(err, type));
        setCallState('error');
        scheduleIdleReset(8000);
        return;
      }

      let ackHandled = false;
      const ackTimeout = setTimeout(() => {
        if (ackHandled) return;
        ackHandled = true;
        startingCallLockRef.current = false;
        cleanupMediaAndPeers();
        setCallError('Call request timed out. Please check your connection and try again.');
        setCallState('error');
        scheduleIdleReset(6000);
      }, 10000);

      socket.emit(
        'call:start',
        { roomId: Number(roomId), callType: type, targetUserId },
        (ack) => {
          if (ackHandled) return;
          ackHandled = true;
          clearTimeout(ackTimeout);
          startingCallLockRef.current = false;
          if (!ack?.success) {
            cleanupMediaAndPeers();
            setCallError(ack?.message || 'Unable to start call.');
            setCallState('error');
            scheduleIdleReset(6500);
            return;
          }
          setActiveCallId(ack.call.callId);
          activeCallIdRef.current = ack.call.callId;
          setActiveCallRoomId(Number(ack.call.roomId));
          setActiveCallRoomTitle(ack.call.roomTitle || roomTitle || 'Watch Room');
          setParticipants(ack.call.participants || []);
          setCallState('calling');
          setStatusNote('Calling room participants...');

          // Replay any WebRTC signals that arrived before call:start ack returned
          const queued = pendingSignalsRef.current.filter((s) => s.callId === ack.call.callId);
          pendingSignalsRef.current = [];
          for (const sig of queued) {
            if (sig.kind === 'offer') {
              const pc = createPeerConnection(sig.fromUserId, sig.callId);
              if (localStreamRef.current) {
                const existingSenders = pc.getSenders();
                for (const track of localStreamRef.current.getTracks()) {
                  if (!existingSenders.some((s) => s.track && s.track.kind === track.kind)) {
                    try {
                      pc.addTrack(track, localStreamRef.current);
                    } catch {
                      // ignore duplicate track error
                    }
                  }
                }
              }
              const voiceOnly = callTypeRef.current !== 'video';
              pc.setRemoteDescription(new RTCSessionDescription(sig.sdp))
                .then(() => flushPendingIceCandidates(Number(sig.fromUserId), pc))
                .then(() => pc.createAnswer())
                .then((ans) => {
                  const tunedAnswer = {
                    type: ans.type,
                    sdp: tuneOpusAudioSdp(ans.sdp, { voiceOnly }),
                  };
                  return pc.setLocalDescription(tunedAnswer).then(() => {
                    configureAudioSenderParameters(pc, { voiceOnly });
                    socket.emit('call:answer', {
                      callId: sig.callId,
                      targetUserId: Number(sig.fromUserId),
                      sdp: tunedAnswer,
                    });
                  });
                })
                .catch(() => {});
            } else if (sig.kind === 'ice') {
              const list = pendingIceRef.current.get(Number(sig.fromUserId)) || [];
              list.push(sig.candidate);
              pendingIceRef.current.set(Number(sig.fromUserId), list);
            }
          }
        }
      );
    },
    [acquireLocalMedia, cleanupMediaAndPeers, createPeerConnection, flushPendingIceCandidates, scheduleIdleReset]
  );

  const acceptCallById = useCallback(
    async (callPayload) => {
      if (!callPayload?.callId || startingCallLockRef.current) return;
      const socket = getSocket();
      if (!socket || !socket.connected) {
        setCallError('Real-time connection is offline. Please wait to reconnect before answering.');
        setCallState('error');
        scheduleIdleReset(5000);
        return;
      }

      startingCallLockRef.current = true;
      const targetRoomId = Number(callPayload.roomId);
      const type = callPayload.callType === 'video' ? 'video' : 'voice';
      if (disconnectResetTimerRef.current) clearTimeout(disconnectResetTimerRef.current);
      setIncomingCall(null);
      setCallError('');
      setTheaterMinimized(false);
      setWidgetCollapsed(false);
      setCallType(type);
      setActiveCallRoomId(targetRoomId);
      setActiveCallRoomTitle(callPayload.roomTitle || 'Watch Room');
      setCallState('connecting');
      setStatusNote('Connecting...');

      try {
        await acquireLocalMedia(type, 'user');
      } catch (err) {
        startingCallLockRef.current = false;
        socket.emit('call:reject', { callId: callPayload.callId, reason: 'permission_denied' });
        setCallError(getMediaErrorMessage(err, type));
        setCallState('error');
        scheduleIdleReset(8000);
        return;
      }

      let ackHandled = false;
      const ackTimeout = setTimeout(() => {
        if (ackHandled) return;
        ackHandled = true;
        startingCallLockRef.current = false;
        cleanupMediaAndPeers();
        setCallError('Joining the call timed out. Please try again.');
        setCallState('error');
        scheduleIdleReset(5500);
      }, 10000);

      socket.emit(
        'call:accept',
        { callId: callPayload.callId, roomId: targetRoomId },
        async (ack) => {
          if (ackHandled) return;
          ackHandled = true;
          clearTimeout(ackTimeout);
          startingCallLockRef.current = false;
          if (!ack?.success) {
            cleanupMediaAndPeers();
            setCallError(ack?.message || 'Call could not be joined.');
            setCallState('error');
            scheduleIdleReset(5500);
            return;
          }

          setActiveCallId(ack.call.callId);
          activeCallIdRef.current = ack.call.callId;
          setActiveCallRoomId(Number(ack.call.roomId));
          setActiveCallRoomTitle(ack.call.roomTitle || callPayload.roomTitle || 'Watch Room');
          setParticipants(ack.call.participants || []);

          const existingPeers = ack.existingParticipants || [];
          for (const peer of existingPeers) {
            try {
              const pc = createPeerConnection(peer.id, ack.call.callId);
              const offer = await pc.createOffer({
                offerToReceiveAudio: true,
                offerToReceiveVideo: type === 'video',
              });
              const tunedOffer = {
                type: offer.type,
                sdp: tuneOpusAudioSdp(offer.sdp, { voiceOnly: type !== 'video' }),
              };
              await pc.setLocalDescription(tunedOffer);
              configureAudioSenderParameters(pc, { voiceOnly: type !== 'video' });
              socket.emit('call:offer', {
                callId: ack.call.callId,
                targetUserId: Number(peer.id),
                sdp: tunedOffer,
              });
            } catch (err) {
              console.error('[WebRTC] Failed to create offer for peer:', peer.id, err);
            }
          }
        }
      );
    },
    [acquireLocalMedia, cleanupMediaAndPeers, createPeerConnection, scheduleIdleReset]
  );

  const acceptIncomingCall = useCallback(() => {
    if (incomingCall) {
      acceptCallById(incomingCall);
    }
  }, [incomingCall, acceptCallById]);

  const joinActiveCall = useCallback(
    (targetRoomId) => {
      const roomCall = getRoomActiveCall(targetRoomId);
      if (roomCall) {
        acceptCallById(roomCall);
      }
    },
    [getRoomActiveCall, acceptCallById]
  );

  const rejectIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    const socket = getSocket();
    socket?.emit('call:reject', { callId: incomingCall.callId, reason: 'declined' });
    setIncomingCall(null);
  }, [incomingCall]);

  const endCall = useCallback(() => {
    const socket = getSocket();
    const cid = activeCallIdRef.current;
    const rid = activeCallRoomIdRef.current;
    if (cid && socket) {
      socket.emit('call:end', { callId: cid });
    }
    if (rid) {
      setActiveCallsByRoom((prev) => ({
        ...prev,
        [Number(rid)]: null,
      }));
    }
    cleanupMediaAndPeers();
    setActiveCallId(null);
    activeCallIdRef.current = null;
    setCallState('disconnected');
    setStatusNote('Call ended.');
    scheduleIdleReset(2200);
  }, [cleanupMediaAndPeers, scheduleIdleReset]);

  const emitMediaState = useCallback((patch = {}) => {
    if (!activeCallIdRef.current) return;
    getSocket()?.emit('call:media_state', {
      callId: activeCallIdRef.current,
      muted: patch.muted ?? isMutedRef.current,
      videoOff: patch.videoOff ?? isVideoOffRef.current,
      screenSharing: patch.screenSharing ?? isScreenSharingRef.current,
    });
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    [rawCameraStreamRef.current, localStreamRef.current].forEach((s) => {
      s?.getAudioTracks?.().forEach((track) => {
        track.enabled = !nextMuted;
      });
    });
    audioProcessorRef.current?.setEnabled(!nextMuted);
    setIsMuted(nextMuted);
    emitMediaState({ muted: nextMuted });
  }, [emitMediaState]);

  const switchAudioInput = useCallback(
    async (deviceId) => {
      setSelectedAudioInputId(deviceId);
      selectedAudioInputIdRef.current = deviceId;

      if (!rawCameraStreamRef.current && !localStreamRef.current) return;

      try {
        const newAudioStream = await acquireProcessedAudioStream(deviceId, {
          noiseReductionMode: noiseReductionModeRef.current,
        });
        const newAudioTrack = newAudioStream.getAudioTracks()[0];
        if (!newAudioTrack) return;

        // Strictly respect current mute state on the new microphone track
        newAudioTrack.enabled = !isMutedRef.current;
        attachAudioRecoveryListener(newAudioTrack);

        destroyAudioProcessor();

        const targetRaw = rawCameraStreamRef.current;
        if (targetRaw) {
          targetRaw.getAudioTracks().forEach((oldTrack) => {
            oldTrack.onended = null;
            targetRaw.removeTrack(oldTrack);
            oldTrack.stop();
          });
          targetRaw.addTrack(newAudioTrack);
        }

        let outgoingAudioTrack = newAudioTrack;
        let highPassActive = false;
        let softExpanderActive = false;
        const proc = await createVoiceAudioProcessor(newAudioStream, {
          noiseReductionMode: noiseReductionModeRef.current,
        });
        if (proc && proc.outputTrack) {
          proc.setEnabled(!isMutedRef.current);
          audioProcessorRef.current = proc;
          outgoingAudioTrack = proc.outputTrack;
          highPassActive = true;
          softExpanderActive = true;
        }

        const currentVideoTracks = localStreamRef.current?.getVideoTracks?.() || [];
        const combined = new MediaStream([outgoingAudioTrack, ...currentVideoTracks]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        setAudioProcessingInfo(
          getAudioProcessingStatus(targetRaw || newAudioStream, {
            noiseReductionMode: noiseReductionModeRef.current,
            highPassActive,
            softExpanderActive,
          })
        );
        await replaceAudioTrackOnPeers(outgoingAudioTrack);
        setCallError((prev) => (prev?.includes('microphone') ? '' : prev));
        refreshMediaDevices();
      } catch (err) {
        setCallError(getMediaErrorMessage(err, 'voice'));
      }
    },
    [attachAudioRecoveryListener, destroyAudioProcessor, replaceAudioTrackOnPeers, refreshMediaDevices]
  );

  useEffect(() => {
    recoverMicRef.current = switchAudioInput;
  }, [switchAudioInput]);

  const setNoiseReductionMode = useCallback(
    async (nextMode) => {
      const valid = NOISE_REDUCTION_MODES.includes(nextMode)
        ? nextMode
        : DEFAULT_NOISE_REDUCTION_MODE;
      setNoiseReductionModeState(valid);
      noiseReductionModeRef.current = valid;
      try {
        localStorage.setItem(NOISE_MODE_STORAGE_KEY, valid);
      } catch {
        // ignore storage errors
      }

      const rawStream = rawCameraStreamRef.current;
      const rawAudioTrack = rawStream?.getAudioTracks?.()[0];
      if (!rawStream || !rawAudioTrack) {
        setAudioProcessingInfo(getAudioProcessingStatus(null, { noiseReductionMode: valid }));
        return;
      }

      // Re-verify native constraints (e.g. voiceIsolation toggle) without dropping call audio
      await verifyAndEnforceAudioConstraints(rawStream, { noiseReductionMode: valid });

      if (valid === 'natural') {
        destroyAudioProcessor();
        rawAudioTrack.enabled = !isMutedRef.current;
        const videoTracks = localStreamRef.current?.getVideoTracks?.() || [];
        const combined = new MediaStream([rawAudioTrack, ...videoTracks]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        await replaceAudioTrackOnPeers(rawAudioTrack);
        setAudioProcessingInfo(
          getAudioProcessingStatus(rawStream, {
            noiseReductionMode: valid,
            highPassActive: false,
            softExpanderActive: false,
          })
        );
        return;
      }

      if (audioProcessorRef.current) {
        // Live parameter update — zero track swap and zero interruption!
        audioProcessorRef.current.setMode(valid);
        setAudioProcessingInfo(
          getAudioProcessingStatus(rawStream, {
            noiseReductionMode: valid,
            highPassActive: true,
            softExpanderActive: true,
          })
        );
        return;
      }

      // Switching from 'natural' into 'balanced' / 'strong'
      const proc = await createVoiceAudioProcessor(rawStream, { noiseReductionMode: valid });
      if (proc && proc.outputTrack) {
        proc.setEnabled(!isMutedRef.current);
        audioProcessorRef.current = proc;
        const videoTracks = localStreamRef.current?.getVideoTracks?.() || [];
        const combined = new MediaStream([proc.outputTrack, ...videoTracks]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        await replaceAudioTrackOnPeers(proc.outputTrack);
        setAudioProcessingInfo(
          getAudioProcessingStatus(rawStream, {
            noiseReductionMode: valid,
            highPassActive: true,
            softExpanderActive: true,
          })
        );
      } else {
        setAudioProcessingInfo(
          getAudioProcessingStatus(rawStream, {
            noiseReductionMode: valid,
            highPassActive: false,
            softExpanderActive: false,
          })
        );
      }
    },
    [destroyAudioProcessor, replaceAudioTrackOnPeers]
  );

  const toggleSpeaker = useCallback(() => {
    setIsSpeakerOff((prev) => !prev);
  }, []);

  const toggleVideo = useCallback(async () => {
    const rawStream = rawCameraStreamRef.current;
    if (!rawStream) return;

    const videoTracks = rawStream.getVideoTracks();
    if (videoTracks.length === 0) {
      setCallError('No camera available on this device.');
      return;
    }

    const nextOff = !isVideoOffRef.current;
    videoTracks.forEach((track) => {
      track.enabled = !nextOff;
    });
    localStreamRef.current?.getVideoTracks?.().forEach((track) => {
      track.enabled = !nextOff;
    });
    setIsVideoOff(nextOff);
    emitMediaState({ videoOff: nextOff });
  }, [emitMediaState]);

  // Apply real Canvas 2D video filter to BOTH local preview AND remote peers via replaceTrack
  const setVideoFilter = useCallback(
    async (filterId, intensity = filterIntensityRef.current, nextAdj = null) => {
      const nextFilter = filterId || 'none';
      const nextIntensity = Math.max(0.15, Math.min(1, Number(intensity) || 0.8));
      const mergedAdj = nextAdj ? { ...filterAdjustmentsRef.current, ...nextAdj, intensity: nextIntensity } : { ...filterAdjustmentsRef.current, intensity: nextIntensity };
      setActiveFilter(nextFilter);
      setFilterIntensityState(nextIntensity);
      setFilterAdjustmentsState(mergedAdj);

      if (callTypeRef.current !== 'video' || isScreenSharingRef.current) return;
      const rawStream = rawCameraStreamRef.current;
      const rawVideoTrack = rawStream?.getVideoTracks?.()[0];
      if (!rawStream || !rawVideoTrack) return;

      const hasCustomSliders =
        mergedAdj.enabled &&
        (mergedAdj.brightness !== 100 || mergedAdj.contrast !== 100 || mergedAdj.saturation !== 100);

      if (!mergedAdj.enabled || (nextFilter === 'none' && !hasCustomSliders)) {
        destroyFilterProcessor();
        rawVideoTrack.enabled = !isVideoOffRef.current;
        const audioTracks = getActiveAudioTracks();
        const combined = new MediaStream([...audioTracks, rawVideoTrack]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        await replaceVideoTrackOnPeers(rawVideoTrack);
        return;
      }

      if (!filterProcessorRef.current) {
        filterProcessorRef.current = createVideoFilterProcessor(rawStream);
      }

      const proc = filterProcessorRef.current;
      if (proc && proc.outputTrack) {
        proc.setFilter(nextFilter, nextIntensity, mergedAdj);
        proc.outputTrack.enabled = !isVideoOffRef.current;
        const audioTracks = getActiveAudioTracks();
        const combined = new MediaStream([...audioTracks, proc.outputTrack]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        await replaceVideoTrackOnPeers(proc.outputTrack);
      }
    },
    [destroyFilterProcessor, getActiveAudioTracks, replaceVideoTrackOnPeers]
  );

  const setFilterIntensity = useCallback((val) => {
    const clamped = Math.max(0.15, Math.min(1, Number(val) || 0.8));
    setFilterIntensityState(clamped);
    setFilterAdjustmentsState((prev) => ({ ...prev, intensity: clamped }));
    if (filterProcessorRef.current) {
      filterProcessorRef.current.setFilter(activeFilterRef.current, clamped, {
        ...filterAdjustmentsRef.current,
        intensity: clamped,
      });
    }
  }, []);

  const updateFilterAdjustments = useCallback(
    async (partial) => {
      const next = { ...filterAdjustmentsRef.current, ...partial };
      setFilterAdjustmentsState(next);
      await setVideoFilter(activeFilterRef.current, next.intensity ?? filterIntensityRef.current, next);
    },
    [setVideoFilter]
  );

  const stopScreenShare = useCallback(async () => {
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setIsScreenSharing(false);
    emitMediaState({ screenSharing: false });

    const rawStream = rawCameraStreamRef.current;
    const rawVideoTrack = rawStream?.getVideoTracks?.()[0];
    if (!rawStream || !rawVideoTrack) return;

    // Re-apply active filter if user had one enabled before sharing
    if (activeFilterRef.current !== 'none') {
      await setVideoFilter(activeFilterRef.current, filterIntensityRef.current);
    } else {
      rawVideoTrack.enabled = !isVideoOffRef.current;
      const combined = new MediaStream([...getActiveAudioTracks(), rawVideoTrack]);
      localStreamRef.current = combined;
      setLocalStream(combined);
      await replaceVideoTrackOnPeers(rawVideoTrack);
    }
  }, [emitMediaState, getActiveAudioTracks, replaceVideoTrackOnPeers, setVideoFilter]);

  const startScreenShare = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      setCallError('Screen sharing is not supported in this browser.');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always' },
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;

      screenStreamRef.current = displayStream;
      destroyFilterProcessor();

      const audioTracks = getActiveAudioTracks();
      const combined = new MediaStream([...audioTracks, screenTrack]);
      localStreamRef.current = combined;
      setLocalStream(combined);
      setIsScreenSharing(true);
      await replaceVideoTrackOnPeers(screenTrack);
      emitMediaState({ screenSharing: true });

      screenTrack.onended = () => {
        stopScreenShare();
      };
    } catch (err) {
      if (err?.name !== 'NotAllowedError') {
        setCallError(err?.message || 'Unable to start screen sharing.');
      }
    }
  }, [destroyFilterProcessor, emitMediaState, getActiveAudioTracks, replaceVideoTrackOnPeers, stopScreenShare]);

  const toggleScreenShare = useCallback(() => {
    if (isScreenSharingRef.current) {
      stopScreenShare();
    } else {
      startScreenShare();
    }
  }, [startScreenShare, stopScreenShare]);

  const switchCamera = useCallback(async () => {
    if (callTypeRef.current !== 'video' || !rawCameraStreamRef.current || isScreenSharingRef.current) {
      return;
    }
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';

    try {
      const newStream = await navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { exact: nextFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
        .catch(() =>
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: nextFacing },
            audio: false,
          })
        );

      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      newVideoTrack.enabled = !isVideoOffRef.current;

      const oldTracks = rawCameraStreamRef.current.getVideoTracks();
      oldTracks.forEach((t) => {
        rawCameraStreamRef.current.removeTrack(t);
        t.stop();
      });
      rawCameraStreamRef.current.addTrack(newVideoTrack);

      destroyFilterProcessor();
      if (activeFilterRef.current !== 'none') {
        await setVideoFilter(activeFilterRef.current, filterIntensityRef.current);
      } else {
        const combined = new MediaStream([...getActiveAudioTracks(), newVideoTrack]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        await replaceVideoTrackOnPeers(newVideoTrack);
      }

      setFacingMode(nextFacing);
    } catch (err) {
      setCallError(getMediaErrorMessage(err, 'video'));
    }
  }, [facingMode, destroyFilterProcessor, getActiveAudioTracks, replaceVideoTrackOnPeers, setVideoFilter]);

  const unlockAudio = useCallback(() => {
    setAudioBlocked(false);
    document.querySelectorAll('audio[data-cinova-call-audio="true"]').forEach((el) => {
      el.play().catch(() => {});
    });
  }, []);

  const dismissCallBanner = useCallback(() => {
    if (disconnectResetTimerRef.current) clearTimeout(disconnectResetTimerRef.current);
    setCallState('idle');
    setCallError('');
    setStatusNote('');
    setActiveCallId(null);
    setActiveCallRoomId(null);
    setActiveCallRoomTitle('');
  }, []);

  return (
    <CallContext.Provider
      value={{
        callState,
        callType,
        activeCallId,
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
        setIsRoomFullscreen,
        setRoomActiveCall,
        getRoomActiveCall,
        startCall,
        acceptIncomingCall,
        joinActiveCall,
        rejectIncomingCall,
        endCall,
        toggleMute,
        toggleSpeaker,
        toggleVideo,
        toggleScreenShare,
        switchCamera,
        dismissCallBanner,
        retryLastCall: () => {
          if (lastCallRequestRef.current) {
            startCall(lastCallRequestRef.current);
          }
        },
      }}
    >
      {children}
    </CallContext.Provider>
  );
}

export const useCall = () => {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCall must be used inside CallProvider');
  }
  return ctx;
};
