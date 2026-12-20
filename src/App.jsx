import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Calculator,
  BarChart3,
  Bell,
  Flame,
  Plus,
  ArrowUpRight,
  Check,
  CircleCheck,
  Clock,
  Calendar,
  Search,
  X,
  Download,
  Settings,
  Trophy,
  Sparkles,
  ShieldCheck,
  Menu,
  Home,
  ArrowRight,
  Info,
  ExternalLink,
  Play,
  Sun,
  Moon,
  CircleHelp,
} from 'lucide-react';
import {
  AccountCard,
  Avatar,
  Brand,
  EmptyState,
  FlameArt,
  MilestoneCard,
  Modal,
  ReminderCard,
  WeeklyChart,
} from './components/dashboard.jsx';
import AccountModal from './components/AccountModal.jsx';
import BrowserBridgeModal from './components/BrowserBridgeModal.jsx';
import Metric from './components/Metric.jsx';
import SourceCard from './components/SourceCard.jsx';
import SyncBanner from './components/SyncBanner.jsx';
import CalculatorPage from './pages/CalculatorPage.jsx';
import ActivityPage from './pages/ActivityPage.jsx';
import LeaderboardPage from './pages/LeaderboardPage.jsx';
import RemindersPage from './pages/RemindersPage.jsx';
import { useWorkspace } from './lib/useWorkspace.js';
import { sourceList, syncError, syncLabel } from './lib/workspace.js';
import { completionStatus, dateLabel, getStreak, todayKey } from './lib/streaks.js';
import { disablePush, enablePush, testPush } from './lib/notifications.js';

const NAV = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'accounts', label: 'My accounts', icon: Users },
  { id: 'calculator', label: 'Streak calculator', icon: Calculator },
  { id: 'activity', label: 'Activity', icon: BarChart3 },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'reminders', label: 'Reminders', icon: Bell },
];

