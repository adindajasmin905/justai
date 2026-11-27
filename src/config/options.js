export const CATEGORIES = [
  {
    id: 'beauty',
    label: 'Skincare & Beauty',
    description: 'Perawatan kulit, makeup, parfum, haircare, dan perawatan tubuh',
  },
  {
    id: 'fashion',
    label: 'Fashion & Apparel',
    description: 'Pakaian, hijab, sepatu, tas, jam tangan, dan aksesori gaya',
  },
  {
    id: 'gadget',
    label: 'Gadget & Elektronik',
    description: 'Smartphone, audio, laptop, aksesori teknologi, dan perangkat rumah pintar',
  },
  {
    id: 'kuliner',
    label: 'Makanan & Minuman',
    description: 'Makanan ringan, minuman, kopi, sambal, kuliner, dan bahan makanan',
  },
  {
    id: 'edukasi',
    label: 'Edukasi & Jasa',
    description: 'Kursus online, buku, aplikasi produktivitas, jasa kreatif, dan layanan profesional',
  },
  {
    id: 'general',
    label: 'Umum / Lainnya',
    description: 'Perlengkapan rumah tangga, hobi, otomotif, kesehatan umum, dan topik lainnya',
  },
];

export const DURATIONS = [
  {
    id: '15 Detik',
    seconds: 15,
    pacingGuide: '35-45 kata total. Sangat padat, langsung ke inti keunggulan dan CTA cepat.',
    segments: [
      { timeRange: '0-3s', label: 'Hook' },
      { timeRange: '4-12s', label: 'Isi & Keunggulan' },
      { timeRange: '13-15s', label: 'CTA' },
    ],
  },
  {
    id: '30 Detik',
    seconds: 30,
    pacingGuide: '70-90 kata total. Seimbang antara hook, masalah audiens, solusi produk, dan CTA.',
    segments: [
      { timeRange: '0-3s', label: 'Hook' },
      { timeRange: '4-10s', label: 'Masalah' },
      { timeRange: '11-22s', label: 'Solusi & Keunggulan' },
      { timeRange: '23-30s', label: 'CTA' },
    ],
  },
  {
    id: '60 Detik',
    seconds: 60,
    pacingGuide: '135-170 kata total. Storytelling lengkap dengan detail fitur, bukti pemakaian, dan CTA persuasif.',
    segments: [
      { timeRange: '0-5s', label: 'Hook' },
      { timeRange: '6-18s', label: 'Masalah & Reality Check' },
      { timeRange: '19-42s', label: 'Detail Keunggulan & Review' },
      { timeRange: '43-52s', label: 'Saran Pemakaian' },
      { timeRange: '53-60s', label: 'CTA' },
    ],
  },
];

export const PLATFORMS = [
  { id: 'tiktok', label: 'TikTok' },
  { id: 'reels', label: 'Instagram Reels' },
  { id: 'shorts', label: 'YouTube Shorts' },
  { id: 'shopee', label: 'Shopee Video' },
];

export const TONES = [
  { id: 'persuasif', label: 'Persuasif & Santai' },
  { id: 'edukatif', label: 'Edukatif & Informatif' },
  { id: 'soft-selling', label: 'Soft Selling & Storytelling' },
  { id: 'hard-selling', label: 'Hard Selling & Urgensi' },
];

const CATEGORY_MAP = new Map(CATEGORIES.map((c) => [c.id, c]));
const DURATION_MAP = new Map(DURATIONS.map((d) => [d.id, d]));
const PLATFORM_MAP = new Map(PLATFORMS.map((p) => [p.id, p]));
const TONE_MAP = new Map(TONES.map((t) => [t.id, t]));

export function normalizeCategory(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase();
  if (CATEGORY_MAP.has(cleaned)) return CATEGORY_MAP.get(cleaned);
  const byLabel = CATEGORIES.find((c) => c.label.toLowerCase() === cleaned);
  return byLabel || null;
}

export function normalizeDuration(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).trim().toLowerCase();
  if (raw === '15' || raw === '15s' || raw === '15 detik') return DURATION_MAP.get('15 Detik');
  if (raw === '30' || raw === '30s' || raw === '30 detik') return DURATION_MAP.get('30 Detik');
  if (raw === '60' || raw === '60s' || raw === '60 detik') return DURATION_MAP.get('60 Detik');
  return null;
}

export function normalizePlatform(value) {
  if (!value) return PLATFORM_MAP.get('tiktok');
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase();
  if (PLATFORM_MAP.has(cleaned)) return PLATFORM_MAP.get(cleaned);
  const byLabel = PLATFORMS.find((p) => p.label.toLowerCase() === cleaned);
  return byLabel || null;
}

export function normalizeTone(value) {
  if (!value) return TONE_MAP.get('persuasif');
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().toLowerCase();
  if (TONE_MAP.has(cleaned)) return TONE_MAP.get(cleaned);
  const byLabel = TONES.find((t) => t.label.toLowerCase() === cleaned);
  return byLabel || null;
}
