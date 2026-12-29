import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { ensureDirectories, UPLOADS_DIR } from './config.js';
import { attachAuth } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import accountRoutes from './routes/accounts.js';
import postRoutes from './routes/posts.js';
import mediaRoutes from './routes/media.js';
import knowledgeRoutes from './routes/knowledge.js';
import chatRoutes from './routes/chat.js';
import workspaceRoutes from './routes/workspace.js';

export function createApp() {
  ensureDirectories();
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '12mb' }));
  app.use(attachAuth);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'aiasist-studio', time: new Date().toISOString() });
  });

  // API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/accounts', accountRoutes);
  app.use('/api/posts', postRoutes);
  app.use('/api/media', mediaRoutes);
  app.use('/api/knowledge', knowledgeRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/workspace', workspaceRoutes);

  // Uploaded files (safe static mount, no directory listing)
  app.use(
    '/uploads',
    express.static(UPLOADS_DIR, {
      dotfiles: 'ignore',
      index: false,
      maxAge: '1d',
    }),
  );

  // Production client bundle
  const clientDist = path.resolve(process.cwd(), 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/|\/uploads\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Error handler (including multer file-size errors)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Dosya boyutu izin verilen sınırı aşıyor.' });
      return;
    }
    const message = err instanceof Error ? err.message : 'Sunucu hatası oluştu.';
    res.status(500).json({ error: message });
  });

  return app;
}
