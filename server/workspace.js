import { emptyWorkspace } from '../src/lib/streaks.js';
import { normalizeHandle, syncIntervalSeconds } from './matiks.js';

export function sanitizeSettings(value = {}) {
  const defaults = emptyWorkspace().settings;
  const settings = { ...defaults };
  if (typeof value.reminderEnabled === 'boolean') settings.reminderEnabled = value.reminderEnabled;
  if (typeof value.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(value.reminderTime)) {
    const [h, m] = value.reminderTime.split(':').map(Number);
    if (h < 24 && m < 60) settings.reminderTime = value.reminderTime;
  }
  if (typeof value.timezone === 'string') {
    try {
      new Intl.DateTimeFormat('en', { timeZone: value.timezone });
      settings.timezone = value.timezone;
    } catch {}
  }
  if (value.theme === 'light' || value.theme === 'dark') settings.theme = value.theme;
  if (value.accountReminders && typeof value.accountReminders === 'object')
    settings.accountReminders = Object.fromEntries(
      Object.entries(value.accountReminders)
        .filter(([key, enabled]) => normalizeHandle(key) && typeof enabled === 'boolean')
        .slice(0, 100)
        .map(([key, enabled]) => [normalizeHandle(key).toLowerCase(), enabled]),
    );
  return settings;
}
export function sanitizeState(value, env = process.env) {
  const base = emptyWorkspace();
  if (!value || typeof value !== 'object') return base;
  base.settings = sanitizeSettings(value.settings);
  if (value.version !== 2) return base;
  base.updatedAt = typeof value.updatedAt === 'string' ? value.updatedAt : null;
  base.sources = [
    ...new Set((Array.isArray(value.sources) ? value.sources : []).map(normalizeHandle).filter(Boolean)),
  ].slice(0, 20);
  base.accounts = (Array.isArray(value.accounts) ? value.accounts : [])
    .filter((a) => a?.source === 'matiks' && normalizeHandle(a.handle))
    .map((a) => ({
      ...a,
      history: Array.isArray(a.history)
        ? [...new Set(a.history.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort()
        : [],
    }));
  if (value.sync && typeof value.sync === 'object')
    base.sync = {
      ...base.sync,
      ...value.sync,
      configuredSources: [],
      tokenConfigured: false,
      accessTokenConfigured: false,
      refreshConfigured: false,
      tokenFormat: 'missing',
      tokenExpired: false,
      tokenExpiresAt: null,
      bridgePaired: false,
      bridgeLastSeenAt: null,
      bridgeLastTokenAt: null,
      bridgeLastError: null,
      intervalSeconds: syncIntervalSeconds(env),
    };
  return base;
}
