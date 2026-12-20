import { Router } from 'express';
import {
  isExtensionOrigin,
  isLoopbackHost,
  matchesPairingKey,
  newPairing,
  publicBridgeStatus,
  safeBridgeError,
} from '../bridge.js';
import { isMatiksAccessToken, tokenExpiresAt } from '../matiks.js';
import { requireWorkspace } from '../http.js';

export function createBridgeRouter({ auth, store, sync }) {
  const router = Router();
  function localBridgeOnly(req, res, next) {
    if (!isLoopbackHost(req.get('host')))
      return res.status(403).json({
        error: 'The browser bridge is available only on the local Windows app (localhost).',
        code: 'local_only',
      });
    next();
  }
  function bridgeOwner(req, res, next) {
    if (!sync.configFor(req.workspaceId).allowed)
      return res.status(403).json({ error: 'This workspace is not allowed to use the server credentials.' });
    next();
  }
  function extensionCors(req, res, next) {
    const origin = req.get('origin');
    if (origin && !isExtensionOrigin(origin))
      return res.status(403).json({ error: 'Only the paired browser extension may use this endpoint.' });
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  }
  function extensionPairing(req, res, next) {
    if (!auth.bridgeRecord || !matchesPairingKey(req.get('authorization'), auth.bridgeRecord))
      return res
        .status(401)
        .json({ error: 'Pairing code rejected. Generate a new setup code in Streak Studio.' });
    next();
  }

  router.get('/status', requireWorkspace, localBridgeOnly, bridgeOwner, (req, res) =>
    res.json({ supported: true, ...publicBridgeStatus(auth.bridgeRecord, req.workspaceId) }),
  );
  router.post('/pair', requireWorkspace, localBridgeOnly, bridgeOwner, async (req, res) => {
    try {
      const pairing = newPairing(req.workspaceId);
      await auth.setBridge(pairing.record);
      res.json({ ok: true, paired: true, setup: { url: `http://${req.get('host')}`, key: pairing.key } });
    } catch {
      res.status(500).json({ error: 'Could not create a browser bridge pairing code.' });
    }
  });
  router.delete('/pair', requireWorkspace, localBridgeOnly, bridgeOwner, async (req, res) => {
    if (auth.bridgeRecord && auth.bridgeRecord.workspaceId !== req.workspaceId)
      return res.status(403).json({ error: 'This workspace does not own the current pairing.' });
    try {
      await auth.setBridge(null);
      res.json({ ok: true, paired: false });
    } catch {
      res.status(500).json({ error: 'Could not disconnect the browser bridge.' });
    }
  });
  router.options(['/extension', '/token', '/event'], localBridgeOnly, extensionCors);
  router.get('/extension', localBridgeOnly, extensionCors, extensionPairing, async (req, res) => {
    auth.touchBridge();
    try {
      const status = auth.privateClient.authStatus();
      const expiry = status.tokenExpiresAt ? new Date(status.tokenExpiresAt).getTime() : null;
      const workspace = await store.get(auth.bridgeRecord.workspaceId);
      const authRequired = workspace?.state?.sync?.status === 'auth_required';
      res.json({
        ok: true,
        needsToken: !status.accessTokenConfigured || !expiry || expiry <= Date.now() + 60000 || authRequired,
        authRequired,
        tokenExpiresAt: status.tokenExpiresAt,
      });
    } catch {
      res.status(500).json({ error: 'Could not check the browser bridge.' });
    }
  });
  router.post('/token', localBridgeOnly, extensionCors, extensionPairing, async (req, res) => {
    auth.touchBridge();
    const workspaceId = auth.bridgeRecord.workspaceId;
    const token = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    if (!isMatiksAccessToken(token) || tokenExpiresAt(token) <= Date.now())
      return res.status(400).json({ error: 'The browser bridge sent an invalid or expired access token.' });
    try {
      const result = await auth.privateClient.setAccessToken(token);
      if (!result.accepted)
        return res
          .status(409)
          .json({ error: 'A newer access token is already configured.', code: result.reason });
      await auth.updateBridge({ lastTokenAt: new Date().toISOString(), lastError: null });
      void sync.syncWorkspace(workspaceId).catch(() => {});
      res.json({
        ok: true,
        accepted: true,
        changed: result.changed,
        tokenExpiresAt: auth.privateClient.authStatus().tokenExpiresAt,
      });
    } catch (error) {
      res.status(error.status || 500).json({ error: error.message || 'Could not save the browser token.' });
    }
  });
  router.delete('/extension', localBridgeOnly, extensionCors, extensionPairing, async (req, res) => {
    try {
      await auth.setBridge(null);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not disconnect the browser bridge.' });
    }
  });
  router.post('/event', localBridgeOnly, extensionCors, extensionPairing, async (req, res) => {
    const error = safeBridgeError(req.body?.status);
    if (req.body?.status !== 'ok' && !error)
      return res.status(400).json({ error: 'Unsupported bridge status.' });
    auth.touchBridge();
    try {
      await auth.updateBridge({ lastError: error });
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not save the browser bridge status.' });
    }
  });
  return router;
}
