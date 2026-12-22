/**
 * Shared WebRTC cross-device audio optimization utilities for Cinova.
 *
 * Key design goals:
 * - Cross-device reliability across Laptop-to-Laptop, Mobile-to-Laptop,
 *   Laptop-to-Mobile, and Mobile-to-Mobile calls.
 * - Platform-aware handling for iOS Safari (VoiceProcessingIO hardware AEC),
 *   Android Chrome (AEC3/NS/AGC2 + gentle voice-band conditioning), and Desktop.
 * - Capability-checked getUserMedia constraints with post-capture verification
 *   via track.getSettings() and automatic track.applyConstraints() fallback.
 * - Gentle, non-clipping Web Audio conditioning (high-pass, low-pass, adaptive
 *   soft-knee downward expander, and smooth dynamics compressor) on non-iOS
 *   devices so voices stay natural without aggressive cutoff.
 * - Opus SDP & RTCRtpSender tuning optimized for mobile + laptop clarity.
 */

export const NOISE_REDUCTION_MODES = ['natural', 'balanced', 'strong'];
export const DEFAULT_NOISE_REDUCTION_MODE = 'balanced';

/**
 * Detects device/browser audio environment safely (SSR-friendly).
 */
export const detectAudioEnvironment = (userAgentOverride = null, platformOverride = null, maxTouchPointsOverride = null) => {
  const hasNav = typeof navigator !== 'undefined';
  const ua = userAgentOverride ?? (hasNav ? navigator.userAgent || '' : '');
  const platform = platformOverride ?? (hasNav ? navigator.platform || '' : '');
  const maxTouchPoints = maxTouchPointsOverride ?? (hasNav ? navigator.maxTouchPoints || 0 : 0);

  const isIPadOS = platform === 'MacIntel' && maxTouchPoints > 1;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isIPadOS;
  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const isFirefox = /Firefox|FxiOS/i.test(ua);
  const isChromium = !isIOS && !isFirefox && /Chrome|Chromium|Edg|OPR|Brave|CriOS/i.test(ua);
  const isSafari = !isChromium && !isFirefox && /Safari/i.test(ua);

  const deviceKind = isIOS ? 'ios' : isAndroid ? 'android' : isMobile ? 'mobile' : 'desktop';

  return {
    isIOS,
    isAndroid,
    isMobile,
    isFirefox,
    isChromium,
    isSafari,
    deviceKind,
  };
};

/**
 * Returns which audio constraints the current browser reports supporting.
 */
export const getSupportedAudioFeatureFlags = () => {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getSupportedConstraints) {
    return {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      voiceIsolation: false,
      channelCount: false,
      sampleRate: false,
      sampleSize: false,
      latency: false,
      deviceId: false,
    };
  }
  const supported = navigator.mediaDevices.getSupportedConstraints() || {};
  return {
    echoCancellation: Boolean(supported.echoCancellation),
    noiseSuppression: Boolean(supported.noiseSuppression),
    autoGainControl: Boolean(supported.autoGainControl),
    voiceIsolation: Boolean(supported.voiceIsolation),
    channelCount: Boolean(supported.channelCount),
    sampleRate: Boolean(supported.sampleRate),
    sampleSize: Boolean(supported.sampleSize),
    latency: Boolean(supported.latency),
    deviceId: Boolean(supported.deviceId),
  };
};

const normalizeMode = (mode) =>
  NOISE_REDUCTION_MODES.includes(mode) ? mode : DEFAULT_NOISE_REDUCTION_MODE;

/**
 * Builds capability-checked getUserMedia audio constraints for clear speech
 * across laptops, Android, and iOS without throwing OverconstrainedError.
 *
 * Uses `{ ideal: ... }` so browsers enable hardware/software processing
 * without rejecting devices that expose slightly different capabilities.
 */
