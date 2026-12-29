import { Router } from 'express';
import crypto from 'node:crypto';
import { getDb, logAudit } from '../db.js';
import { SESSION_COOKIE_NAME, SESSION_TTL_MS } from '../config.js';
import {
  describeUserAgent,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from '../security.js';
import { requireAuth } from '../middleware/auth.js';
import { ensureDemoWorkspace } from '../seed.js';

const router = Router();

function createSession(
  userId: string,
  req: { headers: Record<string, string | string[] | undefined>; ip?: string },
): { rawToken: string; sessionId: string; expiresAt: string } {
  const db = getDb();
  const rawToken = generateSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const sessionId = `ses_${crypto.randomUUID()}`;
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const label = describeUserAgent(ua);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  db.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, label, user_agent, ip_address, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(sessionId, userId, tokenHash, label, ua.slice(0, 240), req.ip || '', now.toISOString(), now.toISOString(), expiresAt);

  return { rawToken, sessionId, expiresAt };
}

function setSessionCookie(res: { cookie: Function }, rawToken: string): void {
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true',
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

router.post('/signup', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (name.length < 2) {
    res.status(400).json({ error: 'Lütfen en az 2 karakterli bir ad soyad girin.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Geçerli bir e-posta adresi girin.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Parola en az 6 karakter olmalıdır.' });
    return;
  }

  const db = getDb();
  const exists = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (exists) {
    res.status(409).json({ error: 'Bu e-posta adresiyle kayıtlı bir hesap zaten var.' });
    return;
  }

  const userId = `usr_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO users (id, email, name, password_hash, role, is_demo, created_at)
     VALUES (?, ?, ?, ?, 'creator', 0, ?)`,
  ).run(userId, email, name, hashPassword(password), now);

  db.prepare(
    `INSERT INTO brand_kits (user_id, brand_name, handle, updated_at) VALUES (?, ?, ?, ?)`,
  ).run(userId, name, `@${email.split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase()}`, now);

  db.prepare(
    `INSERT INTO ai_settings (user_id, provider, model, base_url, updated_at)
     VALUES (?, 'local', 'aiasist-local-v1', 'https://api.openai.com/v1', ?)`,
  ).run(userId, now);

  const { rawToken, sessionId } = createSession(userId, req);
  setSessionCookie(res, rawToken);
  logAudit(db, userId, 'auth.signup', 'user', userId, 'Yeni kullanıcı hesabı oluşturuldu.');

  res.status(201).json({
    user: { id: userId, email, name, role: 'creator', isDemo: false, sessionId },
  });
});

router.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    res.status(400).json({ error: 'E-posta ve parola alanları zorunludur.' });
    return;
  }

  const db = getDb();
  const user = db
    .prepare(`SELECT id, email, name, password_hash, role, is_demo FROM users WHERE email = ?`)
    .get(email) as
    | {
        id: string;
        email: string;
        name: string;
        password_hash: string;
        role: string;
        is_demo: number;
      }
    | undefined;

  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'E-posta veya parola hatalı.' });
    return;
  }

  const { rawToken, sessionId } = createSession(user.id, req);
  setSessionCookie(res, rawToken);
  logAudit(db, user.id, 'auth.login', 'session', sessionId, 'Oturum açıldı.');

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isDemo: Boolean(user.is_demo),
      sessionId,
    },
  });
});

router.post('/demo', (req, res) => {
  const db = getDb();
  const userId = ensureDemoWorkspace(db);
  const user = db
    .prepare(`SELECT id, email, name, role, is_demo FROM users WHERE id = ?`)
    .get(userId) as { id: string; email: string; name: string; role: string; is_demo: number };

  const { rawToken, sessionId } = createSession(user.id, req);
  setSessionCookie(res, rawToken);
  logAudit(db, user.id, 'auth.demo', 'session', sessionId, 'Demo çalışma alanı açıldı.');

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      isDemo: true,
      sessionId,
    },
  });
});

router.post('/logout', (req, res) => {
  if (req.auth) {
    const db = getDb();
    db.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`).run(
      req.auth.sessionId,
      req.auth.id,
    );
  }
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  if (!req.auth) {
    res.json({ user: null });
    return;
  }
  res.json({ user: req.auth });
});

router.get('/sessions', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, label, ip_address, created_at, last_seen_at, expires_at
       FROM sessions
       WHERE user_id = ?
       ORDER BY last_seen_at DESC`,
    )
    .all(req.auth!.id) as Array<{
    id: string;
    label: string;
    ip_address: string;
    created_at: string;
    last_seen_at: string;
    expires_at: string;
  }>;

  res.json({
    sessions: rows.map((r) => ({
      id: r.id,
      label: r.label,
      ipAddress: r.ip_address || 'Yerel',
      createdAt: r.created_at,
      lastSeenAt: r.last_seen_at,
      expiresAt: r.expires_at,
      current: r.id === req.auth!.sessionId,
    })),
  });
});

router.delete('/sessions/:id', requireAuth, (req, res) => {
  const db = getDb();
  const sessionId = String(req.params.id);
  const result = db
    .prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`)
    .run(sessionId, req.auth!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Oturum bulunamadı.' });
    return;
  }
  if (sessionId === req.auth!.sessionId) {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  }
  logAudit(db, req.auth!.id, 'auth.session_revoked', 'session', sessionId, 'Aktif oturum sonlandırıldı.');
  res.json({ ok: true, revokedCurrent: sessionId === req.auth!.sessionId });
});

router.post('/sessions/revoke-others', requireAuth, (req, res) => {
  const db = getDb();
  const result = db
    .prepare(`DELETE FROM sessions WHERE user_id = ? AND id != ?`)
    .run(req.auth!.id, req.auth!.sessionId);
  logAudit(
    db,
    req.auth!.id,
    'auth.revoke_others',
    'session',
    null,
    `${result.changes} diğer oturum kapatıldı.`,
  );
  res.json({ ok: true, revokedCount: Number(result.changes) });
});

export default router;
