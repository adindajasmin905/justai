import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { TtlLruCache } from '../utils/cache.js';

const MODEL_NAME = 'gemini-4-hydrogen';
const RESPONSE_CACHE = new TtlLruCache({ maxEntries: 250, ttlMs: 15 * 60 * 1000 });
const IN_FLIGHT_REQUESTS = new Map();

let aiClient = null;
let cachedApiKey = null;

function getAiClient() {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return null;
  }

  if (!aiClient || cachedApiKey !== apiKey) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }

  return aiClient;
}

const CONTENT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    productSummary: {
      type: Type.STRING,
      description:
        'Ringkasan 1 kalimat singkat yang membuktikan pemahaman akurat terhadap produk/topik pengguna.',
    },
    idea: {
      type: Type.STRING,
      description:
        'Judul atau sudut pandang ide konten video pendek yang spesifik, menarik perhatian, dan relevan dengan produk.',
    },
    scriptSegments: {
      type: Type.ARRAY,
      description: 'Daftar segmen naskah video pendek berurutan dengan timestamp tepat sesuai durasi.',
      items: {
        type: Type.OBJECT,
        properties: {
          timeRange: {
            type: Type.STRING,
            description: 'Rentang waktu segmen, misalnya 0-3s.',
          },
          label: {
            type: Type.STRING,
            description: 'Nama bagian segmen, misalnya Hook, Masalah, Solusi & Keunggulan, atau CTA.',
          },
          text: {
            type: Type.STRING,
            description: 'Kalimat narasi/dialog siap baca untuk segmen tersebut dalam Bahasa Indonesia.',
          },
        },
        required: ['timeRange', 'label', 'text'],
      },
    },
    caption: {
      type: Type.STRING,
      description:
        'Caption media sosial yang natural, persuasif, sesuai platform, dan bebas klaim palsu.',
    },
    hashtags: {
      type: Type.ARRAY,
      description: '5 sampai 7 hashtag relevan diawali simbol # tanpa spasi.',
      items: {
        type: Type.STRING,
      },
    },
    visualTip: {
      type: Type.STRING,
      description:
        '1 tips singkat pengambilan gambar / visual B-roll yang paling efektif untuk produk tersebut.',
    },
  },
  required: ['productSummary', 'idea', 'scriptSegments', 'caption', 'hashtags', 'visualTip'],
};

const SYSTEM_INSTRUCTION = `Kamu adalah JUSTside AI, asisten ahli strategi konten video pendek (TikTok, Instagram Reels, YouTube Shorts, Shopee Video) untuk kreator dan brand Indonesia.

Aturan Ketat Akurasi Jawaban:
1. Selalu pahami produk/topik pengguna secara faktual dan spesifik sesuai nama produk yang diberikan. Jangan pernah mencampuradukkan karakteristik produk yang berbeda (misalnya jangan menyebut fitur skincare untuk produk makanan atau elektronik).
2. Jika kategori yang dipilih kurang sesuai dengan produk (atau bertipe "Umum / Lainnya"), tetap prioritaskan fakta dan fungsi asli dari nama produk/topik yang dimasukkan pengguna.
3. Jangan pernah mengarang klaim palsu seperti nomor BPOM, sertifikasi medis, hasil uji klinis persentase tertentu, atau nominal diskon spesifik kecuali memang disebutkan oleh pengguna.
4. Sesuaikan Call-To-Action (CTA) dengan platform target:
   - TikTok / Shopee Video: boleh mengarahkan ke keranjang kuning atau tautan produk.
   - Instagram Reels: arahkan ke komentar, DM, atau link di bio.
   - YouTube Shorts: arahkan ke deskripsi, komentar tersemat, atau subscribe.
5. Patuhi struktur segmen waktu dan batas panjang kata agar naskah benar-benar pas dibaca dalam durasi video yang diminta.
6. Gunakan Bahasa Indonesia yang natural, lugas, enak dibaca di depan kamera, dan sesuai gaya bahasa (tone) yang dipilih.
7. Format setiap hashtag diawali "#" tanpa spasi (contoh: #SkincareRoutine).`;

