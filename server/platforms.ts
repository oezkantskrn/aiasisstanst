export type PlatformId =
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'x'
  | 'linkedin'
  | 'facebook'
  | 'threads'
  | 'pinterest';

export interface PlatformSpec {
  id: PlatformId;
  name: string;
  shortName: string;
  maxChars: number;
  recommendedChars: number;
  maxHashtags: number;
  recommendedHashtags: number;
  requiresMedia: boolean;
  requiresTitle: boolean;
  preferredRatios: string[];
  toneGuide: string;
  accentColor: string;
  ctaHint: string;
  baseUrl: string;
}

export const PLATFORMS: Record<PlatformId, PlatformSpec> = {
  instagram: {
    id: 'instagram',
    name: 'Instagram',
    shortName: 'IG',
    maxChars: 2200,
    recommendedChars: 420,
    maxHashtags: 30,
    recommendedHashtags: 8,
    requiresMedia: true,
    requiresTitle: false,
    preferredRatios: ['4:5', '1:1', '9:16'],
    toneGuide: 'Görsel odaklı, sıcak, hikâye anlatıcılı, kaydırmayı ve kaydetmeyi teşvik eden.',
    accentColor: '#C13584',
    ctaHint: 'Kaydet & yorumlarda paylaş',
    baseUrl: 'https://instagram.com',
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    shortName: 'TT',
    maxChars: 2200,
    recommendedChars: 180,
    maxHashtags: 10,
    recommendedHashtags: 5,
    requiresMedia: true,
    requiresTitle: false,
    preferredRatios: ['9:16'],
    toneGuide: 'İlk 2 saniyede kanca (hook) atan, enerjik, konuşma dilinde ve trend dostu.',
    accentColor: '#111111',
    ctaHint: 'Devamı için takip et',
    baseUrl: 'https://tiktok.com',
  },
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    shortName: 'YT',
    maxChars: 5000,
    recommendedChars: 650,
    maxHashtags: 15,
    recommendedHashtags: 4,
    requiresMedia: false,
    requiresTitle: true,
    preferredRatios: ['16:9', '9:16'],
    toneGuide: 'Arama dostu başlık, net değer önerisi, bölüm ve abone ol çağrısı içeren.',
    accentColor: '#CC0000',
    ctaHint: 'Abone ol & bildirimleri aç',
    baseUrl: 'https://youtube.com',
  },
  x: {
    id: 'x',
    name: 'X (Twitter)',
    shortName: 'X',
    maxChars: 280,
    recommendedChars: 240,
    maxHashtags: 3,
    recommendedHashtags: 2,
    requiresMedia: false,
    requiresTitle: false,
    preferredRatios: ['16:9', '1:1'],
    toneGuide: 'Keskin, öz, güçlü ilk cümleli, 280 karakter sınırını aşmayan, etkileşim odaklı.',
    accentColor: '#1D1D1F',
    ctaHint: 'Sen ne düşünüyorsun?',
    baseUrl: 'https://x.com',
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    shortName: 'IN',
    maxChars: 3000,
    recommendedChars: 900,
    maxHashtags: 5,
    recommendedHashtags: 3,
    requiresMedia: false,
    requiresTitle: false,
    preferredRatios: ['1:1', '16:9', '4:5'],
    toneGuide: 'Profesyonel, veri ve içgörü odaklı, boşluklu okunabilir paragraflı.',
    accentColor: '#0A66C2',
    ctaHint: 'Yorumlarda deneyimini paylaş',
    baseUrl: 'https://linkedin.com',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook',
    shortName: 'FB',
    maxChars: 63206,
    recommendedChars: 350,
    maxHashtags: 6,
    recommendedHashtags: 3,
    requiresMedia: false,
    requiresTitle: false,
    preferredRatios: ['1:1', '16:9'],
    toneGuide: 'Topluluk dostu, anlaşılır, sohbet başlatan ve paylaşılabilir.',
    accentColor: '#1877F2',
    ctaHint: 'Arkadaşlarını etiketle',
    baseUrl: 'https://facebook.com',
  },
  threads: {
    id: 'threads',
    name: 'Threads',
    shortName: 'TH',
    maxChars: 500,
    recommendedChars: 280,
    maxHashtags: 3,
    recommendedHashtags: 1,
    requiresMedia: false,
    requiresTitle: false,
    preferredRatios: ['4:5', '1:1'],
    toneGuide: 'Doğal, samimi, sohbet havasında, kısa ve net.',
    accentColor: '#222222',
    ctaHint: 'Yanıtlarda devam edelim',
    baseUrl: 'https://threads.net',
  },
  pinterest: {
    id: 'pinterest',
    name: 'Pinterest',
    shortName: 'PN',
    maxChars: 500,
    recommendedChars: 260,
    maxHashtags: 5,
    recommendedHashtags: 4,
    requiresMedia: true,
    requiresTitle: true,
    preferredRatios: ['2:3', '9:16'],
    toneGuide: 'İlham verici, SEO anahtar kelimeli, evergreen kaydetme odaklı.',
    accentColor: '#BD081C',
    ctaHint: 'Panona kaydet',
    baseUrl: 'https://pinterest.com',
  },
};

