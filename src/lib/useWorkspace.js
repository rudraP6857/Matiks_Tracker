import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyWorkspace } from './streaks.js';

const KEY = 'matiks-streak-studio-v2';
const LEGACY_KEY = 'matiks-streak-studio-v1';
const ID_KEY = 'matiks-streak-workspace-id';

function getId() {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = crypto.randomUUID?.() || `workspace-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}
function readState() {
  const base = emptyWorkspace();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved?.version === 2 && Array.isArray(saved.accounts))
      return {
        ...base,
        ...saved,
        accounts: saved.accounts.filter((a) => a?.source === 'matiks'),
        sources: Array.isArray(saved.sources) ? saved.sources : [],
        settings: { ...base.settings, ...saved.settings },
        sync: { ...base.sync, ...saved.sync },
      };
    const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY));
    if (legacy?.settings)
      base.settings = {
        ...base.settings,
        reminderEnabled: Boolean(legacy.settings.reminderEnabled),
        reminderTime: /^\d{2}:\d{2}$/.test(legacy.settings.reminderTime || '')
          ? legacy.settings.reminderTime
          : base.settings.reminderTime,
        timezone: legacy.settings.timezone || base.settings.timezone,
      };
    localStorage.removeItem(LEGACY_KEY);
  } catch {}
  return base;
}

export function useWorkspace() {
  const [state, setState] = useState(readState);
  const [storage, setStorage] = useState('local');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const id = useRef(getId());
  const latest = useRef(state);
  const dirty = useRef(false);
  const initial = useRef(true);
  latest.current = state;

  const fetchState = useCallback(async () => {
    try {
      const response = await fetch('/api/state', { headers: { 'x-workspace-id': id.current } });
      if (!response.ok) throw new Error('Could not load workspace');
      const data = await response.json();
      setStorage(data.storage || 'local');
      if (data.state?.version === 2) {
        const local = latest.current;
        const newer =
          local.updatedAt &&
          data.state.updatedAt &&
          new Date(local.updatedAt) > new Date(data.state.updatedAt);
        if (newer && JSON.stringify(local.settings) !== JSON.stringify(data.state.settings))
          dirty.current = true;
        setState((current) => {
          const keepLocal =
            dirty.current ||
            (current.updatedAt &&
              data.state.updatedAt &&
              new Date(current.updatedAt) > new Date(data.state.updatedAt));
          return {
            ...data.state,
            updatedAt: keepLocal ? current.updatedAt : data.state.updatedAt,
            settings: keepLocal ? current.settings : data.state.settings,
            accounts: data.state.accounts || [],
            sources: data.state.sources || [],
            sync: data.state.sync || emptyWorkspace().sync,
          };
        });
      }
    } catch {
      setStorage('local');
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void fetchState();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void fetchState();
    }, 15000);
    const visible = () => {
      if (document.visibilityState === 'visible') void fetchState();
    };
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [fetchState]);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(state));
    if (!ready) return;
    if (initial.current) initial.current = false;
    if (!dirty.current) return;
    setSaving(true);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', 'x-workspace-id': id.current },
          body: JSON.stringify({ settings: latest.current.settings }),
        });
        if (!response.ok) throw new Error('Could not save settings');
        const data = await response.json();
        setStorage(data.storage || 'local');
        dirty.current = false;
      } catch {
        setStorage('local');
      } finally {
        setSaving(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [state, ready]);

  const update = useCallback((updater) => {
    dirty.current = true;
    setState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return { ...prev, settings: next.settings || prev.settings, updatedAt: new Date().toISOString() };
    });
  }, []);

  const addSource = useCallback(async (handle) => {
    const response = await fetch('/api/matiks/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-workspace-id': id.current },
      body: JSON.stringify({ handle }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not configure this Matiks account.');
    if (data.state) setState((current) => ({ ...data.state, settings: current.settings }));
    setStorage(data.storage || 'local');
    return data.state;
  }, []);
  const removeSource = useCallback(async (handle) => {
    const response = await fetch(`/api/matiks/accounts/${encodeURIComponent(handle)}`, {
      method: 'DELETE',
      headers: { 'x-workspace-id': id.current },
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Could not remove this Matiks account.');
    if (data.state) setState((current) => ({ ...data.state, settings: current.settings }));
    return data.state;
  }, []);

  return { state, update, storage, saving, workspaceId: id.current, addSource, removeSource };
}
