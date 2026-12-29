import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT_DIR, 'data'));
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const DB_PATH = path.join(DATA_DIR, 'aiasist.sqlite');
export const PORT = Number(process.env.PORT || 3001);
export const SESSION_COOKIE_NAME = 'aiasist_session';
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 gün

export function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

let cachedSecret: Buffer | null = null;

export function getMasterKey(): Buffer {
  if (cachedSecret) return cachedSecret;
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    cachedSecret = crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest();
    return cachedSecret;
  }
  ensureDirectories();
  const keyPath = path.join(DATA_DIR, 'secret.key');
  if (fs.existsSync(keyPath)) {
    const raw = fs.readFileSync(keyPath, 'utf8').trim();
    if (raw.length === 64) {
      cachedSecret = Buffer.from(raw, 'hex');
      return cachedSecret;
    }
  }
  const generated = crypto.randomBytes(32);
  fs.writeFileSync(keyPath, generated.toString('hex'), { mode: 0o600 });
  cachedSecret = generated;
  return cachedSecret;
}

export function resetCachedSecretForTests(): void {
  cachedSecret = null;
}
