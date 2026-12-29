import { Router } from 'express';
import crypto from 'node:crypto';
import { getDb, logAudit, safeJsonParse } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { decryptSecret, encryptSecret, maskSecret, parseSafeHttpUrl } from '../security.js';
import { generateSingleCompletion } from '../ai.js';

const router = Router();
router.use(requireAuth);

// --- Overview Analytics ---
router.get('/overview', (req, res) => {
  const db = getDb();
  const userId = req.auth!.id;

  const accounts = db
    .prepare(`SELECT id, platform, account_name, handle, followers_count, status, connection_mode FROM social_accounts WHERE user_id = ?`)
    .all(userId) as Array<Record<string, unknown>>;

  const posts = db
    .prepare(`SELECT id, title, status, scheduled_at, published_at, campaign_tag FROM posts WHERE user_id = ? ORDER BY updated_at DESC`)
    .all(userId) as Array<Record<string, unknown>>;

  const targets = db
    .prepare(
      `SELECT pt.platform, pt.status, pt.metrics_json
       FROM post_targets pt
       JOIN posts p ON p.id = pt.post_id
       WHERE p.user_id = ?`,
    )
    .all(userId) as Array<{ platform: string; status: string; metrics_json: string }>;

  let simulatedImpressions = 0;
  let simulatedEngagements = 0;
  let liveWebhookCount = 0;
  const platformStats: Record<string, { targets: number; published: number; failed: number; impressions: number }> = {};

  for (const t of targets) {
    if (!platformStats[t.platform]) {
      platformStats[t.platform] = { targets: 0, published: 0, failed: 0, impressions: 0 };
    }
    platformStats[t.platform].targets += 1;
    if (t.status === 'published') platformStats[t.platform].published += 1;
    if (t.status === 'failed') platformStats[t.platform].failed += 1;

    const m = safeJsonParse<Record<string, unknown>>(t.metrics_json, {});
    if (m.simulated === true) {
      const imp = Number(m.impressions || 0);
      simulatedImpressions += imp;
      simulatedEngagements +=
        Number(m.likes || 0) + Number(m.comments || 0) + Number(m.shares || 0) + Number(m.saves || 0);
      platformStats[t.platform].impressions += imp;
    } else if (t.status === 'published') {
      liveWebhookCount += 1;
    }
  }

  const tasks = db
    .prepare(`SELECT id, title, due_at, priority, status, linked_platform FROM tasks WHERE user_id = ?`)
    .all(userId) as Array<Record<string, unknown>>;

  const nowMs = Date.now();
  const pendingTasks = tasks.filter((t) => t.status !== 'done');
  const overdueTasks = pendingTasks.filter((t) => t.due_at && new Date(String(t.due_at)).getTime() < nowMs);

  const docCountRow = db
    .prepare(`SELECT COUNT(*) AS docs, COALESCE(SUM(chunk_count), 0) AS chunks FROM knowledge_documents WHERE user_id = ?`)
    .get(userId) as { docs: number; chunks: number };

  const mediaCountRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM media_assets WHERE user_id = ?`)
    .get(userId) as { cnt: number };

  const logs = db
    .prepare(`SELECT id, action, entity_type, details, created_at FROM audit_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 8`)
    .all(userId) as Array<Record<string, unknown>>;

  res.json({
    summary: {
      totalAccounts: accounts.length,
      activeAccounts: accounts.filter((a) => a.status === 'active').length,
      totalFollowers: accounts.reduce((sum, a) => sum + Number(a.followers_count || 0), 0),
      totalPosts: posts.length,
      publishedPosts: posts.filter((p) => p.status === 'published').length,
      scheduledPosts: posts.filter((p) => p.status === 'scheduled').length,
      draftPosts: posts.filter((p) => p.status === 'draft').length,
      attentionPosts: posts.filter((p) => p.status === 'partial' || p.status === 'failed').length,
      pendingTasks: pendingTasks.length,
      overdueTasks: overdueTasks.length,
      knowledgeDocs: Number(docCountRow.docs || 0),
      knowledgeChunks: Number(docCountRow.chunks || 0),
      mediaAssets: Number(mediaCountRow.cnt || 0),
      simulatedImpressions,
      simulatedEngagements,
      engagementRate:
        simulatedImpressions > 0 ? Number(((simulatedEngagements / simulatedImpressions) * 100).toFixed(1)) : 0,
      liveWebhookCount,
    },
    platformStats,
    upcomingPosts: posts
      .filter((p) => p.status === 'scheduled')
      .sort((a, b) => String(a.scheduled_at).localeCompare(String(b.scheduled_at)))
      .slice(0, 4)
      .map((p) => ({
        id: String(p.id),
        title: String(p.title || 'Planlı Gönderi'),
        scheduledAt: p.scheduled_at ? String(p.scheduled_at) : null,
        campaignTag: String(p.campaign_tag || ''),
      })),
    upcomingTasks: pendingTasks.slice(0, 5).map((t) => ({
      id: String(t.id),
      title: String(t.title),
      dueAt: t.due_at ? String(t.due_at) : null,
      priority: String(t.priority),
      status: String(t.status),
      linkedPlatform: String(t.linked_platform || ''),
    })),
    recentLogs: logs.map((l) => ({
      id: String(l.id),
      action: String(l.action),
      entityType: String(l.entity_type),
      details: String(l.details),
      createdAt: String(l.created_at),
    })),
  });
});

// --- Brand Kit ---
router.get('/brand-kit', (req, res) => {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM brand_kits WHERE user_id = ?`).get(req.auth!.id) as Record<string, unknown> | undefined;
  res.json({
    brandKit: {
      brandName: String(row?.brand_name || 'Markam'),
      tagline: String(row?.tagline || ''),
      handle: String(row?.handle || '@markam'),
      voiceTone: String(row?.voice_tone || 'Samimi, net ve değer odaklı'),
      targetAudience: String(row?.target_audience || ''),
      primaryColor: String(row?.primary_color || '#0F5C52'),
      secondaryColor: String(row?.secondary_color || '#C95432'),
      accentColor: String(row?.accent_color || '#F7F5F0'),
      defaultHashtags: safeJsonParse<string[]>(row?.default_hashtags as string | undefined, []),
    },
  });
});

