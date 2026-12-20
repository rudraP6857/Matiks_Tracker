const setup = document.getElementById('setup');
const state = document.getElementById('state');
const message = document.getElementById('message');
const connect = document.getElementById('connect');
const sync = document.getElementById('sync');
const disconnect = document.getElementById('disconnect');
const open = document.getElementById('open');
const labels = {
  not_paired: 'Not paired',
  connecting: 'Connecting…',
  connected: 'Connected',
  signed_out: 'Sign in to Matiks',
  network: 'Matiks unavailable',
  invalid_token: 'Invalid Matiks token',
  tab_unavailable: 'Matiks tab not ready',
  tracker_unreachable: 'Streak Studio unavailable',
  pairing_rejected: 'Pairing rejected',
  invalid_setup: 'Invalid setup code',
};
function render(value) {
  state.textContent = labels[value?.state] || 'Not paired';
  message.textContent = value?.message || 'Generate a setup code in Streak Studio, then paste it here.';
}
async function call(type, extra = {}) {
  return chrome.runtime.sendMessage({ type, ...extra });
}
async function refresh() {
  try {
    render(await call('matiks-bridge-status'));
  } catch {}
}
connect.addEventListener('click', async () => {
  let value;
  try {
    value = JSON.parse(setup.value.trim());
  } catch {
    const key = setup.value.trim();
    if (/^[A-Za-z0-9_-]{43}$/.test(key)) value = { url: 'http://localhost:3000', key };
  }
  if (!value) {
    render({ state: 'invalid_setup', message: 'Paste the setup code copied from Streak Studio.' });
    return;
  }
  connect.disabled = true;
  render({ state: 'connecting', message: 'Connecting to Streak Studio…' });
  try {
    render(await call('matiks-bridge-connect', { setup: value }));
  } catch {
    render({
      state: 'tracker_unreachable',
      message: 'Could not connect. Start Streak Studio and try again.',
    });
  } finally {
    connect.disabled = false;
  }
});
sync.addEventListener('click', async () => {
  sync.disabled = true;
  try {
    render(await call('matiks-bridge-sync', { force: true }));
  } catch {
    render({ state: 'tracker_unreachable', message: 'Could not sync. Start Streak Studio and try again.' });
  } finally {
    sync.disabled = false;
  }
});
disconnect.addEventListener('click', async () => {
  try {
    render(await call('matiks-bridge-disconnect'));
    setup.value = '';
  } catch {
    render({ state: 'tracker_unreachable', message: 'Could not disconnect. Try again.' });
  }
});
open.addEventListener('click', () => chrome.tabs.create({ url: 'https://matiks.com/', active: true }));
void refresh();
