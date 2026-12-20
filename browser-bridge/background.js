const CONFIG_KEY = 'matiksBridgeConfig';
const STATUS_KEY = 'matiksBridgeStatus';
const TOKEN_KEY = 'matiksBridgeToken';
const TAB_KEY = 'matiksBridgeTab';
const MATIKS_URL = 'https://matiks.com/';
const MATIKS_PATTERNS = ['https://matiks.com/*', 'https://www.matiks.com/*'];
let syncing = null;

function localUrl(value) {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'http:' ||
      !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}
function configFrom(value) {
  if (!value || typeof value !== 'object') return null;
  const url = localUrl(value.url);
  return url && typeof value.key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value.key)
    ? { url, key: value.key }
    : null;
}
async function config() {
  return configFrom((await chrome.storage.local.get(CONFIG_KEY))[CONFIG_KEY]);
}
async function status(value) {
  if (value)
    await chrome.storage.local.set({ [STATUS_KEY]: { ...value, updatedAt: new Date().toISOString() } });
  return (await chrome.storage.local.get(STATUS_KEY))[STATUS_KEY] || { state: 'not_paired' };
}
async function request(settings, path, options = {}) {
  const headers = {
    Authorization: `Bearer ${settings.key}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
  };
  const response = await fetch(`${settings.url}${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(10000),
  });
  let data = {};
  try {
    data = await response.json();
  } catch {}
  return { response, data };
}
async function event(settings, value) {
  try {
    await request(settings, '/api/matiks/bridge/event', { method: 'POST', body: { status: value } });
  } catch {}
}
async function sendToken(settings, token) {
  if (!token?.accessToken || !token.expiresAt || token.expiresAt <= Date.now() + 1000) {
    await status({
      state: 'invalid_token',
      message: 'Matiks returned an expired token. Open Matiks and sign in again.',
    });
    return false;
  }
  const { response } = await request(settings, '/api/matiks/bridge/token', {
    method: 'POST',
    body: { accessToken: token.accessToken },
  });
  if (response.status === 401) {
    await status({
      state: 'pairing_rejected',
      message: 'Pairing code rejected. Generate a new setup code in Streak Studio.',
    });
    return false;
  }
  if (response.status === 409) {
    await status({ state: 'connected', message: 'Streak Studio already has a newer token.' });
    return true;
  }
  if (!response.ok) throw new Error('tracker_rejected');
  await chrome.storage.session.set({
    [TOKEN_KEY]: { accessToken: token.accessToken, expiresAt: token.expiresAt },
  });
  await status({
    state: 'connected',
    message: 'Connected. Matiks access renews automatically while this browser session is valid.',
    tokenExpiresAt: new Date(token.expiresAt).toISOString(),
  });
  return true;
}
async function matiksTab() {
  const saved = (await chrome.storage.session.get(TAB_KEY))[TAB_KEY];
  if (saved) {
    try {
      const tab = await chrome.tabs.get(saved);
      const url = tab.pendingUrl || tab.url || '';
      if (url && MATIKS_PATTERNS.some((pattern) => url.startsWith(pattern.slice(0, -1)))) {
        if (!tab.active) return { tab, opened: true };
        await chrome.storage.session.remove(TAB_KEY);
        return { tab, opened: false };
      }
    } catch {}
    await chrome.storage.session.remove(TAB_KEY);
  }
  const tabs = await chrome.tabs.query({ url: MATIKS_PATTERNS });
  if (tabs.length) return { tab: tabs[0], opened: false };
  const tab = await chrome.tabs.create({ url: MATIKS_URL, active: false });
  await chrome.storage.session.set({ [TAB_KEY]: tab.id });
  return { tab, opened: true };
}
async function readTab(tab, refresh, forceRefresh) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    try {
      const result = await chrome.tabs.sendMessage(tab.id, {
        type: 'matiks-bridge-read',
        refresh,
        forceRefresh,
      });
      if (result) return result;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  return { error: 'tab_unavailable' };
}
async function closeBridgeTab(tab, opened) {
  if (!opened) return;
  try {
    const current = await chrome.tabs.get(tab.id);
    if (!current.active) await chrome.tabs.remove(tab.id);
  } catch {}
  await chrome.storage.session.remove(TAB_KEY);
}
async function sync(force = false) {
  if (syncing) return syncing;
  syncing = (async () => {
    const settings = await config();
    if (!settings) return { state: 'not_paired' };
    let handshake;
    try {
      handshake = await request(settings, '/api/matiks/bridge/extension');
    } catch {
      await status({
        state: 'tracker_unreachable',
        message: 'Streak Studio is not running at the saved local URL. Start it with start.bat.',
      });
      return status();
    }
    if (handshake.response.status === 401) {
      await status({
        state: 'pairing_rejected',
        message: 'Pairing code rejected. Generate a new setup code in Streak Studio.',
      });
      return status();
    }
    if (!handshake.response.ok) {
      await status({
        state: 'tracker_unreachable',
        message: 'Streak Studio could not verify the pairing. Check the saved local URL.',
      });
      return status();
    }
    if (!force && !handshake.data.needsToken) {
      await status({
        state: 'connected',
        message: 'Connected. The tracker already has a valid token.',
        tokenExpiresAt: handshake.data.tokenExpiresAt || null,
      });
      return status();
    }
    const cached = (await chrome.storage.session.get(TOKEN_KEY))[TOKEN_KEY];
    if (
      !force &&
      !handshake.data.authRequired &&
      cached?.accessToken &&
      cached.expiresAt > Date.now() + 60000
    ) {
      try {
        if (await sendToken(settings, cached)) return status();
      } catch {}
    }
    let tab;
    let opened;
    let result;
    try {
      ({ tab, opened } = await matiksTab());
      result = await readTab(tab, true, Boolean(force || handshake.data.authRequired));
    } catch {
      await status({
        state: 'tab_unavailable',
        message: 'The Matiks tab could not open. Open Matiks and try Sync now.',
      });
      await event(settings, 'tab_unavailable');
      return status();
    }
    if (result.accessToken) {
      try {
        if (await sendToken(settings, result)) {
          await closeBridgeTab(tab, opened);
          return status();
        }
        return status();
      } catch {
        await status({
          state: 'tracker_unreachable',
          message: 'Could not send the token to Streak Studio. Keep start.bat running.',
        });
        return status();
      }
    }
    const error = result.error || 'tab_unavailable';
    const message =
      error === 'signed_out'
        ? 'Open Matiks and sign in again. No token copying is needed after that.'
        : error === 'network'
          ? 'Matiks could not be reached. The bridge will retry automatically.'
          : error === 'invalid_token'
            ? 'Matiks returned an invalid token. Open Matiks and try Sync now.'
            : 'The Matiks tab is not ready. Open Matiks and try Sync now.';
    if (error !== 'signed_out' && error !== 'tab_unavailable') await closeBridgeTab(tab, opened);
    await status({ state: error, message });
    await event(settings, error);
    return status();
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('matiks-bridge-sync', { periodInMinutes: 1 });
});
chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create('matiks-bridge-sync', { periodInMinutes: 1 });
  void sync().catch(() => {});
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'matiks-bridge-sync') void sync().catch(() => {});
});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.type === 'matiks-bridge-status') {
    status().then(sendResponse);
    return true;
  }
  if (message?.type === 'matiks-bridge-sync') {
    sync(Boolean(message.force)).then(sendResponse);
    return true;
  }
  if (message?.type === 'matiks-bridge-connect') {
    (async () => {
      const settings = configFrom(message.setup);
      if (!settings)
        return { state: 'invalid_setup', message: 'Paste the setup code copied from Streak Studio.' };
      await chrome.storage.local.set({ [CONFIG_KEY]: settings });
      await chrome.storage.session.remove(TOKEN_KEY);
      await status({ state: 'connecting', message: 'Connecting to Streak Studio…' });
      return sync(true);
    })().then(sendResponse);
    return true;
  }
  if (message?.type === 'matiks-bridge-disconnect') {
    (async () => {
      const settings = await config();
      if (settings)
        try {
          await request(settings, '/api/matiks/bridge/extension', { method: 'DELETE' });
        } catch {}
      const saved = (await chrome.storage.session.get(TAB_KEY))[TAB_KEY];
      if (saved) {
        try {
          const tab = await chrome.tabs.get(saved);
          if (!tab.active) await chrome.tabs.remove(tab.id);
        } catch {}
      }
      await chrome.storage.local.remove([CONFIG_KEY, STATUS_KEY]);
      await chrome.storage.session.remove([TOKEN_KEY, TAB_KEY]);
      return { state: 'not_paired' };
    })().then(sendResponse);
    return true;
  }
  if (
    message?.type === 'matiks-bridge-token-changed' &&
    sender.url &&
    /^https:\/\/(www\.)?matiks\.com\//.test(sender.url)
  ) {
    (async () => {
      const settings = await config();
      if (settings) {
        try {
          await sendToken(settings, message);
        } catch {}
      }
    })().then(sendResponse);
    return true;
  }
});
