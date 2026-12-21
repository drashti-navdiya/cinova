/**
 * CINOVA Studio-Grade Real-Time Video Call Filter & AR Engine.
 * Produces a smooth live MediaStream via canvas.captureStream(fps) so BOTH the
 * local preview AND every remote WebRTC participant see the exact effect live.
 */

export const FILTER_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'beauty', label: 'Beauty' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'background', label: 'Background' },
  { id: 'ar', label: 'Face AR' },
  { id: 'camera', label: 'Pro Cam' },
];

export const BACKGROUND_PRESETS = [
  { id: 'cyber', label: 'Cyber Studio', colors: ['#0f172a', '#1d4ed8', '#7c3aed'] },
  { id: 'sunset', label: 'Sunset Glow', colors: ['#1e1b4b', '#be185d', '#f97316'] },
  { id: 'aurora', label: 'Aurora Sky', colors: ['#022c22', '#0d9488', '#38bdf8'] },
  { id: 'cinema', label: 'Theater Lounge', colors: ['#050b18', '#0b1a33', '#0066ff'] },
  { id: 'lavender', label: 'Soft Loft', colors: ['#1e1b4b', '#4c1d95', '#ec4899'] },
];

export const VIDEO_FILTERS = [
  { id: 'none', label: 'Original', emoji: '⭕', category: 'all', description: 'Original unedited camera feed', cssPreview: 'none' },
  { id: 'beauty', label: 'Beauty', emoji: '✨', category: 'beauty', description: 'Silky skin smoothing & luminous lift', cssPreview: 'brightness(1.1) contrast(0.96) saturate(1.12)' },
  { id: 'skin_enhance', label: 'Natural Skin', emoji: '🌸', category: 'beauty', description: 'Balanced warm skin enhancement', cssPreview: 'brightness(1.06) saturate(1.08) sepia(0.08)' },
  { id: 'soft_glow', label: 'Soft Glow', emoji: '💫', category: 'beauty', description: 'Dreamy ring-light soft bloom', cssPreview: 'brightness(1.14) contrast(0.95) saturate(1.05)' },
  { id: 'warm_cinema', label: 'Warm Cinema', emoji: '🌅', category: 'cinematic', description: 'Golden amber film grade', cssPreview: 'sepia(0.28) saturate(1.32) contrast(1.1) brightness(1.02)' },
  { id: 'cool_cinema', label: 'Cool Cinema', emoji: '🌌', category: 'cinematic', description: 'Crisp sapphire night cinema tone', cssPreview: 'contrast(1.18) saturate(1.12) brightness(0.97) hue-rotate(-10deg)' },
  { id: 'vintage', label: 'Vintage 35mm', emoji: '📽️', category: 'cinematic', description: 'Classic faded film with subtle grain', cssPreview: 'sepia(0.38) contrast(0.94) brightness(1.04) saturate(0.85)' },
  { id: 'bw', label: 'B&W Noir', emoji: '🖤', category: 'cinematic', description: 'Rich Leica monochrome cinema look', cssPreview: 'grayscale(1) contrast(1.26) brightness(1.02)' },
  { id: 'pro_studio', label: 'Pro Studio', emoji: '🎥', category: 'camera', description: 'Balanced studio key-light & crisp pop', cssPreview: 'contrast(1.14) brightness(1.05) saturate(1.18)' },
  { id: 'vivid', label: 'Vivid HDR', emoji: '🌈', category: 'camera', description: 'Vibrant color & dynamic contrast', cssPreview: 'saturate(1.48) contrast(1.12) brightness(1.04)' },
  { id: 'bg_blur', label: 'BG Blur', emoji: '🫧', category: 'background', description: 'Portrait bokeh background blur', cssPreview: 'brightness(1.03) contrast(1.04)' },
  { id: 'bg_replace', label: 'Virtual BG', emoji: '🖼️', category: 'background', description: 'Animated studio background swap', cssPreview: 'brightness(1.04) saturate(1.1)' },
  { id: 'cute_cat', label: 'Cute Cat', emoji: '🐱', category: 'ar', description: 'Animated ears, blush & whiskers', cssPreview: 'brightness(1.05) saturate(1.08)' },
  { id: 'bunny', label: 'Bunny AR', emoji: '🐰', category: 'ar', description: 'Floppy ears & soft pink cheeks', cssPreview: 'brightness(1.08) saturate(1.06)' },
  { id: 'hearts_ar', label: 'Heart Crown', emoji: '💖', category: 'ar', description: 'Floating glowing heart halo', cssPreview: 'brightness(1.06) saturate(1.14)' },
  { id: 'sparkle_ar', label: 'Starlight', emoji: '🌟', category: 'ar', description: 'Twinkling animated fairy stars', cssPreview: 'brightness(1.08) contrast(1.05)' },
  { id: 'cyber_visor', label: 'Neon Visor', emoji: '🕶️', category: 'ar', description: 'Futuristic HUD glowing visor', cssPreview: 'contrast(1.14) saturate(1.22)' },
  { id: 'sunglasses_ar', label: 'Shades', emoji: '😎', category: 'ar', description: 'Glossy cinema aviator sunglasses', cssPreview: 'contrast(1.08) saturate(1.1)' },
];

