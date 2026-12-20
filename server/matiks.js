import { createHash, randomUUID } from 'node:crypto';
import { todayKey } from '../src/lib/streaks.js';

export const DEFAULT_MATIKS_API = 'https://api.matiks.org/api';
export const DEFAULT_SYNC_SECONDS = 60;
export const DEFAULT_MATIKS_APP_VERSION = '1.59.7';

const USER_FIELDS = `
  _id name username profileImageUrl timezone
  userStreaks { currentStreak longestStreak currentStreakWShieldDays currentStreakStatus lastPlayedDate lastSevenDays }
`;
const CURRENT_USER_QUERY = `query GetCurrentUser { getCurrentUser { ${USER_FIELDS} } }`;
const USER_QUERY = `query GetUserByUsername($username: String) { getUserByUsername(username: $username) { userPublicDetails { ${USER_FIELDS} } } }`;
const STATUS_QUERY = `query CheckUserStreakStatus { checkUserStreakStatus { currentStreak currentStreakStatus lastPlayedDate lastSevenDays { date activity isShieldUsed isRestoreDay } runningWeek { weekStartDate daysInWeek { date hasActivity isShieldUsed isRestoreDay isToday } } } }`;
const HISTORY_QUERY = `query GetUserStreakHistoryByMonth($yearMonths: [String!]!) { getUserStreakHistoryByMonth(yearMonths: $yearMonths) { date isShieldUsed isRestoreDay } }`;
const REFRESH_QUERY = `mutation RefreshAccessTokenNative($refreshToken: String!) { refreshAccessTokenNative(refreshToken: $refreshToken) { accessToken refreshToken } }`;

export class MatiksApiError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'MatiksApiError';
    this.code = code;
    this.status = status;
  }
}

export function normalizeHandle(value) {
  if (typeof value !== 'string') return '';
  const handle = value.trim().replace(/^@/, '');
  return /^[a-zA-Z0-9_.-]{1,50}$/.test(handle) ? handle : '';
}

export function configuredHandles(env = process.env) {
  return [
    ...new Set(
      `${env.MATIKS_USERNAMES || ''},${env.MATIKS_USERNAME || ''}`
        .split(',')
        .map(normalizeHandle)
        .filter(Boolean),
    ),
  ];
}

export function syncIntervalSeconds(env = process.env) {
  const value = Number(env.MATIKS_SYNC_INTERVAL_SECONDS || DEFAULT_SYNC_SECONDS);
  return Number.isFinite(value) ? Math.max(15, Math.min(3600, Math.floor(value))) : DEFAULT_SYNC_SECONDS;
}

function validTimezone(value) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value || 'Asia/Kolkata' });
    return value || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}

