(() => {
  if (window.top !== window) return;
  const API = 'https://api.matiks.org/api';
  const FALLBACK_API = 'https://api.matiks.com/api';
  const APP_VERSION = '1.59.7';
  const clean = (value) => {
    if (typeof value !== 'string') return '';
    let text = value.trim();
    if (text.startsWith('"') || text.startsWith('{')) {
      try {
        const parsed = JSON.parse(text);
        text = typeof parsed === 'string' ? parsed : parsed?.state?.session || parsed?.session || '';
      } catch {}
    }
    return typeof text === 'string'
      ? text
          .trim()
          .replace(/^Bearer\s+/i, '')
          .trim()
      : '';
  };
  const decode = (value) => {
    const text = value.replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(text.padEnd(Math.ceil(text.length / 4) * 4, '=')));
  };
  const parts = (token) => {
    try {
      const value = token.split('.');
      if (value.length !== 3) return null;
      return { header: decode(value[0]), payload: decode(value[1]) };
    } catch {
      return null;
    }
  };
  const valid = (token) => {
    const value = parts(token);
    return value?.header?.alg === 'RS256' &&
      typeof value?.payload?.exp === 'number' &&
      Number.isFinite(value.payload.exp) &&
      value.payload.exp > 0 &&
      value.payload.exp < 1e12
      ? value.payload.exp * 1000
      : null;
  };
  const read = () => {
    try {
      let token = clean(localStorage.getItem('session'));
      if (!token) token = clean(localStorage.getItem('auth-zustand-store'));
      return token && valid(token) ? { accessToken: token, expiresAt: valid(token) } : null;
    } catch {
      return null;
    }
  };
  const refreshAt = async (endpoint) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const headers = {
        'Content-Type': 'application/json',
        'X-Is-New-Auth': 'true',
        'X-App-Version': APP_VERSION,
      };
      try {
        const device = localStorage.getItem('web_device_id');
        if (device) headers['X-Device-ID'] = device;
      } catch {}
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          operationName: 'RefreshAccessToken',
          query: 'mutation RefreshAccessToken { refreshAccessToken { accessToken } }',
        }),
        signal: controller.signal,
      });
      let data;
      try {
        data = await response.json();
      } catch {
        return { error: 'network' };
      }
      const code = String(data?.errors?.[0]?.extensions?.code || '').toUpperCase();
      if (
        response.status === 401 ||
        response.status === 403 ||
        ['UNAUTHORIZED', 'UNAUTHENTICATED', 'FORBIDDEN'].includes(code)
      )
        return { error: 'signed_out' };
      if (
        response.status >= 400 ||
        response.ok === false ||
        (Array.isArray(data?.errors) && data.errors.length)
      )
        return { error: 'network' };
      const token = clean(data?.data?.refreshAccessToken?.accessToken);
      const expiry = valid(token);
      if (!token || !expiry || expiry <= Date.now()) return { error: 'invalid_token' };
      return { accessToken: token, expiresAt: expiry, refreshed: true };
    } catch {
      return { error: 'network' };
    } finally {
      clearTimeout(timer);
    }
  };
  const refresh = async () => {
    const primary = await refreshAt(API);
    if (primary.accessToken || !['signed_out', 'network'].includes(primary.error)) return primary;
    const alternate = await refreshAt(FALLBACK_API);
    if (alternate.accessToken) return alternate;
    if (primary.error === 'signed_out' && alternate.error === 'signed_out') return { error: 'signed_out' };
    return alternate.error === 'invalid_token' ? alternate : { error: 'network' };
  };
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== 'matiks-bridge-read') return;
    (async () => {
      const current = read();
      if (current && current.expiresAt > Date.now() + 60000 && !message.forceRefresh) return current;
      if (message.refresh !== true && message.forceRefresh !== true)
        return current || { error: 'signed_out' };
      const refreshed = await refresh();
      if (refreshed.accessToken) return refreshed;
      const latest = read();
      if (latest && latest.expiresAt > Date.now() + 60000) return latest;
      return refreshed;
    })()
      .then(sendResponse)
      .catch(() => sendResponse({ error: 'network' }));
    return true;
  });
  let lastSent = '';
  const publish = () => {
    const token = read();
    if (token && token.expiresAt > Date.now() + 60000 && token.accessToken !== lastSent) {
      lastSent = token.accessToken;
      chrome.runtime.sendMessage({ type: 'matiks-bridge-token-changed', ...token }).catch(() => {});
    }
  };
  window.addEventListener('storage', (event) => {
    if (['session', 'auth-zustand-store'].includes(event.key)) publish();
  });
  setTimeout(publish, 1000);
  setInterval(publish, 30000);
})();
