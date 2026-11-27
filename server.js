import compression from 'compression';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  CATEGORIES,
  DURATIONS,
  PLATFORMS,
  TONES,
  normalizeCategory,
  normalizeDuration,
  normalizePlatform,
  normalizeTone,
} from './src/config/options.js';
import { generateContentPackage } from './src/services/geminiContentService.js';
import { buildProjectZip } from './src/utils/projectZip.js';
import { createRateLimiter } from './src/utils/rateLimiter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.set('trust proxy', 1);
app.disable('x-powered-by');

// Gzip / Deflate compression for faster web & mobile API payloads
app.use(compression());

// Baseline security headers compatible with AI Studio iframe preview
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Public stateless REST API CORS support for mobile & cross-origin clients
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, X-Client-Platform, X-App-Version'
  );
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  next();
});

app.use(express.json({ limit: '16kb' }));

// Handle malformed JSON payloads cleanly for mobile clients
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Format body JSON tidak valid.',
      },
    });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Ukuran request terlalu besar (maksimal 16KB).',
      },
    });
  }
  next(err);
});

const generateRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
});

// Health Check Endpoint (v1 + root alias)
function handleHealth(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    success: true,
    service: 'justside-api',
    version: '1.0.0',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
}

// Options Endpoint for Mobile & Web Dynamic Pickers
function handleOptions(req, res) {
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.json({
    success: true,
    data: {
      categories: CATEGORIES,
      durations: DURATIONS.map(({ id, seconds, segments }) => ({
        id,
        seconds,
        segments,
      })),
      platforms: PLATFORMS,
      tones: TONES,
    },
  });
}

function validateGeneratePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      error: {
        code: 'INVALID_PAYLOAD',
        message: 'Body request harus berupa objek JSON.',
      },
    };
  }

  const rawTopic = typeof body.topic === 'string' ? body.topic.replace(/\s+/g, ' ').trim() : '';
  if (rawTopic.length < 2) {
    return {
      error: {
        code: 'INVALID_TOPIC',
        message: 'Nama produk atau topik minimal terdiri dari 2 karakter.',
      },
    };
  }
  if (rawTopic.length > 120) {
    return {
      error: {
        code: 'TOPIC_TOO_LONG',
        message: 'Nama produk atau topik maksimal 120 karakter.',
      },
    };
  }

  // Reject inputs that contain no alphanumeric characters (e.g. only punctuation/emojis)
  if (!/[a-zA-Z0-9]/.test(rawTopic)) {
    return {
      error: {
        code: 'INVALID_TOPIC_FORMAT',
        message: 'Masukkan nama produk atau topik yang jelas menggunakan huruf atau angka.',
      },
    };
  }

  const category = normalizeCategory(body.category || 'general');
  if (!category) {
    return {
      error: {
        code: 'INVALID_CATEGORY',
        message: 'Kategori produk tidak valid. Ambil daftar kategori dari GET /api/v1/options.',
      },
    };
  }

  const duration = normalizeDuration(body.duration || '30 Detik');
  if (!duration) {
    return {
      error: {
        code: 'INVALID_DURATION',
        message: 'Durasi video harus 15 Detik, 30 Detik, atau 60 Detik.',
      },
    };
  }

  const platform = normalizePlatform(body.platform);
  if (!platform) {
    return {
      error: {
        code: 'INVALID_PLATFORM',
        message: 'Platform tidak valid. Pilihan: tiktok, reels, shorts, shopee.',
      },
    };
  }

  const tone = normalizeTone(body.tone);
  if (!tone) {
    return {
      error: {
        code: 'INVALID_TONE',
        message: 'Gaya bahasa tidak valid. Pilihan: persuasif, edukatif, soft-selling, hard-selling.',
      },
    };
  }

  return {
    value: {
      topic: rawTopic,
      category,
      duration,
      platform,
      tone,
    },
  };
}

async function handleGenerate(req, res) {
  const validation = validateGeneratePayload(req.body);
  if (validation.error) {
    return res.status(400).json({
      success: false,
      error: validation.error,
    });
  }

  const { topic, category, duration, platform, tone } = validation.value;
  const startedAt = Date.now();

  try {
    const { data, cached } = await generateContentPackage({
      topic,
      category,
      duration,
      platform,
      tone,
    });

    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      cached,
      latencyMs: Date.now() - startedAt,
      meta: {
        topic,
        category: category.id,
        categoryLabel: category.label,
        duration: duration.id,
        durationSeconds: duration.seconds,
        platform: platform.id,
        platformLabel: platform.label,
        tone: tone.id,
        toneLabel: tone.label,
        generatedAt: new Date().toISOString(),
      },
      data,
    });
  } catch (err) {
    const exposed = err?.exposed || {
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan pada server saat memproses permintaan.',
    };
    return res.status(exposed.status).json({
      success: false,
      error: {
        code: exposed.code,
        message: exposed.message,
      },
    });
  }
}

// Versioned Mobile-Ready API Routes
app.get('/api/v1/health', handleHealth);
app.get('/api/v1/options', handleOptions);
app.post('/api/v1/generate', generateRateLimiter, handleGenerate);

// Convenient Root /api Aliases
app.get('/api/health', handleHealth);
app.get('/api/options', handleOptions);
app.post('/api/generate', generateRateLimiter, handleGenerate);

// API 404 Handler (ensures mobile clients always get JSON)
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'ENDPOINT_NOT_FOUND',
      message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`,
    },
  });
});

// Clean project export ZIP for GitHub migration (excludes secrets & node_modules)
app.get('/download/justside-ai.zip', async (req, res, next) => {
  try {
    const zipBuffer = await buildProjectZip(__dirname);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="justside-ai.zip"');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(zipBuffer);
  } catch (err) {
    next(err);
  }
});

// Static Frontend Assets with cache policy
app.use(
  express.static(PUBLIC_DIR, {
    etag: true,
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    },
  })
);

// SPA / Web Fallback (only for page routes, never for missing .css/.js/asset files)
app.get('*', (req, res) => {
  if (path.extname(req.path)) {
    return res.status(404).type('text/plain').send('Not Found');
  }
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Server Error]', err?.message || err);
  if (req.originalUrl.startsWith('/api')) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Terjadi kesalahan internal server.',
      },
    });
  }
  res.status(500).send('Internal Server Error');
});

app.listen(PORT, HOST, () => {
  console.log(`JUSTside API & Web Server running at http://${HOST}:${PORT}`);
});
