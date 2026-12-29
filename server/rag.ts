import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { safeJsonParse } from './db.js';

const STOP_WORDS = new Set([
  've', 'ile', 'bir', 'bu', 'da', 'de', 'için', 'icin', 'gibi', 'ama', 'fakat', 'ancak',
  'veya', 'ya', 'ki', 'ne', 'mi', 'mu', 'mı', 'mü', 'daha', 'çok', 'cok', 'en', 'her',
  'o', 'şu', 'su', 'ben', 'sen', 'biz', 'siz', 'onlar', 'olarak', 'olan', 'oldu', 'olur',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'have', 'has',
  'into', 'about', 'your', 'our', 'not', 'but', 'can', 'will', 'all', 'also', 'their',
]);

export function tokenizeTurkish(text: string): string[] {
  const normalized = text
    .toLocaleLowerCase('tr-TR')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return normalized
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function chunkText(text: string, chunkSize = 550, overlap = 100): string[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const paragraphs = clean.split(/\n\n+/);
  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
  };

  for (const para of paragraphs) {
    if ((current + '\n\n' + para).trim().length <= chunkSize) {
      current = current ? `${current}\n\n${para}` : para;
      continue;
    }

    if (current) {
      pushCurrent();
      const tail = current.slice(-overlap).trim();
      current = tail ? `${tail} ` : '';
    }

    if (para.length <= chunkSize) {
      current = (current + para).trim();
    } else {
      let start = 0;
      while (start < para.length) {
        const end = Math.min(para.length, start + chunkSize);
        let sliceEnd = end;
        if (end < para.length) {
          const lastSpace = para.lastIndexOf(' ', end);
          if (lastSpace > start + chunkSize * 0.6) sliceEnd = lastSpace;
        }
        const piece = para.slice(start, sliceEnd).trim();
        if (piece) chunks.push(piece);
        if (sliceEnd >= para.length) break;
        start = Math.max(sliceEnd - overlap, start + 1);
      }
      current = '';
    }
  }

  pushCurrent();
  return chunks;
}

export function extractTextFromBuffer(
  buffer: Buffer,
  filename: string,
  mimeType: string,
): { text: string; error?: string } {
  const lower = filename.toLowerCase();
  if (
    lower.endsWith('.txt') ||
    lower.endsWith('.md') ||
    lower.endsWith('.markdown') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.json') ||
    mimeType.startsWith('text/') ||
    mimeType === 'application/json'
  ) {
    const raw = buffer.toString('utf8');
    if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      const stripped = raw
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return { text: stripped };
    }
    return { text: raw };
  }

  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') {
    // Lightweight safe text extraction for uncompressed PDF text streams (BT...ET)
    const latin = buffer.toString('latin1');
    const strings: string[] = [];
    const btBlocks = latin.match(/BT[\s\S]*?ET/g) || [];
    for (const block of btBlocks) {
      const matches = block.match(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g) || [];
      for (const m of matches) {
        const inner = m
          .slice(1, -1)
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, ' ')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
        if (inner.trim().length > 1) strings.push(inner);
      }
    }
    const extracted = strings.join(' ').replace(/\s+/g, ' ').trim();
    if (extracted.length < 20) {
      return {
        text: '',
        error:
          'Bu PDF sıkıştırılmış veya görsel tabanlı (taranmış) olduğu için metin çıkarılamadı. Lütfen metin içerikli .md, .txt, .csv veya .json dosyası yükleyin ya da içeriği doğrudan yapıştırın.',
      };
    }
    return { text: extracted };
  }

  return {
    text: '',
    error: 'Desteklenmeyen dosya türü. İzin verilenler: .txt, .md, .csv, .json, .html, metin tabanlı .pdf',
  };
}

export interface RagCitation {
  docId: string;
  docTitle: string;
  chunkId: string;
  chunkIndex: number;
  snippet: string;
  score: number;
}