export const buildOptimizedAudioConstraints = (
  deviceId = '',
  { noiseReductionMode = DEFAULT_NOISE_REDUCTION_MODE, useExactDeviceId = false } = {}
) => {
  const mode = normalizeMode(noiseReductionMode);
  const supported = getSupportedAudioFeatureFlags();
  const env = detectAudioEnvironment();
  const constraints = {};

  if (supported.echoCancellation) {
    constraints.echoCancellation = { ideal: true };
  }
  if (supported.noiseSuppression) {
    constraints.noiseSuppression = { ideal: true };
  }
  if (supported.autoGainControl) {
    constraints.autoGainControl = { ideal: true };
  }
  // Mono capture avoids dual-mic phase cancellation on phones and lowers bitrate
  if (supported.channelCount) {
    constraints.channelCount = { ideal: 1 };
  }

  // On iOS Safari, avoid sampleRate / sampleSize / latency constraints because
  // rigid hints can disturb Apple's VoiceProcessingIO hardware AEC unit.
  if (!env.isIOS) {
    if (supported.sampleRate) {
      constraints.sampleRate = { ideal: 48000 };
    }
    if (supported.sampleSize) {
      constraints.sampleSize = { ideal: 16 };
    }
    if (supported.latency) {
      constraints.latency = { ideal: 0.02 };
    }
  }

  // ML-based voice isolation (supported on modern Chrome, Edge, and Safari)
  if (supported.voiceIsolation && mode !== 'natural') {
    constraints.voiceIsolation = { ideal: true };
  }

  if (deviceId && supported.deviceId) {
    constraints.deviceId = useExactDeviceId ? { exact: deviceId } : { ideal: deviceId };
  }

  return Object.keys(constraints).length > 0 ? constraints : true;
};

/**
 * Responsive video constraints tuned so mobile CPUs stay cool and never
 * starve WebRTC audio capture/AEC threads during video calls.
 */
export const buildOptimizedVideoConstraints = (requestedFacing = 'user') => {
  const env = detectAudioEnvironment();
  if (env.isMobile) {
    return {
      facingMode: { ideal: requestedFacing },
      width: { ideal: 640, max: 1280 },
      height: { ideal: 480, max: 720 },
      frameRate: { ideal: 24, max: 30 },
    };
  }
  return {
    facingMode: { ideal: requestedFacing },
    width: { ideal: 1280 },
    height: { ideal: 720 },
    frameRate: { ideal: 30, max: 30 },
  };
};

/**
 * Reads actual active audio processing settings reported by the browser track.
 */
export const getAudioProcessingStatus = (stream, extra = {}) => {
  const track = stream?.getAudioTracks?.()?.[0];
  const env = detectAudioEnvironment();
  const supported = getSupportedAudioFeatureFlags();

  if (!track) {
    return {
      available: false,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      voiceIsolation: false,
      highPassActive: false,
      softExpanderActive: false,
      noiseReductionMode: normalizeMode(extra.noiseReductionMode),
      platform: env.deviceKind,
      supportedFlags: supported,
      warnings: [],
      deviceLabel: '',
      sampleRate: null,
      channelCount: null,
    };
  }

  const settings = typeof track.getSettings === 'function' ? track.getSettings() || {} : {};
  const echoCancellation = Boolean(settings.echoCancellation);
  const noiseSuppression = Boolean(settings.noiseSuppression);
  const autoGainControl = Boolean(settings.autoGainControl);
  const voiceIsolation = Boolean(settings.voiceIsolation);

  const warnings = [];
  if (!echoCancellation) {
    warnings.push('Echo cancellation is off — use headphones if the other side hears echo.');
  }
  if (!noiseSuppression) {
    warnings.push('Browser noise suppression is unavailable on this device.');
  }

  return {
    available: true,
    echoCancellation,
    noiseSuppression,
    autoGainControl,
    voiceIsolation,
    highPassActive: Boolean(extra.highPassActive),
    softExpanderActive: Boolean(extra.softExpanderActive),
    noiseReductionMode: normalizeMode(extra.noiseReductionMode),
    platform: env.deviceKind,
    supportedFlags: supported,
    warnings,
    deviceLabel: track.label || 'Default Microphone',
    sampleRate: settings.sampleRate || null,
    channelCount: settings.channelCount || null,
  };
};

