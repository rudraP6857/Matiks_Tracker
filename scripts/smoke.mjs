import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { emptyWorkspace } from '../src/lib/streaks.js';
const screenshots = process.env.MATIKS_SMOKE_SCREENSHOTS === '1';
if (screenshots) await fs.mkdir('.arena', { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('http://127.0.0.1:3000', { waitUntil: 'networkidle' });
await page.getByText('Live Matiks sync is not connected yet').waitFor();
assert.equal(await page.locator('.account-card').count(), 0);
assert.equal(await page.getByRole('button', { name: /Mark .* as done|Login|Sign up/i }).count(), 0);
if (screenshots) await page.screenshot({ path: '.arena/dashboard.png', fullPage: true });
console.log('title', await page.title());
console.log('accounts', await page.locator('.account-card').count());
console.log('health', await (await page.request.get('http://127.0.0.1:3000/api/health')).json());
const state = await (
  await page.request.get('http://127.0.0.1:3000/api/state', {
    headers: { 'x-workspace-id': 'smoke-empty-workspace' },
  })
).json();
assert.deepEqual(state.state.accounts, []);
assert.deepEqual(state.state.sources, []);
const invalid = await page.request.put('http://127.0.0.1:3000/api/state', {
  headers: { 'x-workspace-id': 'smoke-empty-workspace' },
  data: { accounts: [{ name: 'not allowed' }] },
});
assert.equal(invalid.status(), 400);
await page.getByRole('button', { name: 'Switch to light theme' }).click();
await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
if (screenshots) await page.screenshot({ path: '.arena/dashboard-light.png', fullPage: true });
await page.getByRole('button', { name: 'Switch to dark theme' }).click();
await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
console.log('theme persists');
await page.getByRole('button', { name: 'Track account', exact: true }).first().click();
await page.getByPlaceholder('your_matiks_handle').fill('invalid!');
await page.getByRole('dialog').getByRole('button', { name: 'Track account', exact: true }).click();
await page.getByRole('alert').waitFor();
await page.getByRole('button', { name: 'Close dialog' }).click();
await page.getByRole('button', { name: /My accounts/ }).click();
await page.getByText('Only real Matiks data.').waitFor();
await page.getByRole('button', { name: 'Streak calculator', exact: true }).click();
assert.deepEqual(await page.locator('.quick-presets button').allTextContents(), [
  '50',
  '100',
  '200',
  '365',
  '700',
]);
await page.getByLabel('Start date').fill('2026-12-01');
await page.getByLabel('End date').fill('2026-12-12');
await page.getByRole('button', { name: '100', exact: true }).click();
await page.getByText('Just 88 more days to your 100-day milestone.').waitFor();
console.log('calculator works');
await page.getByRole('button', { name: 'Activity', exact: true }).click();
assert.equal(await page.locator('.heatmap-cell').count(), 84);
console.log('heatmap cells', await page.locator('.heatmap-cell').count());
await page.getByRole('button', { name: 'Leaderboard', exact: true }).click();
await page.getByText('No leaderboard data yet').waitFor();
await page.getByRole('button', { name: 'Reminders', exact: true }).click();
await page.getByRole('heading', { name: 'Daily push reminders' }).waitFor();
console.log('reminders page works');
console.log('errors', errors);
assert.deepEqual(errors, []);
const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
});
await mobile.goto('http://127.0.0.1:3000', { waitUntil: 'networkidle' });
if (screenshots) await mobile.screenshot({ path: '.arena/mobile.png', fullPage: true });
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > innerWidth);
console.log('mobile overflow', overflow);
assert.equal(overflow, false);
const authPage = await browser.newPage({ viewport: { width: 1100, height: 800 } });
const authState = emptyWorkspace();
authState.sync = {
  ...authState.sync,
  status: 'auth_required',
  tokenConfigured: true,
  accessTokenConfigured: true,
  tokenExpired: true,
};
await authPage.route('**/api/state', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ state: authState, storage: 'local' }),
  }),
);
await authPage.goto('http://127.0.0.1:3000', { waitUntil: 'networkidle' });
await authPage.getByText('The configured Matiks access token has expired.', { exact: false }).waitFor();
await authPage.route('**/api/matiks/bridge/status', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ supported: true, paired: false }),
  }),
);
await authPage.route('**/api/matiks/bridge/pair', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      ok: true,
      paired: true,
      setup: { url: 'http://127.0.0.1:3000', key: 'A'.repeat(43) },
    }),
  }),
);
await authPage.getByRole('button', { name: 'Browser bridge', exact: true }).click();
await authPage.getByRole('button', { name: 'Generate setup code' }).click();
await authPage.locator('#bridge-setup').waitFor();
assert.match(await authPage.locator('#bridge-setup').inputValue(), /http:\/\/127\.0\.0\.1:3000/);
await authPage.getByRole('button', { name: 'Close dialog' }).click();
await authPage.getByRole('button', { name: /Help & getting started/ }).click();
await authPage.getByText('Access token detected:').waitFor();
await authPage.getByRole('button', { name: 'Close dialog' }).click();
authState.sync = { ...authState.sync, tokenExpired: false, tokenFormat: 'unrecognized' };
await authPage.reload({ waitUntil: 'networkidle' });
await authPage
  .getByText(
    'The configured value is not in the expected Matiks web token format. Check that it is the session value, not the whole storage object.',
  )
  .waitFor();
authState.sync = {
  ...authState.sync,
  tokenConfigured: false,
  accessTokenConfigured: false,
  tokenExpired: false,
  tokenFormat: 'missing',
};
await authPage.reload({ waitUntil: 'networkidle' });
await authPage
  .getByText('No Matiks access token is configured. Set MATIKS_ACCESS_TOKEN in .env, then restart the app.')
  .waitFor();
console.log('auth diagnostics work without exposing a token');
await authPage.close();
await browser.close();
