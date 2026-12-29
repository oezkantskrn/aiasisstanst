import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './security.js';
import { indexDocument } from './rag.js';
import { buildSimulatedMetrics } from './publishers.js';
import { logAudit } from './db.js';

export const DEMO_EMAIL = 'demo@aiasist.studio';

export function ensureDemoWorkspace(db: DatabaseSync): string {
  const existing = db
    .prepare(`SELECT id FROM users WHERE email = ?`)
    .get(DEMO_EMAIL) as { id: string } | undefined;
  if (existing) return existing.id;

  const userId = 'usr_demo_kava';
  const now = new Date();
  const iso = now.toISOString();
  const addDays = (d: number, hour = 11) => {
    const dt = new Date(now.getTime() + d * 86400000);
    dt.setHours(hour, 0, 0, 0);
    return dt.toISOString();
  };

  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, is_demo, created_at)
     VALUES (?, ?, ?, ?, 'demo', 1, ?)`,
  ).run(userId, DEMO_EMAIL, 'Selin Aksoy (Demo)', hashPassword(crypto.randomBytes(24).toString('hex')), iso);

  db.prepare(
    `INSERT INTO brand_kits (user_id, brand_name, tagline, handle, voice_tone, target_audience, primary_color, secondary_color, accent_color, default_hashtags, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    userId,
    'Kava Roastery',
    'İstanbul’da küçük partilerle kavrulmuş nitelikli kahve deneyimi.',
    '@kavaroastery',
    'Sıcak, zanaatkâr, sade, abartısız ve merak uyandırıcı',
    '22-42 yaş arası nitelikli kahve tutkunları, tasarımcılar, uzaktan çalışan profesyoneller ve butik kafe müdavimleri',
    '#0F5C52',
    '#C95432',
    '#F7F5F0',
    JSON.stringify(['KavaRoastery', 'NitelikliKahve', 'SabahRitüeli', 'İstanbulKahve', 'PourOver']),
    iso,
  );

  db.prepare(
    `INSERT INTO ai_settings (user_id, provider, model, base_url, encrypted_api_key, temperature, system_prompt, updated_at)
     VALUES (?, 'local', 'aiasist-local-v1', 'https://api.openai.com/v1', '', 0.7, '', ?)`,
  ).run(userId, iso);

  const accounts = [
    {
      id: 'acc_demo_ig',
      platform: 'instagram',
      account_name: 'Kava Roastery Ana Hesap',
      handle: '@kavaroastery',
      followers_count: 42800,
      status: 'active',
      default_tone: 'Görsel hikâye anlatıcılı, sıcak ve kaydetmeye teşvik eden.',
    },
    {
      id: 'acc_demo_tt',
      platform: 'tiktok',
      account_name: 'Kava Brew Lab',
      handle: '@kavaroastery',
      followers_count: 28400,
      status: 'active',
      default_tone: 'Hızlı ritimli demleme kancaları, samimi kamera arkası.',
    },
    {
      id: 'acc_demo_li',
      platform: 'linkedin',
      account_name: 'Kava Roastery Company',
      handle: '@kava-roastery',
      followers_count: 9150,
      status: 'active',
      default_tone: 'Sürdürülebilir tedarik ve marka girişimciliği içgörüleri.',
    },
    {
      id: 'acc_demo_x',
      platform: 'x',
      account_name: 'Kava Roastery',
      handle: '@kavaroastery',
      followers_count: 14600,
      status: 'active',
      default_tone: 'Kısa, esprili, sabah kahvesi soruları ve anlık duyurular.',
    },
    {
      id: 'acc_demo_yt',
      platform: 'youtube',
      account_name: 'Kava Demleme Rehberi',
      handle: '@KavaRoasteryTR',
      followers_count: 12300,
      status: 'active',
      default_tone: 'Açıklayıcı, öğretici ve arama dostu başlıklar.',
    },
  ];

  const insertAcc = db.prepare(
    `INSERT INTO social_accounts (id, user_id, platform, account_name, handle, followers_count, connection_mode, webhook_url, encrypted_token, status, default_tone, default_hashtags, last_checked_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'sandbox', '', '', ?, ?, '[]', ?, ?)`,
  );
  for (const a of accounts) {
    insertAcc.run(a.id, userId, a.platform, a.account_name, a.handle, a.followers_count, a.status, a.default_tone, iso, iso);
  }

  // Sample media assets pointing to generated studio photographs
  db.prepare(
    `INSERT INTO media_assets (id, user_id, title, url, source, mime_type, width, height, aspect_ratio, size_bytes, created_at)
     VALUES (?, ?, ?, ?, 'sample', 'image/jpeg', 1024, 1024, '1:1', 677888, ?)`,
  ).run('med_demo_coffee', userId, 'Etiyopya Pour-Over Çekimi', '/assets/sample-coffee.jpg', iso);

  db.prepare(
    `INSERT INTO media_assets (id, user_id, title, url, source, mime_type, width, height, aspect_ratio, size_bytes, created_at)
     VALUES (?, ?, ?, ?, 'sample', 'image/jpeg', 896, 1152, '4:5', 640000, ?)`,
  ).run('med_demo_creator', userId, 'İçerik Üretim & Podcast Masası', '/assets/sample-creator.jpg', iso);

  db.prepare(
    `INSERT INTO media_assets (id, user_id, title, url, source, mime_type, width, height, aspect_ratio, size_bytes, created_at)
     VALUES (?, ?, ?, ?, 'sample', 'image/jpeg', 1344, 768, '16:9', 781312, ?)`,
  ).run('med_demo_studio', userId, 'Marka Flatlay Banner', '/assets/hero-studio.jpg', iso);

  // Sample published post with honest simulated metrics
  const pubPostId = 'post_demo_pub1';
  const pubBody =
    'Yeni hasat Etiyopya Yirgacheffe kavrumumuz çıktı. Yasemin ve bergamot notalarıyla sabah V60 demlemenize bambaşka bir berraklık katıyor.\n\nEvde demlerken su sıcaklığınız kaç derece? Yorumlarda en sevdiğiniz reçeteyi paylaşın.';
  db.prepare(
    `INSERT INTO posts (id, user_id, title, master_body, hashtags, media_id, media_url, media_ratio, variants_json, status, scheduled_at, published_at, campaign_tag, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'med_demo_coffee', '/assets/sample-coffee.jpg', '1:1', '{}', 'published', NULL, ?, 'Kış Hasadı', ?, ?)`,
  ).run(
    pubPostId,
    userId,
    'Yeni Hasat: Etiyopya Yirgacheffe',
    pubBody,
    JSON.stringify(['KavaRoastery', 'Yirgacheffe', 'V60', 'NitelikliKahve']),
    addDays(-2, 10),
    addDays(-2, 9),
    addDays(-2, 10),
  );

  for (const acc of [accounts[0], accounts[2], accounts[3]]) {
    const tId = `tgt_demo_${acc.platform}`;
    const adapted =
      acc.platform === 'x'
        ? 'Yeni hasat Etiyopya Yirgacheffe çıktı ☕ Yasemin & bergamot notalarıyla V60 zamanı. Senin ideal demleme sıcaklığın kaç derece? #KavaRoastery #V60'
        : pubBody;
    const metrics = buildSimulatedMetrics(
      acc.platform as 'instagram' | 'linkedin' | 'x',
      `${pubPostId}:${tId}`,
      acc.followers_count,
      true,
      96,
    );
    db.prepare(
      `INSERT INTO post_targets (id, post_id, account_id, platform, adapted_title, adapted_body, status, remote_post_id, remote_url, error_message, metrics_json, published_at, attempts)
       VALUES (?, ?, ?, ?, ?, ?, 'published', ?, ?, NULL, ?, ?, 1)`,
    ).run(
      tId,
      pubPostId,
      acc.id,
      acc.platform,
      'Yeni Hasat: Etiyopya Yirgacheffe',
      adapted,
      `${acc.platform}_demo_${acc.id.slice(-2)}`,
      `https://${acc.platform}.com/kavaroastery/post/yirgacheffe`,
      JSON.stringify(metrics),
      addDays(-2, 10),
    );
  }

  // Sample scheduled post
  const schedPostId = 'post_demo_sched1';
  db.prepare(
    `INSERT INTO posts (id, user_id, title, master_body, hashtags, media_id, media_url, media_ratio, variants_json, status, scheduled_at, published_at, campaign_tag, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'med_demo_creator', '/assets/sample-creator.jpg', '4:5', '{}', 'scheduled', ?, NULL, 'Kamera Arkası', ?, ?)`,
  ).run(
    schedPostId,
    userId,
    'Stüdyo Rutini: Haftalık İçerik & Kavrum Planı',
    'İyi bir kahve gibi iyi bir içerik de doğru hazırlık ister. Bu hafta çekim masamızda hangi yeni tarifler ve demleme ipuçları var, kısaca derledik.',
    JSON.stringify(['KameraArkası', 'İçerikÜretimi', 'KavaRoastery', 'SabahRutini']),
    addDays(1, 14),
    iso,
    iso,
  );
  for (const acc of [accounts[0], accounts[1], accounts[4]]) {
    db.prepare(
      `INSERT INTO post_targets (id, post_id, account_id, platform, adapted_title, adapted_body, status, attempts)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)`,
    ).run(
      `tgt_sched_${acc.platform}`,
      schedPostId,
      acc.id,
      acc.platform,
      'Stüdyo Rutini: Haftalık İçerik & Kavrum Planı',
      'İyi bir kahve gibi iyi bir içerik de doğru hazırlık ister. Bu hafta çekim masamızda hangi yeni tarifler ve demleme ipuçları var, kısaca derledik.',
    );
  }

  // Sample draft post
  db.prepare(
    `INSERT INTO posts (id, user_id, title, master_body, hashtags, media_id, media_url, media_ratio, variants_json, status, scheduled_at, published_at, campaign_tag, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, '{}', 'draft', NULL, NULL, 'Abonelik Lansmanı', ?, ?)`,
  ).run(
    'post_demo_draft1',
    userId,
    'Aylık Kahve Aboneliği İndirimi',
    'Her ay kapınıza taze kavrulmuş iki farklı yöresel çekirdek gönderiyoruz. İlk abonelikte ücretsiz V60 filtre kağıdı hediye!',
    JSON.stringify(['KahveAboneliği', 'YöreselKahve', 'KavaRoastery']),
    iso,
    iso,
  );

  // Sample RAG brand documents
  indexDocument(db, {
    userId,
    title: 'Kava Roastery Marka Dili Kılavuzu',
    filename: 'marka-dili-kilavuzu.md',
    mimeType: 'text/markdown',
    category: 'marka',
    content: `# Kava Roastery Marka Sesi

Kava Roastery olarak iletişim dilimiz sıcak, sade, bilgi verici ve zanaatkârdır.
Kullanmadığımız ifadeler: "en ucuz", "şok indirim", "kaçırma hemen al", aşırı büyük harf kullanımı ve gereksiz ünlem işaretleri.
Kullandığımız yaklaşım: Çekirdeğin üretici çiftliğini, rakımını ve tadım notalarını anlaşılır bir dille paylaşırız. Her gönderinin sonunda toplulukla sohbet başlatan tek ve samimi bir soru bulunur.

Görsel kimlik renkleri: Derin Orman Yeşili (#0F5C52), Terracotta (#C95432), Sıcak Fildişi (#F7F5F0).
Logo ve alt etiket yerleşiminde Reels/TikTok için üstten ve alttan %15 güvenli boşluk bırakılır.`,
  });

  indexDocument(db, {
    userId,
    title: '2026 Ürün Kataloğu ve Fiyat Özeti',
    filename: 'urun-katalogu.md',
    mimeType: 'text/markdown',
    category: 'urun',
    content: `# Kava Roastery Güncel Çekirdekler

1. Etiyopya Yirgacheffe (250g) - 440 TL
Tadım notaları: Yasemin, bergamot, şeftali. Yöntem önerisi: V60, Chemex. Kavrum: Açık.

2. Kolombiya Huila (250g) - 420 TL
Tadım notaları: Karamel, kırmızı elma, sütlü çikolata. Yöntem önerisi: Espresso, Moka Pot, AeroPress. Kavrum: Orta.

3. Aylık Keşif Aboneliği - 790 TL/ay
Her ayın ilk Salı günü taze kavrulan 2x250g çekirdek ve ücretsiz kargo. İlk siparişte 40'lı Hario V60 filtre kağıdı hediye.`,
  });

  // Sample conversation
  const convId = 'conv_demo_1';
  db.prepare(
    `INSERT INTO conversations (id, user_id, title, created_at, updated_at)
     VALUES (?, ?, 'Yirgacheffe Kampanya Planı', ?, ?)`,
  ).run(convId, userId, iso, iso);

  db.prepare(
    `INSERT INTO messages (id, conversation_id, user_id, role, content, provider, model, citations_json, created_at)
     VALUES (?, ?, ?, 'user', ?, 'local', '', '[]', ?)`,
  ).run(
    'msg_demo_1',
    convId,
    userId,
    'Etiyopya Yirgacheffe için marka dilimize uygun Instagram ve X paylaşım fikri verir misin?',
    addDays(-1, 16),
  );

  db.prepare(
    `INSERT INTO messages (id, conversation_id, user_id, role, content, provider, model, citations_json, created_at)
     VALUES (?, ?, ?, 'assistant', ?, 'local', 'aiasist-local-v1', '[]', ?)`,
  ).run(
    'msg_demo_2',
    convId,
    userId,
    'Marka Dili Kılavuzu’na uygun olarak abartılı kampanya dili kullanmadan, tadım notalarını ve sabah ritüelini öne çıkaran bir akış öneriyorum:\n\n- **Instagram (4:5):** "Yasemin ve bergamot kokusuyla güne başlamaya hazır mısınız? Yeni hasat Etiyopya Yirgacheffe (440 TL / 250g) özellikle V60 demlemede berrak bir fincan sunuyor. Siz sabahları en çok hangi demleme yöntemini tercih ediyorsunuz?"\n- **X (280 kr):** "Sabah V60 reçetesi arayanlara: Yeni hasat Etiyopya Yirgacheffe açık kavrumuyla çıktı. Yasemin, bergamot, şeftali. Senin ideal su sıcaklığın kaç? #KavaRoastery #NitelikliKahve"\n\nİstersen Tasarım Stüdyosu’nda #0F5C52 ve #F7F5F0 renkleriyle minimal bir tadım kartı hazırlayıp doğrudan gönderiye ekleyebilirsin.',
    addDays(-1, 16),
  );

  // Sample tasks & reminders
  const insertTask = db.prepare(
    `INSERT INTO tasks (id, user_id, title, description, due_at, priority, status, linked_platform, reminder_enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  insertTask.run(
    'tsk_demo_1',
    userId,
    'Reels için V60 su döküm videosunu çek',
    '9:16 dikey formatta 35 saniyelik çekim, ilk 2 saniyede bloom görüntüsüyle başla.',
    addDays(0, 17),
    'high',
    'in_progress',
    'instagram',
    iso,
    iso,
  );
  insertTask.run(
    'tsk_demo_2',
    userId,
    'Abonelik kampanyası kapak görselini dışa aktar',
    'Tasarım Stüdyosu’nda 1:1 ve 4:5 varyasyonlarını hazırlayıp taslağa ekle.',
    addDays(1, 11),
    'medium',
    'todo',
    'linkedin',
    iso,
    iso,
  );
  insertTask.run(
    'tsk_demo_3',
    userId,
    'Geçen haftaki Yirgacheffe yorumlarını yanıtla',
    'Özellikle su sıcaklığı sorusuna yanıt veren takipçilere demleme rehberi linki paylaş.',
    addDays(-1, 15),
    'low',
    'done',
    'x',
    iso,
    iso,
  );

  // Sample notes
  const insertNote = db.prepare(
    `INSERT INTO notes (id, user_id, title, content, tags, pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insertNote.run(
    'note_demo_1',
    userId,
    'TikTok / Reels Kanca Fikirleri',
    '1. "Kahvenin neden ekşi olduğunu 20 saniyede çözelim."\n2. "Öğütücüyü 2 tık incelttim, fincan tamamen değişti."\n3. "Sabah ilk fincanı içerken yaptığımız 3 küçük hata."',
    JSON.stringify(['Hook', 'Video', 'TikTok']),
    1,
    iso,
    iso,
  );
  insertNote.run(
    'note_demo_2',
    userId,
    'Aralık İş Birliği Brief Özeti',
    'Seramik atölyesiyle ortak çekiliş planı: El yapımı V60 dripper + 250g Etiyopya Yirgacheffe. Duyuru tarihi: Gelecek Pazartesi.',
    JSON.stringify(['İşBirliği', 'Kampanya']),
    0,
    iso,
    iso,
  );

  logAudit(db, userId, 'workspace.seeded', 'user', userId, 'Demo çalışma alanı (Kava Roastery) oluşturuldu.');
  return userId;
}
