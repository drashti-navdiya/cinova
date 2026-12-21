import zlib from 'zlib';

const DEFAULT_THRESHOLD_BYTES = 1024; // 1 KB minimum to avoid inflating/slowing tiny payloads
const BROTLI_QUALITY = 5; // Benchmarked sweet spot: beats gzip-6 with equal/lower CPU cost
const GZIP_LEVEL = 6;

// Strictly exclude media streaming, binary uploads, and Socket.IO/WebSocket channels
const EXCLUDED_PATH_PATTERN = /^\/(socket\.io|uploads)(\/|$)|\/stream(\?|$|\/)/i;

const COMPRESSIBLE_TYPE_PATTERN =
  /^(text\/(?!event-stream\b)|application\/(json|ld\+json|javascript|x-javascript|xml|rss\+xml|atom\+xml|xhtml\+xml|manifest\+json|problem\+json)|image\/svg\+xml)/i;

const ALREADY_COMPRESSED_TYPE_PATTERN =
  /^(video\/|audio\/|image\/(?!svg\+xml)|font\/woff2?|application\/(zip|gzip|x-gzip|x-brotli|x-rar-compressed|x-7z-compressed|pdf|octet-stream|wasm))/i;

/**
 * Parses HTTP Accept-Encoding header with RFC 9110 q-value negotiation.
 * Priority: br (Brotli) > gzip > identity (uncompressed).
 */
export const negotiateEncoding = (acceptEncodingHeader = '') => {
  const header = String(acceptEncodingHeader || '').toLowerCase();
  if (!header.trim()) return 'identity';

  let brQ = null;
  let gzipQ = null;
  let starQ = null;

  for (const part of header.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const segments = trimmed.split(';').map((s) => s.trim());
    const name = segments[0];
    let q = 1.0;

    for (let i = 1; i < segments.length; i += 1) {
      const m = segments[i].match(/^q=([0-9]*\.?[0-9]+)$/);
      if (m) {
        q = Math.max(0, Math.min(1, parseFloat(m[1])));
      }
    }

    if (name === 'br') brQ = q;
    else if (name === 'gzip' || name === 'x-gzip') gzipQ = q;
    else if (name === '*') starQ = q;
  }

  const resolvedBr = brQ !== null ? brQ : starQ !== null ? starQ : 0;
  const resolvedGzip = gzipQ !== null ? gzipQ : starQ !== null ? starQ : 0;

  if (resolvedBr <= 0 && resolvedGzip <= 0) return 'identity';
  if (resolvedBr > 0 && resolvedBr >= resolvedGzip) return 'br';
  if (resolvedGzip > 0) return 'gzip';
  if (resolvedBr > 0) return 'br';
  return 'identity';
};

const appendVaryAcceptEncoding = (res) => {
  const existing = res.getHeader('Vary');
  if (!existing) {
    res.setHeader('Vary', 'Accept-Encoding');
    return;
  }
  const str = Array.isArray(existing) ? existing.join(', ') : String(existing);
  const tokens = str.split(',').map((t) => t.trim().toLowerCase());
  if (!tokens.includes('accept-encoding')) {
    res.setHeader('Vary', `${str}, Accept-Encoding`);
  }
};

const isCompressibleContentType = (rawType) => {
  if (!rawType) return false;
  const ct = String(rawType).split(';')[0].trim().toLowerCase();
  if (!ct) return false;
  if (ALREADY_COMPRESSED_TYPE_PATTERN.test(ct)) return false;
  return COMPRESSIBLE_TYPE_PATTERN.test(ct);
};

const isRequestBypassed = (req) => {
  if (req.method === 'HEAD') return true;
  if (req.headers.upgrade) return true; // WebSocket / Socket.IO upgrade
  if (req.headers.range) return true; // Byte-range video streaming
  const urlPath = (req.originalUrl || req.url || '').split('?')[0];
  if (EXCLUDED_PATH_PATTERN.test(urlPath)) return true;
  return false;
};

