import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const BRIDGE_KEY_BYTES = 32;
export const SAFE_BRIDGE_ERRORS = new Set([
  'signed_out',
  'network',
  'invalid_token',
  'tab_unavailable',
  'tracker_unreachable',
]);

export function isLoopbackHost(host) {
  if (typeof host !== 'string' || !/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i.test(host))
    return false;
  try {
    const url = new URL(`http://${host}`);
    return !url.username && !url.password && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

export function isExtensionOrigin(origin) {
  return typeof origin === 'string' && /^chrome-extension:\/\/[a-p]{32}$/.test(origin);
}

export function normalizePairingKey(value) {
  if (typeof value !== 'string') return '';
  const key = value.trim().replace(/^Bearer\s+/i, '');
  return /^[A-Za-z0-9_-]{43}$/.test(key) ? key : '';
}

export function pairingKeyHash(value) {
  const key = normalizePairingKey(value);
  return key ? createHash('sha256').update(key).digest('hex') : '';
}

export function matchesPairingKey(value, record) {
  const hash = pairingKeyHash(value);
  if (!hash || typeof record?.keyHash !== 'string' || !/^[a-f0-9]{64}$/.test(record.keyHash)) return false;
  return timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(record.keyHash, 'hex'));
}

export function newPairing(workspaceId) {
  const key = randomBytes(BRIDGE_KEY_BYTES).toString('base64url');
  return {
    key,
    record: {
      workspaceId,
      keyHash: pairingKeyHash(key),
      createdAt: new Date().toISOString(),
      lastSeenAt: null,
      lastTokenAt: null,
      lastError: null,
    },
  };
}

export function publicBridgeStatus(record, workspaceId) {
  const paired = Boolean(
    typeof record?.keyHash === 'string' &&
      /^[a-f0-9]{64}$/.test(record.keyHash) &&
      (!workspaceId || record.workspaceId === workspaceId),
  );
  return {
    paired,
    lastSeenAt: paired ? record.lastSeenAt || null : null,
    lastTokenAt: paired ? record.lastTokenAt || null : null,
    lastError: paired && SAFE_BRIDGE_ERRORS.has(record.lastError) ? record.lastError : null,
  };
}

export function safeBridgeError(value) {
  return SAFE_BRIDGE_ERRORS.has(value) ? value : null;
}
