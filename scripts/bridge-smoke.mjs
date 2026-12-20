import { chromium } from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const fixture = (exp) =>
  `${Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url')}.${Buffer.from(JSON.stringify({ exp })).toString('base64url')}.fixture`;
const expired = fixture(1);
const fresh = fixture(Math.floor(Date.now() / 1000) + 3600);
let received = null;
let refreshRequest = null;
let needsToken = true;
let signedOut = false;
let matiksPageRequests = 0;
let lastEvent = null;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
  });
  req.on('end', () => {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/matiks/bridge/extension')
      return res.end(JSON.stringify({ ok: true, needsToken, authRequired: false, tokenExpiresAt: null }));
    if (req.url === '/api/matiks/bridge/token') {
      received = JSON.parse(body);
      needsToken = false;
      return res.end(JSON.stringify({ ok: true, changed: true }));
    }
    if (req.url === '/api/matiks/bridge/event') {
      lastEvent = JSON.parse(body).status;
      return res.end(JSON.stringify({ ok: true }));
    }
    res.end(JSON.stringify({ ok: true }));
  });
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const extension = path.resolve('browser-bridge');
const profile = path.resolve('.arena/bridge-e2e-profile');
await fs.mkdir('.arena', { recursive: true });
await fs.rm(profile, { recursive: true, force: true });
const context = await chromium.launchPersistentContext(profile, {
  headless: true,
  channel: 'chromium',
  args: ['--no-sandbox', `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
try {
  const html = `<!doctype html><title>Matiks fixture</title><script>localStorage.setItem('session',${JSON.stringify(expired)})</script>`;
  const matiksRoute = (route) => {
    if (route.request().resourceType() === 'document') matiksPageRequests += 1;
    return route.fulfill({ status: 200, contentType: 'text/html', body: html });
  };
  await context.route('https://matiks.com/**', matiksRoute);
  await context.route('https://www.matiks.com/**', matiksRoute);
  const apiRoute = (route) => {
    refreshRequest = { headers: route.request().headers(), body: route.request().postDataJSON() };
    return route.fulfill({
      status: signedOut ? 401 : 200,
      contentType: 'application/json',
      body: JSON.stringify(
        signedOut
          ? { errors: [{ extensions: { code: 'UNAUTHORIZED' } }] }
          : { data: { refreshAccessToken: { accessToken: fresh } } },
      ),
    });
  };
  await context.route('https://api.matiks.org/**', apiRoute);
  await context.route('https://api.matiks.com/**', apiRoute);
  let worker = context.serviceWorkers()[0];
  if (!worker) worker = await context.waitForEvent('serviceworker', { timeout: 10000 });
  const id = new URL(worker.url()).host;
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/popup.html`);
  await page.evaluate(() => {
    window.bridgeOpened = 0;
    chrome.tabs.onCreated.addListener((tab) => {
      if (tab.pendingUrl?.startsWith('https://matiks.com/') || tab.url?.startsWith('https://matiks.com/'))
        window.bridgeOpened += 1;
    });
  });
  const waitForTabs = (count) =>
    page.waitForFunction(
      async (expected) =>
        (await chrome.tabs.query({ url: ['https://matiks.com/*', 'https://www.matiks.com/*'] })).length ===
        expected,
      count,
      { timeout: 15000 },
    );
  await page.locator('#setup').fill(JSON.stringify({ url: `http://127.0.0.1:${port}`, key: 'A'.repeat(43) }));
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await page.getByText('Connected', { exact: true }).waitFor({ timeout: 20000 });
  assert.equal(received.accessToken, fresh);
  assert.equal(refreshRequest.body.operationName, 'RefreshAccessToken');
  assert.equal(refreshRequest.headers['x-is-new-auth'], 'true');
  await waitForTabs(0);
  assert.ok((await page.evaluate(() => window.bridgeOpened)) >= 1);
  console.log('extension opens and closes its own Matiks tab after mocked renewal');

  const before = matiksPageRequests;
  const status = await page.evaluate(() =>
    chrome.runtime.sendMessage({ type: 'matiks-bridge-sync', force: false }),
  );
  assert.equal(status.state, 'connected');
  await waitForTabs(0);
  assert.equal(matiksPageRequests, before);
  console.log('extension does not open a tab when the tracker already has a token');

  needsToken = true;
  const manual = await context.newPage();
  await manual.goto('https://matiks.com/');
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  await page.waitForFunction(() => !document.getElementById('sync').disabled);
  await page.getByText('Connected', { exact: true }).waitFor({ timeout: 20000 });
  await waitForTabs(1);
  assert.equal(manual.isClosed(), false);
  await manual.close();
  await waitForTabs(0);
  console.log('extension preserves a Matiks tab opened by the user');

  needsToken = true;
  signedOut = true;
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  await page.getByText('Sign in to Matiks', { exact: true }).waitFor({ timeout: 20000 });
  await waitForTabs(1);
  assert.equal(lastEvent, 'signed_out');
  console.log('extension leaves its tab available for sign-in when Matiks rejects renewal');
} finally {
  await context.close();
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(profile, { recursive: true, force: true });
}