function buildPrompt({ topic, category, duration, platform, tone }) {
  const segmentPlan = duration.segments
    .map((s) => `- ${s.timeRange} (${s.label})`)
    .join('\n');

  return `Buatkan paket konten video pendek 4-in-1 yang akurat dan siap produksi untuk detail berikut:

- Nama Produk / Topik: "${topic}"
- Kategori Dipilih: ${category.label} (${category.description})
- Durasi Video: ${duration.id} (${duration.seconds} detik)
- Panduan Panjang Naskah: ${duration.pacingGuide}
- Platform Target: ${platform.label}
- Gaya Bahasa / Tone: ${tone.label}

Struktur Segmen Wajib untuk Durasi ${duration.id}:
${segmentPlan}

Pastikan setiap bagian (productSummary, idea, scriptSegments, caption, hashtags, visualTip) 100% relevan dengan "${topic}".`;
}

function normalizeHashtags(hashtags, topic) {
  const cleaned = [];
  const seen = new Set();

  if (Array.isArray(hashtags)) {
    for (const raw of hashtags) {
      if (typeof raw !== 'string') continue;
      const sanitized = raw.replace(/\s+/g, '').replace(/[^a-zA-Z0-9_#]/g, '');
      const withHash = sanitized.startsWith('#') ? sanitized : `#${sanitized}`;
      if (withHash.length > 1 && !seen.has(withHash.toLowerCase())) {
        seen.add(withHash.toLowerCase());
        cleaned.push(withHash);
      }
    }
  }

  if (cleaned.length === 0) {
    const topicTag = topic.replace(/[^a-zA-Z0-9]/g, '');
    if (topicTag) cleaned.push(`#${topicTag}`);
    cleaned.push('#KontenKreator', '#RekomendasiProduk');
  }

  return cleaned.slice(0, 8);
}

function sanitizeGeneratedResult(rawData, { topic, duration }) {
  if (!rawData || typeof rawData !== 'object') {
    throw new Error('Respons AI tidak valid.');
  }

  const productSummary =
    typeof rawData.productSummary === 'string' && rawData.productSummary.trim()
      ? rawData.productSummary.trim()
      : `Konten untuk ${topic}`;

  const idea =
    typeof rawData.idea === 'string' && rawData.idea.trim()
      ? rawData.idea.trim()
      : `Review & Rekomendasi ${topic}`;

  const rawSegments = Array.isArray(rawData.scriptSegments) ? rawData.scriptSegments : [];
  const scriptSegments = rawSegments
    .filter(
      (seg) =>
        seg &&
        typeof seg.timeRange === 'string' &&
        typeof seg.label === 'string' &&
        typeof seg.text === 'string' &&
        seg.text.trim().length > 0
    )
    .map((seg) => ({
      timeRange: seg.timeRange.trim(),
      label: seg.label.trim(),
      text: seg.text.trim(),
    }));

  if (scriptSegments.length === 0) {
    throw new Error(`Naskah untuk durasi ${duration.id} tidak terbentuk dengan lengkap.`);
  }

  const caption =
    typeof rawData.caption === 'string' && rawData.caption.trim()
      ? rawData.caption.trim()
      : `Kenalan lebih dekat dengan ${topic}!`;

  const hashtags = normalizeHashtags(rawData.hashtags, topic);

  const visualTip =
    typeof rawData.visualTip === 'string' && rawData.visualTip.trim()
      ? rawData.visualTip.trim()
      : 'Gunakan pencahayaan terang dan tampilkan detail produk secara close-up di 3 detik pertama.';

  return {
    productSummary,
    idea,
    scriptSegments,
    caption,
    hashtags,
    visualTip,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err) {
  const status = err?.status || err?.code;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('resource_exhausted') || msg.includes('unavailable') || msg.includes('timeout');
}

function mapGeminiError(err) {
  const status = Number(err?.status) || 502;
  const message = String(err?.message || '');

  if (status === 400 || message.includes('API_KEY_INVALID')) {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'API key Gemini tidak valid. Periksa pengaturan key di Settings > Secrets.',
    };
  }
  if (status === 403 || message.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      code: 'PERMISSION_DENIED',
      message: 'Akses ke layanan Gemini ditolak. Periksa izin API key di Settings > Secrets.',
    };
  }
  if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'UPSTREAM_QUOTA_EXCEEDED',
      message: 'Kuota permintaan AI sedang penuh. Silakan coba kembali beberapa saat lagi.',
    };
  }
  if (status === 404 || message.includes('NOT_FOUND')) {
    return {
      status: 500,
      code: 'MODEL_UNAVAILABLE',
      message: 'Model AI yang diminta sedang tidak tersedia. Silakan coba lagi nanti.',
    };
  }

  return {
    status: 500,
    code: 'AI_GENERATION_FAILED',
    message: 'Gagal menghasilkan konten dari layanan AI. Silakan coba lagi.',
  };
}

