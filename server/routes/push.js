import { Router } from 'express';
import { requireWorkspace } from '../http.js';

export function createPushRouter({ store, push }) {
  const router = Router();
  router.get('/public-key', (req, res) => res.json({ publicKey: push.publicKey }));
  router.post('/subscribe', requireWorkspace, async (req, res) => {
    const subscription = req.body?.subscription;
    if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth)
      return res.status(400).json({ error: 'Invalid push subscription.' });
    try {
      const workspace = await store.get(req.workspaceId);
      const subscriptions = (workspace?.subscriptions || []).filter(
        (s) => s.endpoint !== subscription.endpoint,
      );
      subscriptions.push(subscription);
      await store.update(req.workspaceId, { subscriptions });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not save the subscription.' });
    }
  });
  router.post('/unsubscribe', requireWorkspace, async (req, res) => {
    try {
      const workspace = await store.get(req.workspaceId);
      const subscriptions = (workspace?.subscriptions || []).filter((s) => s.endpoint !== req.body?.endpoint);
      await store.update(req.workspaceId, { subscriptions });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not remove the subscription.' });
    }
  });
  router.post('/test', requireWorkspace, async (req, res) => {
    try {
      const workspace = await store.get(req.workspaceId);
      if (!workspace?.subscriptions?.length)
        return res.status(400).json({ error: 'Enable notifications first.' });
      const sent = await push.sendPush(workspace, {
        title: 'Your streaks are in good hands 🔥',
        body: 'Notifications are working! We’ll remind you before your daily streak slips away.',
        url: '/',
      });
      res.json({ ok: true, sent });
    } catch {
      res
        .status(502)
        .json({ error: 'The push service could not deliver this notification. Please try again.' });
    }
  });
  return router;
}
