import { Router } from 'express';
import multer from 'multer';
import { getDb, logAudit } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { extractTextFromBuffer, indexDocument, retrieveContext } from '../rag.js';

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.get('/', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, title, filename, mime_type, char_count, chunk_count, category, created_at
       FROM knowledge_documents
       WHERE user_id = ?
       ORDER BY created_at DESC`,
    )
    .all(req.auth!.id) as Array<Record<string, unknown>>;

  res.json({
    documents: rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      filename: String(r.filename),
      mimeType: String(r.mime_type),
      charCount: Number(r.char_count || 0),
      chunkCount: Number(r.chunk_count || 0),
      category: String(r.category || 'marka'),
      createdAt: String(r.created_at),
    })),
  });
});

router.post('/text', (req, res) => {
  const title = String(req.body?.title || '').trim();
  const content = String(req.body?.content || '').trim();
  const category = String(req.body?.category || 'marka').trim();

  if (title.length < 2) {
    res.status(400).json({ error: 'Belge başlığı en az 2 karakter olmalıdır.' });
    return;
  }
  if (content.length < 20) {
    res.status(400).json({ error: 'İndekslenecek içerik en az 20 karakter olmalıdır.' });
    return;
  }

  const db = getDb();
  const result = indexDocument(db, {
    userId: req.auth!.id,
    title,
    filename: `${title.toLowerCase().replace(/[^a-z0-9ğüşöçı]+/gi, '-')}.md`,
    mimeType: 'text/markdown',
    category,
    content,
  });

  logAudit(db, req.auth!.id, 'rag.doc_added', 'document', result.id, `${title} (${result.chunkCount} parça)`);
  const doc = db
    .prepare(`SELECT id, title, filename, mime_type, char_count, chunk_count, category, created_at FROM knowledge_documents WHERE id = ?`)
    .get(result.id) as Record<string, unknown>;

  res.status(201).json({
    document: {
      id: String(doc.id),
      title: String(doc.title),
      filename: String(doc.filename),
      mimeType: String(doc.mime_type),
      charCount: Number(doc.char_count),
      chunkCount: Number(doc.chunk_count),
      category: String(doc.category),
      createdAt: String(doc.created_at),
    },
  });
});

router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Lütfen bir belge dosyası seçin.' });
    return;
  }

  const extracted = extractTextFromBuffer(
    req.file.buffer,
    req.file.originalname,
    req.file.mimetype,
  );
  if (extracted.error || !extracted.text.trim()) {
    res.status(400).json({ error: extracted.error || 'Belgeden metin çıkarılamadı.' });
    return;
  }

  const title = String(req.body?.title || req.file.originalname).trim().slice(0, 140);
  const category = String(req.body?.category || 'marka').trim();

  const db = getDb();
  const result = indexDocument(db, {
    userId: req.auth!.id,
    title,
    filename: req.file.originalname,
    mimeType: req.file.mimetype || 'text/plain',
    category,
    content: extracted.text,
  });

  logAudit(db, req.auth!.id, 'rag.file_uploaded', 'document', result.id, `${title} (${result.chunkCount} parça)`);
  const doc = db
    .prepare(`SELECT id, title, filename, mime_type, char_count, chunk_count, category, created_at FROM knowledge_documents WHERE id = ?`)
    .get(result.id) as Record<string, unknown>;

  res.status(201).json({
    document: {
      id: String(doc.id),
      title: String(doc.title),
      filename: String(doc.filename),
      mimeType: String(doc.mime_type),
      charCount: Number(doc.char_count),
      chunkCount: Number(doc.chunk_count),
      category: String(doc.category),
      createdAt: String(doc.created_at),
    },
  });
});

router.post('/search', (req, res) => {
  const query = String(req.body?.query || '').trim();
  if (!query) {
    res.status(400).json({ error: 'Arama sorgusu girin.' });
    return;
  }
  const db = getDb();
  const results = retrieveContext(db, req.auth!.id, query, 6);
  res.json({ query, results });
});

router.get('/:id/chunks', (req, res) => {
  const db = getDb();
  const docId = String(req.params.id);
  const doc = db
    .prepare(`SELECT id, title FROM knowledge_documents WHERE id = ? AND user_id = ?`)
    .get(docId, req.auth!.id);

  if (!doc) {
    res.status(404).json({ error: 'Belge bulunamadı.' });
    return;
  }

  const chunks = db
    .prepare(
      `SELECT id, chunk_index, content FROM knowledge_chunks WHERE doc_id = ? AND user_id = ? ORDER BY chunk_index ASC`,
    )
    .all(docId, req.auth!.id) as Array<{ id: string; chunk_index: number; content: string }>;

  res.json({
    chunks: chunks.map((c) => ({
      id: c.id,
      index: c.chunk_index,
      content: c.content,
    })),
  });
});

router.delete('/:id', (req, res) => {
  const db = getDb();
  const docId = String(req.params.id);
  const result = db
    .prepare(`DELETE FROM knowledge_documents WHERE id = ? AND user_id = ?`)
    .run(docId, req.auth!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Belge bulunamadı.' });
    return;
  }
  logAudit(db, req.auth!.id, 'rag.doc_deleted', 'document', docId, 'Marka hafızası belgesi silindi.');
  res.json({ ok: true });
});

export default router;