export const DEFAULT_FILTER_ADJUSTMENTS = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  intensity: 0.8,
  bgPreset: 'cyber',
  enabled: true,
};

const isMobileDevice = () =>
  typeof navigator !== 'undefined' &&
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');

const buildCombinedCssFilter = (filterId, adj) => {
  const { brightness = 100, contrast = 100, saturation = 100, intensity = 0.8, enabled = true } = adj;
  const t = Math.max(0.15, Math.min(1, intensity));
  let b = brightness / 100;
  let c = contrast / 100;
  let s = saturation / 100;
  let extra = '';

  if (enabled && filterId && filterId !== 'none') {
    switch (filterId) {
      case 'beauty':
        b *= 1 + 0.09 * t;
        c *= 1 - 0.05 * t;
        s *= 1 + 0.12 * t;
        break;
      case 'skin_enhance':
        b *= 1 + 0.06 * t;
        s *= 1 + 0.08 * t;
        extra = `sepia(${(0.09 * t).toFixed(2)})`;
        break;
      case 'soft_glow':
        b *= 1 + 0.13 * t;
        c *= 1 - 0.04 * t;
        s *= 1 + 0.06 * t;
        break;
      case 'warm_cinema':
        c *= 1 + 0.14 * t;
        s *= 1 + 0.28 * t;
        extra = `sepia(${(0.28 * t).toFixed(2)})`;
        break;
      case 'cool_cinema':
        c *= 1 + 0.18 * t;
        s *= 1 + 0.12 * t;
        b *= 0.96 + 0.02 * t;
        extra = `hue-rotate(${(-12 * t).toFixed(1)}deg)`;
        break;
      case 'vintage':
        b *= 1 + 0.04 * t;
        c *= 1 - 0.07 * t;
        s *= 1 - 0.18 * t;
        extra = `sepia(${(0.42 * t).toFixed(2)})`;
        break;
      case 'bw':
        c *= 1 + 0.28 * t;
        extra = `grayscale(${Math.min(1, t).toFixed(2)})`;
        break;
      case 'pro_studio':
        b *= 1 + 0.05 * t;
        c *= 1 + 0.15 * t;
        s *= 1 + 0.16 * t;
        break;
      case 'vivid':
        b *= 1 + 0.04 * t;
        c *= 1 + 0.12 * t;
        s *= 1 + 0.48 * t;
        break;
      case 'cute_cat':
      case 'bunny':
      case 'hearts_ar':
      case 'sparkle_ar':
        b *= 1 + 0.06 * t;
        s *= 1 + 0.1 * t;
        break;
      case 'cyber_visor':
        c *= 1 + 0.14 * t;
        s *= 1 + 0.2 * t;
        break;
      default:
        break;
    }
  }

  return `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)}) ${extra}`.trim();
};

const drawRoundedRect = (ctx, x, y, w, h, r) => {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
};