/**
 * Production-ready, zero-dependency HTTP compression middleware using Node's native zlib.
 * Supports Brotli (br) first, Gzip (gzip) fallback, and uncompressed identity fallback.
 */
export const createCompressionMiddleware = ({
  threshold = DEFAULT_THRESHOLD_BYTES,
  brotliQuality = BROTLI_QUALITY,
  gzipLevel = GZIP_LEVEL,
} = {}) => {
  return (req, res, next) => {
    if (isRequestBypassed(req)) {
      return next();
    }

    const encoding = negotiateEncoding(req.headers['accept-encoding']);
    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);

    let decided = false;
    let compressor = null;

    const shouldSkipResponse = (knownLength) => {
      if (res.headersSent) return true;
      if (res.statusCode < 200 || res.statusCode === 204 || res.statusCode === 206 || res.statusCode === 304) {
        return true;
      }
      if (res.getHeader('Content-Encoding')) return true; // Avoid double compression
      if (res.getHeader('Content-Range')) return true; // Protect partial video responses
      const cc = String(res.getHeader('Cache-Control') || '').toLowerCase();
      if (cc.includes('no-transform')) return true;
      if (!isCompressibleContentType(res.getHeader('Content-Type'))) return true;
      if (knownLength !== null && knownLength < threshold) return true;
      return false;
    };

    const initDecision = (knownLength) => {
      if (decided) return Boolean(compressor);
      decided = true;

      if (shouldSkipResponse(knownLength)) {
        return false;
      }

      // Always vary on Accept-Encoding for compressible responses >= threshold
      appendVaryAcceptEncoding(res);

      if (encoding === 'identity') {
        return false;
      }

      res.setHeader('Content-Encoding', encoding);
      res.removeHeader('Content-Length');

      if (encoding === 'br') {
        compressor = zlib.createBrotliCompress({
          params: {
            [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
            [zlib.constants.BROTLI_PARAM_QUALITY]: brotliQuality,
          },
        });
      } else {
        compressor = zlib.createGzip({
          level: gzipLevel,
        });
      }

      compressor.on('data', (buf) => {
        originalWrite(buf);
      });
      compressor.on('end', () => {
        originalEnd();
      });
      compressor.on('error', () => {
        if (!res.writableEnded) {
          originalEnd();
        }
      });

      return true;
    };

    res.write = (chunk, enc, cb) => {
      if (!decided) {
        const headerLen = res.getHeader('Content-Length');
        const knownLength = headerLen !== undefined ? Number(headerLen) : null;
        if (!initDecision(Number.isFinite(knownLength) ? knownLength : null)) {
          return originalWrite(chunk, enc, cb);
        }
      }
      if (compressor) {
        return compressor.write(chunk, enc, cb);
      }
      return originalWrite(chunk, enc, cb);
    };

    res.end = (chunk, enc, cb) => {
      if (!decided) {
        const isBufferOrStr = chunk !== undefined && chunk !== null && typeof chunk !== 'function';
        const headerLen = res.getHeader('Content-Length');
        let knownLength = headerLen !== undefined ? Number(headerLen) : null;
        if (knownLength === null && isBufferOrStr) {
          const byteEncoding = typeof enc === 'string' ? enc : 'utf8';
          knownLength = Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk), byteEncoding);
        }
        if (knownLength === null) knownLength = 0;

        if (!initDecision(Number.isFinite(knownLength) ? knownLength : 0)) {
          return originalEnd(chunk, enc, cb);
        }
      }

      if (compressor) {
        if (typeof chunk === 'function') {
          return compressor.end(chunk);
        }
        if (typeof enc === 'function') {
          if (chunk !== undefined && chunk !== null) {
            compressor.write(chunk);
          }
          return compressor.end(enc);
        }
        if (chunk !== undefined && chunk !== null) {
          compressor.write(chunk, enc);
        }
        return compressor.end(cb);
      }

      return originalEnd(chunk, enc, cb);
    };

    return next();
  };
};
