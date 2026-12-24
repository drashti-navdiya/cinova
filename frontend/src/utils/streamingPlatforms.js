export const STREAMING_PLATFORMS = [
  {
    id: 'youtube',
    name: 'YouTube',
    tagline: 'In-Room Playback',
    officialUrl: 'https://www.youtube.com',
    placeholder: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    embedSupported: true,
    syncBadge: 'Supported',
    limitationMessage:
      'YouTube supports synchronized in-room playback (play, pause, seek, and ±10s skip when the video creator allows embedding).',
    domains: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'],
    accentRing: 'hover:border-cinova-gold hover:bg-cinova-card',
    selectedRing: 'border-cinova-gold bg-cinova-secondary',
    badgeClass: 'border-cinova-success-border bg-cinova-success-bg text-cinova-success',
  },
  {
    id: 'jiohotstar',
    name: 'JioHotstar',
    tagline: 'External Only',
    officialUrl: 'https://www.hotstar.com',
    placeholder: 'https://www.hotstar.com/in/movies/...',
    embedSupported: false,
    syncBadge: 'External Only',
    limitationMessage:
      'Other streaming services open separately on their official websites and cannot be synchronized by CINOVA.',
    domains: ['hotstar.com', 'jiohotstar.com', 'jiocinema.com'],
    accentRing: 'hover:border-cinova-gold hover:bg-cinova-card',
    selectedRing: 'border-cinova-border bg-cinova-secondary',
    badgeClass: 'border-cinova-border bg-cinova-card text-cinova-secondary-text',
  },
  {
    id: 'primevideo',
    name: 'Amazon Prime Video',
    tagline: 'External Only',
    officialUrl: 'https://www.primevideo.com',
    placeholder: 'https://www.primevideo.com/detail/...',
    embedSupported: false,
    syncBadge: 'External Only',
    limitationMessage:
      'Other streaming services open separately on their official websites and cannot be synchronized by CINOVA.',
    domains: ['primevideo.com', 'amazon.com', 'amazon.in', 'amazon.co.uk', 'amazon.de', 'amazon.co.jp'],
    accentRing: 'hover:border-cinova-gold hover:bg-cinova-card',
    selectedRing: 'border-cinova-border bg-cinova-secondary',
    badgeClass: 'border-cinova-border bg-cinova-card text-cinova-secondary-text',
  },
  {
    id: 'disneyplus',
    name: 'Disney+',
    tagline: 'External Only',
    officialUrl: 'https://www.disneyplus.com',
    placeholder: 'https://www.disneyplus.com/movies/...',
    embedSupported: false,
    syncBadge: 'External Only',
    limitationMessage:
      'Other streaming services open separately on their official websites and cannot be synchronized by CINOVA.',
    domains: ['disneyplus.com'],
    accentRing: 'hover:border-cinova-gold hover:bg-cinova-card',
    selectedRing: 'border-cinova-border bg-cinova-secondary',
    badgeClass: 'border-cinova-border bg-cinova-card text-cinova-secondary-text',
  },
  {
    id: 'sonyliv',
    name: 'Sony LIV',
    tagline: 'External Only',
    officialUrl: 'https://www.sonyliv.com',
    placeholder: 'https://www.sonyliv.com/shows/...',
    embedSupported: false,
    syncBadge: 'External Only',
    limitationMessage:
      'Other streaming services open separately on their official websites and cannot be synchronized by CINOVA.',
    domains: ['sonyliv.com'],
    accentRing: 'hover:border-cinova-gold hover:bg-cinova-card',
    selectedRing: 'border-cinova-border bg-cinova-secondary',
    badgeClass: 'border-cinova-border bg-cinova-card text-cinova-secondary-text',
  },
  {
    id: 'zee5',
    name: 'ZEE5',
    tagline: 'External Only',
    officialUrl: 'https://www.zee5.com',
    placeholder: 'https://www.zee5.com/movies/details/...',
    embedSupported: false,
    syncBadge: 'External Only',
    limitationMessage:
      'Other streaming services open separately on their official websites and cannot be synchronized by CINOVA.',
    domains: ['zee5.com'],
    accentRing: 'hover:border-cinova-gold hover:bg-cinova-card',
    selectedRing: 'border-cinova-border bg-cinova-secondary',
    badgeClass: 'border-cinova-border bg-cinova-card text-cinova-secondary-text',
  },
];

