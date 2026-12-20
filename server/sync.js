import { emptyWorkspace, todayKey } from '../src/lib/streaks.js';
import {
  configuredHandles,
  normalizeHandle,
  normalizeMatiksAccount,
  recentMonths,
  syncIntervalSeconds,
} from './matiks.js';
import { publicBridgeStatus } from './bridge.js';
import { sanitizeState } from './workspace.js';

export function createSyncService({ store, auth, env = process.env, processStartedAt = Date.now() }) {
  const syncPromises = new Map();
  function configFor(id) {
    const owner = env.MATIKS_WORKSPACE_ID?.trim();
    const allowed = !owner || owner === id;
    return {
      allowed,
      id,
      sources: allowed ? configuredHandles(env) : [],
      client: allowed ? auth.privateClient : auth.publicClient,
    };
  }
  function effectiveSources(state, config) {
    return [...new Set([...config.sources, ...state.sources])];
  }
  function syncMetadata(state, config) {
    const bridge = publicBridgeStatus(config.allowed ? auth.bridgeRecord : null, config.id);
    return {
      ...state.sync,
      configuredSources: config.sources,
      ...config.client.authStatus(),
      bridgePaired: bridge.paired,
      bridgeLastSeenAt: bridge.lastSeenAt,
      bridgeLastTokenAt: bridge.lastTokenAt,
      bridgeLastError: bridge.lastError,
      intervalSeconds: syncIntervalSeconds(env),
    };
  }
  async function stateFor(id) {
    const workspace = await store.get(id);
    const state = sanitizeState(workspace?.state, env);
    const config = configFor(id);
    state.sync = syncMetadata(state, config);
    if (
      !effectiveSources(state, config).length &&
      !config.client.hasToken() &&
      !state.sync.bridgePaired &&
      state.sync.status !== 'unconfigured'
    )
      state.sync = syncMetadata(emptyWorkspace(), config);
    return { workspace, state, config };
  }
  async function saveState(id, state) {
    await store.update(id, { state: { ...state, updatedAt: new Date().toISOString() } });
  }
  function syncDue(state, config) {
    if (!effectiveSources(state, config).length && !config.client.hasToken()) return false;
    if (!state.sync.lastAttemptAt) return true;
    if (config.client.hasToken() && new Date(state.sync.lastAttemptAt).getTime() < processStartedAt)
      return true;
    const interval =
      state.sync.status === 'auth_required' && !config.client.hasToken()
        ? Math.max(syncIntervalSeconds(env), 300)
        : syncIntervalSeconds(env);
    return Date.now() - new Date(state.sync.lastAttemptAt).getTime() >= interval * 1000;
  }
  async function syncWorkspace(id) {
    if (syncPromises.has(id)) return syncPromises.get(id);
    const promise = (async () => {
      const { state, config } = await stateFor(id);
      const sources = effectiveSources(state, config);
      if (!sources.length && !config.client.hasToken()) return state;
      const start = new Date().toISOString();
      const timezone = state.settings.timezone;
      const previous = new Map((state.accounts || []).map((a) => [a.handle.toLowerCase(), a]));
      const errors = {};
      const accounts = [];
      let own = null;
      let ownError = null;
      if (config.client.hasToken()) {
        try {
          own = await config.client.currentUser(timezone);
        } catch (error) {
          ownError = error;
        }
      }
      const handles = sources.length ? sources : own?.username ? [normalizeHandle(own.username)] : [];
      for (const handle of handles) {
        try {
          const isOwn = own && normalizeHandle(own.username).toLowerCase() === handle.toLowerCase();
          const profile = isOwn ? own : await config.client.userByHandle(handle, timezone);
          if (!profile) {
            errors[handle] = { code: 'not_found', message: 'Matiks could not find that account.' };
            continue;
          }
          let status = null;
          let history = null;
          if (isOwn && config.client.hasToken()) {
            const [statusResult, historyResult] = await Promise.allSettled([
              config.client.status(timezone),
              config.client.history(recentMonths(todayKey(timezone), 4), timezone),
            ]);
            if (statusResult.status === 'fulfilled') status = statusResult.value;
            if (historyResult.status === 'fulfilled') history = historyResult.value;
          }
          const account = normalizeMatiksAccount(profile, {
            today: todayKey(timezone),
            timezone,
            status,
            history,
            previous: previous.get(handle.toLowerCase()),
            now: new Date().toISOString(),
          });
          if (!account) {
            errors[handle] = { code: 'invalid_response', message: 'Matiks did not return a usable account.' };
            continue;
          }
          accounts.push(account);
        } catch (error) {
          errors[handle] = {
            code: error.code || 'upstream',
            message: error.message || 'Matiks is temporarily unavailable.',
          };
        }
      }
      if (!handles.length && ownError)
        errors._connection = {
          code: ownError.code || 'upstream',
          message: ownError.message || 'Matiks is temporarily unavailable.',
        };
      for (const [handle, account] of previous)
        if (
          !accounts.some((a) => a.handle.toLowerCase() === handle) &&
          (sources.some((s) => s.toLowerCase() === handle) ||
            (!sources.length && own?.username?.toLowerCase() === handle))
        )
          accounts.push({
            ...account,
            syncError:
              Object.entries(errors).find(([key]) => key.toLowerCase() === handle)?.[1]?.message ||
              'Matiks could not refresh this account.',
          });
      const codes = Object.values(errors).map((e) => e.code);
      const status = accounts.some((a) => !a.syncError)
        ? codes.length
          ? 'partial'
          : 'live'
        : codes.includes('auth_required')
          ? 'auth_required'
          : codes.includes('not_found')
            ? 'not_found'
            : codes.length
              ? 'error'
              : 'unconfigured';
      const message =
        status === 'live'
          ? 'Live data is synced automatically from Matiks.'
          : status === 'partial'
            ? 'Some Matiks accounts could not be refreshed. We will retry automatically.'
            : Object.values(errors)[0]?.message || 'No Matiks account is connected yet.';
      state.accounts = accounts;
      state.sync = {
        ...syncMetadata(state, config),
        status,
        lastAttemptAt: start,
        lastSuccessAt: accounts.some((a) => !a.syncError)
          ? new Date().toISOString()
          : state.sync.lastSuccessAt,
        message,
        errors,
      };
      await saveState(id, state);
      return state;
    })();
    syncPromises.set(id, promise);
    try {
      return await promise;
    } finally {
      syncPromises.delete(id);
    }
  }
  async function checkSync() {
    try {
      for (const workspace of await store.all()) {
        const { state, config } = await stateFor(workspace.workspaceId);
        if (syncDue(state, config)) void syncWorkspace(workspace.workspaceId).catch(() => {});
      }
    } catch (error) {
      console.warn('[matiks sync]', error.message);
    }
  }
  return { configFor, effectiveSources, stateFor, saveState, syncDue, syncWorkspace, checkSync };
}
