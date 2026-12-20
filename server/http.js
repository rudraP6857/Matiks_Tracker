export function workspaceId(req) {
  const id = req.header('x-workspace-id');
  return typeof id === 'string' && /^[a-zA-Z0-9-]{8,80}$/.test(id) ? id : null;
}
export function requireWorkspace(req, res, next) {
  req.workspaceId = workspaceId(req);
  if (!req.workspaceId) return res.status(400).json({ error: 'A valid workspace ID is required.' });
  next();
}
export function responseState(state, store) {
  return { state, storage: store.database() };
}
