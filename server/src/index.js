import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
import multer from 'multer';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { initDatabase, closeDatabase, getDatabaseHealth, models } from './db.js';
import { setupSocketIO } from './socket.js';
import { authMiddleware, getJwtSecret } from './auth.js';
import { getPublicErrorMessage, isProductionEnv, sendServerError } from './utils/httpError.js';
import {
  isCloudinaryConfigured,
  getUploadStorageStatus,
  uploadBufferToCloudinary,
  saveBufferLocally
} from './utils/mediaStorage.js';

// Route imports
import authRoutes from './routes/auth.js';
import itemRoutes from './routes/items.js';
import requestRoutes from './routes/requests.js';
import conversationRoutes from './routes/conversations.js';
import callRoutes from './routes/calls.js';
import notificationRoutes from './routes/notifications.js';
import communityRoutes from './routes/community.js';
import researchRoutes from './routes/research.js';
import deliveryRoutes from './routes/delivery.js';
import disputeRoutes from './routes/disputes.js';
import userRoutes from './routes/users.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_PATH = path.resolve(__dirname, '../.env');
const UPLOAD_DIR = path.resolve(__dirname, '../uploads');

dotenv.config({ path: ENV_PATH });

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const app = express();
const server = http.createServer(app);

function parseTrustProxy() {
  const raw = process.env.TRUST_PROXY;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const normalized = raw.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
    const hops = Number.parseInt(normalized, 10);
    if (Number.isInteger(hops) && hops >= 0) return hops;
  }
  return process.env.NODE_ENV === 'production' ? 1 : false;
}

function parsePositiveInt(raw, fallback) {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function createRateLimiter({ windowMs, max, error, skip }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    ...(skip ? { skip } : {}),
    handler: (req, res) => {
      return res.status(429).json({ error });
    }
  });
}

app.set('trust proxy', parseTrustProxy());

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false
  })
);

function normalizeOrigin(origin) {
  return typeof origin === 'string' ? origin.trim().replace(/\/+$/, '') : '';
}

// Explicit CORS configuration
function parseAllowedOrigins() {
  const rawParts = [];
  if (process.env.CLIENT_URL) {
    rawParts.push(...process.env.CLIENT_URL.split(','));
  }
  if (process.env.ALLOWED_ORIGINS) {
    rawParts.push(...process.env.ALLOWED_ORIGINS.split(','));
  }

  const list = Array.from(
    new Set(
      rawParts
        .map(normalizeOrigin)
        .filter((origin) => origin && origin !== '*')
    )
  );

  if (list.length > 0) {
    // In local dev, ensure loopback IPv4 alias works alongside localhost if localhost:5173 is configured
    if (!isProductionEnv() && list.includes('http://localhost:5173') && !list.includes('http://127.0.0.1:5173')) {
      list.push('http://127.0.0.1:5173');
    }
    return list;
  }

  if (isProductionEnv()) {
    return [];
  }

  return ['http://localhost:5173', 'http://127.0.0.1:5173'];
}

const allowedOrigins = parseAllowedOrigins();

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests without an Origin header (same-origin Vite proxy, curl, server-to-server)
    if (!origin) {
      return callback(null, true);
    }
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS'));
  },
  credentials: true
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: parsePositiveInt(process.env.RATE_LIMIT_AUTH_MAX, 25),
  error: 'Too many authentication attempts. Please wait before trying again.'
});

const uploadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: parsePositiveInt(process.env.RATE_LIMIT_UPLOAD_MAX, 30),
  error: 'Too many upload requests. Please wait before uploading more files.'
});

const apiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: parsePositiveInt(process.env.RATE_LIMIT_API_MAX, 400),
  error: 'Too many requests. Please slow down and try again shortly.',
  skip: (req) => req.path === '/health'
});

app.use('/api', apiRateLimiter);
app.use(
  ['/api/auth/login', '/api/auth/register', '/api/auth/forgot-password', '/api/delivery/login', '/api/delivery/register'],
  authRateLimiter
);

// Serve uploads statically
app.use('/uploads', express.static(UPLOAD_DIR));

// Configure Multer in memory so uploads stream cleanly to Cloudinary or dev local disk after validation
const storage = multer.memoryStorage();

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    const allowedExt = /^\.(jpeg|jpg|png|webp|gif)$/i;
    const allowedMime = /^image\/(jpeg|jpg|png|webp|gif)$/i;
    const extMatch = allowedExt.test(path.extname(file.originalname));
    const mimeMatch = allowedMime.test(file.mimetype);
    if (extMatch && mimeMatch) {
      cb(null, true);
    } else {
      cb(new Error('Only image files (jpeg, jpg, png, webp, gif) are allowed.'));
    }
  }
});