export function indexDocument(
  db: DatabaseSync,
  params: {
    userId: string;
    title: string;
    filename: string;
    mimeType: string;
    category: string;
    content: string;
  },
): { id: string; chunkCount: number; charCount: number } {
  const id = `doc_${crypto.randomUUID()}`;
  const chunks = chunkText(params.content);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO knowledge_documents (id, user_id, title, filename, mime_type, char_count, chunk_count, category, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.userId,
    params.title,
    params.filename,
    params.mimeType,
    params.content.length,
    chunks.length,
    params.category,
    now,
  );

  const insertChunk = db.prepare(
    `INSERT INTO knowledge_chunks (id, doc_id, user_id, chunk_index, content, tokens_json)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  chunks.forEach((chunk, index) => {
    const tokens = tokenizeTurkish(chunk);
    insertChunk.run(`chk_${crypto.randomUUID()}`, id, params.userId, index, chunk, JSON.stringify(tokens));
  });

  return { id, chunkCount: chunks.length, charCount: params.content.length };
}

export function retrieveContext(
  db: DatabaseSync,
  userId: string,
  query: string,
  limit = 4,
): RagCitation[] {
  const queryTokens = tokenizeTurkish(query);
  if (queryTokens.length === 0) return [];

  const rows = db
    .prepare(
      `SELECT c.id AS chunk_id, c.doc_id, c.chunk_index, c.content, c.tokens_json, d.title AS doc_title
       FROM knowledge_chunks c
       JOIN knowledge_documents d ON d.id = c.doc_id
       WHERE c.user_id = ?`,
    )
    .all(userId) as Array<{
      chunk_id: string;
      doc_id: string;
      chunk_index: number;
      content: string;
      tokens_json: string;
      doc_title: string;
    }>;

  if (rows.length === 0) return [];

  const docsCount = rows.length;
  const parsedDocs = rows.map((r) => {
    const tokens = safeJsonParse<string[]>(r.tokens_json, []);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);
    return { ...r, tokens, tf };
  });

  const avgLen =
    parsedDocs.reduce((sum, d) => sum + d.tokens.length, 0) / Math.max(1, docsCount);

  const k1 = 1.5;
  const b = 0.75;

  const uniqueQuery = [...new Set(queryTokens)];
  const idf = new Map<string, number>();
  for (const qt of uniqueQuery) {
    let df = 0;
    for (const d of parsedDocs) {
      if (d.tf.has(qt)) df += 1;
      else {
        // partial prefix match for Turkish agglutinative suffixes (e.g. "kahve" ~ "kahvelerimiz")
        for (const key of d.tf.keys()) {
          if (qt.length >= 4 && (key.startsWith(qt) || qt.startsWith(key)) && Math.min(qt.length, key.length) >= 4) {
            df += 1;
            break;
          }
        }
      }
    }
    idf.set(qt, Math.log((docsCount - df + 0.5) / (df + 0.5) + 1));
  }

  const scored = parsedDocs
    .map((d) => {
      let score = 0;
      const dl = d.tokens.length || 1;
      for (const qt of uniqueQuery) {
        let freq = d.tf.get(qt) || 0;
        if (freq === 0 && qt.length >= 4) {
          for (const [k, v] of d.tf.entries()) {
            if ((k.startsWith(qt) || qt.startsWith(k)) && Math.min(qt.length, k.length) >= 4) {
              freq += v * 0.75;
            }
          }
        }
        if (freq > 0) {
          const termIdf = idf.get(qt) || 0;
          score += (termIdf * (freq * (k1 + 1))) / (freq + k1 * (1 - b + b * (dl / avgLen)));
        }
      }
      return {
        docId: d.doc_id,
        docTitle: d.doc_title,
        chunkId: d.chunk_id,
        chunkIndex: d.chunk_index,
        snippet: d.content.length > 360 ? `${d.content.slice(0, 360).trim()}…` : d.content,
        score: Number(score.toFixed(3)),
      };
    })
    .filter((item) => item.score > 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored;
}
