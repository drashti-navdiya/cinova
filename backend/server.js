import express from 'express';
import http from 'http';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import { Server } from 'socket.io';
import db, { connectDB } from './config/db.js';
import { env } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import roomRoutes from './routes/roomRoutes.js';
import videoRoutes from './routes/videoRoutes.js';
import historyRoutes from './routes/historyRoutes.js';
import buddyRoutes from './routes/buddyRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import callRoutes from './routes/callRoutes.js';
import pollRoutes from './routes/pollRoutes.js';
import scheduleRoutes from './routes/scheduleRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import { registerSocketHandlers } from './socket/socketHandler.js';
import { startRetentionScheduler } from './services/retentionService.js';
import { ensureBuddySchema } from './services/buddyService.js';
import { ensurePlatformSchema } from './services/platformService.js';
import { ensureUpgradeSchema } from './services/schemaService.js';
import { startPresenceSweep } from './services/presenceService.js';
import { startPollSweep } from './services/pollService.js';
import { startScheduledPartySweep } from './services/scheduleService.js';
import { createCompressionMiddleware } from './middleware/compressionMiddleware.js';

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

const normalizeOrigin = (url) => url.trim().replace(/\/+$/, '');

const configuredOrigins = String(env.clientUrl || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const allowAllOrigins = !env.isProduction && configuredOrigins.includes('*');
const allowedOrigins = new Set([
  ...configuredOrigins.filter((o) => o !== '*'),
  'https://cinova-eight.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);
const vercelPreviewPattern = /^https:\/\/cinova(-[a-z0-9-]+)?\.vercel\.app$/i;

const isLocalOrLanOrigin = (origin) => {
  if (env.isProduction) return false;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(hostname)
    );
  } catch {
    return false;
  }
};

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (allowAllOrigins) return true;
  const normalized = normalizeOrigin(origin);
  return (
    allowedOrigins.has(normalized) ||
    vercelPreviewPattern.test(normalized) ||
    isLocalOrLanOrigin(normalized)
  );
};

// Security headers (cross-origin resource policy allows Vercel frontend to load avatars & media)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false, // API server returns JSON and media streams
  })
);

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// HTTP Response Compression: Brotli (br) > Gzip (gzip) > uncompressed fallback
// Automatically skips <1KB, media streams, Range/206, /uploads/, and Socket.IO
app.use(createCompressionMiddleware({ threshold: 1024, brotliQuality: 5, gzipLevel: 6 }));

// Socket.IO configuration with restricted trusted origins
const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed'), false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
  },
});

app.set('io', io);
registerSocketHandlers(io);

// Basic API route
app.get('/', (_req, res) => {
  res.json({
    success: true,
    message: 'Welcome to CINOVA API',
  });
});

// Health check route
app.get('/api/health', (_req, res) => {
  res.json({
    success: true,
    message: 'CINOVA backend is running',
    timestamp: new Date().toISOString(),
  });
});

// Static uploads (avatars & generated video thumbnails) with nosniff header
const avatarsDir = path.resolve(path.dirname(env.uploadDir), 'avatars');
const thumbnailsDir = path.resolve(path.dirname(env.uploadDir), 'thumbnails');
app.use(
  '/uploads/avatars',
  (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    next();
  },
  express.static(avatarsDir)
);
app.use(
  '/uploads/thumbnails',
  (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=604800');
    next();
  },
  express.static(thumbnailsDir)
);

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api', videoRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/buddies', buddyRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/calls', callRoutes);
app.use('/api', pollRoutes);
app.use('/api/schedule', scheduleRoutes);
app.use('/api/analytics', analyticsRoutes);

// Global error handler (never expose internal stack traces to clients)
app.use((err, _req, res, _next) => {
  console.error('[Server] Unhandled error:', err);
  const status = Number(err.status) || 500;
  res.status(status).json({
    success: false,
    message:
      status >= 500
        ? 'Something went wrong on our end. Please try again.'
        : err.message || 'Request could not be completed.',
  });
});

const startServer = async () => {
  try {
    await connectDB();
    await ensureBuddySchema();
    await ensurePlatformSchema();
    await ensureUpgradeSchema();
    // Mark leftover socket connections from previous server runs as disconnected
    await db
      .query(
        `UPDATE room_member_connections
         SET connection_status = 'disconnected', disconnected_at = NOW()
         WHERE connection_status = 'connected'`
      )
      .catch(() => {});
    startRetentionScheduler();
    startPresenceSweep(io);
    startPollSweep(io);
    startScheduledPartySweep(io);

    server.listen(env.port, () => {
      console.log(`CINOVA server running on port ${env.port}`);
    });
  } catch (error) {
    console.error('Failed to start CINOVA server:', error.message);
    process.exit(1);
  }
};

startServer();
