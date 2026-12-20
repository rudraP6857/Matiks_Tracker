import React, { useEffect, useRef, useState } from 'react';
import { Check, Link2, Loader2, ShieldCheck } from 'lucide-react';
import { Modal } from './dashboard.jsx';

export default function BrowserBridgeModal({ workspaceId, onClose, notify }) {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  const [status, setStatus] = useState({ paired: false });
  const [setup, setSetup] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const codeRef = useRef(null);
  useEffect(() => {
    if (!local) return;
    let alive = true;
    const load = async () => {
      try {
        const response = await fetch('/api/matiks/bridge/status', {
          headers: { 'x-workspace-id': workspaceId },
        });
        const data = await response.json();
        if (alive && response.ok) setStatus(data);
      } catch {}
    };
    void load();
    const timer = setInterval(load, 10000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [local, workspaceId]);
  async function pair() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/matiks/bridge/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-workspace-id': workspaceId },
        body: '{}',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not create a pairing code.');
      setSetup(JSON.stringify(data.setup));
      setStatus({ paired: true });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/matiks/bridge/pair', {
        method: 'DELETE',
        headers: { 'x-workspace-id': workspaceId },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not disconnect.');
      setStatus({ paired: false });
      setSetup('');
      notify('Browser bridge disconnected.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(setup);
      notify('Setup code copied. Paste it into the browser extension.');
    } catch {
      codeRef.current?.select();
      notify('Select and copy the setup code below.', 'error');
    }
  }
  return (
    <Modal
      title="Browser bridge"
      subtitle="Renew access automatically without copying Matiks tokens."
      onClose={onClose}
    >
      <div className="help-content">
        <div className="info-banner">
          <ShieldCheck size={20} />
          <p>
            The bridge is optional. It reads only your own Matiks session and sends access tokens only to this
            local tracker. It never copies cookies or passwords.
          </p>
        </div>
        {!local ? (
          <p className="bridge-note">
            This setup is available only in the local Windows app. Open the downloaded app at{' '}
            <code>http://localhost:3000</code> (or the port shown by <code>start.bat</code>).
          </p>
        ) : (
          <>
            <div className="help-step">
              <span>1</span>
              <div>
                <strong>Generate a local setup code</strong>
                <p>
                  This is a private pairing code, not your Matiks token. Generate it once; you can regenerate
                  it if needed.
                </p>
                <button className="primary-button" onClick={pair} disabled={busy}>
                  {busy ? <Loader2 size={16} className="spin" /> : <Link2 size={16} />}{' '}
                  {status.paired ? 'Regenerate setup code' : 'Generate setup code'}
                </button>
              </div>
            </div>
            {setup && (
              <div className="bridge-code">
                <label htmlFor="bridge-setup">Private setup code</label>
                <textarea
                  id="bridge-setup"
                  ref={codeRef}
                  readOnly
                  value={setup}
                  onFocus={(event) => event.target.select()}
                />
                <button className="secondary-button" onClick={copy}>
                  Copy setup code
                </button>
              </div>
            )}
            <div className="help-step">
              <span>2</span>
              <div>
                <strong>Install the included Chrome/Edge extension</strong>
                <p>
                  Open <code>chrome://extensions</code> or <code>edge://extensions</code>, enable Developer
                  mode, click <strong>Load unpacked</strong>, and select the <code>browser-bridge</code>{' '}
                  folder inside this extracted ZIP.
                </p>
              </div>
            </div>
            <div className="help-step">
              <span>3</span>
              <div>
                <strong>Paste the setup code in the extension</strong>
                <p>
                  Click the extension icon, paste the code, and choose <strong>Connect</strong>. Keep
                  Chrome/Edge running and signed in to Matiks. You do not need to leave a Matiks tab open
                  yourself; the extension opens a temporary background tab only when renewal is needed and
                  closes it after success if it opened it.
                </p>
              </div>
            </div>
            <p className="bridge-note">
              The bridge cannot renew while your laptop or browser is off. Status:{' '}
              <strong>{status.paired ? 'Paired' : 'Not paired'}</strong>
              {status.lastSeenAt ? ` · Last seen ${new Date(status.lastSeenAt).toLocaleString('en-IN')}` : ''}
              {status.lastTokenAt
                ? ` · Last token ${new Date(status.lastTokenAt).toLocaleString('en-IN')}`
                : ''}
              {status.lastError === 'signed_out' ? ' · Open Matiks and sign in again.' : ''}
            </p>
            {status.paired && (
              <button className="text-button danger-text" onClick={disconnect} disabled={busy}>
                Disconnect browser bridge
              </button>
            )}
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="modal-actions">
        <button className="primary-button" onClick={onClose}>
          Done <Check size={16} />
        </button>
      </div>
    </Modal>
  );
}
