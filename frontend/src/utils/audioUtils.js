/**
 * Shared WebRTC audio optimization utilities for Cinova.
 * Focuses on browser-supported echo cancellation, noise suppression,
 * automatic gain control, mono speech capture, Opus FEC/DTX tuning,
 * and duplicate-free track handling.
 */

export const getSupportedAudioFeatureFlags = () => {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getSupportedConstraints) {
    return {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: false,
      deviceId: false,
    };
  }
  const supported = navigator.mediaDevices.getSupportedConstraints();
  return {
    echoCancellation: Boolean(supported.echoCancellation),
    noiseSuppression: Boolean(supported.noiseSuppression),
    autoGainControl: Boolean(supported.autoGainControl),
    channelCount: Boolean(supported.channelCount),
    deviceId: Boolean(supported.deviceId),
  };
};

/**
 * Builds capability-checked getUserMedia audio constraints for clear speech
 * without throwing OverconstrainedError on unsupported browsers/devices.
 */
export const buildOptimizedAudioConstraints = (deviceId = '') => {
  const supported = getSupportedAudioFeatureFlags();
  const constraints = {};

  if (supported.echoCancellation) constraints.echoCancellation = true;
  if (supported.noiseSuppression) constraints.noiseSuppression = true;
  if (supported.autoGainControl) constraints.autoGainControl = true;
  if (supported.channelCount) constraints.channelCount = { ideal: 1 };

  if (deviceId && supported.deviceId) {
    constraints.deviceId = { exact: deviceId };
  }

  return Object.keys(constraints).length > 0 ? constraints : true;
};

/**
 * Reads actual active audio processing settings reported by the browser track.
 */
export const getAudioProcessingStatus = (stream) => {
  const track = stream?.getAudioTracks?.()?.[0];
  if (!track) {
    return {
      available: false,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      deviceLabel: '',
      sampleRate: null,
      channelCount: null,
    };
  }
  const settings = typeof track.getSettings === 'function' ? track.getSettings() : {};
  return {
    available: true,
    echoCancellation: Boolean(settings.echoCancellation),
    noiseSuppression: Boolean(settings.noiseSuppression),
    autoGainControl: Boolean(settings.autoGainControl),
    deviceLabel: track.label || 'Default Microphone',
    sampleRate: settings.sampleRate || null,
    channelCount: settings.channelCount || null,
  };
};

/**
 * Tunes the Opus codec fmtp line in an SDP string for reliable, clear speech:
 * - useinbandfec=1 (packet loss resilience)
 * - usedtx=1 (discontinuous transmission — saves bandwidth & reduces background noise floor during silence)
 * - stereo=0 (mono speech avoids phase artifacts & halves bitrate)
 * - maxaveragebitrate tuned for voice-only vs video calls
 */
export const tuneOpusAudioSdp = (sdp, { voiceOnly = true } = {}) => {
  if (!sdp || typeof sdp !== 'string') return sdp;

  const lines = sdp.split(/\r\n/);
  let opusPayloadType = null;

  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+opus\/48000\/2/i);
    if (match) {
      opusPayloadType = match[1];
      break;
    }
  }

  if (!opusPayloadType) return sdp;

  const targetBitrate = voiceOnly ? 32000 : 48000;
  const desiredParams = {
    minptime: '10',
    useinbandfec: '1',
    usedtx: '1',
    stereo: '0',
    'sprop-stereo': '0',
    maxaveragebitrate: String(targetBitrate),
  };

  const fmtpPrefix = `a=fmtp:${opusPayloadType} `;
  let updated = false;

  const nextLines = lines.map((line) => {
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
 * Acquires a microphone-only stream with optimized constraints and safe fallback.
 */
export const acquireProcessedAudioStream = async (deviceId = '') => {
  const constraints = buildOptimizedAudioConstraints(deviceId);
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: constraints, video: false });
  } catch (err) {
    if (err?.name === 'OverconstrainedError' || err?.name === 'TypeError') {
      // Retry without exact deviceId/optional constraints so user isn't locked out
      const fallbackConstraints = deviceId
        ? { deviceId: { ideal: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        : true;
      return navigator.mediaDevices.getUserMedia({ audio: fallbackConstraints, video: false }).catch(() =>
        navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      );
    }
    throw err;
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
