import type { Request, Response, NextFunction } from 'express';
import { getDb } from '../db.js';
import { SESSION_COOKIE_NAME } from '../config.js';
import { hashSessionToken } from '../security.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isDemo: boolean;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
    }
  }
}

export function attachAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token || typeof token !== 'string') {
    next();
    return;
  }

  const db = getDb();
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT s.id AS session_id, s.expires_at, u.id, u.email, u.name, u.role, u.is_demo
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as
    | {
        session_id: string;
        expires_at: string;
        id: string;
        email: string;
        name: string;
        role: string;
        is_demo: number;
      }
    | undefined;

  if (!row) {
    next();
    return;
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE id = ?`).run(row.session_id);
    next();
    return;
  }

  db.prepare(`UPDATE sessions SET last_seen_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    row.session_id,
  );

  req.auth = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    isDemo: Boolean(row.is_demo),
    sessionId: row.session_id,
  };
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Bu işlem için giriş yapmanız gerekiyor.' });
    return;
  }
  next();
}