const drawRosyCheeks = (ctx, cx, cy, faceW, faceH, alpha = 0.28) => {
  for (const dir of [-1, 1]) {
    const gx = cx + dir * faceW * 0.26;
    const gy = cy + faceH * 0.09;
    const rg = ctx.createRadialGradient(gx, gy, 2, gx, gy, faceW * 0.14);
    rg.addColorStop(0, `rgba(251, 113, 133, ${alpha})`);
    rg.addColorStop(1, 'rgba(251, 113, 133, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(gx, gy, faceW * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
};

const drawAnimatedVirtualBackground = (ctx, w, h, presetId, timeMs) => {
  const preset = BACKGROUND_PRESETS.find((p) => p.id === presetId) || BACKGROUND_PRESETS[0];
  const shift = Math.sin(timeMs / 2400) * 0.25;
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, preset.colors[0]);
  grad.addColorStop(Math.max(0.2, Math.min(0.8, 0.5 + shift)), preset.colors[1]);
  grad.addColorStop(1, preset.colors[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  for (let i = 0; i < 6; i += 1) {
    const bx = w * (0.1 + ((i * 0.19 + Math.sin(timeMs / 3200 + i) * 0.04) % 0.85));
    const by = h * (0.15 + ((i * 0.27 + Math.cos(timeMs / 2800 + i * 1.4) * 0.05) % 0.72));
    const br = Math.min(w, h) * (0.08 + (i % 3) * 0.045);
    const orb = ctx.createRadialGradient(bx, by, 2, bx, by, br);
    orb.addColorStop(0, 'rgba(255,255,255,0.16)');
    orb.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
};

const drawPortraitClip = (ctx, cx, cy, faceW, faceH, w, h) => {
  const rx = Math.max(w * 0.24, faceW * 0.78);
  const ry = Math.max(h * 0.44, faceH * 1.15);
  ctx.beginPath();
  ctx.ellipse(cx, cy + faceH * 0.24, rx, ry, 0, 0, Math.PI * 2);
  ctx.closePath();
};

const drawCuteCatAR = (ctx, cx, cy, faceW, faceH, timeMs) => {
  const twitch = Math.sin(timeMs / 500) > 0.92 ? 0.08 : 0;
  const earW = faceW * 0.23;
  const earH = faceH * 0.25;
  const topY = cy - faceH * 0.5;

  ctx.save();
  drawRosyCheeks(ctx, cx, cy, faceW, faceH, 0.34);

  for (const dir of [-1, 1]) {
    ctx.save();
    const baseCenter = cx + dir * faceW * 0.27;
    ctx.translate(baseCenter, topY + earH * 0.65);
    ctx.rotate(dir * twitch);
    ctx.beginPath();
    ctx.moveTo(-earW * 0.55, 0);
    ctx.lineTo(dir * earW * 0.14, -earH * 0.92);
    ctx.lineTo(earW * 0.55, 0);
    ctx.closePath();
    ctx.fillStyle = '#1e1b4b';
    ctx.fill();
    ctx.lineWidth = Math.max(2, faceW * 0.014);
    ctx.strokeStyle = '#93c5fd';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-earW * 0.28, -earH * 0.08);
    ctx.lineTo(dir * earW * 0.09, -earH * 0.66);
    ctx.lineTo(earW * 0.28, -earH * 0.08);
    ctx.closePath();
    ctx.fillStyle = 'rgba(244, 114, 182, 0.9)';
    ctx.fill();
    ctx.restore();
  }

  const noseY = cy + faceH * 0.08;
  ctx.beginPath();
  ctx.moveTo(cx, noseY + faceH * 0.035);
  ctx.quadraticCurveTo(cx - faceW * 0.045, noseY - faceH * 0.015, cx, noseY - faceH * 0.01);
  ctx.quadraticCurveTo(cx + faceW * 0.045, noseY - faceH * 0.015, cx, noseY + faceH * 0.035);
  ctx.fillStyle = '#fb7185';
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = Math.max(1.5, faceW * 0.008);
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    const startX = cx + dir * faceW * 0.12;
    for (const dy of [-0.025, 0.015, 0.055]) {
      ctx.beginPath();
      ctx.moveTo(startX, noseY + dy * faceH);
      ctx.lineTo(startX + dir * faceW * 0.23, noseY + (dy * 1.4 - 0.01) * faceH);
      ctx.stroke();
    }
  }
  ctx.restore();
};

const drawBunnyAR = (ctx, cx, cy, faceW, faceH, timeMs) => {
  const bob = Math.sin(timeMs / 460) * (faceH * 0.018);
  const topY = cy - faceH * 0.44;
  ctx.save();
  drawRosyCheeks(ctx, cx, cy, faceW, faceH, 0.36);

  for (const dir of [-1, 1]) {
    const baseX = cx + dir * faceW * 0.22;
    ctx.save();
    ctx.translate(baseX, topY + bob);
    ctx.rotate(dir * (0.14 + Math.sin(timeMs / 700 + dir) * 0.04));
    ctx.beginPath();
    ctx.ellipse(0, -faceH * 0.24, faceW * 0.095, faceH * 0.26, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.9)';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, -faceH * 0.22, faceW * 0.052, faceH * 0.17, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(249, 168, 212, 0.92)';
    ctx.fill();
    ctx.restore();
  }

  ctx.beginPath();
  ctx.ellipse(cx, cy + faceH * 0.08, faceW * 0.042, faceH * 0.025, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fda4af';
  ctx.fill();
  ctx.restore();
};

const drawHeart = (ctx, x, y, size, color) => {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.3);
  ctx.bezierCurveTo(-size * 0.6, -size * 0.25, -size * 0.9, size * 0.35, 0, size);
  ctx.bezierCurveTo(size * 0.9, size * 0.35, size * 0.6, -size * 0.25, 0, size * 0.3);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
};

const drawHeartsCrownAR = (ctx, cx, cy, faceW, faceH, timeMs) => {
  drawRosyCheeks(ctx, cx, cy, faceW, faceH, 0.26);
  const crownY = cy - faceH * 0.52;
  const bob = Math.sin(timeMs / 400) * (faceH * 0.022);
  const items = [
    { dx: -0.36, dy: 0.1, s: 0.085, color: '#f472b6' },
    { dx: -0.19, dy: -0.02, s: 0.105, color: '#fb7185' },
    { dx: 0, dy: -0.09, s: 0.13, color: '#c084fc' },
    { dx: 0.19, dy: -0.02, s: 0.105, color: '#fb7185' },
    { dx: 0.36, dy: 0.1, s: 0.085, color: '#f472b6' },
  ];
  ctx.save();
  ctx.shadowColor = 'rgba(236, 72, 153, 0.8)';
  ctx.shadowBlur = 12;
  items.forEach((h, i) => {
    const wave = Math.sin(timeMs / 320 + i * 0.85) * (faceH * 0.02);
    drawHeart(ctx, cx + h.dx * faceW, crownY + h.dy * faceH + bob + wave, h.s * faceW, h.color);
  });
  ctx.restore();
};

const drawStar = (ctx, x, y, r, color, alpha = 1) => {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a + Math.PI / 4) * (r * 0.28), Math.sin(a + Math.PI / 4) * (r * 0.28));
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
};

