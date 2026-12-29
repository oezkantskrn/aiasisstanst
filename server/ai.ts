import type { DatabaseSync } from 'node:sqlite';
import { decryptSecret, parseSafeHttpUrl } from './security.js';
import { safeJsonParse } from './db.js';
import { PLATFORMS, type PlatformId } from './platforms.js';
import { retrieveContext, type RagCitation } from './rag.js';

export type AiProvider = 'local' | 'gemini' | 'openai';

export interface ResolvedAiConfig {
  provider: AiProvider;
  model: string;
  baseUrl: string;
  apiKey: string;
  temperature: number;
  systemPrompt: string;
}

export interface BrandContext {
  brandName: string;
  tagline: string;
  handle: string;
  voiceTone: string;
  targetAudience: string;
  defaultHashtags: string[];
}

export function getUserAiConfig(db: DatabaseSync, userId: string): ResolvedAiConfig {
  const row = db
    .prepare(`SELECT * FROM ai_settings WHERE user_id = ?`)
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) {
    return {
      provider: 'local',
      model: 'aiasist-local-v1',
      baseUrl: '',
      apiKey: '',
      temperature: 0.7,
      systemPrompt: '',
    };
  }

  const provider = (['local', 'gemini', 'openai'].includes(String(row.provider))
    ? String(row.provider)
    : 'local') as AiProvider;

  return {
    provider,
    model: String(row.model || (provider === 'gemini' ? 'gemini-2.5-flash' : provider === 'openai' ? 'gpt-4o-mini' : 'aiasist-local-v1')),
    baseUrl: String(row.base_url || 'https://api.openai.com/v1'),
    apiKey: decryptSecret(String(row.encrypted_api_key || '')),
    temperature: typeof row.temperature === 'number' ? row.temperature : 0.7,
    systemPrompt: String(row.system_prompt || ''),
  };
}

export function getBrandContext(db: DatabaseSync, userId: string): BrandContext {
  const row = db
    .prepare(`SELECT * FROM brand_kits WHERE user_id = ?`)
    .get(userId) as Record<string, unknown> | undefined;
  return {
    brandName: String(row?.brand_name || 'Markam'),
    tagline: String(row?.tagline || ''),
    handle: String(row?.handle || '@markam'),
    voiceTone: String(row?.voice_tone || 'Samimi, net ve değer odaklı'),
    targetAudience: String(row?.target_audience || ''),
    defaultHashtags: safeJsonParse<string[]>(row?.default_hashtags as string | undefined, []),
  };
}

export function buildSystemPrompt(
  brand: BrandContext,
  platforms: string[],
  citations: RagCitation[],
  customPrompt: string,
): string {
  const lines = [
    'Sen Aiasist adlı çok kanallı sosyal medya içerik stüdyosunun Türkçe yapay zeka stratejisti ve metin yazarısın.',
    `Marka: ${brand.brandName} (${brand.handle}).`,
    brand.tagline ? `Slogan: ${brand.tagline}` : '',
    `Marka dili ve tonu: ${brand.voiceTone}.`,
    brand.targetAudience ? `Hedef kitle: ${brand.targetAudience}.` : '',
    platforms.length > 0 ? `Aktif sosyal medya kanalları: ${platforms.join(', ')}.` : '',
    'Yanıtların açık, uygulanabilir, Türkçe, abartıdan uzak ve doğrudan paylaşılabilir kalitede olsun.',
    customPrompt ? `Kullanıcının ek yönergesi: ${customPrompt}` : '',
  ].filter(Boolean);

  if (citations.length > 0) {
    lines.push('\nMarka Hafızası (RAG) Belgelerinden İlgili Kaynaklar:');
    citations.forEach((c, idx) => {
      lines.push(`[Kaynak ${idx + 1} - ${c.docTitle}]: ${c.snippet}`);
    });
    lines.push('Yanıtında bu kaynaklardan yararlanırken marka gerçeklerine sadık kal ve gerekirse [Kaynak N] şeklinde referans ver.');
  }

  return lines.join('\n');
}