export const EXTERNAL_STREAMING_PLATFORMS = STREAMING_PLATFORMS.filter(
  (p) => !p.embedSupported
);

export const PLATFORM_BY_ID = Object.fromEntries(
  STREAMING_PLATFORMS.map((p) => [p.id, p])
);

const hostMatchesDomain = (hostname, domain) =>
  hostname === domain || hostname.endsWith(`.${domain}`);

export const extractYouTubeVideoId = (urlObj) => {
  const host = urlObj.hostname.toLowerCase();
  const pathParts = urlObj.pathname.split('/').filter(Boolean);

  if (hostMatchesDomain(host, 'youtu.be')) {
    const id = pathParts[0] || '';
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }

  if (hostMatchesDomain(host, 'youtube.com') || hostMatchesDomain(host, 'youtube-nocookie.com')) {
    const vParam = urlObj.searchParams.get('v');
    if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
      return vParam;
    }

    if (
      pathParts.length >= 2 &&
      ['embed', 'shorts', 'live', 'v'].includes(pathParts[0]) &&
      /^[a-zA-Z0-9_-]{11}$/.test(pathParts[1])
    ) {
      return pathParts[1];
    }
  }

  return null;
};

export const normalizePlatformInput = (rawUrl) => {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
};

export const detectPlatformFromUrl = (rawUrl) => {
  const trimmed = normalizePlatformInput(rawUrl);
  if (!trimmed) return null;

  let urlObj;
  try {
    urlObj = new URL(trimmed);
  } catch {
    return null;
  }

  if (!['http:', 'https:'].includes(urlObj.protocol)) return null;
  const host = urlObj.hostname.toLowerCase();

  for (const platform of STREAMING_PLATFORMS) {
    if (platform.domains.some((d) => hostMatchesDomain(host, d))) {
      if (platform.id === 'primevideo' && host.includes('amazon.')) {
        const lowerPath = urlObj.pathname.toLowerCase();
        const isPrimePath =
          lowerPath.includes('/gp/video') ||
          lowerPath.includes('/dp/') ||
          lowerPath.includes('/video') ||
          lowerPath.includes('prime');
        if (!isPrimePath) return null;
      }
      return platform;
    }
  }

  return null;
};

export const validatePlatformUrl = (rawUrl, selectedPlatformId = null) => {
  const trimmed = normalizePlatformInput(rawUrl);
  if (!trimmed) {
    return { valid: false, error: 'Please paste a movie or video URL first.' };
  }

  let urlObj;
  try {
    urlObj = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Please enter a valid URL starting with https://',
    };
  }

  if (!['http:', 'https:'].includes(urlObj.protocol)) {
    return { valid: false, error: 'Only http:// or https:// links are allowed.' };
  }

  const detected = detectPlatformFromUrl(trimmed);
  if (!detected) {
    return {
      valid: false,
      error:
        'Unrecognized platform link. Supported platforms: YouTube, JioHotstar, Amazon Prime Video, Disney+, Sony LIV, ZEE5.',
    };
  }

  if (selectedPlatformId && PLATFORM_BY_ID[selectedPlatformId] && detected.id !== selectedPlatformId) {
    const selected = PLATFORM_BY_ID[selectedPlatformId];
    return {
      valid: false,
      detectedPlatform: detected,
      error: `This URL belongs to ${detected.name}, not ${selected.name}. Select ${detected.name} or paste a ${selected.name} link.`,
    };
  }

  let externalVideoId = null;
  if (detected.id === 'youtube') {
    externalVideoId = extractYouTubeVideoId(urlObj);
    if (!externalVideoId) {
      return {
        valid: false,
        detectedPlatform: detected,
        error:
          'Please paste a specific YouTube video, Shorts, or live link (e.g., https://www.youtube.com/watch?v=...).',
      };
    }
  }

  return {
    valid: true,
    platform: detected,
    normalizedUrl: urlObj.toString(),
    externalVideoId,
  };
};
