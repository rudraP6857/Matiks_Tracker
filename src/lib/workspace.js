export function sourceList(state) {
  return [...new Set([...(state.sync?.configuredSources || []), ...(state.sources || [])])];
}
export function syncError(state, handle) {
  const key = Object.keys(state.sync?.errors || {}).find(
    (item) => item.toLowerCase() === handle.toLowerCase(),
  );
  return key ? state.sync.errors[key] : null;
}
export function syncLabel(sync) {
  if (sync?.status === 'live') return 'Live sync';
  if (sync?.status === 'partial') return 'Partial sync';
  if (sync?.status === 'syncing') return 'Syncing…';
  if (sync?.status === 'auth_required')
    return sync?.bridgePaired ? 'Browser bridge waiting' : 'Authorization needed';
  if (sync?.status === 'not_found') return 'Account not found';
  if (sync?.status === 'error') return 'Sync unavailable';
  return 'Not connected';
}
