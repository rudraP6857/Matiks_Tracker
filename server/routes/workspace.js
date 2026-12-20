import { Router } from 'express';
import { normalizeHandle } from '../matiks.js';
import { requireWorkspace, responseState } from '../http.js';
import { sanitizeSettings } from '../workspace.js';

export function createWorkspaceRouter({ store, sync }) {
  const router = Router();
  router.get('/state', requireWorkspace, async (req, res) => {
    try {
      let { workspace, state, config } = await sync.stateFor(req.workspaceId);
      if (!workspace || workspace.state?.version !== 2) await sync.saveState(req.workspaceId, state);
      if (sync.syncDue(state, config)) {
        if (req.query.wait === '1') state = await sync.syncWorkspace(req.workspaceId);
        else void sync.syncWorkspace(req.workspaceId).catch(() => {});
      }
      res.json({ ...responseState(state, store), subscribed: Boolean(workspace?.subscriptions?.length) });
    } catch {
      res.status(500).json({ error: 'Could not load your workspace.' });
    }
  });
  router.put('/state', requireWorkspace, async (req, res) => {
    if (!req.body?.settings || typeof req.body.settings !== 'object')
      return res.status(400).json({ error: 'Only workspace settings can be updated.' });
    try {
      const { state } = await sync.stateFor(req.workspaceId);
      state.settings = sanitizeSettings(req.body.settings);
      await sync.saveState(req.workspaceId, state);
      res.json({ ok: true, ...responseState(state, store) });
    } catch {
      res.status(500).json({ error: 'Could not save your workspace.' });
    }
  });
  router.post('/matiks/accounts', requireWorkspace, async (req, res) => {
    const handle = normalizeHandle(req.body?.handle);
    if (!handle)
      return res
        .status(400)
        .json({ error: 'Enter a valid Matiks username (letters, numbers, dots, underscores, or hyphens).' });
    try {
      const { state, config } = await sync.stateFor(req.workspaceId);
      if (
        sync.effectiveSources(state, config).some((source) => source.toLowerCase() === handle.toLowerCase())
      )
        return res.status(409).json({ error: 'This Matiks account is already configured.' });
      if (sync.effectiveSources(state, config).length >= 20)
        return res.status(400).json({ error: 'You can track up to 20 Matiks accounts.' });
      state.sources.push(handle);
      await sync.saveState(req.workspaceId, state);
      const synced = await sync.syncWorkspace(req.workspaceId);
      res.json(responseState(synced, store));
    } catch {
      res.status(500).json({ error: 'Could not configure this Matiks account.' });
    }
  });
  router.delete('/matiks/accounts/:handle', requireWorkspace, async (req, res) => {
    const handle = normalizeHandle(req.params.handle);
    if (!handle) return res.status(400).json({ error: 'Invalid Matiks username.' });
    try {
      const { state, config } = await sync.stateFor(req.workspaceId);
      if (config.sources.some((source) => source.toLowerCase() === handle.toLowerCase()))
        return res.status(400).json({ error: 'This account is configured on the server.' });
      state.sources = state.sources.filter((source) => source.toLowerCase() !== handle.toLowerCase());
      state.accounts = state.accounts.filter(
        (account) => account.handle.toLowerCase() !== handle.toLowerCase(),
      );
      if (state.sync.errors) delete state.sync.errors[handle];
      await sync.saveState(req.workspaceId, state);
      res.json(responseState(state, store));
    } catch {
      res.status(500).json({ error: 'Could not remove this Matiks account.' });
    }
  });
  return router;
}