export const PLATFORM_LIST: PlatformSpec[] = Object.values(PLATFORMS);

export function isValidPlatform(id: string): id is PlatformId {
  return Object.prototype.hasOwnProperty.call(PLATFORMS, id);
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#[\p{L}\p{N}_]+/gu);
  return matches ? [...new Set(matches)] : [];
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
}

export interface PlatformValidationResult {
  platform: PlatformId;
  valid: boolean;
  charCount: number;
  maxChars: number;
  hashtagCount: number;
  maxHashtags: number;
  score: number;
  issues: ValidationIssue[];
}

export function validatePostForPlatform(input: {
  platform: PlatformId;
  title?: string;
  body: string;
  hashtags?: string[];
  hasMedia: boolean;
  mediaRatio?: string | null;
}): PlatformValidationResult {
  const spec = PLATFORMS[input.platform];
  const body = (input.body || '').trim();
  const explicitTags = input.hashtags ?? [];
  const inlineTags = extractHashtags(body);
  const allTags = [...new Set([...inlineTags, ...explicitTags.map((t) => (t.startsWith('#') ? t : `#${t}`))])];
  const formattedTagString =
    explicitTags.length > 0
      ? explicitTags
          .map((t) => (t.startsWith('#') ? t : `#${t}`))
          .filter((t) => !inlineTags.includes(t))
          .join(' ')
      : '';
  const combinedText = formattedTagString ? `${body}\n\n${formattedTagString}` : body;
  const charCount = combinedText.length;

  const issues: ValidationIssue[] = [];
  let score = 100;

  if (!body) {
    issues.push({
      level: 'error',
      code: 'EMPTY_BODY',
      message: `${spec.name} için gönderi metni boş olamaz.`,
    });
    score -= 60;
  }

  if (charCount > spec.maxChars) {
    issues.push({
      level: 'error',
      code: 'CHAR_LIMIT_EXCEEDED',
      message: `${spec.name} karakter sınırı aşıldı (${charCount}/${spec.maxChars}). AI uyarlama ile kısaltabilirsiniz.`,
    });
    score -= 40;
  } else if (charCount > spec.recommendedChars * 1.35 && spec.maxChars > 600) {
    issues.push({
      level: 'warning',
      code: 'LONG_CAPTION',
      message: `${spec.name} için önerilen uzunluğun (${spec.recommendedChars} karakter) biraz üzerinde.`,
    });
    score -= 8;
  }

  if (allTags.length > spec.maxHashtags) {
    issues.push({
      level: 'error',
      code: 'TOO_MANY_HASHTAGS',
      message: `${spec.name} en fazla ${spec.maxHashtags} etiket destekler (${allTags.length} kullanıldı).`,
    });
    score -= 20;
  } else if (allTags.length === 0) {
    issues.push({
      level: 'warning',
      code: 'NO_HASHTAGS',
      message: `Keşfedilebilirlik için ${spec.recommendedHashtags} civarı etiket eklemeniz önerilir.`,
    });
    score -= 8;
  }

  if (spec.requiresMedia && !input.hasMedia) {
    issues.push({
      level: 'warning',
      code: 'MEDIA_RECOMMENDED',
      message: `${spec.name} görsel veya video olmadan standart akışta yayınlanamaz. Tasarım Stüdyosu'ndan görsel ekleyin.`,
    });
    score -= 22;
  }

  if (spec.requiresTitle && !(input.title || '').trim()) {
    issues.push({
      level: 'warning',
      code: 'TITLE_MISSING',
      message: `${spec.name} için dikkat çekici bir başlık eklemeniz önerilir.`,
    });
    score -= 10;
  }

  if (input.hasMedia && input.mediaRatio && !spec.preferredRatios.includes(input.mediaRatio)) {
    issues.push({
      level: 'warning',
      code: 'RATIO_MISMATCH',
      message: `Görsel oranı (${input.mediaRatio}), ${spec.name} ideal oranlarıyla (${spec.preferredRatios.join(', ')}) tam eşleşmiyor.`,
    });
    score -= 6;
  }

  const hasError = issues.some((i) => i.level === 'error');
  return {
    platform: input.platform,
    valid: !hasError,
    charCount,
    maxChars: spec.maxChars,
    hashtagCount: allTags.length,
    maxHashtags: spec.maxHashtags,
    score: Math.max(0, Math.min(100, score)),
    issues,
  };
}

export function buildFinalCaption(body: string, hashtags: string[] = []): string {
  const cleanBody = body.trim();
  const inline = extractHashtags(cleanBody).map((h) => h.toLocaleLowerCase('tr-TR'));
  const extras = hashtags
    .map((h) => h.trim().replace(/^#+/, ''))
    .filter(Boolean)
    .map((h) => `#${h}`)
    .filter((h) => !inline.includes(h.toLocaleLowerCase('tr-TR')));
  if (extras.length === 0) return cleanBody;
  return `${cleanBody}\n\n${extras.join(' ')}`;
}
