import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApp } from './server/app.js';
import { createMatiksAuth } from './server/auth.js';
import { waitForLauncher } from './server/launcher.js';
import { rootDir } from './server/paths.js';
import { createPushService } from './server/push.js';
import { createWorkspaceStore } from './server/storage.js';
import { createSyncService } from './server/sync.js';

await waitForLauncher(process.env.MATIKS_LAUNCHER_READY_FILE);
const store = await createWorkspaceStore();
const auth = await createMatiksAuth();
const sync = createSyncService({ store, auth });
const push = await createPushService({ store });
const app = createApp({ store, auth, sync, push });
const reminderTimer = setInterval(push.checkReminders, 20000);
const syncTimer = setInterval(sync.checkSync, 20000);

let vite;
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(rootDir, 'dist')));
  app.get('*', (req, res) => res.sendFile(path.join(rootDir, 'dist', 'index.html')));
} else {
  const { createServer } = await import('vite');
  vite = await createServer({
    configFile: path.join(rootDir, 'vite.config.js'),
    server: { middlewareMode: true, allowedHosts: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}
const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, '0.0.0.0', () =>
  console.log(`[app] Matiks Streak Studio ready at http://0.0.0.0:${port}`),
);
let shuttingDown = false;
async function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(reminderTimer);
  clearInterval(syncTimer);
  try {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000);
      timer.unref();
      server.close(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  } catch {}
  if (vite)
    try {
      await vite.close();
    } catch {}
  await store.close();
  process.exit(exitCode);
}
server.on('error', (error) => {
  console.error('[app] Could not start:', error.message);
  void shutdown(1);
});
process.on('SIGTERM', () => void shutdown());
process.on('SIGINT', () => void shutdown());
const launcherPid = Number(process.env.MATIKS_LAUNCHER_PID);
if (Number.isInteger(launcherPid) && launcherPid > 0 && launcherPid !== process.pid) {
  const watchdog = setInterval(() => {
    try {
      process.kill(launcherPid, 0);
    } catch (error) {
      if (error.code === 'ESRCH') {
        clearInterval(watchdog);
        console.log('[app] Launcher closed; stopping the server.');
        void shutdown();
      }
    }
  }, 1000);
  watchdog.unref();
}
