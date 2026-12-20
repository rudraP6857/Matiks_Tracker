import React, { useEffect, useRef } from 'react';
import {
  Flame,
  Check,
  Trophy,
  ArrowRight,
  X,
  Sparkles,
  Bell,
  ChevronRight,
  ExternalLink,
  Link2,
} from 'lucide-react';
import {
  completionStatus,
  dateLabel,
  formatTime,
  getStreak,
  isDone,
  longestStreak,
  nextMilestone,
  shiftDate,
  weekDays,
  completionCount,
} from '../lib/streaks.js';

export function Brand({ small = false }) {
  return (
    <div className={`brand ${small ? 'brand-small' : ''}`}>
      <div className="brand-mark">
        <Flame size={25} strokeWidth={2.4} />
      </div>
      <div>
        <span className="brand-name">
          matiks<span>.</span>
        </span>
        <span className="brand-caption">STREAK STUDIO</span>
      </div>
    </div>
  );
}
export function Avatar({ name = 'M', color = 'violet', size = 'normal' }) {
  const initials = String(name || 'M')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  return (
    <div className={`avatar avatar-${color} avatar-${size}`} aria-hidden="true">
      <span>{initials}</span>
      <i />
    </div>
  );
}
export function FlameArt() {
  return (
    <svg className="flame-art" viewBox="0 0 320 230" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="flameOuter" x1="145" y1="35" x2="190" y2="207" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFDB8A" />
          <stop offset=".48" stopColor="#FF9C52" />
          <stop offset="1" stopColor="#FF674B" />
        </linearGradient>
        <linearGradient id="flameInner" x1="160" y1="100" x2="170" y2="198" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFF4BD" />
          <stop offset="1" stopColor="#FFD06B" />
        </linearGradient>
        <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#BBA0FF" stopOpacity=".8" />
          <stop offset="1" stopColor="#7044D7" stopOpacity=".3" />
        </linearGradient>
        <filter id="flameShadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#2D126B" floodOpacity=".35" />
        </filter>
      </defs>
      <circle cx="169" cy="119" r="94" stroke="#D2BBFF" strokeOpacity=".16" />
      <circle cx="169" cy="119" r="73" stroke="#D2BBFF" strokeOpacity=".12" strokeDasharray="3 7" />
      <ellipse cx="170" cy="204" rx="64" ry="10" fill="#35177C" fillOpacity=".4" />
      <g filter="url(#flameShadow)" transform="translate(30 0) scale(.8)">
        <path
          d="M178 25c10 61-43 71-43 111 0 17 8 30 20 38-6-29 20-41 24-62 27 22 52 49 52 82 0 44-32 72-72 72-43 0-73-29-73-72 0-66 68-91 92-169Z"
          fill="url(#flameOuter)"
          transform="translate(9 -7)"
        />
        <path
          d="M163 139c-17 17-28 29-28 45 0 20 13 34 31 34s31-13 31-31c0-20-20-29-34-48Z"
          fill="url(#flameInner)"
          transform="translate(9 -7)"
        />
      </g>
      <g transform="translate(33 45) rotate(-15)">
        <rect width="42" height="42" rx="12" fill="url(#tile)" stroke="#D8C7FF" strokeOpacity=".35" />
        <path d="M13 21h16M21 13v16" stroke="#F1E8FF" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g transform="translate(249 131) rotate(14)">
        <rect width="43" height="43" rx="12" fill="url(#tile)" stroke="#D8C7FF" strokeOpacity=".35" />
        <path d="m14 14 15 15m0-15L14 29" stroke="#F1E8FF" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g transform="translate(245 35) rotate(12)">
        <rect width="33" height="33" rx="10" fill="url(#tile)" stroke="#D8C7FF" strokeOpacity=".3" />
        <path d="M9 16.5h15" stroke="#F1E8FF" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="16.5" cy="9" r="1.7" fill="#F1E8FF" />
        <circle cx="16.5" cy="24" r="1.7" fill="#F1E8FF" />
      </g>
      <path d="m74 146 3 8 8 3-8 3-3 8-3-8-8-3 8-3 3-8Z" fill="#F9D68D" />
      <path d="m227 93 2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Z" fill="#D9C6FF" />
      <circle cx="102" cy="106" r="3" fill="#D9C6FF" />
      <circle cx="278" cy="102" r="2.5" fill="#FFCF8B" />
      <circle cx="54" cy="111" r="2" fill="#D9C6FF" />
    </svg>
  );
}
export function Modal({ title, subtitle, children, onClose, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const handle = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const focusable = ref.current.querySelectorAll('button, input, select, textarea, a[href]');
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handle);
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => ref.current?.querySelector('input, button')?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', handle);
      document.body.style.overflow = '';
      clearTimeout(timer);
      previous?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section
        className={`modal ${wide ? 'modal-wide' : ''}`}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function AccountCard({ account, today, onRemove }) {
  const status = completionStatus(account, today);
  const done = status === 'done';
  const streak = getStreak(account, today);
  const days = weekDays(today);
  const best = longestStreak(account);
  return (
    <article className={`account-card ${done ? 'account-done' : ''}`}>
      <div className="account-top">
        <Avatar name={account.name} color={account.color} />
        <div className="account-identity">
          <h3>{account.name}</h3>
          <span>@{account.handle}</span>
        </div>
        <span className={`status-pill ${done ? 'status-done' : 'status-pending'}`}>
          <i />
          {done ? 'Done' : status === 'pending' ? 'Pending' : 'Unknown'}
        </span>
        {onRemove && (
          <button
            className="icon-button account-menu"
            onClick={() => onRemove(account.handle)}
            aria-label={`Stop tracking ${account.name}`}
            title="Stop tracking"
          >
            <X size={16} />
          </button>
        )}
      </div>
      <div className="streak-row">
        <div className="streak-value">
          <Flame size={25} className="flame-icon" fill="currentColor" />
          <strong>{streak ?? '—'}</strong>
          <span>day streak</span>
        </div>
        <span className="best-streak">
          <Trophy size={13} /> Best: {best ?? '—'}
        </span>
      </div>
      <div className="account-week">
        {days.map((day, i) => {
          const state = isDone(account, day);
          return (
            <div
              key={day}
              className={`week-day ${state === true ? 'day-done' : ''} ${i === 6 ? 'day-today' : ''}`}
              title={`${dateLabel(day, { month: 'short', day: 'numeric' })}: ${state === true ? 'Completed' : state === false ? 'Not completed' : 'Unknown'}`}
            >
              <span>{dateLabel(day, { weekday: 'narrow' })}</span>
              <i>{state === true ? <Check size={12} strokeWidth={3} /> : i === 6 ? <span /> : <b />}</i>
            </div>
          );
        })}
      </div>
      <a
        className={`account-action ${done ? 'action-done' : ''}`}
        href={`https://matiks.com/profile/${encodeURIComponent(account.handle)}`}
        target="_blank"
        rel="noreferrer"
      >
        <Link2 size={15} />
        <span>{account.syncError ? 'Cached Matiks data' : 'Synced from Matiks'}</span>
        <ExternalLink size={14} />
      </a>
    </article>
  );
}

export function WeeklyChart({ accounts, today, range = 7 }) {
  const days = weekDays(today, range);
  const max = Math.max(1, accounts.length);
  const total = days.reduce((sum, d) => sum + completionCount(accounts, d), 0);
  return (
    <>
      <div className="chart-summary">
        <strong>{accounts.length ? total : '—'}</strong>
        <span>
          known completions <span className="muted">/ last {range} days</span>
        </span>
      </div>
      <div className="chart">
        <div className="chart-y">
          <span>{accounts.length ? max : '—'}</span>
          <span>{accounts.length ? Math.round(max / 2) : ''}</span>
          <span>0</span>
        </div>
        <div className="chart-plot">
          <div className="chart-grid">
            <i />
            <i />
            <i />
          </div>
          <div className="chart-bars">
            {days.map((day, i) => {
              const value = completionCount(accounts, day);
              return (
                <div
                  className={`chart-column ${i === days.length - 1 ? 'chart-current' : ''}`}
                  key={day}
                  title={`${dateLabel(day, { month: 'short', day: 'numeric' })}: ${value} known completion${value === 1 ? '' : 's'}`}
                >
                  <div className="bar-track">
                    <div
                      className="bar"
                      style={{ height: `${(value / max) * 100}%`, minHeight: value ? 3 : 0 }}
                    >
                      <span>{value}</span>
                    </div>
                  </div>
                  <span className="chart-label">
                    {range === 7 || i % 2 === 0 || i === range - 1
                      ? dateLabel(day, { weekday: 'narrow' })
                      : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="chart-legend">
        <span>
          <i />
          Verified Matiks activity
        </span>
        <span>
          Today <i className="legend-today" />
        </span>
      </div>
    </>
  );
}

export function MilestoneCard({ accounts, today, onLeaderboard }) {
  const best = [...accounts]
    .filter((a) => typeof getStreak(a, today) === 'number')
    .sort((a, b) => getStreak(b, today) - getStreak(a, today))[0];
  if (!best) return null;
  const streak = getStreak(best, today);
  const target = nextMilestone(streak);
  return (
    <div className="milestone-card">
      <div className="milestone-icon">
        <Trophy size={20} />
      </div>
      <div className="milestone-content">
        <div className="milestone-top">
          <strong>{target ? `Next up: ${target} days` : '700-day goal reached!'}</strong>
          <span>{target ? `${target - streak} to go` : 'Incredible consistency'}</span>
        </div>
        <p>{best.name} is getting closer to a new milestone.</p>
        <div className="progress-track">
          <i style={{ width: `${target ? Math.min(100, (streak / target) * 100) : 100}%` }} />
        </div>
      </div>
      <button className="icon-button" onClick={onLeaderboard} aria-label="View leaderboard">
        <ChevronRight size={19} />
      </button>
    </div>
  );
}
export function ReminderCard({ settings, onOpen }) {
  return (
    <div className="reminder-card">
      <div className="reminder-card-top">
        <div className="reminder-icon">
          <Bell size={20} />
          <i />
        </div>
        <span className="mini-label">A LITTLE NUDGE</span>
      </div>
      <h3>Never miss a day.</h3>
      <p>We’ll remind you before your streak slips away.</p>
      <button onClick={onOpen}>
        <span>
          {settings.reminderEnabled ? `${formatTime(settings.reminderTime)} daily` : 'Set up reminders'}
        </span>
        <ArrowRight size={16} />
      </button>
    </div>
  );
}
export function EmptyState({
  title = 'No accounts connected',
  text = 'Track a real Matiks username to start automatic updates.',
  onAdd,
}) {
  return (
    <div className="empty-state">
      <div>
        <Sparkles size={30} />
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
      {onAdd && (
        <button className="primary-button" onClick={onAdd}>
          Track account <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
}
