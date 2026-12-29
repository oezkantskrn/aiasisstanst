import { Router } from 'express';
import crypto from 'node:crypto';
import { getDb, logAudit, safeJsonParse } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import {
  isValidPlatform,
  PLATFORMS,
  PLATFORM_LIST,
  validatePostForPlatform,
  type PlatformId,
} from '../platforms.js';
import {
  adaptCaptionLocally,
  generateSingleCompletion,
  getBrandContext,
} from '../ai.js';
import { retrieveContext } from '../rag.js';
import { publishPostTargets } from '../publishers.js';

const router = Router();
router.use(requireAuth);

function hydratePost(db: ReturnType<typeof getDb>, row: Record<string, unknown>) {
  const targets = db
    .prepare(
      `SELECT pt.*, sa.account_name, sa.handle, sa.connection_mode
       FROM post_targets pt
       JOIN social_accounts sa ON sa.id = pt.account_id
       WHERE pt.post_id = ?
       ORDER BY pt.platform ASC`,
    )
    .all(String(row.id)) as Array<Record<string, unknown>>;

  return {
    id: String(row.id),
    title: String(row.title || ''),
    masterBody: String(row.master_body || ''),
    hashtags: safeJsonParse<string[]>(row.hashtags as string | undefined, []),
    mediaId: row.media_id ? String(row.media_id) : null,
    mediaUrl: row.media_url ? String(row.media_url) : null,
    mediaRatio: row.media_ratio ? String(row.media_ratio) : null,
    variants: safeJsonParse<Record<string, { title?: string; body: string }>>(
      row.variants_json as string | undefined,
      {},
    ),
    status: String(row.status),
    scheduledAt: row.scheduled_at ? String(row.scheduled_at) : null,
    publishedAt: row.published_at ? String(row.published_at) : null,
    campaignTag: String(row.campaign_tag || ''),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    targets: targets.map((t) => ({
      id: String(t.id),
      accountId: String(t.account_id),
      accountName: String(t.account_name),
      handle: String(t.handle),
      platform: String(t.platform),
      connectionMode: String(t.connection_mode),
      adaptedTitle: String(t.adapted_title || ''),
      adaptedBody: String(t.adapted_body || ''),
      status: String(t.status),
      remotePostId: t.remote_post_id ? String(t.remote_post_id) : null,
      remoteUrl: t.remote_url ? String(t.remote_url) : null,
      errorMessage: t.error_message ? String(t.error_message) : null,
      metrics: safeJsonParse<Record<string, unknown>>(t.metrics_json as string | undefined, {}),
      publishedAt: t.published_at ? String(t.published_at) : null,
      attempts: Number(t.attempts || 0),
    })),
  };
}

router.get('/platforms', (_req, res) => {
  res.json({ platforms: PLATFORM_LIST });
});

router.get('/', (req, res) => {
  const db = getDb();
  const statusFilter = req.query.status ? String(req.query.status) : '';
  const rows = statusFilter
    ? (db
        .prepare(
          `SELECT * FROM posts WHERE user_id = ? AND status = ? ORDER BY COALESCE(scheduled_at, updated_at) DESC`,
        )
        .all(req.auth!.id, statusFilter) as Array<Record<string, unknown>>)
    : (db
        .prepare(`SELECT * FROM posts WHERE user_id = ? ORDER BY updated_at DESC`)
        .all(req.auth!.id) as Array<Record<string, unknown>>);

  res.json({ posts: rows.map((r) => hydratePost(db, r)) });
});