/**
 * Verifies whether echoCancellation, noiseSuppression, and autoGainControl
 * were actually applied after getUserMedia, and attempts track.applyConstraints()
 * if any supported constraint came back explicitly disabled.
 */
export const verifyAndEnforceAudioConstraints = async (
  stream,
  { noiseReductionMode = DEFAULT_NOISE_REDUCTION_MODE } = {}
) => {
  const track = stream?.getAudioTracks?.()?.[0];
  if (!track || typeof track.getSettings !== 'function') {
    return getAudioProcessingStatus(stream, { noiseReductionMode });
  }

  const supported = getSupportedAudioFeatureFlags();
  const mode = normalizeMode(noiseReductionMode);
  const initialSettings = track.getSettings() || {};

  const patch = {};
  if (supported.echoCancellation && initialSettings.echoCancellation === false) {
    patch.echoCancellation = true;
  }
  if (supported.noiseSuppression && initialSettings.noiseSuppression === false) {
    patch.noiseSuppression = true;
  }
  if (supported.autoGainControl && initialSettings.autoGainControl === false) {
    patch.autoGainControl = true;
  }
  if (
    supported.voiceIsolation &&
    mode !== 'natural' &&
    initialSettings.voiceIsolation === false
  ) {
    patch.voiceIsolation = true;
  }

  if (Object.keys(patch).length > 0 && typeof track.applyConstraints === 'function') {
    try {
      await track.applyConstraints(patch);
    } catch {
      // Retry each supported flag individually using ideal so one failure doesn't block others
      for (const [key, value] of Object.entries(patch)) {
        try {
          await track.applyConstraints({ [key]: { ideal: value } });
        } catch {
          // Device/browser refuses this constraint — keep current working track
        }
      }
    }
  }

  return getAudioProcessingStatus(stream, { noiseReductionMode: mode });
};

/**
 * Tunes the Opus codec fmtp line in an SDP string for natural, clear
 * cross-device speech (laptop + Android + iOS):
 * - useinbandfec=1 (packet loss resilience on mobile WiFi/4G)
 * - usedtx=0 (prevents aggressive silence gating, comfort-noise pumping, and clipped first syllables)
 * - stereo=0, sprop-stereo=0 (mono speech avoids phone dual-mic phase issues & halves bitrate)
 * - maxplaybackrate=48000, sprop-maxcapturerate=48000 (natural fullband speech clarity)
 * - cbr=0 (VBR allocates bitrate dynamically to speech)
 * - maxaveragebitrate tuned cleanly for voice vs video calls
 */