function cleanAccessToken(value) {
  if (typeof value !== 'string') return '';
  let text = value.trim();
  if (text.startsWith('{') || text.startsWith('"')) {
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
}
function cleanRefreshToken(value) {
  return typeof value === 'string' ? value.trim() : '';
}
function fingerprint(value) {
  return value ? createHash('sha256').update(value).digest('hex') : '';
}

export function resolveMatiksCredentials({ accessToken = '', refreshToken = '', saved = {} } = {}) {
  const envAccess = cleanAccessToken(accessToken);
  const envRefresh = cleanRefreshToken(refreshToken);
  const sourceAccessTokenHash = fingerprint(envAccess);
  const sourceRefreshTokenHash = fingerprint(envRefresh);
  const sameAccessSource = Boolean(
    sourceAccessTokenHash && saved?.sourceAccessTokenHash === sourceAccessTokenHash,
  );
  const sameRefreshSource = Boolean(
    sourceRefreshTokenHash && saved?.sourceRefreshTokenHash === sourceRefreshTokenHash,
  );
  const noEnv = !envAccess && !envRefresh;
  const useSavedAccess = noEnv || sameAccessSource || (!envAccess && sameRefreshSource);
  const useSavedRefresh = noEnv || sameRefreshSource || (!envRefresh && sameAccessSource);
  const storedAccess = cleanAccessToken(saved?.accessToken);
  const storedRefresh = cleanRefreshToken(saved?.refreshToken);
  return {
    accessToken: useSavedAccess && storedAccess ? storedAccess : envAccess,
    refreshToken: useSavedRefresh && storedRefresh ? storedRefresh : envRefresh,
    sourceAccessTokenHash,
    sourceRefreshTokenHash,
  };
}

function jwtPart(value, index) {
  if (typeof value !== 'string') return null;
  try {
    const parts = value.split('.');
    if (parts.length !== 3) return null;
    return JSON.parse(Buffer.from(parts[index], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
function isNewAuthToken(value) {
  return jwtPart(value, 0)?.alg === 'RS256';
}
function tokenFormat(value) {
  if (!value) return 'missing';
  if (isNewAuthToken(value)) return 'matiks';
  return jwtPart(value, 0)?.alg ? 'other' : 'unrecognized';
}
export function isMatiksAccessToken(value) {
  return (
    typeof value === 'string' &&
    value.length <= 8192 &&
    isNewAuthToken(value) &&
    tokenExpiresAt(value) !== null
  );
}
export function tokenExpiresAt(value) {
  const expiry = jwtPart(value, 1)?.exp;
  return typeof expiry === 'number' && Number.isFinite(expiry) && expiry > 0 && expiry < 1e12
    ? expiry * 1000
    : null;
}
function expired(value, skew = 0) {
  const expiry = tokenExpiresAt(value);
  return expiry !== null && expiry <= Date.now() + skew;
}
function authorizationError(operationName, useToken) {
  if (operationName === 'RefreshAccessTokenNative')
    return new MatiksApiError(
      'auth_required',
      'Matiks rejected the refresh credential. Update MATIKS_ACCESS_TOKEN in .env and restart the app.',
      401,
    );
  if (useToken)
    return new MatiksApiError(
      'auth_required',
      'Matiks rejected the configured access token. It may have expired or rotated. Update MATIKS_ACCESS_TOKEN in .env and restart the app.',
      401,
    );
  return new MatiksApiError(
    'auth_required',
    'Matiks requires an access token. Configure MATIKS_ACCESS_TOKEN in .env and restart the app.',
    401,
  );
}

function dateKey(value, timezone = 'Asia/Kolkata') {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return Number.isFinite(Date.parse(`${text}T12:00:00Z`)) ? text : null;
  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? todayKey(validTimezone(timezone), new Date(timestamp)) : null;
}

function nonnegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

function priorDate(date, amount) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - amount);
  return value.toISOString().slice(0, 10);
}

export function normalizeMatiksAccount(
  profile,
  {
    today = todayKey(),
    timezone = 'Asia/Kolkata',
    status = null,
    history = null,
    previous = null,
    now = new Date().toISOString(),
  } = {},
) {
  if (!profile || typeof profile !== 'object') return null;
  const handle = normalizeHandle(profile.username);
  if (!handle) return null;
  const raw = profile.userStreaks && typeof profile.userStreaks === 'object' ? profile.userStreaks : {};
  const detail = status && typeof status === 'object' ? status : {};
  const accountTimezone = validTimezone(profile.timezone || timezone);
  const accountToday = todayKey(accountTimezone, new Date(now));
  const date = today || accountToday;
  const lastPlayed = dateKey(detail.lastPlayedDate || raw.lastPlayedDate, accountTimezone);
  const dates = new Set();
  const explicit = new Map();
  const add = (value, played) => {
    const key = dateKey(value, accountTimezone);
    if (!key || key > date) return;
    if (typeof played === 'boolean') explicit.set(key, played);
    if (played !== false) dates.add(key);
  };
  if (lastPlayed) add(lastPlayed, true);
  const weekly = Array.isArray(detail.lastSevenDays) ? detail.lastSevenDays : raw.lastSevenDays;
  if (Array.isArray(weekly)) {
    weekly.forEach((entry, index) => {
      if (typeof entry === 'boolean' && weekly.length === 7) add(priorDate(date, 6 - index), entry);
      else if (entry && typeof entry === 'object')
        add(
          entry.date,
          typeof entry.activity === 'boolean'
            ? entry.activity
            : typeof entry.hasActivity === 'boolean'
              ? entry.hasActivity
              : undefined,
        );
    });
  }
  if (Array.isArray(detail.runningWeek?.daysInWeek))
    detail.runningWeek.daysInWeek.forEach((entry) => {
      if (entry && typeof entry === 'object')
        add(entry.date, typeof entry.hasActivity === 'boolean' ? entry.hasActivity : undefined);
    });
  if (Array.isArray(history))
    history.forEach((entry) => {
      if (typeof entry === 'string') add(entry, true);
      else if (entry && typeof entry === 'object') add(entry.date, true);
    });
  const oldHistory =
    previous?.handle?.toLowerCase() === handle.toLowerCase() && Array.isArray(previous.history)
      ? previous.history
      : [];
  oldHistory.forEach((key) => {
    if (typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) && key <= date) dates.add(key);
  });
  for (const [key, played] of explicit) {
    if (played) dates.add(key);
    else if (key === date || key !== lastPlayed) dates.delete(key);
  }
  const explicitToday = explicit.get(date);
  const todayStatus =
    explicitToday === true
      ? 'done'
      : explicitToday === false
        ? 'pending'
        : lastPlayed === date
          ? 'done'
          : lastPlayed && lastPlayed < date
            ? 'pending'
            : dates.has(date)
              ? 'done'
              : 'unknown';
  const current = nonnegative(detail.currentStreak) ?? nonnegative(raw.currentStreak);
  const longest = nonnegative(raw.longestStreak);
  const id =
    typeof profile._id === 'string' && profile._id.trim()
      ? `matiks:${profile._id}`
      : `matiks:${handle.toLowerCase()}`;
  return {
    id,
    source: 'matiks',
    name: typeof profile.name === 'string' && profile.name.trim() ? profile.name.trim().slice(0, 80) : handle,
    handle,
    color: previous?.color || 'violet',
    avatar:
      typeof profile.profileImageUrl === 'string' && /^https:\/\//i.test(profile.profileImageUrl)
        ? profile.profileImageUrl
        : null,
    streak: current,
    best: longest,
    history: [...dates].sort(),
    todayStatus,
    todayDate: date,
    lastPlayedDate: lastPlayed,
    timezone: accountTimezone,
    syncedAt: now,
    historyAvailable: Array.isArray(history),
  };
}

export function createMatiksClient({
  endpoint = process.env.MATIKS_API_URL || DEFAULT_MATIKS_API,
  accessToken = process.env.MATIKS_ACCESS_TOKEN || '',
  refreshToken = process.env.MATIKS_REFRESH_TOKEN || '',
  appVersion = process.env.MATIKS_APP_VERSION || DEFAULT_MATIKS_APP_VERSION,
  fetchImpl = globalThis.fetch,
  onRefresh = null,
} = {}) {
  let token = cleanAccessToken(accessToken);
  let refresh = cleanRefreshToken(refreshToken);
  let refreshPromise = null;
  let requestNumber = 0;
  const sessionId = `web_${randomUUID()}`;
  async function request(
    query,
    variables = {},
    operationName = '',
    timezone = 'Asia/Kolkata',
    useToken = token,
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const headers = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: 'https://matiks.com',
        Referer: 'https://matiks.com/',
        'X-Timezone': validTimezone(timezone),
        'X-App-Version': appVersion,
        'X-Session-ID': sessionId,
        'X-Request-ID': `web_${Date.now()}_${++requestNumber}`,
        'x-matiks-nets-presets': '2',
      };
      if (useToken) headers.Authorization = `Bearer ${useToken}`;
      if (isNewAuthToken(useToken) || operationName === 'RefreshAccessTokenNative')
        headers['X-Is-New-Auth'] = 'true';
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ operationName, query, variables }),
        signal: controller.signal,
        redirect: 'error',
      });
      let payload;
      try {
        payload = await response.json();
      } catch {
        throw new MatiksApiError('invalid_response', 'Matiks returned an invalid API response.', 502);
      }
      const errors = Array.isArray(payload?.errors) ? payload.errors : [];
      if (errors.length) {
        const error = errors[0];
        const code = String(error?.extensions?.code || '').toUpperCase();
        if (
          ['UNAUTHORIZED', 'UNAUTHENTICATED', 'FORBIDDEN'].includes(code) ||
          [401, 403].includes(response.status)
        )
          throw authorizationError(operationName, useToken);
        if (code === 'NOT_FOUND')
          throw new MatiksApiError('not_found', 'Matiks could not find that account.', 404);
        if (code === 'GRAPHQL_VALIDATION_FAILED')
          throw new MatiksApiError(
            'api_changed',
            'Matiks did not accept the API request. The integration may need an update.',
            502,
          );
        throw new MatiksApiError(
          'upstream',
          'Matiks could not complete the request. We will retry automatically.',
          502,
        );
      }
      if (!response.ok) {
        if ([401, 403].includes(response.status)) throw authorizationError(operationName, useToken);
        throw new MatiksApiError(
          'upstream',
          'Matiks is temporarily unavailable. We will retry automatically.',
          response.status,
        );
      }
      if (!payload || typeof payload !== 'object' || !payload.data)
        throw new MatiksApiError('invalid_response', 'Matiks returned an invalid API response.', 502);
      return payload.data;
    } catch (error) {
      if (error instanceof MatiksApiError) throw error;
      throw new MatiksApiError(
        error.name === 'AbortError' ? 'timeout' : 'network',
        'Could not reach Matiks. We will retry automatically.',
        502,
      );
    } finally {
      clearTimeout(timer);
    }
  }
  async function refreshCredentials(timezone) {
    if (!refresh) throw authorizationError('', token);
    if (refreshPromise) return refreshPromise;
    refreshPromise = (async () => {
      const data = await request(
        REFRESH_QUERY,
        { refreshToken: refresh },
        'RefreshAccessTokenNative',
        timezone,
        '',
      );
      const result = data.refreshAccessTokenNative;
      if (!result?.accessToken) throw authorizationError('RefreshAccessTokenNative', '');
      token = cleanAccessToken(result.accessToken);
      if (result.refreshToken) refresh = cleanRefreshToken(result.refreshToken);
      if (onRefresh)
        try {
          await onRefresh({ accessToken: token, refreshToken: refresh });
        } catch {
          console.warn('[matiks] Refreshed credentials could not be saved locally.');
        }
      return token;
    })().finally(() => {
      refreshPromise = null;
    });
    return refreshPromise;
  }
  async function authenticated(query, variables, operationName, timezone) {
    if (!token && refresh) await refreshCredentials(timezone);
    if (token && expired(token, 20000) && refresh) {
      try {
        await refreshCredentials(timezone);
      } catch (error) {
        if (expired(token)) throw error;
      }
    }
    if (token && expired(token) && !refresh)
      throw new MatiksApiError(
        'auth_required',
        'The configured Matiks access token has expired. Update MATIKS_ACCESS_TOKEN in .env and restart the app.',
        401,
      );
    try {
      return await request(query, variables, operationName, timezone);
    } catch (error) {
      if (error.code !== 'auth_required' || !refresh) throw error;
      try {
        await refreshCredentials(timezone);
      } catch {
        throw error;
      }
      return request(query, variables, operationName, timezone);
    }
  }
  return {
    hasToken: () => Boolean(token || refresh),
    setAccessToken: async (value) => {
      const next = cleanAccessToken(value);
      if (!isMatiksAccessToken(next) || expired(next))
        throw new MatiksApiError(
          'invalid_token',
          'The browser bridge did not provide a valid, unexpired Matiks access token.',
          400,
        );
      const currentExpiry = tokenExpiresAt(token);
      const nextExpiry = tokenExpiresAt(next);
      if (token && currentExpiry && !expired(token) && nextExpiry < currentExpiry)
        return { accepted: false, reason: 'older_token' };
      if (next === token) return { accepted: true, changed: false };
      token = next;
      if (onRefresh) await onRefresh({ accessToken: token, refreshToken: refresh });
      return { accepted: true, changed: true };
    },
    authStatus: () => {
      const expiry = tokenExpiresAt(token);
      return {
        tokenConfigured: Boolean(token || refresh),
        accessTokenConfigured: Boolean(token),
        refreshConfigured: Boolean(refresh),
        tokenFormat: tokenFormat(token),
        tokenExpired: Boolean(token && expiry !== null && expiry <= Date.now()),
        tokenExpiresAt: expiry ? new Date(expiry).toISOString() : null,
      };
    },
    currentUser: async (timezone) =>
      (await authenticated(CURRENT_USER_QUERY, {}, 'GetCurrentUser', timezone)).getCurrentUser,
    userByHandle: async (handle, timezone) =>
      (await authenticated(USER_QUERY, { username: handle }, 'GetUserByUsername', timezone)).getUserByUsername
        ?.userPublicDetails || null,
    status: async (timezone) =>
      (await authenticated(STATUS_QUERY, {}, 'CheckUserStreakStatus', timezone)).checkUserStreakStatus,
    history: async (yearMonths, timezone) =>
      (await authenticated(HISTORY_QUERY, { yearMonths }, 'GetUserStreakHistoryByMonth', timezone))
        .getUserStreakHistoryByMonth,
  };
}

export function recentMonths(today = todayKey(), count = 3) {
  const result = [];
  const date = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  for (let i = 0; i < count; i += 1) {
    result.unshift(date.toISOString().slice(0, 7));
    date.setUTCMonth(date.getUTCMonth() - 1);
  }
  return result;
}