router.post('/validate', (req, res) => {
  const title = String(req.body?.title || '');
  const masterBody = String(req.body?.masterBody || '');
  const hashtags = Array.isArray(req.body?.hashtags)
    ? req.body.hashtags.map((h: unknown) => String(h).trim()).filter(Boolean)
    : [];
  const hasMedia = Boolean(req.body?.hasMedia);
  const mediaRatio = req.body?.mediaRatio ? String(req.body.mediaRatio) : null;
  const variants = (req.body?.variants && typeof req.body.variants === 'object'
    ? req.body.variants
    : {}) as Record<string, { title?: string; body?: string }>;
  const platforms = Array.isArray(req.body?.platforms)
    ? req.body.platforms.filter((p: unknown): p is PlatformId => typeof p === 'string' && isValidPlatform(p))
    : [];

  const results = platforms.map((platform: PlatformId) => {
    const v = variants[platform];
    const hasVariant = Boolean(v && typeof v.body === 'string' && v.body.trim().length > 0);
    return validatePostForPlatform({
      platform,
      title: v?.title !== undefined ? v.title : title,
      body: hasVariant ? v!.body! : masterBody,
      hashtags: hasVariant ? [] : hashtags,
      hasMedia,
      mediaRatio,
    });
  });

  res.json({ results });
});