function useToday(timezone) {
  const [today, setToday] = useState(() => todayKey(timezone));
  useEffect(() => {
    const tick = () => setToday(todayKey(timezone));
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, [timezone]);
  return today;
}
export default function App() {
  const { state, update, storage, saving, workspaceId, addSource, removeSource } = useWorkspace();
  const today = useToday(state.settings.timezone);
  const [page, setPage] = useState(() =>
    NAV.some((n) => n.id === location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard',
  );
  const [mobileNav, setMobileNav] = useState(false);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [notifications, setNotifications] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('added');
  const [range, setRange] = useState(7);
  const [pushStatus, setPushStatus] = useState('unknown');
  const [pushBusy, setPushBusy] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const toastTimer = useRef(null);
  const notify = useCallback((message, type = 'success') => {
    clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);
  const navigate = (next) => {
    setPage(next);
    location.hash = next;
    setMobileNav(false);
    setNotifications(false);
    setSearch('');
    setFilter('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const closeModal = useCallback(() => setModal(null), []);

  useEffect(() => {
    const onHash = () => {
      const next = location.hash.slice(1);
      if (NAV.some((n) => n.id === next)) setPage(next);
    };
    const onInstall = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('beforeinstallprompt', onInstall);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('beforeinstallprompt', onInstall);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme || 'dark';
  }, [state.settings.theme]);
  useEffect(() => {
    if (!('Notification' in window)) {
      setPushStatus('unsupported');
      return;
    }
    setPushStatus(
      Notification.permission === 'denied'
        ? 'denied'
        : Notification.permission === 'granted'
          ? 'granted'
          : 'default',
    );
    if ('serviceWorker' in navigator)
      navigator.serviceWorker
        .getRegistration()
        .then(async (registration) => {
          const sub = await registration?.pushManager.getSubscription();
          if (sub) setPushStatus('subscribed');
        })
        .catch(() => {});
  }, []);

  const accounts = state.accounts;
  const sources = sourceList(state);
  const completed = accounts.filter((a) => completionStatus(a, today) === 'done');
  const pending = accounts.filter((a) => completionStatus(a, today) === 'pending');
  const unknown = accounts.filter((a) => completionStatus(a, today) === 'unknown');
  const known = completed.length + pending.length;
  const progress = known ? Math.round((completed.length / known) * 100) : null;
  const numericAccounts = accounts.filter((a) => typeof getStreak(a, today) === 'number');
  const longest = numericAccounts.length
    ? Math.max(...numericAccounts.map((a) => getStreak(a, today)))
    : null;
  const bestAccount = [...numericAccounts].sort((a, b) => getStreak(b, today) - getStreak(a, today))[0];
  const visibleAccounts = useMemo(() => {
    let list = accounts.filter(
      (a) =>
        (filter === 'all' || completionStatus(a, today) === filter) &&
        `${a.name} ${a.handle || ''}`.toLowerCase().includes(search.toLowerCase()),
    );
    if (sort === 'added')
      list = [...list].sort((a, b) => new Date(b.syncedAt || 0) - new Date(a.syncedAt || 0));
    if (sort === 'streak')
      list = [...list].sort((a, b) => (getStreak(b, today) ?? -1) - (getStreak(a, today) ?? -1));
    if (sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }, [accounts, filter, search, sort, today]);
  const unverified = sources.filter(
    (handle) =>
      !accounts.some((a) => a.handle.toLowerCase() === handle.toLowerCase()) &&
      (!search || handle.toLowerCase().includes(search.toLowerCase())),
  );

  async function trackAccount(handle) {
    const result = await addSource(handle);
    closeModal();
    notify(
      result?.sync?.status === 'auth_required'
        ? 'Username saved. Matiks authorization is needed for live data.'
        : 'Matiks account configured. Updates will sync automatically.',
      result?.sync?.status === 'auth_required' ? 'error' : 'success',
    );
  }
  async function stopTracking(handle) {
    try {
      await removeSource(handle);
      notify(`Stopped tracking @${handle}.`);
    } catch (error) {
      notify(error.message, 'error');
    }
  }
  async function setPush(enabled) {
    if (pushBusy) return;
    setPushBusy(true);
    try {
      if (enabled) {
        await enablePush(workspaceId);
        setPushStatus('subscribed');
        update((prev) => ({ ...prev, settings: { ...prev.settings, reminderEnabled: true } }));
        notify('Notifications enabled. We’ll nudge you even when the site is closed.');
      } else {
        await disablePush(workspaceId);
        setPushStatus('default');
        update((prev) => ({ ...prev, settings: { ...prev.settings, reminderEnabled: false } }));
        notify('Push notifications turned off.');
      }
    } catch (error) {
      notify(error.message, 'error');
    } finally {
      setPushBusy(false);
    }
  }
  async function sendTest() {
    try {
      await testPush(workspaceId);
      notify('Test notification sent. Check your device’s notification center.');
    } catch (error) {
      notify(error.message, 'error');
    }
  }
  function exportData() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            version: 2,
            exportedAt: new Date().toISOString(),
            accounts: state.accounts,
            sources,
            settings: state.settings,
            sync: { status: state.sync.status, lastSuccessAt: state.sync.lastSuccessAt },
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `matiks-streaks-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Your real Matiks data has been exported.');
  }
  function toggleTheme() {
    update((prev) => ({
      ...prev,
      settings: { ...prev.settings, theme: prev.settings.theme === 'light' ? 'dark' : 'light' },
    }));
  }

  const pageTitle = {
    dashboard: 'Let’s make today count.',
    accounts: 'All your accounts. One place.',
    calculator: 'A little math for your streaks.',
    activity: 'Look how far you’ve come.',
    leaderboard: 'A little friendly competition.',
    reminders: 'A nudge, not a nag.',
  }[page];
  const pageSubtitle = {
    dashboard: 'Your daily puzzle habit, synced automatically from Matiks.',
    accounts: 'Track real Matiks accounts. No manual completion updates.',
    calculator: 'Plan your next milestone and see your progress in numbers.',
    activity: 'Every puzzle is a small win. Here’s your story so far.',
    leaderboard: 'Celebrate consistency. The longest streak takes the crown.',
    reminders: 'Protect your progress with a reminder that works even when you’re away.',
  }[page];

  return (
    <div className="app-shell">
      {mobileNav && <div className="sidebar-backdrop" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <button
          className="brand-button"
          onClick={() => navigate('dashboard')}
          aria-label="Matiks Streak Studio home"
        >
          <Brand />
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${page === id ? 'nav-active' : ''}`}
              onClick={() => navigate(id)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {id === 'accounts' && <b>{sources.length || accounts.length}</b>}
              {id === 'reminders' && (
                <i className={state.settings.reminderEnabled ? 'nav-dot enabled' : 'nav-dot'} />
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-promo">
            <div className="promo-spark">
              <Sparkles size={19} />
            </div>
            <h3>
              Consistency beats
              <br />
              intensity.
            </h3>
            <p>
              One puzzle today.
              <br />A better you tomorrow.
            </p>
            <a href="https://matiks.com/" target="_blank" rel="noreferrer">
              Play on Matiks <ArrowUpRight size={16} />
            </a>
            <span className="promo-orbit" />
          </div>
          <button className="help-link" onClick={() => setModal({ type: 'help' })}>
            <CircleHelp size={18} /> Help & getting started <ArrowUpRight size={14} />
          </button>
          <div className="sidebar-user">
            <Avatar name="M" color="violet" size="small" />
            <div>
              <strong>My workspace</strong>
              <span>Personal • no sign-in</span>
            </div>
            <button
              className="icon-button"
              onClick={() => navigate('reminders')}
              aria-label="Workspace settings"
            >
              <Settings size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMobileNav(true)}
              aria-label="Open menu"
            >
              <Menu size={21} />
            </button>
            <Home size={16} />
            <span>/</span>
            <strong>{NAV.find((n) => n.id === page)?.label}</strong>
          </div>
          <div className="topbar-right">
            <span className={`save-status sync-${state.sync.status}`}>
              <i />
              {saving ? 'Saving…' : syncLabel(state.sync)}
            </span>
            <div className="topbar-divider" />
            <span className="today-date">
              <Calendar size={15} />
              {dateLabel(today, { weekday: 'short', month: 'short', day: 'numeric' })}
            </span>
            <button
              className="icon-button theme-toggle"
              onClick={toggleTheme}
              aria-label={state.settings.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
              title={state.settings.theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}
            >
              {state.settings.theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
            </button>
            <div className="notification-wrapper">
              <button
                className={`icon-button bell-button ${notifications ? 'selected' : ''}`}
                onClick={() => setNotifications(!notifications)}
                aria-label="Notifications"
                aria-expanded={notifications}
              >
                <Bell size={20} />
                {pending.length > 0 && <i />}
              </button>
              {notifications && (
                <div className="notification-panel">
                  <div className="notification-heading">
                    <h3>Today’s reminders</h3>
                    <span>{pending.length}</span>
                  </div>
                  {pending.length ? (
                    pending.map((a) => (
                      <div className="notification-item" key={a.id}>
                        <Avatar name={a.name} color={a.color} size="small" />
                        <div>
                          <strong>{a.name} is still to play</strong>
                          <span>
                            {typeof getStreak(a, today) === 'number'
                              ? `Protect that ${getStreak(a, today)}-day streak.`
                              : 'Matiks has not confirmed today’s completion.'}
                          </span>
                        </div>
                        <a
                          className="icon-button"
                          href={`https://matiks.com/profile/${encodeURIComponent(a.handle)}`}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${a.name} on Matiks`}
                        >
                          <ExternalLink size={17} />
                        </a>
                      </div>
                    ))
                  ) : (
                    <div className="notification-empty">
                      <CircleCheck size={28} />
                      <strong>
                        {accounts.length && !unknown.length ? 'You’re all caught up!' : 'No reminders yet'}
                      </strong>
                      <span>
                        {accounts.length && !unknown.length
                          ? 'Every known account has played today.'
                          : 'Connect Matiks to see real reminders.'}
                      </span>
                    </div>
                  )}
                  <button className="notification-footer" onClick={() => navigate('reminders')}>
                    Manage reminders <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </div>
            <button
              className="profile-avatar"
              onClick={() => setModal({ type: 'help' })}
              aria-label="About your workspace"
            >
              M
            </button>
          </div>
        </header>

        <main className="main-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                <span /> YOUR STREAK HQ <span className="eyebrow-mode">API POWERED</span>
              </div>
              <h1>{pageTitle}</h1>
              <p>{pageSubtitle}</p>
            </div>
            <div className="heading-actions">
              <button className="secondary-button export-button" onClick={exportData}>
                <Download size={16} /> Export
              </button>
              <button className="primary-button" onClick={() => setModal({ type: 'account' })}>
                <Plus size={18} /> Track account
              </button>
            </div>
          </div>
          <SyncBanner
            state={state}
            onTrack={() => setModal({ type: 'account' })}
            onHelp={() => setModal({ type: 'help' })}
            onBridge={() => setModal({ type: 'bridge' })}
          />

          {page === 'dashboard' && (
            <>
              <div className="hero-grid">
                <section className="hero-card">
                  <div className="hero-copy">
                    <span className="hero-kicker">
                      <Sparkles size={13} /> ONE PUZZLE. EVERY DAY.
                    </span>
                    <h2>
                      Small puzzles.
                      <br />
                      Big streaks<span>.</span>
                    </h2>
                    <p>
                      {pending.length ? (
                        <>
                          You’re{' '}
                          <strong>
                            {pending.length} {pending.length === 1 ? 'account' : 'accounts'}
                          </strong>{' '}
                          away from a perfect day.
                        </>
                      ) : unknown.length ? (
                        'Waiting for today’s Matiks data.'
                      ) : accounts.length ? (
                        'A perfect day! Every account is on track.'
                      ) : (
                        'Connect a real Matiks account to see your progress.'
                      )}
                    </p>
                    <a href="https://matiks.com/" target="_blank" rel="noreferrer">
                      Let’s play <ArrowUpRight size={16} />
                    </a>
                  </div>
                  <FlameArt />
                  <div className="hero-grid-pattern" />
                </section>
                <section className="goal-card">
                  <div className="card-heading">
                    <h3>Today’s progress</h3>
                    <span className={`live-pill ${state.sync.status !== 'live' ? 'live-pill-off' : ''}`}>
                      <i />
                      {state.sync.status === 'live' ? 'LIVE' : 'API'}
                    </span>
                  </div>
                  <div className="goal-body">
                    <div className="progress-ring">
                      <svg viewBox="0 0 100 100">
                        <defs>
                          <linearGradient id="ringGradient">
                            <stop stopColor="#9B78FF" />
                            <stop offset="1" stopColor="#C6B4FF" />
                          </linearGradient>
                        </defs>
                        <circle cx="50" cy="50" r="41" className="ring-track" />
                        <circle
                          cx="50"
                          cy="50"
                          r="41"
                          className="ring-value"
                          strokeDasharray={`${(progress || 0) * 2.576} 257.6`}
                        />
                      </svg>
                      <strong>
                        {progress === null ? '—' : progress}
                        <span>{progress === null ? '' : '%'}</span>
                      </strong>
                    </div>
                    <div className="goal-copy">
                      <strong>
                        {accounts.length ? completed.length : '—'}
                        <span> / {accounts.length || '—'}</span>
                      </strong>
                      <span>accounts completed</span>
                      <div
                        className={`goal-note ${accounts.length && !pending.length && !unknown.length ? 'goal-complete' : ''}`}
                      >
                        <Flame size={13} />
                        {pending.length
                          ? `${pending.length} left to go!`
                          : unknown.length
                            ? 'Waiting for Matiks'
                            : accounts.length
                              ? 'All done. Nice work!'
                              : 'Not connected yet'}
                      </div>
                    </div>
                  </div>
                  <div className="goal-footer">
                    <span>Little wins add up.</span>
                    <Sparkles size={14} />
                  </div>
                </section>
              </div>

              <div className="metrics-grid">
                <Metric
                  icon={Users}
                  label="Accounts tracked"
                  value={String(accounts.length).padStart(2, '0')}
                  detail={sources.length ? `${sources.length} configured in Matiks` : 'No accounts connected'}
                  color="violet"
                />
                <Metric
                  icon={CircleCheck}
                  label="Completed today"
                  value={accounts.length ? String(completed.length).padStart(2, '0') : '—'}
                  detail={progress === null ? 'Waiting for verified data' : `${progress}% of known accounts`}
                  color="green"
                />
                <Metric
                  icon={Clock}
                  label="Still to play"
                  value={known ? String(pending.length).padStart(2, '0') : '—'}
                  detail={
                    unknown.length
                      ? `${unknown.length} awaiting today’s data`
                      : pending.length
                        ? 'Let’s keep those streaks alive'
                        : accounts.length
                          ? 'You’re all caught up!'
                          : 'No Matiks data yet'
                  }
                  color="orange"
                />
                <Metric
                  icon={Flame}
                  label="Longest streak"
                  value={longest === null ? '—' : longest}
                  suffix={longest === null ? '' : 'days'}
                  detail={bestAccount ? `${bestAccount.name} is on fire!` : 'Waiting for a real streak'}
                  color="pink"
                />
              </div>

              <div className="dashboard-lower">
                <section className="accounts-section">
                  <div className="section-heading">
                    <div>
                      <h2>
                        Your accounts <span>{accounts.length}</span>
                      </h2>
                      <p>Real progress. No manual updates.</p>
                    </div>
                    <div className="filter-tabs">
                      {[
                        ['all', 'All'],
                        ['done', 'Done'],
                        ['pending', 'Pending'],
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          className={filter === id ? 'active' : ''}
                          onClick={() => setFilter(id)}
                        >
                          {label}
                          {id === 'pending' && pending.length > 0 && <i />}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="account-grid">
                    {visibleAccounts.slice(0, 4).map((a) => (
                      <AccountCard
                        key={a.id}
                        account={a}
                        today={today}
                        onRemove={
                          sources.some((handle) => handle.toLowerCase() === a.handle.toLowerCase()) &&
                          !state.sync.configuredSources?.some(
                            (handle) => handle.toLowerCase() === a.handle.toLowerCase(),
                          )
                            ? stopTracking
                            : null
                        }
                      />
                    ))}
                    {unverified.slice(0, 4).map((handle) => (
                      <SourceCard
                        key={handle}
                        handle={handle}
                        error={syncError(state, handle)}
                        bridge={state.sync}
                        managed={state.sync.configuredSources?.includes(handle)}
                        onRemove={stopTracking}
                      />
                    ))}
                    {!visibleAccounts.length && !unverified.length && (
                      <EmptyState
                        title={
                          filter === 'pending'
                            ? 'No pending accounts'
                            : filter === 'done'
                              ? 'No confirmed completions'
                              : 'No accounts connected'
                        }
                        text={
                          filter === 'all'
                            ? 'Track a real Matiks username. We’ll sync its data automatically.'
                            : 'Only verified Matiks data appears here.'
                        }
                        onAdd={filter === 'all' ? () => setModal({ type: 'account' }) : null}
                      />
                    )}
                  </div>
                  {accounts.length > 4 && (
                    <button className="text-button view-all" onClick={() => navigate('accounts')}>
                      View all {accounts.length} accounts <ArrowRight size={15} />
                    </button>
                  )}
                  <MilestoneCard
                    accounts={accounts}
                    today={today}
                    onLeaderboard={() => navigate('leaderboard')}
                  />
                </section>
                <aside className="right-column">
                  <section className="weekly-card">
                    <div className="card-heading">
                      <h3>Weekly activity</h3>
                      <select
                        aria-label="Activity range"
                        value={range}
                        onChange={(e) => setRange(Number(e.target.value))}
                      >
                        <option value="7">7 days</option>
                        <option value="14">14 days</option>
                      </select>
                    </div>
                    <WeeklyChart accounts={accounts} today={today} range={range} />
                  </section>
                  <ReminderCard settings={state.settings} onOpen={() => navigate('reminders')} />
                </aside>
              </div>
              <div className="bottom-banner">
                <div className="bottom-banner-icon">
                  <Calculator size={22} />
                </div>
                <div>
                  <strong>Got a milestone in mind?</strong>
                  <span>See exactly when your next streak goal is within reach.</span>
                </div>
                <button onClick={() => navigate('calculator')}>
                  Try the streak calculator <ArrowRight size={16} />
                </button>
              </div>
            </>
          )}

          {page === 'accounts' && (
            <>
              <div className="toolbar">
                <div className="search-field">
                  <Search size={17} />
                  <input
                    placeholder="Search accounts…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  {search && (
                    <button className="icon-button" onClick={() => setSearch('')} aria-label="Clear search">
                      <X size={15} />
                    </button>
                  )}
                </div>
                <div className="filter-tabs">
                  {[
                    ['all', 'All accounts'],
                    ['done', 'Done'],
                    ['pending', 'Pending'],
                  ].map(([id, label]) => (
                    <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <select
                  className="sort-select"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="Sort accounts"
                >
                  <option value="added">Recently synced</option>
                  <option value="streak">Longest streak</option>
                  <option value="name">Name: A–Z</option>
                </select>
              </div>
              <div className="account-grid full-account-grid">
                {visibleAccounts.map((a) => (
                  <AccountCard
                    key={a.id}
                    account={a}
                    today={today}
                    onRemove={
                      sources.some((handle) => handle.toLowerCase() === a.handle.toLowerCase()) &&
                      !state.sync.configuredSources?.some(
                        (handle) => handle.toLowerCase() === a.handle.toLowerCase(),
                      )
                        ? stopTracking
                        : null
                    }
                  />
                ))}
                {unverified.map((handle) => (
                  <SourceCard
                    key={handle}
                    handle={handle}
                    error={syncError(state, handle)}
                    bridge={state.sync}
                    managed={state.sync.configuredSources?.includes(handle)}
                    onRemove={stopTracking}
                  />
                ))}
                <button className="add-account-card" onClick={() => setModal({ type: 'account' })}>
                  <div>
                    <Plus size={25} />
                  </div>
                  <strong>Track another account</strong>
                  <span>Real Matiks usernames only.</span>
                </button>
              </div>
              {!visibleAccounts.length && !unverified.length && search && (
                <p className="search-empty">No accounts match “{search}”. Try another name.</p>
              )}
              <div className="info-banner">
                <ShieldCheck size={20} />
                <div>
                  <strong>Only real Matiks data.</strong>
                  <p>
                    Completion and streaks come from the Matiks API. You can configure a username, but you
                    cannot manually change game results.
                  </p>
                </div>
              </div>
            </>
          )}

          {page === 'calculator' && <CalculatorPage today={today} accounts={accounts} />}
          {page === 'activity' && <ActivityPage state={state} today={today} />}
          {page === 'leaderboard' && (
            <LeaderboardPage accounts={accounts} today={today} onAdd={() => setModal({ type: 'account' })} />
          )}
          {page === 'reminders' && (
            <RemindersPage
              state={state}
              update={update}
              pushStatus={pushStatus}
              pushBusy={pushBusy}
              onPush={setPush}
              onTest={sendTest}
              notify={notify}
              installPrompt={installPrompt}
              setInstallPrompt={setInstallPrompt}
            />
          )}

          <footer className="footer">
            <span>
              Made for your daily wins. <span className="footer-dot">•</span> Not affiliated with Matiks.
            </span>
            <span>
              <ShieldCheck size={13} />
              {storage === 'mongodb' ? 'MongoDB connected' : 'Saved on this device'}
              <i />
              {state.settings.timezone === 'Asia/Kolkata' ? 'IST by default' : state.settings.timezone}
            </span>
          </footer>
        </main>
      </div>

      {modal?.type === 'account' && <AccountModal onClose={closeModal} onSave={trackAccount} />}
      {modal?.type === 'bridge' && (
        <BrowserBridgeModal workspaceId={workspaceId} onClose={closeModal} notify={notify} />
      )}
      {modal?.type === 'help' && (
        <Modal
          title="Welcome to Streak Studio"
          subtitle="A little math. A lot of momentum."
          onClose={closeModal}
        >
          <div className="help-content">
            <div className="help-step">
              <span>1</span>
              <div>
                <strong>Track a real Matiks username</strong>
                <p>Enter a username, not a password. The app never creates sample accounts.</p>
              </div>
            </div>
            <div className="help-step">
              <span>2</span>
              <div>
                <strong>Automatic, read-only sync</strong>
                <p>
                  The server polls Matiks automatically. Completion and streaks cannot be changed manually.
                </p>
              </div>
            </div>
            <div className="help-step">
              <span>3</span>
              <div>
                <strong>API access</strong>
                <p>
                  Use the optional browser bridge to avoid copying tokens. It renews access through your
                  signed-in Matiks browser; you do not need to leave a Matiks tab open. Access token detected:{' '}
                  <strong>{state.sync?.accessTokenConfigured ? 'Yes' : 'No'}</strong>. Never share your token
                  in chat.
                </p>
              </div>
            </div>
            <div className="help-step">
              <span>4</span>
              <div>
                <strong>Avoid reentering tokens</strong>
                <p>
                  The optional Chrome/Edge bridge opens a temporary background Matiks tab only when needed.
                  Keep Chrome/Edge and the local app running; the laptop cannot renew while it is off.
                </p>
                <button className="text-button" onClick={() => setModal({ type: 'bridge' })}>
                  Set up browser bridge <ArrowRight size={14} />
                </button>
              </div>
            </div>
            <div className="info-banner">
              <ShieldCheck size={19} />
              <p>
                No login or signup options are included. For a public deployment, restrict the token to your
                workspace with <code>MATIKS_WORKSPACE_ID</code>.
              </p>
            </div>
          </div>
          <div className="modal-actions">
            <button className="primary-button" onClick={closeModal}>
              Got it <Check size={16} />
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className={`toast toast-${toast.type}`} role="status">
          {toast.type === 'error' ? <Info size={19} /> : <CircleCheck size={19} />}
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="Dismiss notification">
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