const drawSparklesAR = (ctx, cx, cy, faceW, faceH, timeMs) => {
  const pts = [
    { dx: -0.45, dy: -0.35, r: 0.055, c: '#7dd3fc' },
    { dx: 0.42, dy: -0.38, r: 0.068, c: '#fde68a' },
    { dx: -0.52, dy: 0.08, r: 0.042, c: '#f9a8d4' },
    { dx: 0.5, dy: 0.05, r: 0.05, c: '#c4b5fd' },
    { dx: 0, dy: -0.55, r: 0.075, c: '#ffffff' },
    { dx: -0.22, dy: -0.5, r: 0.045, c: '#38bdf8' },
    { dx: 0.24, dy: -0.48, r: 0.045, c: '#fde047' },
  ];
  ctx.save();
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 10;
  pts.forEach((p, idx) => {
    const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(timeMs / 420 + idx * 1.1));
    drawStar(
      ctx,
      cx + p.dx * faceW,
      cy + p.dy * faceH + Math.sin(timeMs / 650 + idx) * 5,
      p.r * faceW * (0.75 + 0.35 * twinkle),
      p.c,
      twinkle
    );
  });
  ctx.restore();
};

const drawCyberVisorAR = (ctx, cx, cy, faceW, faceH, timeMs) => {
  const vw = faceW * 0.72;
  const vh = faceH * 0.165;
  const x = cx - vw / 2;
  const y = cy - faceH * 0.1;

  ctx.save();
  ctx.shadowColor = '#00d4ff';
  ctx.shadowBlur = 16;
  const grad = ctx.createLinearGradient(x, y, x + vw, y + vh);
  grad.addColorStop(0, 'rgba(0, 102, 255, 0.85)');
  grad.addColorStop(0.5, 'rgba(0, 212, 255, 0.68)');
  grad.addColorStop(1, 'rgba(168, 85, 247, 0.84)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#bae6fd';
  ctx.lineWidth = Math.max(2, faceW * 0.015);
  drawRoundedRect(ctx, x, y, vw, vh, vh * 0.42);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  drawRoundedRect(ctx, x, y, vw, vh, vh * 0.42);
  ctx.clip();
  const scanX = x + ((timeMs * 0.14) % (vw + 60)) - 30;
  const scanGrad = ctx.createLinearGradient(scanX - 18, 0, scanX + 18, 0);
  scanGrad.addColorStop(0, 'rgba(255,255,255,0)');
  scanGrad.addColorStop(0.5, 'rgba(255,255,255,0.65)');
  scanGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = scanGrad;
  ctx.fillRect(scanX - 18, y, 36, vh);
  ctx.restore();
  ctx.restore();
};

const drawSunglassesAR = (ctx, cx, cy, faceW, faceH) => {
  const lensW = faceW * 0.28;
  const lensH = faceH * 0.145;
  const bridgeW = faceW * 0.08;
  const eyeY = cy - faceH * 0.085;
  const leftX = cx - bridgeW / 2 - lensW;
  const rightX = cx + bridgeW / 2;

  ctx.save();
  const grad = ctx.createLinearGradient(0, eyeY, 0, eyeY + lensH);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.96)');
  grad.addColorStop(1, 'rgba(30, 64, 175, 0.86)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = Math.max(2, faceW * 0.016);

  drawRoundedRect(ctx, leftX, eyeY, lensW, lensH, lensH * 0.4);
  ctx.fill();
  ctx.stroke();

  drawRoundedRect(ctx, rightX, eyeY, lensW, lensH, lensH * 0.4);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(leftX + lensW, eyeY + lensH * 0.22);
  ctx.lineTo(rightX, eyeY + lensH * 0.22);
  ctx.moveTo(leftX, eyeY + lensH * 0.25);
  ctx.lineTo(leftX - lensW * 0.3, eyeY + lensH * 0.14);
  ctx.moveTo(rightX + lensW, eyeY + lensH * 0.25);
  ctx.lineTo(rightX + lensW * 1.3, eyeY + lensH * 0.14);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  for (const lx of [leftX, rightX]) {
    ctx.beginPath();
    ctx.moveTo(lx + lensW * 0.18, eyeY + lensH * 0.15);
    ctx.lineTo(lx + lensW * 0.42, eyeY + lensH * 0.15);
    ctx.lineTo(lx + lensW * 0.24, eyeY + lensH * 0.84);
    ctx.lineTo(lx + lensW * 0.08, eyeY + lensH * 0.84);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
};

const AR_FILTER_IDS = new Set([
  'cute_cat',
  'bunny',
  'hearts_ar',
  'sparkle_ar',
  'cyber_visor',
  'sunglasses_ar',
]);

export const createVideoFilterProcessor = (sourceStream) => {
  const videoTrack = sourceStream?.getVideoTracks?.()[0];
  if (!videoTrack || typeof document === 'undefined') return null;

  const mobile = isMobileDevice();
  const maxWidth = mobile ? 640 : 960;
  const targetFps = mobile ? 24 : 30;

  const videoEl = document.createElement('video');
  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.autoplay = true;
  videoEl.srcObject = new MediaStream([videoTrack]);
  videoEl.play().catch(() => {});

  const canvas = document.createElement('canvas');
  canvas.width = mobile ? 480 : 640;
  canvas.height = mobile ? 360 : 480;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });

  let currentFilter = 'none';
  let adjustments = { ...DEFAULT_FILTER_ADJUSTMENTS };
  let running = true;
  let rafId = null;
  let smoothFace = null;
  let rawFace = null;
  let lastDetectAt = 0;

  const faceDetector =
    typeof window !== 'undefined' && 'FaceDetector' in window
      ? (() => {
          try {
            return new window.FaceDetector({ maxDetectedFaces: 1, fastMode: true });
          } catch {
            return null;
          }
        })()
      : null;

  const renderFrame = (now) => {
    if (!running) return;

    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 480;
    const scale = vw > maxWidth ? maxWidth / vw : 1;
    const targetW = Math.max(160, Math.round(vw * scale));
    const targetH = Math.max(120, Math.round(vh * scale));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const w = canvas.width;
    const h = canvas.height;
    const t = Math.max(0.15, Math.min(1, adjustments.intensity ?? 0.8));

    if (videoEl.readyState >= 2) {
      const needsFace =
        adjustments.enabled &&
        (AR_FILTER_IDS.has(currentFilter) ||
          currentFilter === 'bg_blur' ||
          currentFilter === 'bg_replace');

      if (needsFace && faceDetector && now - lastDetectAt > (mobile ? 180 : 110)) {
        lastDetectAt = now;
        faceDetector
          .detect(videoEl)
          .then((faces) => {
            if (faces && faces.length > 0 && faces[0].boundingBox) {
              const b = faces[0].boundingBox;
              rawFace = {
                cx: (b.x + b.width / 2) * scale,
                cy: (b.y + b.height / 2) * scale,
                w: b.width * scale,
                h: b.height * scale,
              };
            }
          })
          .catch(() => {});
      }

      if (rawFace) {
        if (!smoothFace) {
          smoothFace = { ...rawFace };
        } else {
          smoothFace.cx += (rawFace.cx - smoothFace.cx) * 0.25;
          smoothFace.cy += (rawFace.cy - smoothFace.cy) * 0.25;
          smoothFace.w += (rawFace.w - smoothFace.w) * 0.25;
          smoothFace.h += (rawFace.h - smoothFace.h) * 0.25;
        }
      }

      const cx = smoothFace?.cx ?? w * 0.5;
      const cy = smoothFace?.cy ?? h * 0.45;
      const faceW = smoothFace?.w ?? Math.min(w, h) * 0.48;
      const faceH = smoothFace?.h ?? Math.min(w, h) * 0.58;
      const cssFilter = buildCombinedCssFilter(currentFilter, adjustments);

      if (adjustments.enabled && currentFilter === 'bg_blur') {
        ctx.save();
        ctx.filter = `blur(${Math.round(10 + 10 * t)}px) brightness(0.9)`;
        ctx.drawImage(videoEl, 0, 0, w, h);
        ctx.restore();

        ctx.save();
        drawPortraitClip(ctx, cx, cy, faceW, faceH, w, h);
        ctx.clip();
        ctx.filter = cssFilter;
        ctx.drawImage(videoEl, 0, 0, w, h);
        ctx.restore();
      } else if (adjustments.enabled && currentFilter === 'bg_replace') {
        drawAnimatedVirtualBackground(ctx, w, h, adjustments.bgPreset, now);
        ctx.save();
        drawPortraitClip(ctx, cx, cy, faceW, faceH, w, h);
        ctx.shadowColor = 'rgba(0, 183, 255, 0.35)';
        ctx.shadowBlur = 24;
        ctx.clip();
        ctx.filter = cssFilter;
        ctx.drawImage(videoEl, 0, 0, w, h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.filter = cssFilter;
        ctx.drawImage(videoEl, 0, 0, w, h);
        ctx.restore();
      }

      if (adjustments.enabled) {
        if (currentFilter === 'beauty' || currentFilter === 'skin_enhance') {
          ctx.save();
          ctx.globalAlpha = (currentFilter === 'beauty' ? 0.22 : 0.12) * t;
          ctx.filter = 'blur(8px) brightness(1.12)';
          ctx.drawImage(videoEl, 0, 0, w, h);
          ctx.restore();
        }

        if (currentFilter === 'soft_glow') {
          const rg = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.08, w * 0.5, h * 0.5, w * 0.68);
          rg.addColorStop(0, `rgba(255, 240, 220, ${(0.24 * t).toFixed(2)})`);
          rg.addColorStop(1, `rgba(186, 230, 253, ${(0.06 * t).toFixed(2)})`);
          ctx.fillStyle = rg;
          ctx.fillRect(0, 0, w, h);
        }

        if (currentFilter === 'warm_cinema') {
          const wg = ctx.createLinearGradient(0, 0, w, h);
          wg.addColorStop(0, `rgba(251, 146, 60, ${(0.2 * t).toFixed(2)})`);
          wg.addColorStop(1, `rgba(15, 23, 42, ${(0.28 * t).toFixed(2)})`);
          ctx.fillStyle = wg;
          ctx.fillRect(0, 0, w, h);
        }

        if (currentFilter === 'cool_cinema') {
          const cg = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.2, w * 0.5, h * 0.5, w * 0.72);
          cg.addColorStop(0, `rgba(56, 189, 248, ${(0.08 * t).toFixed(2)})`);
          cg.addColorStop(1, `rgba(5, 11, 24, ${(0.5 * t).toFixed(2)})`);
          ctx.fillStyle = cg;
          ctx.fillRect(0, 0, w, h);
        }

        if (currentFilter === 'vintage') {
          const vg = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.22, w * 0.5, h * 0.5, w * 0.75);
          vg.addColorStop(0, `rgba(253, 230, 138, ${(0.08 * t).toFixed(2)})`);
          vg.addColorStop(1, `rgba(41, 25, 14, ${(0.45 * t).toFixed(2)})`);
          ctx.fillStyle = vg;
          ctx.fillRect(0, 0, w, h);
        }

        if (currentFilter === 'pro_studio') {
          const pg = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.28, w * 0.5, h * 0.5, w * 0.78);
          pg.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
          pg.addColorStop(1, `rgba(0, 12, 28, ${(0.28 * t).toFixed(2)})`);
          ctx.fillStyle = pg;
          ctx.fillRect(0, 0, w, h);
        }

        if (currentFilter === 'cute_cat') drawCuteCatAR(ctx, cx, cy, faceW, faceH, now);
        else if (currentFilter === 'bunny') drawBunnyAR(ctx, cx, cy, faceW, faceH, now);
        else if (currentFilter === 'hearts_ar') drawHeartsCrownAR(ctx, cx, cy, faceW, faceH, now);
        else if (currentFilter === 'sparkle_ar') drawSparklesAR(ctx, cx, cy, faceW, faceH, now);
        else if (currentFilter === 'cyber_visor') drawCyberVisorAR(ctx, cx, cy, faceW, faceH, now);
        else if (currentFilter === 'sunglasses_ar') drawSunglassesAR(ctx, cx, cy, faceW, faceH);
      }
    }

    rafId = requestAnimationFrame(renderFrame);
  };

  rafId = requestAnimationFrame(renderFrame);
  const outputStream = canvas.captureStream ? canvas.captureStream(targetFps) : null;
  const outputTrack = outputStream?.getVideoTracks?.()[0] || null;

  return {
    outputTrack,
    setFilter: (filterId, nextIntensity = adjustments.intensity, nextAdjustments = null) => {
      currentFilter = filterId || 'none';
      if (nextAdjustments && typeof nextAdjustments === 'object') {
        adjustments = { ...adjustments, ...nextAdjustments, intensity: nextIntensity };
      } else {
        adjustments = { ...adjustments, intensity: Math.max(0.15, Math.min(1, Number(nextIntensity) || 0.8)) };
      }
      if (!AR_FILTER_IDS.has(currentFilter) && currentFilter !== 'bg_blur' && currentFilter !== 'bg_replace') {
        rawFace = null;
        smoothFace = null;
      }
    },
    destroy: () => {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      try {
        outputTrack?.stop();
      } catch {
        // ignore
      }
      videoEl.srcObject = null;
    },
  };
};
