import React, { useState } from 'react';
import { Calendar, Check, CheckCheck, Trophy } from 'lucide-react';
import { Avatar, EmptyState } from '../components/dashboard.jsx';
import Metric from '../components/Metric.jsx';
import { completionCount, dateLabel, longestStreak, shiftDate } from '../lib/streaks.js';

export default function ActivityPage({ state, today }) {
  const [filter, setFilter] = useState('all');
  const mondayOffset = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const start = shiftDate(today, -mondayOffset - 77);
  const days = Array.from({ length: 84 }, (_, i) => shiftDate(start, i));
  const total = state.accounts.reduce(
    (sum, a) => sum + (a.history || []).filter((day) => day <= today).length,
    0,
  );
  const bestValues = state.accounts.map((a) => longestStreak(a)).filter((value) => typeof value === 'number');
  const best = bestValues.length ? Math.max(...bestValues) : null;
  const activity = state.accounts
    .flatMap((a) =>
      (a.history || [])
        .filter((day) => day <= today)
        .map((day) => ({ id: `${a.id}:${day}`, name: a.name, handle: a.handle, color: a.color, date: day })),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((item) => filter === 'all' || item.handle === filter);
  return (
    <>
      <div className="activity-stats">
        <Metric
          icon={CheckCheck}
          label="Known puzzles completed"
          value={state.accounts.length ? total : '—'}
          detail="Only dates returned by Matiks"
          color="violet"
        />
        <Metric
          icon={Trophy}
          label="All-time best streak"
          value={best === null ? '—' : best}
          suffix={best === null ? '' : 'days'}
          detail="From Matiks when available"
          color="orange"
        />
        <Metric
          icon={Calendar}
          label="Days you’ve shown up"
          value={state.accounts.length ? new Set(state.accounts.flatMap((a) => a.history || [])).size : '—'}
          detail="One day at a time"
          color="green"
        />
      </div>
      <section className="panel heatmap-panel">
        <div className="card-heading">
          <div>
            <h3>Your consistency map</h3>
            <p>Every square is a day. Only known Matiks activity is shown.</p>
          </div>
          <span className="muted">Last 12 weeks</span>
        </div>
        <div className="heatmap-wrap">
          <div className="heatmap-days">
            <span>Mon</span>
            <span>Wed</span>
            <span>Fri</span>
          </div>
          <div className="heatmap-grid">
            {days.map((day) => {
              const count = completionCount(state.accounts, day);
              const level =
                count === 0 ? 0 : Math.min(4, Math.ceil((count / Math.max(1, state.accounts.length)) * 4));
              return (
                <div
                  key={day}
                  className={`heatmap-cell heat-level-${level} ${day === today ? 'heat-today' : ''} ${day > today ? 'heat-future' : ''}`}
                  title={`${dateLabel(day, { month: 'short', day: 'numeric' })}: ${day > today ? 'Upcoming' : `${count} known completion${count === 1 ? '' : 's'}`}`}
                />
              );
            })}
          </div>
        </div>
        <div className="heatmap-legend">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((n) => (
            <i key={n} className={`heat-level-${n}`} />
          ))}
          <span>More</span>
        </div>
      </section>
      <section className="panel activity-panel">
        <div className="card-heading">
          <h3>Recent activity</h3>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter activity">
            <option value="all">All accounts</option>
            {state.accounts.map((a) => (
              <option value={a.handle} key={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        {activity.length ? (
          activity.slice(0, 20).map((item) => (
            <div className="activity-row" key={item.id}>
              <Avatar name={item.name} color={item.color} size="small" />
              <div>
                <strong>{item.name} completed a Matiks puzzle</strong>
                <span>
                  {dateLabel(item.date, { month: 'short', day: 'numeric', year: 'numeric' })} · verified by
                  Matiks
                </span>
              </div>
              <span className="activity-status activity-success">
                <Check size={16} />
              </span>
            </div>
          ))
        ) : (
          <EmptyState
            title="No verified activity yet"
            text="Real completion dates will appear here after Matiks syncs your account."
          />
        )}
      </section>
    </>
  );
}