function generateSmartLocalResponse(params: {
  prompt: string;
  brand: BrandContext;
  platforms: string[];
  citations: RagCitation[];
}): string {
  const { prompt, brand, platforms, citations } = params;
  const lower = prompt.toLocaleLowerCase('tr-TR');
  const activeNames = platforms.length > 0 ? platforms.join(', ') : 'Instagram, TikTok, LinkedIn, X';
  const tags =
    brand.defaultHashtags.length > 0
      ? brand.defaultHashtags.slice(0, 5).map((t) => (t.startsWith('#') ? t : `#${t}`)).join(' ')
      : '#SosyalMedya #İçerikÜretimi #MarkaHikayesi #DijitalPazarlama';

  const citationBlock =
    citations.length > 0
      ? `\n\n**Marka Hafızasından Eşleşen Bilgiler:**\n${citations
          .slice(0, 3)
          .map((c, i) => `- **[Kaynak ${i + 1}: ${c.docTitle}]** ${c.snippet.slice(0, 210)}${c.snippet.length > 210 ? '…' : ''}`)
          .join('\n')}`
      : '';

  if (/(takvim|plan|hafta|kampanya|strateji)/.test(lower)) {
    return `${brand.brandName} için ${activeNames} kanallarına uygun **7 Günlük Hızlı İçerik Planı** hazırladım:

**Pazartesi · Değer & Eğitim**
- *Format:* Instagram Karusel / LinkedIn Görselli Gönderi
- *Konu:* Sektörünüzde en sık yapılan 3 hata ve ${brand.brandName} yaklaşımı
- *CTA:* "Bu listeyi kaydetmeyi unutma, sen en çok hangisiyle karşılaşıyorsun?"

**Çarşamba · Kamera Arkası / Hikâye**
- *Format:* TikTok / Reels / YouTube Shorts (9:16)
- *Kanca (ilk 2 sn):* "Çoğu kişinin görmediği o 15 saniyelik detay…"
- *Not:* Tasarım Stüdyosu'nda 9:16 güvenli alan rehberiyle kapak görselini hazırlayın.

**Cuma · Ürün veya Hizmet Vitrini**
- *Format:* Çoklu Platform Eşzamanlı Paylaşım
- *X (280 kr):* Kısa değer cümlesi + güçlü soru
- *Instagram/Facebook:* Hikâye anlatıcılı ana metin + ${tags}

**Pazar · Topluluk & Etkileşim**
- *Format:* Threads / Instagram Hikâye Anketi
- *Amaç:* Gelecek haftanın içerik konusunu doğrudan takipçilere seçtirmek.${citationBlock}

İstersen bunlardan herhangi birini seç, hemen tüm platformlara göre uyarlanmış taslağını yazayım.`;
  }

  if (/(kanca|hook|başlık|baslik|fikir|öneri|oneri)/.test(lower)) {
    return `${brand.brandName} tonuyla (*${brand.voiceTone}*) yüksek etkileşimli **5 İçerik Kancası (Hook)**:

1. "${brand.brandName} olarak bunu denemeden önce bilseydik keşke dediğimiz 3 şey:"
2. "30 saniyede ${prompt.slice(0, 48).replace(/[?.!]+$/, '')} konusunu nasıl daha net hale getiriyoruz?"
3. "Herkes bu yöntemi konuşuyor ama kimse şu kritik detaya değinmiyor…"
4. "Takipçilerimizden gelen en sık soru: Doğru başlangıç aslında bu kadar basit."
5. "Bu haftanın küçük rutini, bir sonraki ayın en büyük farkını yaratıyor."

Önerilen etiketler: ${tags}${citationBlock}

Birini beğendiysen *"Taslağa Gönder"* ile doğrudan çoklu paylaşım editörüne taşıyabilirsin.`;
  }

  if (citations.length > 0 && /(\?|nedir|nasıl|nasil|kim|ne |hangi|fiyat|ton|kural|özellik|ozellik)/.test(lower)) {
    return `**Marka Hafızanızdaki (RAG) belgelere göre yanıtım:**

${brand.brandName} belgelerinizde sorgunuzla en güçlü eşleşen bilgiler şunlar:

${citations
  .map((c, i) => `> **[Kaynak ${i + 1} · ${c.docTitle}]** (skor: ${c.score})\n> ${c.snippet}`)
  .join('\n\n')}

**Uygulama Önerisi:** Bu bilgileri ${activeNames} paylaşımlarınızda tutarlı bir ses tonuyla kullanmak için ana mesajı X ve Threads için tek cümleye indirin, LinkedIn ve Instagram'da ise örneklerle açın.`;
  }

  const cleanTopic = prompt.replace(/^(bana|lütfen|lutfen|için|icin|yaz|oluştur|olustur)\s+/i, '').trim();
  const shortTopic = cleanTopic.length > 140 ? `${cleanTopic.slice(0, 140)}…` : cleanTopic;

  return `**${brand.brandName} için Çoklu Platform İçerik Taslağı**

"${shortTopic}" odağında hem işletme hem influencer akışına uygun ana metin önerim:

---
Küçük detaylar büyük bir iz bırakır. ✨

Bugün odağımızda **${shortTopic}** var. ${brand.tagline || `${brand.brandName} olarak her içerikte gerçek değer üretmeyi önceliklendiriyoruz.`}

• Net mesaj: İlk cümlede faydayı gösterin.
• Görsel uyum: Tasarım Stüdyosu'ndan 4:5 (Instagram) ve 9:16 (TikTok/Reels) varyasyonlarını dışa aktarın.
• Etkileşim çağrısı: Yorumlarda topluluğunuza tek ve kolay yanıtlanabilir bir soru bırakın.

Siz bu konuda ilk olarak hangi adımı denersiniz? Yorumlarda buluşalım!

${tags}
---

**Hızlı Platform Özeti (${activeNames}):**
- **X (Twitter):** "Küçük detaylar büyük iz bırakır. ${shortTopic.slice(0, 100)} — sizce en kritik adım hangisi? ${brand.handle}"
- **LinkedIn:** Profesyonel deneyim ve ölçülebilir sonuç cümlesiyle açıp 3 maddelik çıkarımla kapatın.${citationBlock}

*Not: Şu an yerleşik yerel strateji motoruyla yanıt verildi. Ayarlar bölümünden Gemini veya OpenAI uyumlu API anahtarı ekleyerek canlı LLM üretimine geçebilirsiniz.*`;
}

