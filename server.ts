import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { getSessionSecret } from './server/auth.js';
import { initDatabase } from './server/db.js';
import { createApiRouter } from './server/routes.js';
import { checkSupabaseConnection, isSupabaseConfigured } from './server/supabase.js';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  // Validate persistent session signing secret early
  getSessionSecret();

  // Initialize local fallback schema/dirs (used only when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are unset)
  initDatabase();

  if (isSupabaseConfigured()) {
    const sbStatus = await checkSupabaseConnection();
    if (sbStatus.status === 'connected') {
      console.log(`[db] Primary database: ${sbStatus.message}`);
    } else {
      console.warn(`[db] Supabase PostgreSQL warning: ${sbStatus.message}`);
    }
  } else {
    console.warn(
      '[db] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not configured. Running with local SQLite fallback (data/kyvra.db).',
    );
  }

  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Mount API routes
  app.use('/api', createApiRouter());

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`KYVRA server running on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KYVRA server:', err);
  process.exit(1);
});