// Authenticated file upload endpoint (Cloudinary in cloud/configured envs; local disk fallback only in non-production)
app.post('/api/upload', uploadRateLimiter, authMiddleware, (req, res) => {
  if (isProductionEnv() && !isCloudinaryConfigured()) {
    return res.status(503).json({
      error: 'Persistent image storage is not configured in production.'
    });
  }

  upload.single('file')(req, res, async (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'File size exceeds the 5MB limit.' });
      }
      return res.status(400).json({ error: err.message || 'File upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No file was uploaded.' });
    }

    try {
      if (isCloudinaryConfigured()) {
        const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
          mimetype: req.file.mimetype
        });
        return res.json(uploaded);
      }

      if (isProductionEnv()) {
        return res.status(503).json({
          error: 'Persistent image storage is not configured in production.'
        });
      }

      const saved = saveBufferLocally(
        req.file.buffer,
        req.file.originalname,
        UPLOAD_DIR,
        req.file.mimetype
      );
      return res.json(saved);
    } catch (uploadErr) {
      return sendServerError(res, 'upload:image', uploadErr, 'Failed to store uploaded image.');
    }
  });
});

// REST API Routes
app.use('/api/auth', authRoutes);
app.use('/api/items', itemRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/community', communityRoutes);
app.use('/api/research', researchRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/disputes', disputeRoutes);
app.use('/api/users', userRoutes);

// Health check endpoint (non-sensitive DB & storage status)
app.get('/api/health', (req, res) => {
  const database = getDatabaseHealth();
  const storageStatus = getUploadStorageStatus();
  const isHealthy = database.connected;
  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'healthy' : 'degraded',
    service: 'NeedLoop Backend API & Signalling Server',
    timestamp: new Date().toISOString(),
    database,
    storage: storageStatus
  });
});

// Clean error handler (including CORS rejections & sanitized production errors)
app.use((err, req, res, next) => {
  if (err && err.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request payload.' });
  }
  console.error(`[EXPRESS_ERROR] ${req.method} ${req.originalUrl}:`, err?.stack || err?.message || err);
  if (res.headersSent) {
    return next(err);
  }
  return res.status(500).json({
    error: getPublicErrorMessage('Internal server error.', err)
  });
});

// Initialize Socket.IO with explicit allowed origins
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

setupSocketIO(io);
app.set('io', io);
models.Notification.setAfterCreateHook((notification) => {
  if (notification && notification.recipient) {
    io.to(`user:${String(notification.recipient)}`).emit('notification_created', { notification });
  }
});

// Server startup
const PORT = process.env.PORT || 5000;

async function start() {
  // Require JWT_SECRET at startup and fail safely if missing
  try {
    getJwtSecret();
  } catch (err) {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  }

  await initDatabase(process.env.MONGODB_URI);

  // Never auto-seed in production; require explicit development-only opt-in
  const isProduction = process.env.NODE_ENV === 'production';
  const allowDevAutoSeed = process.env.ALLOW_DEV_AUTO_SEED === 'true';
  if (!isProduction && allowDevAutoSeed) {
    const userCount = await models.User.countDocuments();
    if (userCount === 0) {
      const seedModulePath = path.resolve(__dirname, './seed.js');
      if (!fs.existsSync(seedModulePath)) {
        console.warn('⚠️ Optional local seed functionality is unavailable; continuing startup without seeding.');
      } else {
        try {
          const seedModule = await import(pathToFileURL(seedModulePath).href);
          if (typeof seedModule?.runSeed === 'function') {
            console.log('Database empty and ALLOW_DEV_AUTO_SEED=true. Populating development seed data...');
            await seedModule.runSeed();
          } else {
            console.warn('⚠️ Optional local seed functionality is unavailable; continuing startup without seeding.');
          }
        } catch {
          console.warn('⚠️ Optional local seed functionality is unavailable; continuing startup without seeding.');
        }
      }
    }
  }

  if (isProductionEnv() && allowedOrigins.length === 0) {
    console.warn('⚠️ Production CORS: Neither CLIENT_URL nor ALLOWED_ORIGINS is configured; cross-origin browser requests will be rejected.');
  }
  if (isProductionEnv() && !isCloudinaryConfigured()) {
    console.warn('⚠️ Production Storage: Cloudinary credentials are not set; POST /api/upload will reject uploads with 503.');
  }

  server.listen(PORT, () => {
    console.log(`🚀 NeedLoop Server listening on http://localhost:${PORT}`);
    console.log(`📡 Socket.IO Real-time & WebRTC Signalling active on port ${PORT}`);
  });

  let isShuttingDown = false;
  const shutdown = async (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`Received ${signal}. Gracefully shutting down NeedLoop Server...`);

    const forceTimer = setTimeout(() => {
      console.error('Forced server shutdown after timeout.');
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    try {
      await new Promise((resolve) => io.close(() => resolve()));
      await new Promise((resolve) => server.close(() => resolve()));
      await closeDatabase();
      clearTimeout(forceTimer);
      process.exit(0);
    } catch (shutdownErr) {
      console.error('Error during graceful shutdown:', shutdownErr?.message || shutdownErr);
      clearTimeout(forceTimer);
      process.exit(1);
    }
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