export function adaptCaptionLocally(params: {
  masterBody: string;
  title: string;
  hashtags: string[];
  platform: PlatformId;
  brand: BrandContext;
  citations: RagCitation[];
}): { adaptedTitle: string; adaptedBody: string } {
  const spec = PLATFORMS[params.platform];
  const base = params.masterBody.trim().replace(/\n{3,}/g, '\n\n');
  const firstSentenceMatch = base.match(/^.+?[.!?](\s|$)/);
  const hook = (firstSentenceMatch ? firstSentenceMatch[0] : base.split('\n')[0] || base).trim();
  const baseTags = params.hashtags.length > 0 ? params.hashtags : brandTags(params.brand);
  const cleanTags = baseTags
    .map((t) => (t.startsWith('#') ? t.trim() : `#${t.trim()}`))
    .filter(Boolean);

  const pickTags = (count: number) => cleanTags.slice(0, count).join(' ');

  switch (params.platform) {
    case 'x': {
      const tags = pickTags(2);
      const maxBody = spec.maxChars - (tags ? tags.length + 2 : 0) - 2;
      let core = hook.length > maxBody ? `${hook.slice(0, maxBody - 1).trim()}…` : hook;
      if (core.length < maxBody - 45 && !core.endsWith('?')) {
        const addition = ' Siz ne düşünüyorsunuz?';
        if (core.length + addition.length <= maxBody) core += addition;
      }
      return {
        adaptedTitle: '',
        adaptedBody: tags ? `${core}\n\n${tags}` : core,
      };
    }
    case 'threads': {
      const tag = pickTags(1);
      const limit = spec.maxChars - (tag ? tag.length + 2 : 0);
      const body = base.length > limit ? `${base.slice(0, limit - 1).trim()}…` : base;
      return {
        adaptedTitle: '',
        adaptedBody: tag ? `${body}\n\n${tag}` : body,
      };
    }
    case 'linkedin': {
      const paragraphs = base.split(/\n+/).filter(Boolean);
      const formatted = [
        hook,
        '',
        ...paragraphs.slice(1).map((p) => (p.startsWith('•') || p.startsWith('-') ? p : p)),
        '',
        `${params.brand.brandName} olarak bu yaklaşımda en önemsediğimiz nokta tutarlı değer üretmek.`,
        '',
        `Sizin deneyiminiz nasıl? Yorumlarda paylaşın.`,
        '',
        pickTags(4),
      ]
        .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
        .join('\n');
      return {
        adaptedTitle: params.title || `${params.brand.brandName} · ${hook.slice(0, 60)}`,
        adaptedBody: formatted.slice(0, spec.maxChars),
      };
    }
    case 'tiktok': {
      const tags = pickTags(5);
      const short = base.length > 170 ? `${base.slice(0, 168).trim()}…` : base;
      return {
        adaptedTitle: params.title || hook.slice(0, 55),
        adaptedBody: `${short}\n\nDevamı için takip et & kaydet!\n\n${tags}`.slice(0, spec.maxChars),
      };
    }
    case 'youtube': {
      const derivedTitle = (params.title || hook.replace(/[.!?]+$/, '')).slice(0, 95);
      const tags = pickTags(4);
      const extraNote =
        params.citations.length > 0
          ? `\n\nKaynak / Marka Notu: ${params.citations[0].docTitle}`
          : '';
      return {
        adaptedTitle: derivedTitle,
        adaptedBody: `${base}${extraNote}\n\nDaha fazla içerik için abone olup bildirimleri açmayı unutmayın!\n\n${tags}`.slice(0, spec.maxChars),
      };
    }
    case 'pinterest': {
      const derivedTitle = (params.title || hook.replace(/[.!?]+$/, '')).slice(0, 90);
      const tags = pickTags(4);
      const maxDesc = spec.maxChars - (tags ? tags.length + 2 : 0) - 24;
      const body = base.length > maxDesc ? `${base.slice(0, maxDesc - 1).trim()}…` : base;
      return {
        adaptedTitle: derivedTitle,
        adaptedBody: `${body}\n\nPanona kaydet!\n${tags}`.trim(),
      };
    }
    case 'facebook': {
      return {
        adaptedTitle: params.title,
        adaptedBody: `${base}\n\nBu fikri faydalı bulduysan arkadaşlarınla paylaşabilirsin.\n\n${pickTags(3)}`.trim(),
      };
    }
    case 'instagram':
    default: {
      const tags = pickTags(8);
      return {
        adaptedTitle: params.title,
        adaptedBody: `${base}\n\nBu gönderiyi sonra tekrar görmek için kaydetmeyi unutma!\n\n${tags}`.slice(0, spec.maxChars),
      };
    }
  }
}