export const tuneOpusAudioSdp = (sdp, { voiceOnly = true } = {}) => {
  if (!sdp || typeof sdp !== 'string') return sdp;

  const lines = sdp.split(/\r?\n/);
  let opusPayloadType = null;

  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+opus\/48000(?:\/2)?/i);
    if (match) {
      opusPayloadType = match[1];
      break;
    }
  }

  if (!opusPayloadType) return sdp;

  const targetBitrate = voiceOnly ? 40000 : 48000;
  const desiredParams = {
    minptime: '10',
    useinbandfec: '1',
    usedtx: '0',
    stereo: '0',
    'sprop-stereo': '0',
    maxplaybackrate: '48000',
    'sprop-maxcapturerate': '48000',
    cbr: '0',
    maxaveragebitrate: String(targetBitrate),
  };

  const fmtpPrefix = `a=fmtp:${opusPayloadType} `;
  let updated = false;

  const nextLines = lines.map((line) => {
    if (line.startsWith('m=audio ')) {
      // Ensure Opus payload type is preferred first in the m=audio line
      const parts = line.trim().split(/\s+/);
      if (parts.length > 3) {
        const header = parts.slice(0, 3);
        const payloads = parts.slice(3);
        if (payloads.includes(opusPayloadType) && payloads[0] !== opusPayloadType) {
          const reordered = [opusPayloadType, ...payloads.filter((pt) => pt !== opusPayloadType)];
          return [...header, ...reordered].join(' ');
        }
      }
      return line;
    }

    if (!line.startsWith(fmtpPrefix)) return line;
    updated = true;
    const rawParams = line.slice(fmtpPrefix.length).trim();
    const paramMap = new Map();
    rawParams
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)
      .forEach((pair) => {
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) return;
        paramMap.set(pair.slice(0, eqIdx).trim(), pair.slice(eqIdx + 1).trim());
      });

    for (const [k, v] of Object.entries(desiredParams)) {
      paramMap.set(k, v);
    }

    const serialized = Array.from(paramMap.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(';');
    return `${fmtpPrefix}${serialized}`;
  });

  if (!updated) {
    // Insert fmtp right after rtpmap line if missing
    const rtpmapIdx = nextLines.findIndex((l) => l.startsWith(`a=rtpmap:${opusPayloadType} `));
    if (rtpmapIdx !== -1) {
      const serialized = Object.entries(desiredParams)
        .map(([k, v]) => `${k}=${v}`)
        .join(';');
      nextLines.splice(rtpmapIdx + 1, 0, `${fmtpPrefix}${serialized}`);
    }
  }

  return nextLines.join('\r\n');
};

/**
 * Finds an RTCRtpSender by media kind even if its track is temporarily null
 * (prevents duplicate audio/video senders during renegotiations).
 */
export const findSenderByKind = (pc, kind) => {
  if (!pc || !kind) return null;
  const direct = pc.getSenders?.().find((s) => s.track?.kind === kind);
  if (direct) return direct;
  if (typeof pc.getTransceivers === 'function') {
    const transceiver = pc
      .getTransceivers()
      .find((t) => t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind);
    return transceiver?.sender || null;
  }
  return null;
};

/**
 * Tunes the audio RTCRtpSender parameters for prioritized, consistent speech
 * delivery across mobile and laptop connections.
 */
export const configureAudioSenderParameters = async (pc, { voiceOnly = true } = {}) => {
  const sender = findSenderByKind(pc, 'audio');
  if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
    return;
  }
  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    const maxBitrate = voiceOnly ? 48000 : 56000;
    params.encodings[0].maxBitrate = maxBitrate;
    params.encodings[0].priority = 'high';
    params.encodings[0].networkPriority = 'high';
    await sender.setParameters(params);
  } catch {
    // Retry with maxBitrate only (Safari/Firefox may reject networkPriority)
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) return;
      params.encodings[0].maxBitrate = voiceOnly ? 48000 : 56000;
      await sender.setParameters(params);
    } catch {
      // Browser manages encoding parameters automatically
    }
  }
};

/**
 * Safely stops every track on a MediaStream.
 */
export const stopMediaStreamTracks = (stream) => {
  if (!stream || typeof stream.getTracks !== 'function') return;
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // ignore
    }
  });
};

/**
 * Acquires a microphone-only stream with optimized cross-device constraints,
 * safe fallback that ALWAYS preserves EC/NS/AGC wherever possible, and
 * post-capture verification via track.applyConstraints().
 */
