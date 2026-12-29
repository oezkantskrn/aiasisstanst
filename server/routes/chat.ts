import { Router } from 'express';
import crypto from 'node:crypto';
import { getDb, safeJsonParse } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { streamChatReply } from '../ai.js';
import { PLATFORMS, isValidPlatform } from '../platforms.js';

const router = Router();
router.use(requireAuth);

router.get('/conversations', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.id, c.title, c.created_at, c.updated_at,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
       FROM conversations c
       WHERE c.user_id = ?
       ORDER BY c.updated_at DESC`,
    )
    .all(req.auth!.id) as Array<Record<string, unknown>>;

  res.json({
    conversations: rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      messageCount: Number(r.message_count || 0),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  });
});

router.post('/conversations', (req, res) => {
  const db = getDb();
  const title = String(req.body?.title || 'Yeni Strateji Sohbeti').trim().slice(0, 120);
  const id = `conv_${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
  ).run(id, req.auth!.id, title, now, now);

  res.status(201).json({
    conversation: { id, title, messageCount: 0, createdAt: now, updatedAt: now },
  });
});

router.get('/conversations/:id/messages', (req, res) => {
  const db = getDb();
  const convId = String(req.params.id);
  const conv = db
    .prepare(`SELECT id, title FROM conversations WHERE id = ? AND user_id = ?`)
    .get(convId, req.auth!.id);

  if (!conv) {
    res.status(404).json({ error: 'Sohbet bulunamadı.' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT id, role, content, provider, model, citations_json, created_at
       FROM messages
       WHERE conversation_id = ? AND user_id = ?
       ORDER BY created_at ASC`,
    )
    .all(convId, req.auth!.id) as Array<Record<string, unknown>>;

  res.json({
    messages: rows.map((r) => ({
      id: String(r.id),
      role: String(r.role),
      content: String(r.content),
      provider: String(r.provider || 'local'),
      model: String(r.model || ''),
      citations: safeJsonParse<unknown[]>(r.citations_json as string | undefined, []),
      createdAt: String(r.created_at),
    })),
  });
});

router.delete('/conversations/:id', (req, res) => {
  const db = getDb();
  const convId = String(req.params.id);
  const result = db
    .prepare(`DELETE FROM conversations WHERE id = ? AND user_id = ?`)
    .run(convId, req.auth!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Sohbet bulunamadı.' });
    return;
  }
  res.json({ ok: true });
});

router.post('/conversations/:id/stream', async (req, res) => {
  const db = getDb();
  const convId = String(req.params.id);
  const content = String(req.body?.content || '').trim();

  if (!content) {
    res.status(400).json({ error: 'Mesaj boş olamaz.' });
    return;
  }

  const conv = db
    .prepare(`SELECT id, title FROM conversations WHERE id = ? AND user_id = ?`)
    .get(convId, req.auth!.id) as { id: string; title: string } | undefined;

  if (!conv) {
    res.status(404).json({ error: 'Sohbet bulunamadı.' });
    return;
  }

  const historyRows = db
    .prepare(
      `SELECT role, content FROM messages WHERE conversation_id = ? AND user_id = ? ORDER BY created_at ASC`,
    )
    .all(convId, req.auth!.id) as Array<{ role: 'user' | 'assistant'; content: string }>;

  const userMsgId = `msg_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO messages (id, conversation_id, user_id, role, content, provider, model, citations_json, created_at)
     VALUES (?, ?, ?, 'user', ?, 'user', '', '[]', ?)`,
  ).run(userMsgId, convId, req.auth!.id, content, now);

  // Auto-rename default title using first user prompt
  if (historyRows.length === 0 && (conv.title === 'Yeni Strateji Sohbeti' || conv.title === 'Yeni Sohbet')) {
    const newTitle = content.length > 48 ? `${content.slice(0, 48).trim()}…` : content;
    db.prepare(`UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?`).run(newTitle, now, convId);
  } else {
    db.prepare(`UPDATE conversations SET updated_at = ? WHERE id = ?`).run(now, convId);
  }

  const connectedRows = db
    .prepare(`SELECT DISTINCT platform FROM social_accounts WHERE user_id = ? AND status = 'active'`)
    .all(req.auth!.id) as Array<{ platform: string }>;
  const connectedPlatforms = connectedRows
    .map((r) => (isValidPlatform(r.platform) ? PLATFORMS[r.platform].name : r.platform));

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('user_saved', { id: userMsgId, content, createdAt: now });

  try {
    const reply = await streamChatReply({
      db,
      userId: req.auth!.id,
      history: historyRows,
      userPrompt: content,
      connectedPlatforms,
      onToken: (token) => sendEvent('token', { token }),
    });

    const assistantMsgId = `msg_${crypto.randomUUID()}`;
    const replyAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO messages (id, conversation_id, user_id, role, content, provider, model, citations_json, created_at)
       VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?)`,
    ).run(
      assistantMsgId,
      convId,
      req.auth!.id,
      reply.fullText,
      reply.provider,
      reply.model,
      JSON.stringify(reply.citations),
      replyAt,
    );
    db.prepare(`UPDATE conversations SET updated_at = ? WHERE id = ?`).run(replyAt, convId);

    sendEvent('done', {
      message: {
        id: assistantMsgId,
        role: 'assistant',
        content: reply.fullText,
        provider: reply.provider,
        model: reply.model,
        citations: reply.citations,
        createdAt: replyAt,
      },
    });
  } catch (err) {
    sendEvent('error', {
      message:
        err instanceof Error
          ? err.message
          : 'AI yanıtı üretilirken beklenmeyen bir hata oluştu.',
    });
  } finally {
    res.end();
  }
});

export default router;