router.put('/brand-kit', (req, res) => {
  const db = getDb();
  const brandName = String(req.body?.brandName || 'Markam').trim().slice(0, 100);
  const tagline = String(req.body?.tagline || '').trim().slice(0, 220);
  const rawHandle = String(req.body?.handle || '@markam').trim();
  const handle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
  const voiceTone = String(req.body?.voiceTone || '').trim().slice(0, 240);
  const targetAudience = String(req.body?.targetAudience || '').trim().slice(0, 320);
  const colorRe = /^#[0-9a-fA-F]{6}$/;
  const primaryColor = colorRe.test(String(req.body?.primaryColor)) ? String(req.body.primaryColor) : '#0F5C52';
  const secondaryColor = colorRe.test(String(req.body?.secondaryColor)) ? String(req.body.secondaryColor) : '#C95432';
  const accentColor = colorRe.test(String(req.body?.accentColor)) ? String(req.body.accentColor) : '#F7F5F0';
  const defaultHashtags = Array.isArray(req.body?.defaultHashtags)
    ? req.body.defaultHashtags.map((h: unknown) => String(h).trim().replace(/^#+/, '')).filter(Boolean)
    : [];
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO brand_kits (user_id, brand_name, tagline, handle, voice_tone, target_audience, primary_color, secondary_color, accent_color, default_hashtags, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       brand_name = excluded.brand_name,
       tagline = excluded.tagline,
       handle = excluded.handle,
       voice_tone = excluded.voice_tone,
       target_audience = excluded.target_audience,
       primary_color = excluded.primary_color,
       secondary_color = excluded.secondary_color,
       accent_color = excluded.accent_color,
       default_hashtags = excluded.default_hashtags,
       updated_at = excluded.updated_at`,
  ).run(
    req.auth!.id,
    brandName,
    tagline,
    handle,
    voiceTone,
    targetAudience,
    primaryColor,
    secondaryColor,
    accentColor,
    JSON.stringify(defaultHashtags),
    now,
  );

  logAudit(db, req.auth!.id, 'brand_kit.updated', 'brand_kit', req.auth!.id, `Marka kiti güncellendi (${brandName})`);
  res.json({
    brandKit: { brandName, tagline, handle, voiceTone, targetAudience, primaryColor, secondaryColor, accentColor, defaultHashtags },
  });
});

// --- AI Provider Settings ---
router.get('/ai-settings', (req, res) => {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM ai_settings WHERE user_id = ?`).get(req.auth!.id) as Record<string, unknown> | undefined;
  const decrypted = decryptSecret(String(row?.encrypted_api_key || ''));
  res.json({
    settings: {
      provider: String(row?.provider || 'local'),
      model: String(row?.model || 'aiasist-local-v1'),
      baseUrl: String(row?.base_url || 'https://api.openai.com/v1'),
      hasApiKey: Boolean(decrypted),
      apiKeyPreview: decrypted ? maskSecret(decrypted) : '',
      temperature: typeof row?.temperature === 'number' ? row.temperature : 0.7,
      systemPrompt: String(row?.system_prompt || ''),
    },
  });
});

router.put('/ai-settings', (req, res) => {
  const db = getDb();
  const existing = db.prepare(`SELECT * FROM ai_settings WHERE user_id = ?`).get(req.auth!.id) as Record<string, unknown> | undefined;
  const provider = ['local', 'gemini', 'openai'].includes(String(req.body?.provider))
    ? String(req.body.provider)
    : 'local';
  const model = String(req.body?.model || '').trim() || (provider === 'gemini' ? 'gemini-2.5-flash' : provider === 'openai' ? 'gpt-4o-mini' : 'aiasist-local-v1');
  const baseUrl = String(req.body?.baseUrl || 'https://api.openai.com/v1').trim();
  const temperature = Math.max(0, Math.min(1.5, Number(req.body?.temperature ?? 0.7)));
  const systemPrompt = String(req.body?.systemPrompt || '').trim().slice(0, 2000);

  if (provider === 'openai' && baseUrl && !parseSafeHttpUrl(baseUrl)) {
    res.status(400).json({ error: 'Geçerli bir OpenAI uyumlu API base URL girin.' });
    return;
  }

  let encryptedKey = String(existing?.encrypted_api_key || '');
  if (req.body?.clearApiKey === true) {
    encryptedKey = '';
  } else if (typeof req.body?.apiKey === 'string' && req.body.apiKey.trim().length > 0) {
    encryptedKey = encryptSecret(req.body.apiKey.trim());
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO ai_settings (user_id, provider, model, base_url, encrypted_api_key, temperature, system_prompt, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       provider = excluded.provider,
       model = excluded.model,
       base_url = excluded.base_url,
       encrypted_api_key = excluded.encrypted_api_key,
       temperature = excluded.temperature,
       system_prompt = excluded.system_prompt,
       updated_at = excluded.updated_at`,
  ).run(req.auth!.id, provider, model, baseUrl, encryptedKey, temperature, systemPrompt, now);

  logAudit(db, req.auth!.id, 'ai_settings.updated', 'settings', req.auth!.id, `AI sağlayıcısı: ${provider} (${model})`);
  const preview = maskSecret(decryptSecret(encryptedKey));
  res.json({
    settings: {
      provider,
      model,
      baseUrl,
      hasApiKey: Boolean(preview),
      apiKeyPreview: preview,
      temperature,
      systemPrompt,
    },
  });
});

router.post('/ai-settings/test', async (req, res) => {
  const db = getDb();
  const row = db.prepare(`SELECT provider, model, encrypted_api_key FROM ai_settings WHERE user_id = ?`).get(req.auth!.id) as Record<string, unknown> | undefined;
  const provider = String(row?.provider || 'local');
  if (provider === 'local') {
    res.json({ ok: true, provider: 'local', message: 'Yerel Aiasist Strateji Motoru aktif ve API anahtarı olmadan hazır.' });
    return;
  }
  if (!row?.encrypted_api_key) {
    res.status(400).json({ ok: false, message: 'Seçili sağlayıcı için henüz API anahtarı kaydedilmemiş.' });
    return;
  }
  try {
    const reply = await generateSingleCompletion(
      db,
      req.auth!.id,
      'Tek cümleyle Türkçe yanıt ver.',
      'Bağlantı testi: Hazır olduğunu kısaca belirt.',
    );
    res.json({ ok: true, provider: reply.provider, model: reply.model, message: reply.text.slice(0, 140) });
  } catch (err) {
    res.status(502).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Sağlayıcı bağlantı testi başarısız oldu.',
    });
  }
});

// --- Tasks & Reminders ---
router.get('/tasks', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM tasks WHERE user_id = ? ORDER BY CASE status WHEN 'done' THEN 1 ELSE 0 END, COALESCE(due_at, '9999-12-31') ASC`)
    .all(req.auth!.id) as Array<Record<string, unknown>>;
  res.json({
    tasks: rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      description: String(r.description || ''),
      dueAt: r.due_at ? String(r.due_at) : null,
      priority: String(r.priority),
      status: String(r.status),
      linkedPlatform: String(r.linked_platform || ''),
      reminderEnabled: Boolean(r.reminder_enabled),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

router.post('/tasks', (req, res) => {
  const title = String(req.body?.title || '').trim();
  if (!title) {
    res.status(400).json({ error: 'Görev başlığı boş olamaz.' });
    return;
  }
  const description = String(req.body?.description || '').trim();
  const dueAt = req.body?.dueAt ? String(req.body.dueAt) : null;
  const priority = ['low', 'medium', 'high'].includes(String(req.body?.priority)) ? String(req.body.priority) : 'medium';
  const status = ['todo', 'in_progress', 'done'].includes(String(req.body?.status)) ? String(req.body.status) : 'todo';
  const linkedPlatform = String(req.body?.linkedPlatform || '').trim();
  const reminderEnabled = req.body?.reminderEnabled === false ? 0 : 1;

  const db = getDb();
  const id = `tsk_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO tasks (id, user_id, title, description, due_at, priority, status, linked_platform, reminder_enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, req.auth!.id, title, description, dueAt, priority, status, linkedPlatform, reminderEnabled, now, now);

  res.status(201).json({
    task: { id, title, description, dueAt, priority, status, linkedPlatform, reminderEnabled: Boolean(reminderEnabled), createdAt: now, updatedAt: now },
  });
});

router.patch('/tasks/:id', (req, res) => {
  const db = getDb();
  const id = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM tasks WHERE id = ? AND user_id = ?`).get(id, req.auth!.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Görev bulunamadı.' });
    return;
  }
  const title = req.body?.title !== undefined ? String(req.body.title).trim() : String(existing.title);
  const description = req.body?.description !== undefined ? String(req.body.description).trim() : String(existing.description || '');
  const dueAt = req.body?.dueAt !== undefined ? (req.body.dueAt ? String(req.body.dueAt) : null) : existing.due_at ? String(existing.due_at) : null;
  const priority = ['low', 'medium', 'high'].includes(String(req.body?.priority)) ? String(req.body.priority) : String(existing.priority);
  const status = ['todo', 'in_progress', 'done'].includes(String(req.body?.status)) ? String(req.body.status) : String(existing.status);
  const linkedPlatform = req.body?.linkedPlatform !== undefined ? String(req.body.linkedPlatform) : String(existing.linked_platform || '');
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE tasks SET title = ?, description = ?, due_at = ?, priority = ?, status = ?, linked_platform = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
  ).run(title, description, dueAt, priority, status, linkedPlatform, now, id, req.auth!.id);

  res.json({
    task: { id, title, description, dueAt, priority, status, linkedPlatform, reminderEnabled: Boolean(existing.reminder_enabled), createdAt: String(existing.created_at), updatedAt: now },
  });
});

router.delete('/tasks/:id', (req, res) => {
  const db = getDb();
  const result = db.prepare(`DELETE FROM tasks WHERE id = ? AND user_id = ?`).run(String(req.params.id), req.auth!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Görev bulunamadı.' });
    return;
  }
  res.json({ ok: true });
});

// --- Content Notes ---
router.get('/notes', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM notes WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC`)
    .all(req.auth!.id) as Array<Record<string, unknown>>;
  res.json({
    notes: rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      content: String(r.content),
      tags: safeJsonParse<string[]>(r.tags as string | undefined, []),
      pinned: Boolean(r.pinned),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

router.post('/notes', (req, res) => {
  const title = String(req.body?.title || '').trim();
  const content = String(req.body?.content || '').trim();
  if (!title || !content) {
    res.status(400).json({ error: 'Not başlığı ve içeriği zorunludur.' });
    return;
  }
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
    : [];
  const pinned = req.body?.pinned ? 1 : 0;

  const db = getDb();
  const id = `note_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO notes (id, user_id, title, content, tags, pinned, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, req.auth!.id, title, content, JSON.stringify(tags), pinned, now, now);

  res.status(201).json({
    note: { id, title, content, tags, pinned: Boolean(pinned), createdAt: now, updatedAt: now },
  });
});

router.patch('/notes/:id', (req, res) => {
  const db = getDb();
  const id = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM notes WHERE id = ? AND user_id = ?`).get(id, req.auth!.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Not bulunamadı.' });
    return;
  }
  const title = req.body?.title !== undefined ? String(req.body.title).trim() : String(existing.title);
  const content = req.body?.content !== undefined ? String(req.body.content).trim() : String(existing.content);
  const tags = Array.isArray(req.body?.tags)
    ? JSON.stringify(req.body.tags.map((t: unknown) => String(t).trim()).filter(Boolean))
    : String(existing.tags || '[]');
  const pinned = req.body?.pinned !== undefined ? (req.body.pinned ? 1 : 0) : Number(existing.pinned || 0);
  const now = new Date().toISOString();

  db.prepare(`UPDATE notes SET title = ?, content = ?, tags = ?, pinned = ?, updated_at = ? WHERE id = ? AND user_id = ?`).run(
    title,
    content,
    tags,
    pinned,
    now,
    id,
    req.auth!.id,
  );
  res.json({
    note: { id, title, content, tags: safeJsonParse<string[]>(tags, []), pinned: Boolean(pinned), createdAt: String(existing.created_at), updatedAt: now },
  });
});

router.delete('/notes/:id', (req, res) => {
  const db = getDb();
  const result = db.prepare(`DELETE FROM notes WHERE id = ? AND user_id = ?`).run(String(req.params.id), req.auth!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Not bulunamadı.' });
    return;
  }
  res.json({ ok: true });
});

export default router;
