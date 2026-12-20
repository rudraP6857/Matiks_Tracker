import React from 'react';
import { Link2, X } from 'lucide-react';

export default function SourceCard({ handle, error, bridge, managed, onRemove }) {
  const title =
    error?.code === 'auth_required'
      ? 'Authorization required'
      : error?.code === 'not_found'
        ? 'Account not found'
        : error
          ? 'Matiks unavailable'
          : 'Waiting for Matiks';
  return (
    <article className="account-card source-card">
      <div className="account-top">
        <div className="avatar avatar-violet">
          <Link2 size={20} />
        </div>
        <div className="account-identity">
          <h3>@{handle}</h3>
          <span>{managed ? 'Server-configured account' : 'Configured Matiks username'}</span>
        </div>
        <span className="status-pill status-pending">
          <i />
          {error ? 'Unverified' : 'Syncing'}
        </span>
      </div>
      <div className="source-card-message">
        <strong>{title}</strong>
        <p>
          {error?.code === 'auth_required'
            ? bridge?.bridgePaired
              ? bridge?.bridgeLastError === 'signed_out'
                ? 'Open Matiks and sign in again; no token copying is needed.'
                : 'Waiting for the browser bridge to renew access. Keep Chrome/Edge open and signed in to Matiks.'
              : error.message || 'An authorized Matiks connection is needed. No completion data is shown.'
            : error?.message || 'The server will fetch real account data automatically.'}
        </p>
      </div>
      {!managed && (
        <button className="text-button danger-text" onClick={() => onRemove(handle)}>
          Stop tracking <X size={13} />
        </button>
      )}
    </article>
  );
}
