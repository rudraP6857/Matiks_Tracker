import express from 'express';
import { createBridgeRouter } from './routes/bridge.js';
import { createWorkspaceRouter } from './routes/workspace.js';
import { createPushRouter } from './routes/push.js';

export function createApp({ store, auth, sync, push }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.get('/api/health', (req, res) =>
    res.json({ ok: true, app: 'matiks-streak-studio', database: store.database(), push: true }),
  );
  app.use('/api/matiks/bridge', createBridgeRouter({ auth, store, sync }));
  app.use('/api', createWorkspaceRouter({ store, sync }));
  app.use('/api/push', createPushRouter({ store, push }));
  app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' });
    console.warn('[app]', error.message);
    res.status(500).json({ error: 'The request could not be completed.' });
  });
  return app;
}
