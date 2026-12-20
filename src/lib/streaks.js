export const TIMEZONE = 'Asia/Kolkata';
export const QUICK_GOALS = [50, 100, 200, 365, 700];

export function todayKey(timezone = TIMEZONE, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function shiftDate(date, amount = 0) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + amount);
  return d.toISOString().slice(0, 10);
}

export function dateLabel(date, options = {}) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { timeZone: 'UTC', ...options });
}

export function completionStatus(account, today = todayKey()) {
  if (account?.source === 'matiks') {
    if (account.todayDate === today && ['done', 'pending', 'unknown'].includes(account.todayStatus))
      return account.todayStatus;
    if (account.lastPlayedDate === today) return 'done';
    if (
      account.lastPlayedDate &&
      account.lastPlayedDate < today &&
      account.syncedAt &&
      todayKey(account.timezone || TIMEZONE, new Date(account.syncedAt)) === today
    )
      return 'pending';
    if (Array.isArray(account.history) && account.history.includes(today)) return 'done';
    return 'unknown';
  }
  return (account?.history || []).includes(today) ? 'done' : 'pending';
}

export function isDone(account, today = todayKey()) {
  const status = completionStatus(account, today);
  return status === 'unknown' ? null : status === 'done';
}

export function getStreak(account, today = todayKey()) {
  if (account?.source === 'matiks') {
    if (typeof account.streak !== 'number' || !Number.isFinite(account.streak)) return null;
    if (account.lastPlayedDate && account.lastPlayedDate < shiftDate(today, -1)) return 0;
    return Math.max(0, Math.floor(account.streak));
  }
  const dates = new Set(account?.history || []);
  let cursor = dates.has(today) ? today : shiftDate(today, -1);
  let streak = 0;
  while (dates.has(cursor) && streak < 10000) {
    streak += 1;
    cursor = shiftDate(cursor, -1);
  }
  return streak;
}

export function daysBetween(start, end) {
  if (!start || !end) return null;
  const a = new Date(`${start}T00:00:00Z`).getTime();
  const b = new Date(`${end}T00:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 86400000) + 1;
}

export function nextMilestone(streak) {
  return QUICK_GOALS.find((n) => n > streak) || null;
}

export function longestStreak(account) {
  if (account?.source === 'matiks')
    return typeof account.best === 'number' && Number.isFinite(account.best)
      ? Math.max(0, Math.floor(account.best))
      : null;
  const dates = [...new Set(account?.history || [])].sort();
  let best = 0;
  let run = 0;
  let previous = null;
  for (const date of dates) {
    run = previous && shiftDate(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  return Math.max(best, account?.best || 0);
}

export function weekDays(today = todayKey(), length = 7) {
  return Array.from({ length }, (_, i) => shiftDate(today, i - length + 1));
}

export function completionCount(accounts, date) {
  return accounts.filter((a) => isDone(a, date) === true).length;
}

export function emptyWorkspace() {
  return {
    version: 2,
    updatedAt: null,
    accounts: [],
    sources: [],
    activity: [],
    settings: {
      reminderEnabled: false,
      reminderTime: '20:00',
      timezone: TIMEZONE,
      theme: 'dark',
      accountReminders: {},
    },
    sync: {
      status: 'unconfigured',
      lastAttemptAt: null,
      lastSuccessAt: null,
      message: '',
      errors: {},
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
      intervalSeconds: 60,
    },
  };
}

export function formatTime(time) {
  const [h, m] = (time || '20:00').split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

export function reminderEnabled(account, settings) {
  const key = account?.handle?.toLowerCase();
  return key && Object.prototype.hasOwnProperty.call(settings?.accountReminders || {}, key)
    ? settings.accountReminders[key] !== false
    : true;
}