export const acquireProcessedAudioStream = async (
  deviceId = '',
  { noiseReductionMode = DEFAULT_NOISE_REDUCTION_MODE } = {}
) => {
  const mode = normalizeMode(noiseReductionMode);
  const attempts = [];

  if (deviceId) {
    attempts.push(buildOptimizedAudioConstraints(deviceId, { noiseReductionMode: mode, useExactDeviceId: true }));
    attempts.push(buildOptimizedAudioConstraints(deviceId, { noiseReductionMode: mode, useExactDeviceId: false }));
  }
  attempts.push(buildOptimizedAudioConstraints('', { noiseReductionMode: mode }));
  attempts.push({
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: true },
    autoGainControl: { ideal: true },
  });
  attempts.push(true);

  let lastErr = null;
  for (const audioConstraint of attempts) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraint,
        video: false,
      });
      await verifyAndEnforceAudioConstraints(stream, { noiseReductionMode: mode });
      return stream;
    } catch (err) {
      lastErr = err;
      if (err?.name === 'OverconstrainedError' || err?.name === 'TypeError' || err?.name === 'NotFoundError') {
        continue;
      }
      throw err;
    }
  }

  throw lastErr || new Error('Unable to access microphone.');
};

/**
 * Acquires camera + microphone stream with progressive fallbacks that
 * NEVER silently drop echoCancellation / noiseSuppression / autoGainControl
 * when a camera resolution or deviceId triggers OverconstrainedError on mobile.
 */
export const acquireOptimizedCallMedia = async (
  type,
  {
    requestedFacing = 'user',
    deviceId = '',
    noiseReductionMode = DEFAULT_NOISE_REDUCTION_MODE,
  } = {}
) => {
  if (type !== 'video') {
    const stream = await acquireProcessedAudioStream(deviceId, { noiseReductionMode });
    return { stream, fallbackNotice: '' };
  }

  const primaryAudio = buildOptimizedAudioConstraints(deviceId, {
    noiseReductionMode,
    useExactDeviceId: false,
  });
  const idealAudioFallback = {
    echoCancellation: { ideal: true },
    noiseSuppression: { ideal: true },
    autoGainControl: { ideal: true },
    channelCount: { ideal: 1 },
  };
  const primaryVideo = buildOptimizedVideoConstraints(requestedFacing);

  const attempts = [
    { audio: primaryAudio, video: primaryVideo },
    { audio: idealAudioFallback, video: { facingMode: { ideal: requestedFacing } } },
    { audio: idealAudioFallback, video: true },
    { audio: true, video: true },
  ];

  let lastErr = null;
  for (const constraints of attempts) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      await verifyAndEnforceAudioConstraints(stream, { noiseReductionMode });
      return { stream, fallbackNotice: '' };
    } catch (err) {
      lastErr = err;
      if (err?.name === 'OverconstrainedError' || err?.name === 'TypeError') {
        continue;
      }
      if (err?.name === 'NotFoundError' || err?.name === 'NotReadableError') {
        const audioStream = await acquireProcessedAudioStream(deviceId, { noiseReductionMode });
        return {
          stream: audioStream,
          fallbackNotice: 'Camera unavailable — joined with microphone only.',
        };
      }
      throw err;
    }
  }

  throw lastErr || new Error('Unable to access camera and microphone.');
};

/**
 * Parameter presets for the gentle Web Audio voice conditioning chain.
 * Floor gain stays well above 0 so quiet words and sentence tails are NEVER cut off.
 */
const getConditionerParams = (mode) => {
  const normalized = normalizeMode(mode);
  if (normalized === 'strong') {
    return {
      highPassHz: 115,
      lowPassHz: 6800,
      minThreshold: 0.011,
      maxThreshold: 0.045,
      floorMultiplier: 2.6,
      floorGain: 0.2, // ~-14 dB during silence (gentle reduction, never dead air)
      holdMs: 220,
      attackTau: 0.006,
      releaseTau: 0.13,
      compThreshold: -20,
      compKnee: 16,
      compRatio: 3.2,
      compAttack: 0.006,
      compRelease: 0.22,
    };
  }
  return {
    highPassHz: 85,
    lowPassHz: 7800,
    minThreshold: 0.008,
    maxThreshold: 0.032,
    floorMultiplier: 2.3,
    floorGain: 0.35, // ~-9 dB during silence (very natural, zero syllable cutoff)
    holdMs: 260,
    attackTau: 0.007,
    releaseTau: 0.15,
    compThreshold: -18,
    compKnee: 20,
    compRatio: 2.5,
    compAttack: 0.008,
    compRelease: 0.24,
  };
};

