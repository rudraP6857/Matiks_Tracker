import React from 'react';
import { Check, Crown, Flame, Sparkles, Trophy } from 'lucide-react';
import { Avatar, EmptyState } from '../components/dashboard.jsx';
import { completionStatus, getStreak, longestStreak } from '../lib/streaks.js';

export default function LeaderboardPage({ accounts, today, onAdd }) {
  const sorted = [...accounts].sort((a, b) => (getStreak(b, today) ?? -1) - (getStreak(a, today) ?? -1));
  return (
    <>
      <div className="leaderboard-banner">
        <div>
          <span className="hero-kicker">
            <Trophy size={14} /> THE CONSISTENCY CLUB
          </span>
          <h2>Show up. Climb up.</h2>
          <p>It’s not about being the fastest. It’s about coming back.</p>
        </div>
        <div className="leaderboard-trophy">
          <Trophy size={76} strokeWidth={1.3} />
          <Sparkles size={22} />
        </div>
      </div>
      {sorted.length ? (
        <>
          <div className="podium">
            {sorted.slice(0, 3).map((a, i) => (
              <div className={`podium-card podium-${i}`} key={a.id}>
                <span className="podium-rank">{i === 0 ? <Crown size={20} /> : `0${i + 1}`}</span>
                <Avatar name={a.name} color={a.color} />
                <h3>{a.name}</h3>
                <span>@{a.handle}</span>
                <strong>
                  <Flame size={22} />
                  {getStreak(a, today) ?? '—'} <small>days</small>
                </strong>
              </div>
            ))}
          </div>
          <section className="panel leaderboard-table">
            <div className="table-row table-head">
              <span>RANK</span>
              <span>ACCOUNT</span>
              <span>CURRENT STREAK</span>
              <span>BEST STREAK</span>
              <span>TODAY</span>
            </div>
            {sorted.map((a, i) => (
              <div className="table-row" key={a.id}>
                <span className={i === 0 ? 'rank-first' : ''}>
                  {i === 0 ? <Crown size={19} /> : String(i + 1).padStart(2, '0')}
                </span>
                <div className="table-account">
                  <Avatar name={a.name} color={a.color} size="small" />
                  <strong>{a.name}</strong>
                </div>
                <strong className="table-streak">
                  <Flame size={16} />
                  {getStreak(a, today) ?? '—'} days
                </strong>
                <span>{longestStreak(a) ?? '—'} days</span>
                <span className={`table-status ${completionStatus(a, today) === 'done' ? 'done' : ''}`}>
                  {completionStatus(a, today) === 'done' ? (
                    <>
                      <Check size={14} /> Done
                    </>
                  ) : completionStatus(a, today) === 'pending' ? (
                    'Pending'
                  ) : (
                    'Unknown'
                  )}
                </span>
              </div>
            ))}
          </section>
        </>
      ) : (
        <EmptyState
          title="No leaderboard data yet"
          text="Track real Matiks accounts to compare verified streaks."
          onAdd={onAdd}
        />
      )}
    </>
  );
}