async function executeWithRetry(fn, maxRetries = 2) {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isRetryableError(err)) {
        throw err;
      }
      const backoffMs = 400 * Math.pow(2, attempt);
      attempt += 1;
      await sleep(backoffMs);
    }
  }
}

export async function generateContentPackage({ topic, category, duration, platform, tone }) {
  const cacheKey = JSON.stringify([
    topic.toLowerCase(),
    category.id,
    duration.id,
    platform.id,
    tone.id,
  ]);

  const cached = RESPONSE_CACHE.get(cacheKey);
  if (cached) {
    return { data: cached, cached: true };
  }

  if (IN_FLIGHT_REQUESTS.has(cacheKey)) {
    const data = await IN_FLIGHT_REQUESTS.get(cacheKey);
    return { data, cached: true };
  }

  const ai = getAiClient();
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured');
    err.exposed = {
      status: 500,
      code: 'AI_NOT_CONFIGURED',
      message: 'Layanan AI belum aktif karena GEMINI_API_KEY belum diatur di panel Settings > Secrets.',
    };
    throw err;
  }

  if ((process.env.GEMINI_API_KEY || '').trim().startsWith('sk-or-')) {
    const err = new Error('OpenRouter key provided instead of Gemini API key');
    err.exposed = {
      status: 400,
      code: 'API_KEY_INVALID',
      message:
        'Key yang digunakan bukan Gemini API Key (terdeteksi format OpenRouter). Gunakan Google Gemini API Key di panel Settings > Secrets.',
    };
    throw err;
  }

  const promise = (async () => {
    try {
      const response = await executeWithRetry(() =>
        ai.models.generateContent({
          model: MODEL_NAME,
          contents: buildPrompt({ topic, category, duration, platform, tone }),
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: CONTENT_RESPONSE_SCHEMA,
          },
        })
      );

      const rawText = (response.text || '').trim();
      if (!rawText) {
        throw new Error('Empty response from Gemini');
      }

      const parsed = JSON.parse(rawText);
      const sanitized = sanitizeGeneratedResult(parsed, { topic, duration });
      RESPONSE_CACHE.set(cacheKey, sanitized);
      return sanitized;
    } catch (err) {
      if (err.exposed) throw err;
      const mapped = mapGeminiError(err);
      const wrapped = new Error(mapped.message);
      wrapped.exposed = mapped;
      throw wrapped;
    } finally {
      IN_FLIGHT_REQUESTS.delete(cacheKey);
    }
  })();

  IN_FLIGHT_REQUESTS.set(cacheKey, promise);
  const data = await promise;
  return { data, cached: false };
}

export function getCacheStats() {
  return {
    entries: RESPONSE_CACHE.size(),
  };
}
