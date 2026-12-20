import React, { useState } from 'react';
import { Calendar, Calculator, Check, Flame, Info, Sparkles } from 'lucide-react';
import { QUICK_GOALS, dateLabel, daysBetween, getStreak, shiftDate } from '../lib/streaks.js';

export default function CalculatorPage({ today, accounts }) {
  const [mode, setMode] = useState('date');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [target, setTarget] = useState(50);
  const [selected, setSelected] = useState('');
  const account = accounts.find((a) => a.id === selected) || accounts[0];
  const current = account ? getStreak(account, today) : null;
  const days = mode === 'date' ? daysBetween(start, end) : current;
  const targetDays = Math.max(1, Number(target) || 1);
  const remaining = days === null ? null : Math.max(0, targetDays - days);
  const targetDate =
    days === null || (remaining === 0 && mode === 'current')
      ? null
      : mode === 'date'
        ? shiftDate(start, targetDays - 1)
        : shiftDate(today, remaining);
  const percentage = days === null ? 0 : Math.min(100, Math.round((days / targetDays) * 100));
  return (
    <div className="calculator-layout">
      <section className="panel calculator-form">
        <div className="card-heading">
          <h3>Streak calculator</h3>
          <div className="small-icon violet">
            <Calculator size={19} />
          </div>
        </div>
        <p className="panel-description">Count your days, set a goal, and find out when you’ll get there.</p>
        <div className="segmented-control">
          <button className={mode === 'date' ? 'active' : ''} onClick={() => setMode('date')}>
            Date range
          </button>
          <button className={mode === 'current' ? 'active' : ''} onClick={() => setMode('current')}>
            Current streak
          </button>
        </div>
        {mode === 'date' ? (
          <div className="form-row">
            <label>
              Start date
              <input
                type="date"
                value={start}
                max={end || today}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              End date
              <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
        ) : (
          <>
            <label>
              Choose a Matiks account
              <select value={account?.id || ''} onChange={(e) => setSelected(e.target.value)}>
                <option value="">
                  {accounts.length ? 'Choose an account' : 'No Matiks account connected'}
                </option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {getStreak(a, today) ?? '—'} days
                  </option>
                ))}
              </select>
            </label>
            <div className="info-banner">
              <Info size={18} />
              <p>Current streaks are read from Matiks. They cannot be edited manually.</p>
            </div>
          </>
        )}
        <label>
          Streak goal <span className="optional">days</span>
          <input
            type="number"
            min="1"
            max="3650"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </label>
        <div className="quick-presets">
          <span>Quick goals</span>
          {QUICK_GOALS.map((n) => (
            <button key={n} className={targetDays === n ? 'active' : ''} onClick={() => setTarget(n)}>
              {n}
            </button>
          ))}
        </div>
        <div className="info-banner">
          <Info size={18} />
          <p>We count both the start and end date. A streak is consecutive days with no missed puzzle.</p>
        </div>
      </section>
      <section className="calculator-result">
        <div className="result-kicker">
          <Sparkles size={15} /> YOUR NEXT CHAPTER
        </div>
        <div className="result-number">
          {days === null ? '—' : days}
          <span>days</span>
        </div>
        <h2>
          {days === null
            ? 'Choose a valid date range'
            : days === 0
              ? 'Every streak starts at day one.'
              : 'Look at you go!'}
        </h2>
        <p>
          {days === null
            ? 'Connect Matiks or choose dates to calculate a streak.'
            : remaining === 0
              ? 'You’ve reached this goal. Time to dream a little bigger.'
              : `Just ${remaining} more ${remaining === 1 ? 'day' : 'days'} to your ${targetDays}-day milestone.`}
        </p>
        <div className="result-progress">
          <div>
            <span>Progress to {targetDays} days</span>
            <strong>{days === null ? '—' : `${percentage}%`}</strong>
          </div>
          <div className="progress-track">
            <i style={{ width: `${percentage}%` }} />
          </div>
        </div>
        <div className="result-date">
          <Calendar size={20} />
          <div>
            <span>{remaining === 0 ? 'Milestone date' : 'You’ll reach your goal on'}</span>
            <strong>
              {targetDate
                ? dateLabel(targetDate, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
                : remaining === 0
                  ? 'Goal already reached'
                  : '—'}
            </strong>
          </div>
        </div>
        <div className="result-milestones">
          {QUICK_GOALS.map((n) => (
            <div key={n} className={days !== null && days >= n ? 'reached' : ''}>
              <div>{days !== null && days >= n ? <Check size={17} /> : <Flame size={17} />}</div>
              <span>{n} days</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
