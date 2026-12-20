import React, { useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  BellRing,
  Check,
  Info,
  Loader2,
  Play,
  Rocket,
  Sparkles,
  Users,
} from 'lucide-react';
import { formatTime, reminderEnabled } from '../lib/streaks.js';

const TIMEZONES = [
  ['Asia/Kolkata', 'India (IST)'],
  ['UTC', 'UTC'],
  ['Europe/London', 'London'],
  ['America/New_York', 'New York'],
  ['Asia/Dubai', 'Dubai'],
];

export default function RemindersPage({
  state,
  update,
  pushStatus,
  pushBusy,
  onPush,
  onTest,
  notify,
  installPrompt,
  setInstallPrompt,
}) {
  const [time, setTime] = useState(state.settings.reminderTime);
  const [timezone, setTimezone] = useState(state.settings.timezone);
  const enabled = pushStatus === 'subscribed' && state.settings.reminderEnabled;
  return (
    <div className="reminders-layout">
      <section className="panel reminder-settings">
        <div className="card-heading">
          <div className="reminder-title">
            <div className="small-icon violet">
              <BellRing size={22} />
            </div>
            <div>
              <h3>Daily push reminders</h3>
              <p>A gentle nudge before your day ends.</p>
            </div>
          </div>
          <span className={`status-pill ${enabled ? 'status-done' : 'status-pending'}`}>
            <i />
            {enabled ? 'Enabled' : 'Off'}
          </span>
        </div>
        <div className="reminder-explainer">
          <Sparkles size={22} />
          <p>
            We’ll check Matiks at your chosen time and remind you only if a real account is still pending. We
            never send reminders based on invented data.
          </p>
        </div>
        <div className="form-row">
          <label>
            Reminder time
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label>
            Timezone
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {TIMEZONES.map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          className="primary-button save-reminder"
          onClick={() => {
            update((prev) => ({ ...prev, settings: { ...prev.settings, reminderTime: time, timezone } }));
            notify(`Reminder time saved: ${formatTime(time)} daily.`);
          }}
        >
          Save reminder settings <Check size={16} />
        </button>
        <div className="push-permission">
          <div>
            <strong>{enabled ? 'Notifications are enabled' : 'Enable browser notifications'}</strong>
            <p>
              {pushStatus === 'denied'
                ? 'Blocked in your browser. Change this site’s permission in browser settings.'
                : enabled
                  ? 'You can close this site. We’ll still send your daily reminder.'
                  : 'Allow notifications to receive reminders when the site is closed.'}
            </p>
          </div>
          <button
            className={enabled ? 'secondary-button' : 'primary-button'}
            disabled={pushBusy}
            onClick={() => onPush(!enabled)}
          >
            {pushBusy ? (
              <Loader2 size={16} className="spin" />
            ) : enabled ? (
              <Bell size={16} />
            ) : (
              <BellRing size={16} />
            )}{' '}
            {enabled ? 'Turn off' : 'Enable'}
          </button>
        </div>
        {enabled && (
          <button className="text-button test-notification" onClick={onTest}>
            <Play size={14} /> Send a test notification
          </button>
        )}
        <div className="info-banner">
          <Info size={18} />
          <p>
            Requires HTTPS, browser permission, and a running server. On iPhone, install to your Home Screen
            first. A shut-down PC cannot send reminders.
          </p>
        </div>
      </section>
      <aside className="reminder-side">
        <section className="panel account-reminders">
          <div className="card-heading">
            <h3>Who should we remind?</h3>
            <Users size={18} />
          </div>
          <p>Choose real Matiks accounts to include in daily reminders.</p>
          {state.accounts.length ? (
            state.accounts.map((a) => (
              <div className="account-reminder-row" key={a.id}>
                <Avatar name={a.name} color={a.color} size="small" />
                <strong>{a.name}</strong>
                <button
                  className={`toggle ${reminderEnabled(a, state.settings) ? 'toggle-on' : ''}`}
                  role="switch"
                  aria-checked={reminderEnabled(a, state.settings)}
                  aria-label={`Reminders for ${a.name}`}
                  onClick={() =>
                    update((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        accountReminders: {
                          ...prev.settings.accountReminders,
                          [a.handle.toLowerCase()]: !reminderEnabled(a, prev.settings),
                        },
                      },
                    }))
                  }
                >
                  <i />
                </button>
              </div>
            ))
          ) : (
            <p className="muted">Track a Matiks account to get started.</p>
          )}
        </section>
        <section className="panel install-card">
          <div className="small-icon orange">
            <Rocket size={22} />
          </div>
          <h3>Make it feel like an app.</h3>
          <p>Install Streak Studio for a faster start and a little more momentum.</p>
          <button
            className="secondary-button"
            onClick={async () => {
              if (installPrompt) {
                await installPrompt.prompt();
                setInstallPrompt(null);
              } else notify('Use your browser menu → Install app or Add to Home Screen.');
            }}
          >
            {installPrompt ? 'Install Streak Studio' : 'How to install'} <ArrowUpRight size={16} />
          </button>
        </section>
      </aside>
    </div>
  );
}
