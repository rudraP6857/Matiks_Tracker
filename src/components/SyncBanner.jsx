import React from 'react';
import { ArrowRight, Link2, Wifi, WifiOff } from 'lucide-react';
import { sourceList } from '../lib/workspace.js';

export default function SyncBanner({ state, onTrack, onHelp, onBridge }) {
  const sources = sourceList(state);
  const status = state.sync?.status || 'unconfigured';
  const live = status === 'live';
  const auth = status === 'auth_required';
  const hasSource = sources.length > 0 || state.accounts.length > 0;
  const title = live
    ? 'Connected to Matiks'
    : auth && state.sync?.bridgePaired
      ? state.sync?.bridgeLastError === 'signed_out'
        ? 'Matiks sign-in is needed'
        : 'Waiting for browser bridge'
      : auth
        ? 'Matiks authorization is needed'
        : status === 'partial'
          ? 'Some accounts need attention'
          : status === 'error'
            ? 'Matiks is temporarily unavailable'
            : status === 'not_found'
              ? 'Matiks account not found'
              : hasSource || state.sync?.tokenConfigured
                ? 'Automatic sync is starting'
                : 'Live Matiks sync is not connected yet';
  const authText =
    state.sync?.bridgePaired && state.sync?.bridgeLastError === 'signed_out'
      ? 'Matiks signed out or its browser session expired. Open Matiks and sign in again; no token copying is needed.'
      : state.sync?.tokenExpired && state.sync?.bridgePaired
        ? 'The saved token expired. The browser bridge will renew it when Chrome/Edge is open and signed in to Matiks. If it stays here, open the extension and click Sync now.'
        : state.sync?.tokenExpired
          ? 'The configured Matiks access token has expired. Use the browser bridge to renew it automatically, or update MATIKS_ACCESS_TOKEN in .env and restart the app.'
          : state.sync?.accessTokenConfigured && ['unrecognized', 'other'].includes(state.sync?.tokenFormat)
            ? 'The configured value is not in the expected Matiks web token format. Check that it is the session value, not the whole storage object.'
            : state.sync?.accessTokenConfigured
              ? 'Matiks rejected the configured token. It may have expired or rotated. Update MATIKS_ACCESS_TOKEN in .env and restart the app.'
              : state.sync?.refreshConfigured
                ? 'Matiks could not renew access using the configured refresh credential. Update MATIKS_ACCESS_TOKEN in .env and restart the app.'
                : state.sync?.bridgePaired
                  ? 'The browser bridge is paired. Keep Chrome/Edge signed in to Matiks; the extension opens a temporary tab when needed.'
                  : 'No Matiks access token is configured. Set MATIKS_ACCESS_TOKEN in .env, then restart the app.';
  const text = live
    ? `Updates sync automatically every ${state.sync.intervalSeconds || 60} seconds. No manual completion updates.`
    : auth
      ? authText
      : status === 'error'
        ? 'The app will retry automatically. Cached real data, if any, is shown with its last sync time.'
        : status === 'not_found'
          ? 'Check the username. Only real Matiks accounts can be tracked.'
          : hasSource || state.sync?.tokenConfigured
            ? 'The server is checking Matiks. We’ll show only verified account data.'
            : 'Track a real Matiks username to start automatic updates. No sample accounts are added.';
  return (
    <div
      className={`sync-banner sync-banner-${live ? 'live' : auth || status === 'error' || status === 'not_found' ? 'warning' : 'idle'}`}
      role="status"
    >
      <div className="sync-banner-icon">
        {live ? <Wifi size={19} /> : auth || status === 'error' ? <WifiOff size={19} /> : <Link2 size={19} />}
      </div>
      <div>
        <strong>{title}</strong>
        <p>
          {text}
          {live && state.sync.lastSuccessAt
            ? ` Last synced ${new Date(state.sync.lastSuccessAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`
            : ''}
        </p>
      </div>
      <button
        className="text-button"
        onClick={
          auth ? onBridge : status === 'error' || status === 'not_found' ? onHelp : live ? onHelp : onTrack
        }
      >
        {auth
          ? 'Browser bridge'
          : status === 'error' || status === 'not_found'
            ? 'How to connect'
            : live
              ? 'Sync details'
              : 'Track account'}{' '}
        <ArrowRight size={15} />
      </button>
    </div>
  );
}