/**
 * Creates a low-latency, non-clipping Web Audio voice conditioning chain
 * layered AFTER native browser AEC/NS/AGC:
 *
 *   rawMic -> highPass -> lowPass -> softExpanderGain -> compressor -> destination
 *                          └────> analyser (RMS side-chain)
 *
 * Automatically bypassed on:
 * - iOS / Safari (preserves Apple's VoiceProcessingIO hardware AEC undisturbed)
 * - `'natural'` mode (pure native browser processing)
 * - Environments where AudioContext cannot run (never mutes/breaks a call!)
 */
export const createVoiceAudioProcessor = async (
  rawStream,
  { noiseReductionMode = DEFAULT_NOISE_REDUCTION_MODE } = {}
) => {
  const mode = normalizeMode(noiseReductionMode);
  if (mode === 'natural') return null;

  const env = detectAudioEnvironment();
  // On iOS Safari & desktop Safari, VoiceProcessingIO hardware AEC works best directly
  if (env.isIOS || env.isSafari) return null;

  const rawAudioTrack = rawStream?.getAudioTracks?.()?.[0];
  if (!rawAudioTrack || typeof window === 'undefined') return null;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  let ctx = null;
  try {
    ctx = new AudioCtx({ latencyHint: 'interactive' });
  } catch {
    try {
      ctx = new AudioCtx();
    } catch {
      return null;
    }
  }

  // Ensure context is actually running before swapping the live call track
  if (ctx.state === 'suspended') {
    await Promise.race([
      ctx.resume().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 250)),
    ]);
  }
  if (ctx.state !== 'running') {
    ctx.close().catch(() => {});
    return null;
  }

  try {
    const source = ctx.createMediaStreamSource(new MediaStream([rawAudioTrack]));
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.Q.value = 0.707;

    const lowPass = ctx.createBiquadFilter();
    lowPass.type = 'lowpass';
    lowPass.Q.value = 0.707;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.2;

    const expanderGain = ctx.createGain();
    expanderGain.gain.value = 1;

    const compressor = ctx.createDynamicsCompressor();

    const destination = ctx.createMediaStreamDestination();

    // Signal graph: voice-band filtering -> side-chain RMS monitor -> soft expander -> gentle compressor
    source.connect(highPass);
    highPass.connect(lowPass);
    lowPass.connect(analyser);
    lowPass.connect(expanderGain);
    expanderGain.connect(compressor);
    compressor.connect(destination);

    const outputTrack = destination.stream.getAudioTracks()[0];
    if (!outputTrack) {
      throw new Error('No output audio track created.');
    }
    outputTrack.enabled = rawAudioTrack.enabled;

    let currentMode = mode;
    let params = getConditionerParams(currentMode);

    const applyParams = (p) => {
      const now = ctx.currentTime;
      highPass.frequency.setTargetAtTime(p.highPassHz, now, 0.02);
      lowPass.frequency.setTargetAtTime(p.lowPassHz, now, 0.02);
      compressor.threshold.setTargetAtTime(p.compThreshold, now, 0.02);
      compressor.knee.setTargetAtTime(p.compKnee, now, 0.02);
      compressor.ratio.setTargetAtTime(p.compRatio, now, 0.02);
      compressor.attack.setTargetAtTime(p.compAttack, now, 0.02);
      compressor.release.setTargetAtTime(p.compRelease, now, 0.02);
    };
    applyParams(params);

    const supportsFloatTime = typeof analyser.getFloatTimeDomainData === 'function';
    const floatBuf = supportsFloatTime ? new Float32Array(analyser.fftSize) : null;
    const byteBuf = supportsFloatTime ? null : new Uint8Array(analyser.fftSize);

    let noiseFloor = 0.004;
    let lastSpeechAt = Date.now();
    let currentTargetGain = 1;
    let destroyed = false;

    // setInterval keeps working smoothly even when tab is minimized/backgrounded
    const timer = setInterval(() => {
      if (destroyed || ctx.state !== 'running') return;
      if (!outputTrack.enabled) return;

      let sumSq = 0;
      if (floatBuf) {
        analyser.getFloatTimeDomainData(floatBuf);
        for (let i = 0; i < floatBuf.length; i += 1) {
          const v = floatBuf[i];
          sumSq += v * v;
        }
      } else {
        analyser.getByteTimeDomainData(byteBuf);
        for (let i = 0; i < byteBuf.length; i += 1) {
          const v = (byteBuf[i] - 128) / 128;
          sumSq += v * v;
        }
      }
      const rms = Math.sqrt(sumSq / analyser.fftSize);

      // Adaptive noise floor (drops fast, creeps up very slowly only during near-silence)
      if (rms < noiseFloor) {
        noiseFloor = noiseFloor * 0.85 + rms * 0.15;
      } else if (rms < noiseFloor * 2.2) {
        const clamped = Math.min(rms, 0.022);
        noiseFloor = noiseFloor * 0.992 + clamped * 0.008;
      }

      const speechThreshold = Math.max(
        params.minThreshold,
        Math.min(params.maxThreshold, noiseFloor * params.floorMultiplier)
      );

      const nowMs = Date.now();
      const ctxNow = ctx.currentTime;

      if (rms >= speechThreshold) {
        lastSpeechAt = nowMs;
        if (currentTargetGain !== 1) {
          currentTargetGain = 1;
          expanderGain.gain.setTargetAtTime(1, ctxNow, params.attackTau);
        }
      } else if (nowMs - lastSpeechAt > params.holdMs) {
        // Gentle downward expansion proportional to how far below speech threshold we are
        const ratio = Math.max(0, Math.min(1, rms / Math.max(speechThreshold, 0.001)));
        const nextGain = params.floorGain + (1 - params.floorGain) * ratio * ratio;
        if (Math.abs(nextGain - currentTargetGain) > 0.03) {
          currentTargetGain = nextGain;
          expanderGain.gain.setTargetAtTime(nextGain, ctxNow, params.releaseTau);
        }
      }
    }, 25);

    return {
      outputTrack,
      outputStream: destination.stream,
      getMode: () => currentMode,
      setMode: (nextMode) => {
        currentMode = normalizeMode(nextMode);
        if (currentMode === 'natural') return;
        params = getConditionerParams(currentMode);
        applyParams(params);
      },
      setEnabled: (enabled) => {
        outputTrack.enabled = Boolean(enabled);
      },
      destroy: () => {
        if (destroyed) return;
        destroyed = true;
        clearInterval(timer);
        try {
          source.disconnect();
          highPass.disconnect();
          lowPass.disconnect();
          analyser.disconnect();
          expanderGain.disconnect();
          compressor.disconnect();
          destination.disconnect();
        } catch {
          // ignore
        }
        try {
          outputTrack.stop();
        } catch {
          // ignore
        }
        ctx.close().catch(() => {});
      },
    };
  } catch {
    ctx.close().catch(() => {});
    return null;
  }
};

/**
 * Deduplicates tracks by kind so renegotiation never stacks duplicate audio
 * or video tracks inside a remote peer's MediaStream.
 */
export const mergeUniqueTrackIntoStream = (existingStream, incomingTrack) => {
  const tracks = existingStream ? existingStream.getTracks().filter((t) => t.readyState !== 'ended') : [];
  const filtered = tracks.filter((t) => t.id !== incomingTrack.id && t.kind !== incomingTrack.kind);
  filtered.push(incomingTrack);
  return new MediaStream(filtered);
};
