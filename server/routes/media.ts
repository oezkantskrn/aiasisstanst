import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { getDb, logAudit } from '../db.js';
import { ensureDirectories, UPLOADS_DIR } from '../config.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

const ALLOWED_IMAGE_MIME = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function mapAsset(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title),
    url: String(row.url),
    source: String(row.source),
    mimeType: String(row.mime_type),
    width: row.width ? Number(row.width) : null,
    height: row.height ? Number(row.height) : null,
    aspectRatio: row.aspect_ratio ? String(row.aspect_ratio) : null,
    sizeBytes: Number(row.size_bytes || 0),
    createdAt: String(row.created_at),
  };
}

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM media_assets WHERE user_id = ? ORDER BY created_at DESC`)
    .all(req.auth!.id) as Array<Record<string, unknown>>;
  res.json({ assets: rows.map(mapAsset) });
});

router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Görsel dosyası yüklenmedi.' });
    return;
  }
  const ext = ALLOWED_IMAGE_MIME.get(req.file.mimetype);
  if (!ext) {
    res.status(400).json({ error: 'Yalnızca PNG, JPG, WEBP veya GIF görselleri desteklenir.' });
    return;
  }

  ensureDirectories();
  const filename = `${crypto.randomUUID()}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, req.file.buffer);

  const db = getDb();
  const id = `med_${crypto.randomUUID()}`;
  const title = String(req.body?.title || req.file.originalname || 'Yüklenen Görsel').slice(0, 120);
  const aspectRatio = req.body?.aspectRatio ? String(req.body.aspectRatio) : null;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO media_assets (id, user_id, title, url, source, mime_type, width, height, aspect_ratio, size_bytes, created_at)
     VALUES (?, ?, ?, ?, 'upload', ?, NULL, NULL, ?, ?, ?)`,
  ).run(id, req.auth!.id, title, `/uploads/${filename}`, req.file.mimetype, aspectRatio, req.file.size, now);

  const row = db.prepare(`SELECT * FROM media_assets WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json({ asset: mapAsset(row) });
});

router.post('/canvas', (req, res) => {
  const dataUrl = String(req.body?.dataUrl || '');
  const title = String(req.body?.title || 'Tasarım Stüdyosu Görseli').trim().slice(0, 120);
  const width = req.body?.width ? Number(req.body.width) : null;
  const height = req.body?.height ? Number(req.body.height) : null;
  const aspectRatio = req.body?.aspectRatio ? String(req.body.aspectRatio) : '1:1';

  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Geçersiz görsel verisi (PNG/JPG/WEBP base64 bekleniyor).' });
    return;
  }

  const mimeType = match[1];
  const ext = ALLOWED_IMAGE_MIME.get(mimeType) || '.png';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 8 * 1024 * 1024) {
    res.status(400).json({ error: 'Tasarım dosyası 8 MB sınırını aşıyor.' });
    return;
  }

  ensureDirectories();
  const filename = `studio_${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);

  const db = getDb();
  const id = `med_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO media_assets (id, user_id, title, url, source, mime_type, width, height, aspect_ratio, size_bytes, created_at)
     VALUES (?, ?, ?, ?, 'studio', ?, ?, ?, ?, ?, ?)`,
  ).run(id, req.auth!.id, title, `/uploads/${filename}`, mimeType, width, height, aspectRatio, buffer.length, now);

  logAudit(db, req.auth!.id, 'media.studio_saved', 'media', id, `Tasarım kaydedildi (${aspectRatio})`);
  const row = db.prepare(`SELECT * FROM media_assets WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json({ asset: mapAsset(row) });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  const id = String(req.params.id);
  const existing = db
    .prepare(`SELECT url, source FROM media_assets WHERE id = ? AND user_id = ?`)
    .get(id, req.auth!.id) as { url: string; source: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Medya öğesi bulunamadı.' });
    return;
  }

  db.prepare(`DELETE FROM media_assets WHERE id = ? AND user_id = ?`).run(id, req.auth!.id);

  if (existing.url.startsWith('/uploads/')) {
    const file = path.basename(existing.url);
    const full = path.join(UPLOADS_DIR, file);
    if (fs.existsSync(full)) {
      try {
        fs.unlinkSync(full);
      } catch {
        // ignore missing file cleanup
      }
    }
  }

  res.json({ ok: true });
});

export default router;
