import { createApp } from './app.js';
import { PORT } from './config.js';
import { getDb } from './db.js';
import { ensureDemoWorkspace } from './seed.js';
import { runDueScheduledPosts } from './publishers.js';

const db = getDb();
ensureDemoWorkspace(db);

const app = createApp();

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Aiasist Stüdyo çalışıyor: http://localhost:${PORT}`);
});

// Background scheduler for due scheduled posts (runs every 30s)
const scheduler = setInterval(async () => {
  try {
    const count = await runDueScheduledPosts(db);
    if (count > 0) {
      console.log(`[Zamanlayıcı] ${count} planlı gönderi işlendi.`);
    }
  } catch (err) {
    console.error('[Zamanlayıcı Hatası]', err);
  }
}, 30_000);

function shutdown() {
  clearInterval(scheduler);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
