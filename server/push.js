import fs from 'node:fs/promises';
import webpush from 'web-push';
import { completionStatus, reminderEnabled, todayKey } from '../src/lib/streaks.js';
import { syncIntervalSeconds } from './matiks.js';
import { dataDir, dataFiles } from './paths.js';
import { jsonWriter, readJson } from './storage.js';
import { sanitizeState } from './workspace.js';

export async function createPushService({ store, directory = dataDir, env = process.env } = {}) {
  await fs.mkdir(directory, { recursive: true });
  const file = dataFiles(directory).vapid;
  let vapid = await readJson(file, {});
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)
    vapid = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
  else if (!vapid?.publicKey || !vapid?.privateKey) {
    vapid = webpush.generateVAPIDKeys();
    await jsonWriter(file, { pretty: true, mode: 0o600 })(vapid);
  }
  webpush.setVapidDetails(env.VAPID_SUBJECT || 'mailto:hello@example.com', vapid.publicKey, vapid.privateKey);

  async function sendPush(workspace, payload) {
    const expired = [];
    for (const subscription of workspace.subscriptions || []) {
      try {
        await webpush.sendNotification(subscription, JSON.stringify(payload), { TTL: 3600, urgency: 'high' });
      } catch (error) {
        if (error.statusCode === 404 || error.statusCode === 410) expired.push(subscription.endpoint);
        else throw error;
      }
    }
    if (expired.length)
      await store.update(workspace.workspaceId, {
        subscriptions: (workspace.subscriptions || []).filter((s) => !expired.includes(s.endpoint)),
      });
    return (workspace.subscriptions || []).length - expired.length;
  }
  async function checkReminders() {
    try {
      for (const workspace of await store.all()) {
        const state = sanitizeState(workspace.state, env);
        const settings = state.settings;
        if (!settings.reminderEnabled || !workspace.subscriptions?.length) continue;
        const now = new Date();
        const today = todayKey(settings.timezone, now);
        const time = new Intl.DateTimeFormat('en-GB', {
          timeZone: settings.timezone,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        }).format(now);
        if (time !== settings.reminderTime || workspace.lastSent === today) continue;
        const fresh =
          state.sync.lastSuccessAt &&
          Date.now() - new Date(state.sync.lastSuccessAt).getTime() <
            Math.max(15 * 60, syncIntervalSeconds(env) * 3) * 1000;
        if (!fresh) continue;
        const pending = state.accounts.filter(
          (a) =>
            a.source === 'matiks' &&
            reminderEnabled(a, settings) &&
            completionStatus(a, today) === 'pending' &&
            !a.syncError,
        );
        if (!pending.length) {
          await store.update(workspace.workspaceId, { lastSent: today });
          continue;
        }
        const names = pending
          .slice(0, 3)
          .map((a) => a.name)
          .join(', ');
        const body = `${names}${pending.length > 3 ? ` +${pending.length - 3} more` : ''} still ${pending.length === 1 ? 'has' : 'have'} a puzzle to play today. Keep the chain alive!`;
        const sent = await sendPush(workspace, { title: 'Don’t break the chain! 🔥', body, url: '/' });
        if (sent) await store.update(workspace.workspaceId, { lastSent: today });
      }
    } catch (error) {
      console.warn('[reminders]', error.message);
    }
  }
  return { publicKey: vapid.publicKey, sendPush, checkReminders };
}
