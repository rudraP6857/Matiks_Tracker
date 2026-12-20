import fs from 'node:fs/promises';
import { dataDir, dataFiles } from './paths.js';
import { jsonWriter, readJson } from './storage.js';
import {
  createMatiksClient,
  DEFAULT_MATIKS_API,
  DEFAULT_MATIKS_APP_VERSION,
  resolveMatiksCredentials,
} from './matiks.js';

export async function createMatiksAuth({ directory = dataDir, env = process.env } = {}) {
  await fs.mkdir(directory, { recursive: true });
  const files = dataFiles(directory);
  const saved = await readJson(files.auth, {});
  const savedAuth = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  const storedBridge = await readJson(files.bridge);
  let bridgeRecord =
    storedBridge && typeof storedBridge === 'object' && typeof storedBridge.keyHash === 'string'
      ? storedBridge
      : null;
  const writeAuth = jsonWriter(files.auth, { mode: 0o600 });
  const writeBridge = jsonWriter(files.bridge, { mode: 0o600 });
  const credentials = resolveMatiksCredentials({
    accessToken: env.MATIKS_ACCESS_TOKEN || '',
    refreshToken: env.MATIKS_REFRESH_TOKEN || '',
    saved: savedAuth,
  });
  async function persistAuth(tokens) {
    await writeAuth({
      ...tokens,
      sourceAccessTokenHash: credentials.sourceAccessTokenHash,
      sourceRefreshTokenHash: credentials.sourceRefreshTokenHash,
    });
  }
  const clientOptions = {
    endpoint: env.MATIKS_API_URL || DEFAULT_MATIKS_API,
    appVersion: env.MATIKS_APP_VERSION || DEFAULT_MATIKS_APP_VERSION,
    onRefresh: persistAuth,
  };
  const publicClient = createMatiksClient({
    endpoint: clientOptions.endpoint,
    accessToken: '',
    refreshToken: '',
  });
  const privateClient = createMatiksClient({
    ...clientOptions,
    accessToken: credentials.accessToken,
    refreshToken: credentials.refreshToken,
  });
  const status = privateClient.authStatus();
  console.log(
    `[matiks] Access token ${status.accessTokenConfigured ? 'configured' : 'not configured'}; refresh credential ${status.refreshConfigured ? 'configured' : 'not configured'}; browser bridge ${bridgeRecord?.keyHash ? 'paired' : 'not paired'}${status.accessTokenConfigured ? `; token format ${status.tokenFormat === 'matiks' ? 'Matiks web' : 'not recognized as Matiks web'}` : ''}${status.tokenExpired ? '; access token expired' : ''}.`,
  );

  function touchBridge() {
    if (!bridgeRecord) return;
    const previous = bridgeRecord.lastSeenAt ? new Date(bridgeRecord.lastSeenAt).getTime() : 0;
    bridgeRecord.lastSeenAt = new Date().toISOString();
    if (Date.now() - previous >= 5 * 60 * 1000) void writeBridge(bridgeRecord).catch(() => {});
  }
  async function setBridge(record) {
    bridgeRecord = record;
    await writeBridge(record);
  }
  async function updateBridge(patch) {
    if (!bridgeRecord) return;
    bridgeRecord = { ...bridgeRecord, ...patch };
    await writeBridge(bridgeRecord);
  }

  return {
    privateClient,
    publicClient,
    get bridgeRecord() {
      return bridgeRecord;
    },
    touchBridge,
    setBridge,
    updateBridge,
  };
}
