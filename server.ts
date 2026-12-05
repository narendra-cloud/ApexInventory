import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApiApp } from './server/app.ts';
import { resolveGeminiApiKey, resolveSupabaseAuthConfig } from './server/config.ts';
import {
  buildViteServerOptions,
  NO_HMR_VITE_CLIENT_SHIM,
  shouldDisableViteHmr,
} from './server/viteHmr.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  const authCheck = resolveSupabaseAuthConfig(process.env);
  const geminiCheck = resolveGeminiApiKey();

  if (!authCheck.configured) {
    console.warn(
      `[Auth] Failing closed on protected endpoints: ${authCheck.errorReason}`
    );
  }
  if (!geminiCheck.valid) {
    console.warn(`[Gemini] ${geminiCheck.reason}`);
  }

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = shouldDisableViteHmr(process.env);
    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.type('application/javascript').send(NO_HMR_VITE_CLIENT_SHIM);
      });
    }
    const vite = await createViteServer({
      server: buildViteServerOptions({ port, httpServer, env: process.env }),
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`ApexInventory server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch(err => {
  console.error('Failed to start ApexInventory server:', err);
  process.exit(1);
});
