import fs from 'fs/promises';

const LOCAL_AVATAR_PATH_RE = /^\/avatars\/[a-zA-Z0-9_-]+\.(png|webp|jpg|jpeg|gif)$/i;

/**
 * Validates that an externally supplied avatar path/URL is safe to store and render.
 * Permits local bundled /avatars/* assets or valid http(s) URLs only.
 */
export const isSafeAvatarUrl = (value) => {
  if (value === null || value === undefined || value === '') return true;
  const trimmed = String(value).trim();
  if (!trimmed) return true;
  if (trimmed.length > 500) return false;
  if (LOCAL_AVATAR_PATH_RE.test(trimmed)) return true;

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

/**
 * Validates actual file signature (magic bytes) for JPEG, PNG, GIF, and WebP images.
 */
export const verifyImageMagicBytes = async (filePath) => {
  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const buf = Buffer.alloc(16);
    const { bytesRead } = await handle.read(buf, 0, 16, 0);
    if (bytesRead < 12) return { valid: false, detectedMime: null };

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { valid: true, detectedMime: 'image/png' };
    }

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { valid: true, detectedMime: 'image/jpeg' };
    }

    // GIF: GIF87a or GIF89a
    const gifHeader = buf.subarray(0, 6).toString('ascii');
    if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') {
      return { valid: true, detectedMime: 'image/gif' };
    }

    // WebP: RIFF....WEBP
    if (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { valid: true, detectedMime: 'image/webp' };
    }

    return { valid: false, detectedMime: null };
  } catch {
    return { valid: false, detectedMime: null };
  } finally {
    await handle?.close().catch(() => {});
  }
};