function brandTags(brand: BrandContext): string[] {
  return brand.defaultHashtags.length > 0
    ? brand.defaultHashtags
    : ['SosyalMedya', 'İçerikÜretimi', 'DijitalMarka'];
}

export async function generateSingleCompletion(
  db: DatabaseSync,
  userId: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<{ text: string; provider: AiProvider; model: string }> {
  const cfg = getUserAiConfig(db, userId);

  if (cfg.provider === 'gemini' && cfg.apiKey) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: cfg.temperature },
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Gemini API hatası (${res.status}): ${body.slice(0, 220)}`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    if (!text) throw new Error('Gemini API boş yanıt döndürdü.');
    return { text, provider: 'gemini', model: cfg.model };
  }

  if (cfg.provider === 'openai' && cfg.apiKey) {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const safeUrl = parseSafeHttpUrl(`${base}/chat/completions`);
    if (!safeUrl) throw new Error('Geçersiz OpenAI uyumlu URL adresi.');
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: cfg.temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`OpenAI uyumlu API hatası (${res.status}): ${body.slice(0, 220)}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content || '';
    if (!text) throw new Error('API boş yanıt döndürdü.');
    return { text, provider: 'openai', model: cfg.model };
  }

  throw new Error('EXTERNAL_NOT_CONFIGURED');
}

export async function streamChatReply(params: {
  db: DatabaseSync;
  userId: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  connectedPlatforms: string[];
  onToken: (chunk: string) => void;
}): Promise<{ fullText: string; provider: AiProvider; model: string; citations: RagCitation[] }> {
  const { db, userId, history, userPrompt, connectedPlatforms, onToken } = params;
  const cfg = getUserAiConfig(db, userId);
  const brand = getBrandContext(db, userId);
  const citations = retrieveContext(db, userId, userPrompt, 4);
  const systemPrompt = buildSystemPrompt(brand, connectedPlatforms, citations, cfg.systemPrompt);

  if (cfg.provider === 'gemini' && cfg.apiKey) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey)}`;
    const contents = [
      ...history.slice(-10).map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: userPrompt }] },
    ];
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: cfg.temperature },
      }),
    });
    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini akış hatası (${res.status}): ${errText.slice(0, 220)}`);
    }
    let fullText = '';
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonStr) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const piece = parsed.candidates?.[0]?.content?.parts?.[0]?.text || '';
          if (piece) {
            fullText += piece;
            onToken(piece);
          }
        } catch {
          // ignore partial JSON chunk
        }
      }
    }
    return { fullText, provider: 'gemini', model: cfg.model, citations };
  }

  if (cfg.provider === 'openai' && cfg.apiKey) {
    const base = cfg.baseUrl.replace(/\/+$/, '');
    const safeUrl = parseSafeHttpUrl(`${base}/chat/completions`);
    if (!safeUrl) throw new Error('Geçersiz OpenAI uyumlu URL adresi.');
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: cfg.temperature,
        stream: true,
        messages: [
          { role: 'system', content: systemPrompt },
          ...history.slice(-10),
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenAI uyumlu akış hatası (${res.status}): ${errText.slice(0, 220)}`);
    }
    let fullText = '';
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(jsonStr) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const piece = parsed.choices?.[0]?.delta?.content || '';
          if (piece) {
            fullText += piece;
            onToken(piece);
          }
        } catch {
          // ignore partial JSON chunk
        }
      }
    }
    return { fullText, provider: 'openai', model: cfg.model, citations };
  }

  // Local built-in Turkish AI Studio engine (streams smoothly token-by-token)
  const fullText = generateSmartLocalResponse({
    prompt: userPrompt,
    brand,
    platforms: connectedPlatforms,
    citations,
  });

  const words = fullText.split(/(\s+)/);
  const batchSize = 3;
  for (let i = 0; i < words.length; i += batchSize) {
    const chunk = words.slice(i, i + batchSize).join('');
    onToken(chunk);
    await new Promise((r) => setTimeout(r, 12));
  }

  return { fullText, provider: 'local', model: 'aiasist-local-v1', citations };
}
