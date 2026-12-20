import React, { useState } from 'react';
import { Link2, Loader2, ShieldCheck } from 'lucide-react';
import { Modal } from './dashboard.jsx';

export default function AccountModal({ onClose, onSave }) {
  const [handle, setHandle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal
      title="Track a Matiks account"
      subtitle="Enter a real username. Matiks data will sync automatically."
      onClose={onClose}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError('');
          if (!handle.trim()) return;
          setBusy(true);
          try {
            await onSave(handle.trim().replace(/^@/, ''));
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Matiks username <span>*</span>
          <input
            required
            maxLength={50}
            placeholder="your_matiks_handle"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            autoComplete="off"
          />
          <small>Use the username from your Matiks profile. No password or login is needed here.</small>
        </label>
        <div className="info-banner">
          <ShieldCheck size={18} />
          <p>
            Only verified API data is displayed. If Matiks requires authorization, you’ll see a clear
            connection status instead of invented progress.
          </p>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <Link2 size={16} />}{' '}
            {busy ? 'Connecting…' : 'Track account'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
