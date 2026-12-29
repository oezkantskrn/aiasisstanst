import { Router } from 'express';
import crypto from 'node:crypto';
import { getDb, logAudit, safeJsonParse } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { isValidPlatform, PLATFORMS } from '../platforms.js';
import { encryptSecret, isPrivateOrMetadataHost, maskSecret, decryptSecret, parseSafeHttpUrl } from '../security.js';

const router = Router();
router.use(requireAuth);

function mapAccount(row: Record<string, unknown>) {
  const rawToken = decryptSecret(String(row.encrypted_token || ''));
  return {
    id: String(row.id),
    platform: String(row.platform),
    accountName: String(row.account_name),
    handle: String(row.handle),
    followersCount: Number(row.followers_count || 0),
    connectionMode: String(row.connection_mode || 'sandbox'),
    webhookUrl: String(row.webhook_url || ''),
    hasToken: Boolean(rawToken),
    tokenPreview: rawToken ? maskSecret(rawToken) : '',
    status: String(row.status || 'active'),
    defaultTone: String(row.default_tone || ''),
    defaultHashtags: safeJsonParse<string[]>(row.default_hashtags as string | undefined, []),
    lastCheckedAt: row.last_checked_at ? String(row.last_checked_at) : null,
    createdAt: String(row.created_at),
  };
}

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM social_accounts WHERE user_id = ? ORDER BY created_at DESC`)
    .all(req.auth!.id) as Array<Record<string, unknown>>;
  res.json({ accounts: rows.map(mapAccount) });
});

router.post('/', (req, res) => {
  const platform = String(req.body?.platform || '').toLowerCase();
  if (!isValidPlatform(platform)) {
    res.status(400).json({ error: 'Desteklenmeyen sosyal medya platformu.' });
    return;
  }

  const accountName = String(req.body?.accountName || '').trim();
  const rawHandle = String(req.body?.handle || '').trim();
  const handle = rawHandle ? (rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`) : '';
  const followersCount = Math.max(0, Math.floor(Number(req.body?.followersCount || 0) || 0));
  const connectionMode = req.body?.connectionMode === 'webhook' ? 'webhook' : 'sandbox';
  const webhookUrl = String(req.body?.webhookUrl || '').trim();
  const apiToken = String(req.body?.apiToken || '').trim();
  const defaultTone = String(req.body?.defaultTone || '').trim();
  const defaultHashtags = Array.isArray(req.body?.defaultHashtags)
    ? req.body.defaultHashtags.map((h: unknown) => String(h).trim().replace(/^#+/, '')).filter(Boolean)
    : [];

  if (!accountName || !handle) {
    res.status(400).json({ error: 'Hesap adı ve kullanıcı adı (@handle) zorunludur.' });
    return;
  }

  if (connectionMode === 'webhook') {
    const parsed = parseSafeHttpUrl(webhookUrl);
    if (!parsed || isPrivateOrMetadataHost(parsed.hostname)) {
      res.status(400).json({ error: 'Webhook modu için geçerli bir http/https URL adresi girin.' });
      return;
    }
  }

  const db = getDb();
  const id = `acc_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO social_accounts (id, user_id, platform, account_name, handle, followers_count, connection_mode, webhook_url, encrypted_token, status, default_tone, default_hashtags, last_checked_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`,
  ).run(
    id,
    req.auth!.id,
    platform,
    accountName,
    handle,
    followersCount,
    connectionMode,
    connectionMode === 'webhook' ? webhookUrl : '',
    encryptSecret(apiToken),
    defaultTone,
    JSON.stringify(defaultHashtags),
    now,
    now,
  );

  logAudit(
    db,
    req.auth!.id,
    'account.connected',
    'social_account',
    id,
    `${PLATFORMS[platform].name} hesabı eklendi (${handle}, ${connectionMode})`,
  );

  const row = db.prepare(`SELECT * FROM social_accounts WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json({ account: mapAccount(row) });
});

router.patch('/:id', (req, res) => {
  const db = getDb();
  const id = String(req.params.id);
  const existing = db
    .prepare(`SELECT * FROM social_accounts WHERE id = ? AND user_id = ?`)
    .get(id, req.auth!.id) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Sosyal medya hesabı bulunamadı.' });
    return;
  }

  const accountName = req.body?.accountName !== undefined ? String(req.body.accountName).trim() : String(existing.account_name);
  const rawHandle = req.body?.handle !== undefined ? String(req.body.handle).trim() : String(existing.handle);
  const handle = rawHandle ? (rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`) : String(existing.handle);
  const followersCount =
    req.body?.followersCount !== undefined
      ? Math.max(0, Math.floor(Number(req.body.followersCount) || 0))
      : Number(existing.followers_count || 0);
  const connectionMode =
    req.body?.connectionMode === 'webhook' || req.body?.connectionMode === 'sandbox'
      ? req.body.connectionMode
      : String(existing.connection_mode);
  const webhookUrl = req.body?.webhookUrl !== undefined ? String(req.body.webhookUrl).trim() : String(existing.webhook_url || '');
  const status = ['active', 'paused', 'expired'].includes(String(req.body?.status))
    ? String(req.body.status)
    : String(existing.status);
  const defaultTone = req.body?.defaultTone !== undefined ? String(req.body.defaultTone).trim() : String(existing.default_tone || '');
  const defaultHashtags = Array.isArray(req.body?.defaultHashtags)
    ? JSON.stringify(req.body.defaultHashtags.map((h: unknown) => String(h).trim().replace(/^#+/, '')).filter(Boolean))
    : String(existing.default_hashtags || '[]');
  const encryptedToken =
    typeof req.body?.apiToken === 'string' && req.body.apiToken.trim().length > 0
      ? encryptSecret(req.body.apiToken.trim())
      : req.body?.clearToken === true
        ? ''
        : String(existing.encrypted_token || '');

  if (connectionMode === 'webhook' && webhookUrl) {
    const parsed = parseSafeHttpUrl(webhookUrl);
    if (!parsed || isPrivateOrMetadataHost(parsed.hostname)) {
      res.status(400).json({ error: 'Geçersiz webhook URL adresi.' });
      return;
    }
  }

  db.prepare(
    `UPDATE social_accounts
     SET account_name = ?, handle = ?, followers_count = ?, connection_mode = ?,
         webhook_url = ?, encrypted_token = ?, status = ?, default_tone = ?, default_hashtags = ?
     WHERE id = ? AND user_id = ?`,
  ).run(
    accountName,
    handle,
    followersCount,
    connectionMode,
    webhookUrl,
    encryptedToken,
    status,
    defaultTone,
    defaultHashtags,
    id,
    req.auth!.id,
  );

  const row = db.prepare(`SELECT * FROM social_accounts WHERE id = ?`).get(id) as Record<string, unknown>;
  res.json({ account: mapAccount(row) });
});

router.post('/:id/test', async (req, res) => {
  const db = getDb();
  const id = String(req.params.id);
  const acc = db
    .prepare(`SELECT * FROM social_accounts WHERE id = ? AND user_id = ?`)
    .get(id, req.auth!.id) as Record<string, unknown> | undefined;

  if (!acc) {
    res.status(404).json({ error: 'Hesap bulunamadı.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(`UPDATE social_accounts SET last_checked_at = ? WHERE id = ?`).run(now, id);

  if (acc.connection_mode === 'webhook') {
    const parsed = parseSafeHttpUrl(String(acc.webhook_url || ''));
    if (!parsed || isPrivateOrMetadataHost(parsed.hostname)) {
      res.status(400).json({ ok: false, message: 'Geçerli webhook URL adresi tanımlı değil.' });
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const ping = await fetch(parsed.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ event: 'aiasist.ping', accountId: id, timestamp: now }),
      });
      clearTimeout(timer);
      res.json({
        ok: ping.ok,
        status: ping.status,
        message: ping.ok
          ? `Webhook uç noktası yanıt verdi (HTTP ${ping.status}).`
          : `Webhook uç noktası HTTP ${ping.status} döndürdü.`,
        checkedAt: now,
      });
      return;
    } catch (err) {
      res.json({
        ok: false,
        message: `Webhook bağlantısı kurulamadı: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`,
        checkedAt: now,
      });
      return;
    }
  }

  res.json({
    ok: acc.status === 'active',
    message:
      acc.status === 'active'
        ? `Sandbox bağlantısı hazır (${acc.handle}). Yayın testleri simüle edilir.`
        : `Hesap durumu '${acc.status}'. Yayınlamadan önce etkinleştirin.`,
    checkedAt: now,
  });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  const id = String(req.params.id);
  const result = db
    .prepare(`DELETE FROM social_accounts WHERE id = ? AND user_id = ?`)
    .run(id, req.auth!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Sosyal medya hesabı bulunamadı.' });
    return;
  }
  logAudit(db, req.auth!.id, 'account.removed', 'social_account', id, 'Sosyal medya hesabı kaldırıldı.');
  res.json({ ok: true });
});

export default router;