router.post('/adapt', async (req, res) => {
  const db = getDb();
  const topic = String(req.body?.topic || '').trim();
  let masterBody = String(req.body?.masterBody || '').trim();
  const title = String(req.body?.title || '').trim();
  const hashtags = Array.isArray(req.body?.hashtags)
    ? req.body.hashtags.map((h: unknown) => String(h).trim().replace(/^#+/, '')).filter(Boolean)
    : [];
  const platforms = (Array.isArray(req.body?.platforms)
    ? req.body.platforms.filter((p: unknown): p is PlatformId => typeof p === 'string' && isValidPlatform(p))
    : ['instagram', 'x', 'linkedin']) as PlatformId[];

  if (!masterBody && !topic) {
    res.status(400).json({ error: 'Uyarlama için ana metin veya bir konu başlığı girin.' });
    return;
  }

  const brand = getBrandContext(db, req.auth!.id);
  const query = `${topic} ${title} ${masterBody}`.trim();
  let citations = retrieveContext(db, req.auth!.id, query, 3);
  if (citations.length === 0) {
    citations = retrieveContext(db, req.auth!.id, 'marka dili ton kılavuz kural', 2);
  }

  // If user asked to generate master copy from a topic
  if (!masterBody && topic) {
    const ragNote =
      citations.length > 0
        ? `\n\nMarka hafızasından ilgili not: ${citations[0].snippet.slice(0, 160)}`
        : '';
    try {
      const prompt = [
        `Konu: ${topic}`,
        `Marka: ${brand.brandName} (${brand.handle})`,
        `Ton: ${brand.voiceTone}`,
        citations.length > 0
          ? `Marka Belgeleri:\n${citations.map((c, i) => `[${i + 1}] ${c.snippet}`).join('\n')}`
          : '',
        'Bu konu için Türkçe, samimi, net, paylaşmaya hazır 1 ana sosyal medya metni yaz. Sadece metni döndür.',
      ]
        .filter(Boolean)
        .join('\n');
      const ai = await generateSingleCompletion(
        db,
        req.auth!.id,
        'Sen uzman bir Türkçe sosyal medya metin yazarısın. Gereksiz giriş cümleleri yazma.',
        prompt,
      );
      masterBody = ai.text.trim();
    } catch {
      masterBody = `${topic} üzerine yeni bir perspektif.\n\n${brand.tagline || `${brand.brandName} olarak her içerikte sade ve uygulanabilir değer sunmaya odaklanıyoruz.`}${ragNote ? '' : ''}\n\nSiz bu konuda ilk hangi adımı denersiniz? Yorumlarda paylaşın!`;
    }
  }

  const variants: Record<string, { title: string; body: string }> = {};
  let usedProvider = 'local';

  for (const platform of platforms) {
    const spec = PLATFORMS[platform];
    try {
      const prompt = [
        `Platform: ${spec.name} (maksimum ${spec.maxChars} karakter, önerilen ${spec.recommendedChars} karakter, önerilen hashtag: ${spec.recommendedHashtags})`,
        `Platform Tonu: ${spec.toneGuide}`,
        `Marka: ${brand.brandName} (${brand.voiceTone})`,
        title ? `Başlık: ${title}` : '',
        `Ana metin:\n${masterBody}`,
        hashtags.length > 0 ? `Etiketler: ${hashtags.map((h: string) => `#${h}`).join(' ')}` : '',
        citations.length > 0 ? `Marka Bilgisi: ${citations[0].snippet.slice(0, 220)}` : '',
        'Yanıtı geçerli JSON olarak döndür: {"title":"...","body":"..."}',
      ]
        .filter(Boolean)
        .join('\n');

      const ai = await generateSingleCompletion(
        db,
        req.auth!.id,
        'Sosyal medya içeriğini platforma göre uyarlayan bir Türkçe editörsün. Yalnızca JSON döndür.',
        prompt,
      );
      usedProvider = ai.provider;
      const match = ai.text.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as { title?: string; body?: string };
        if (parsed.body) {
          variants[platform] = {
            title: String(parsed.title || title || ''),
            body: String(parsed.body).trim().slice(0, spec.maxChars),
          };
          continue;
        }
      }
    } catch {
      // Fallback seamlessly to local deterministic adaptation engine
    }

    const adapted = adaptCaptionLocally({
      masterBody,
      title,
      hashtags,
      platform,
      brand,
      citations,
    });
    variants[platform] = {
      title: adapted.adaptedTitle,
      body: adapted.adaptedBody,
    };
  }

  const suggestedHashtags =
    hashtags.length > 0
      ? hashtags
      : brand.defaultHashtags.length > 0
        ? brand.defaultHashtags.slice(0, 6)
        : ['SosyalMedya', 'İçerikÜretimi', 'DijitalMarka'];

  res.json({
    masterBody,
    hashtags: suggestedHashtags,
    variants,
    citations,
    provider: usedProvider,
  });
});

router.post('/', async (req, res) => {
  const db = getDb();
  const title = String(req.body?.title || '').trim();
  const masterBody = String(req.body?.masterBody || '').trim();
  const hashtags = Array.isArray(req.body?.hashtags)
    ? req.body.hashtags.map((h: unknown) => String(h).trim().replace(/^#+/, '')).filter(Boolean)
    : [];
  const accountIds: string[] = Array.isArray(req.body?.accountIds)
    ? [...new Set<string>(req.body.accountIds.map((id: unknown) => String(id)))]
    : [];
  const mediaId = req.body?.mediaId ? String(req.body.mediaId) : null;
  const mediaUrl = req.body?.mediaUrl ? String(req.body.mediaUrl) : null;
  const mediaRatio = req.body?.mediaRatio ? String(req.body.mediaRatio) : null;
  const variants =
    req.body?.variants && typeof req.body.variants === 'object' ? req.body.variants : {};
  const action = String(req.body?.action || 'draft'); // draft | schedule | publish
  const scheduledAtRaw = req.body?.scheduledAt ? String(req.body.scheduledAt) : null;
  const campaignTag = String(req.body?.campaignTag || '').trim();

  if (!masterBody) {
    res.status(400).json({ error: 'Gönderi ana metni boş bırakılamaz.' });
    return;
  }

  if ((action === 'publish' || action === 'schedule') && accountIds.length === 0) {
    res.status(400).json({ error: 'Paylaşım veya planlama için en az bir sosyal medya hesabı seçin.' });
    return;
  }

  if (action === 'schedule') {
    if (!scheduledAtRaw || Number.isNaN(new Date(scheduledAtRaw).getTime())) {
      res.status(400).json({ error: 'Planlama için geçerli bir tarih ve saat seçin.' });
      return;
    }
    if (new Date(scheduledAtRaw).getTime() <= Date.now() - 60000) {
      res.status(400).json({ error: 'Planlama zamanı geçmişte olamaz.' });
      return;
    }
  }

  // Verify all requested accounts belong to this user
  const selectedAccounts =
    accountIds.length > 0
      ? (db
          .prepare(
            `SELECT * FROM social_accounts WHERE user_id = ? AND id IN (${accountIds.map(() => '?').join(',')})`,
          )
          .all(req.auth!.id, ...accountIds) as Array<Record<string, unknown>>)
      : [];

  if (selectedAccounts.length !== accountIds.length) {
    res.status(400).json({ error: 'Seçilen sosyal medya hesaplarından biri geçersiz.' });
    return;
  }

  const postId = `post_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  const initialStatus = action === 'schedule' ? 'scheduled' : 'draft';

  db.prepare(
    `INSERT INTO posts (id, user_id, title, master_body, hashtags, media_id, media_url, media_ratio, variants_json, status, scheduled_at, published_at, campaign_tag, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
  ).run(
    postId,
    req.auth!.id,
    title,
    masterBody,
    JSON.stringify(hashtags),
    mediaId,
    mediaUrl,
    mediaRatio,
    JSON.stringify(variants),
    initialStatus,
    action === 'schedule' ? new Date(scheduledAtRaw!).toISOString() : null,
    campaignTag,
    now,
    now,
  );

  const insertTarget = db.prepare(
    `INSERT INTO post_targets (id, post_id, account_id, platform, adapted_title, adapted_body, status, attempts)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)`,
  );

  for (const acc of selectedAccounts) {
    const platform = String(acc.platform);
    const v = (variants as Record<string, { title?: string; body?: string }>)[platform];
    insertTarget.run(
      `tgt_${crypto.randomUUID()}`,
      postId,
      String(acc.id),
      platform,
      v?.title !== undefined ? String(v.title) : title,
      v?.body !== undefined && v.body.trim() ? String(v.body).trim() : masterBody,
    );
  }

  if (action === 'publish') {
    await publishPostTargets(db, req.auth!.id, postId);
  } else {
    logAudit(
      db,
      req.auth!.id,
      action === 'schedule' ? 'post.scheduled' : 'post.draft_saved',
      'post',
      postId,
      `${selectedAccounts.length} hesap hedefiyle ${action === 'schedule' ? 'planlandı' : 'taslak kaydedildi'}.`,
    );
  }

  const saved = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId) as Record<string, unknown>;
  res.status(201).json({ post: hydratePost(db, saved) });
});

router.post('/:id/publish', async (req, res) => {
  const db = getDb();
  const postId = String(req.params.id);
  const existing = db
    .prepare(`SELECT id FROM posts WHERE id = ? AND user_id = ?`)
    .get(postId, req.auth!.id);

  if (!existing) {
    res.status(404).json({ error: 'Gönderi bulunamadı.' });
    return;
  }

  await publishPostTargets(db, req.auth!.id, postId);
  const updated = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId) as Record<string, unknown>;
  res.json({ post: hydratePost(db, updated) });
});

router.post('/:id/targets/:targetId/retry', async (req, res) => {
  const db = getDb();
  const postId = String(req.params.id);
  const targetId = String(req.params.targetId);
  const existing = db
    .prepare(`SELECT id FROM posts WHERE id = ? AND user_id = ?`)
    .get(postId, req.auth!.id);

  if (!existing) {
    res.status(404).json({ error: 'Gönderi bulunamadı.' });
    return;
  }

  // Optional body override when fixing e.g. X char limit before retry
  if (typeof req.body?.adaptedBody === 'string' && req.body.adaptedBody.trim()) {
    db.prepare(`UPDATE post_targets SET adapted_body = ? WHERE id = ? AND post_id = ?`).run(
      req.body.adaptedBody.trim(),
      targetId,
      postId,
    );
  }

  await publishPostTargets(db, req.auth!.id, postId, [targetId]);
  const updated = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId) as Record<string, unknown>;
  res.json({ post: hydratePost(db, updated) });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  const postId = String(req.params.id);
  const result = db
    .prepare(`DELETE FROM posts WHERE id = ? AND user_id = ?`)
    .run(postId, req.auth!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Gönderi bulunamadı.' });
    return;
  }
  logAudit(db, req.auth!.id, 'post.deleted', 'post', postId, 'Gönderi silindi.');
  res.json({ ok: true });
});

export default router;
