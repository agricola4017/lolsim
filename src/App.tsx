import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  ArrowLeftRight,
  Bookmark,
  Calendar,
  ChevronDown,
  Crown,
  Flame,
  GitCompare,
  History,
  Home,
  Menu,
  Moon,
  Play,
  Shield,
  Sun,
  Swords,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  advancePhase,
  createNewLeague,
  executeTrade,
  godModeBulkAddFreeAgents,
  godModeBulkRelease,
  godModeEditPlayer,
  godModeSwitchTeam,
  rebalanceExistingLeagueRatings,
  releasePlayer,
  removeMentorPair,
  setMentorPair,
  setTeamScrimFocus,
  signFreeAgent,
  simDays,
  simNextDay,
  simPlayoffGame,
  simToPhaseEnd,
  swapRosterSlots,
  toggleFocusProspect,
  updateGodModeSettings,
} from './engine/league';
import { claimQuestReward, spendDevMomentumToken } from './engine/quests';
import { loadLeague, loadTheme, saveLeague, saveTheme } from './engine/storage';
import { LeagueState, PHASE_LABELS } from './types';
import { DashboardView } from './views/DashboardView';
import { RosterView } from './views/RosterView';
import { StandingsView } from './views/StandingsView';
import { PlayoffsView } from './views/PlayoffsView';
import { GameView } from './views/GameView';
import { ScheduleView } from './views/ScheduleView';
import { PlayerView } from './views/PlayerView';
import { CompareView } from './views/CompareView';
import { AwardsHistoryView } from './views/AwardsHistoryView';
import { FreeAgentsView } from './views/FreeAgentsView';
import { TradeView } from './views/TradeView';
import { GodModeView } from './views/GodModeView';
import { DevelopmentView } from './views/DevelopmentView';
import { LoreAndDreamView } from './views/LoreAndDreamView';
import { QuestsView } from './views/QuestsView';
import { TeamHistoryView } from './views/TeamHistoryView';

type ViewId =
  | 'dashboard'
  | 'roster'
  | 'development'
  | 'team_history'
  | 'watch_list'
  | 'standings'
  | 'playoffs'
  | 'schedule'
  | 'game'
  | 'player'
  | 'compare'
  | 'awards'
  | 'lore'
  | 'quests'
  | 'free_agents'
  | 'trade'
  | 'god_mode';

export default function App() {
  const [state, setState] = useState<LeagueState>(() => loadLeague() ?? createNewLeague());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [view, setView] = useState<ViewId>('dashboard');
  const [selectedTid, setSelectedTid] = useState<number>(() => state.userTid);
  const [selectedPid, setSelectedPid] = useState<number>(() => state.players[0]?.pid ?? 1);
  const [selectedGid, setSelectedGid] = useState<number | null>(null);
  const [autoPlayLive, setAutoPlayLive] = useState(false);
  const [comparePids, setComparePids] = useState<number[]>([]);
  const [playMenuOpen, setPlayMenuOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const playMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    saveLeague(state);
  }, [state]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (playMenuRef.current && !playMenuRef.current.contains(e.target as Node)) {
        setPlayMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPlayMenuOpen((v) => !v);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const userTeam = useMemo(
    () => state.teams.find((t) => t.tid === state.userTid) ?? state.teams[0],
    [state.teams, state.userTid]
  );

  const recentGames = useMemo(
    () => [...state.games].slice(-14).reverse(),
    [state.games]
  );

  const teamById = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );

  const navigate = (nextView: string, teamId?: number) => {
    const v = nextView as ViewId;
    if (teamId !== undefined) setSelectedTid(teamId);
    setView(v);
    setMobileSidebarOpen(false);
    setPlayMenuOpen(false);
  };

  const openPlayer = (pid: number) => {
    setSelectedPid(pid);
    setView('player');
    setMobileSidebarOpen(false);
  };

  const openGame = (gid: number, live = false) => {
    setSelectedGid(gid);
    setAutoPlayLive(live);
    setView('game');
    setMobileSidebarOpen(false);
  };

  const addComparePlayer = (pid: number) => {
    setComparePids((prev) => {
      const filtered = prev.filter((id) => id !== pid);
      return [...filtered, pid].slice(-4);
    });
    setView('compare');
    setMobileSidebarOpen(false);
  };

  const openCompareList = (pids: number[]) => {
    setComparePids(pids.slice(0, 4));
    setView('compare');
    setMobileSidebarOpen(false);
  };

  const handleSimNextDay = () => {
    setState((prev) => simNextDay(prev));
    setPlayMenuOpen(false);
  };

  const handleSimDays = (n: number) => {
    setState((prev) => simDays(prev, n));
    setPlayMenuOpen(false);
  };

  const handleSimToPhaseEnd = () => {
    setState((prev) => simToPhaseEnd(prev));
    setPlayMenuOpen(false);
  };

  const handleAdvancePhase = () => {
    setState((prev) => advancePhase(prev));
    setPlayMenuOpen(false);
  };

  const handleSimPlayoffGame = (seriesId: string, openLive = false) => {
    const res = simPlayoffGame(state, seriesId);
    setState(res.nextState);
    if (openLive && res.game) {
      openGame(res.game.gid, true);
    }
  };

  const handleToggleWatch = (pid: number) => {
    setState((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.pid === pid ? { ...p, watch: !p.watch } : p)),
    }));
  };

  const handleExportLeague = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lolsim-${state.name.toLowerCase().replace(/\s+/g, '-')}-s${state.season}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLeague = (json: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(json) as LeagueState;
      if (!parsed || !Array.isArray(parsed.teams) || !Array.isArray(parsed.players)) {
        return { ok: false, error: 'Invalid LoLSim league JSON structure.' };
      }
      setState(parsed);
      setSelectedTid(parsed.userTid);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Failed to parse JSON.' };
    }
  };

  const handleResetLeague = (newUserTid: number) => {
    const fresh = createNewLeague({ userTid: newUserTid });
    setState(fresh);
    setSelectedTid(newUserTid);
    setSelectedPid(fresh.players[0]?.pid ?? 1);
    setSelectedGid(null);
    setComparePids([]);
    setView('dashboard');
  };

  const claimableQuestCount = useMemo(
    () => (state.quests ?? []).filter((q) => q.completed && !q.claimed).length,
    [state.quests]
  );

  const navItems: { section: string; items: { id: ViewId; label: string; icon: typeof Home; god?: boolean; badge?: number }[] }[] = [
    {
      section: 'League',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: Home },
        { id: 'standings', label: 'Standings & Stats', icon: Trophy },
        { id: 'playoffs', label: 'Playoffs Bracket', icon: Crown },
        { id: 'schedule', label: 'Schedule & Games', icon: Calendar },
        { id: 'awards', label: 'Awards & History', icon: Award },
        { id: 'lore', label: 'GOAT & Dream Matchups', icon: Swords },
      ],
    },
    {
      section: 'Team & Roster',
      items: [
        { id: 'roster', label: 'Roster', icon: Users },
        { id: 'development', label: 'Development & Scrims', icon: TrendingUp },
        { id: 'quests', label: 'Rivalry Quests', icon: Flame, badge: claimableQuestCount || undefined },
        { id: 'team_history', label: 'Team Legends & History', icon: History },
        { id: 'free_agents', label: 'Free Agents', icon: UserPlus },
        { id: 'trade', label: 'Trade Machine', icon: ArrowLeftRight },
      ],
    },
    {
      section: 'Scouting',
      items: [
        { id: 'compare', label: 'Compare Players', icon: GitCompare },
        { id: 'watch_list', label: 'Flagged / Watch List', icon: Bookmark },
      ],
    },
    {
      section: 'Tools',
      items: [
        { id: 'god_mode', label: 'God Mode & Config', icon: Shield, god: true },
      ],
    },
  ];

  return (
    <div className="app-shell">
      {/* Top Fixed Navbar */}
      <header className="topbar">
        <button
          className="btn-icon mobile-menu-btn"
          aria-label="Toggle Navigation"
          onClick={() => setMobileSidebarOpen((v) => !v)}
        >
          {mobileSidebarOpen ? <X size={18} /> : <Menu size={18} />}
        </button>

        <div className="topbar-brand" onClick={() => navigate('dashboard')}>
          <span className="topbar-brand-badge">LOL</span>
          <span className="topbar-brand-text">LoLSim</span>
        </div>

        {/* Classic ZenGM Play Dropdown */}
        <div className="play-menu-wrap" ref={playMenuRef}>
          <button
            className={`btn-play ${state.settings.spectatorMode ? 'spectator' : ''}`}
            onClick={() => setPlayMenuOpen((v) => !v)}
            title="Play / Simulate (Alt+P)"
          >
            <Play size={14} fill="currentColor" />
            <span>{state.settings.spectatorMode ? 'Spectate' : 'Play'}</span>
            <ChevronDown size={14} />
          </button>

          {playMenuOpen && (
            <div className="play-dropdown">
              {state.phase === 'PRESEASON' && (
                <button onClick={handleAdvancePhase}>
                  <span>Start Season {state.season}</span>
                  <span>→</span>
                </button>
              )}
              {state.phase === 'REGULAR_SEASON' && (
                <>
                  <button onClick={handleSimNextDay}>
                    <span>Sim 1 Match Day</span>
                    <span>+1d</span>
                  </button>
                  <button onClick={() => handleSimDays(3)}>
                    <span>Sim 3 Match Days</span>
                    <span>+3d</span>
                  </button>
                  <button onClick={() => handleSimDays(6)}>
                    <span>Sim 6 Match Days</span>
                    <span>+6d</span>
                  </button>
                  <button onClick={handleSimToPhaseEnd}>
                    <span>Sim to Playoffs</span>
                    <span>⚡</span>
                  </button>
                </>
              )}
              {state.phase === 'PLAYOFFS' && (
                <>
                  <button onClick={handleSimNextDay}>
                    <span>Sim Next Playoff Game Day</span>
                    <span>+1g</span>
                  </button>
                  <button onClick={handleSimToPhaseEnd}>
                    <span>Sim Remaining Playoffs</span>
                    <span>🏆</span>
                  </button>
                  <button onClick={() => navigate('playoffs')}>
                    <span>Open Bracket (Watch Live)</span>
                    <span>👀</span>
                  </button>
                </>
              )}
              {state.phase === 'RESIGNING' && (
                <>
                  <button onClick={() => navigate('free_agents')}>
                    <span>Review Expiring Players</span>
                    <span>✍</span>
                  </button>
                  <button onClick={handleAdvancePhase}>
                    <span>Proceed to Free Agency</span>
                    <span>→</span>
                  </button>
                </>
              )}
              {state.phase === 'FREE_AGENCY' && (
                <>
                  <button onClick={() => navigate('free_agents')}>
                    <span>Browse Free Agents</span>
                    <span>📋</span>
                  </button>
                  <button onClick={handleAdvancePhase}>
                    <span>Advance to Season {state.season + 1}</span>
                    <span>→</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="topbar-meta">
          <strong>
            S{state.season} · {PHASE_LABELS[state.phase]}
          </strong>
          <span>
            {userTeam.abbrev} ({userTeam.wins}-{userTeam.losses}) · Day {state.day}
          </span>
        </div>

        <div className="topbar-spacer" />

        {state.settings.enabled && (
          <button
            className="badge god-badge"
            style={{ border: 'none', cursor: 'pointer', padding: '5px 8px' }}
            onClick={() => navigate('god_mode')}
            title="God Mode is Active"
          >
            GOD MODE
          </button>
        )}

        <button
          className="btn-icon"
          onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          title={theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          aria-label="Toggle Theme"
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </header>

      {/* Mobile Sidebar Backdrop */}
      <div
        className={`sidebar-backdrop ${mobileSidebarOpen ? 'open' : ''}`}
        onClick={() => setMobileSidebarOpen(false)}
      />

      {/* Left Sidebar Navigation */}
      <aside className={`sidebar ${mobileSidebarOpen ? 'open' : ''}`}>
        {navItems.map((group) => (
          <div key={group.section}>
            <div className="sidebar-section-title">{group.section}</div>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  className={`sidebar-link ${view === item.id ? 'active' : ''} ${item.god ? 'god-mode' : ''}`}
                  onClick={() => {
                    if (item.id === 'roster' || item.id === 'team_history') setSelectedTid(state.userTid);
                    navigate(item.id);
                  }}
                >
                  <Icon size={16} />
                  <span style={{ flex: 1 }}>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="badge" style={{ background: 'var(--accent-green)', color: '#fff' }}>
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        {/* Recent Games Score Ticker */}
        {recentGames.length > 0 && (
          <div className="score-ticker" aria-label="Recent Games">
            {recentGames.map((g) => {
              const blueT = teamById.get(g.blue.tid);
              const redT = teamById.get(g.red.tid);
              const isUser = g.blue.tid === state.userTid || g.red.tid === state.userTid;
              return (
                <div
                  key={g.gid}
                  className={`ticker-card ${isUser ? 'user-game' : ''}`}
                  onClick={() => openGame(g.gid, false)}
                >
                  <div className={`ticker-row ${g.blue.won ? 'winner' : ''}`}>
                    <span>{blueT?.abbrev ?? 'BLU'}</span>
                    <span>{g.blue.kills}</span>
                  </div>
                  <div className={`ticker-row ${g.red.won ? 'winner' : ''}`}>
                    <span>{redT?.abbrev ?? 'RED'}</span>
                    <span>{g.red.kills}</span>
                  </div>
                  <div className="ticker-sub">
                    {g.playoffs ? `${g.roundName} G${g.gameNumber}` : `Day ${g.day}`} · {g.durationMin}m
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <main className="page-content">
          {view === 'dashboard' && (
            <DashboardView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectGame={(gid) => openGame(gid, false)}
              onNavigate={navigate}
              onSimNextDay={handleSimNextDay}
              onAdvancePhase={handleAdvancePhase}
            />
          )}

          {view === 'roster' && (
            <RosterView
              state={state}
              selectedTid={selectedTid}
              onSelectTid={setSelectedTid}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
              onSwapSlots={(tid, a, b) => setState((prev) => swapRosterSlots(prev, tid, a, b))}
              onSetScrimFocus={(tid, focus) => setState((prev) => setTeamScrimFocus(prev, tid, focus))}
              onSetMentorPair={(tid, mentorPid, menteePid) =>
                setState((prev) => setMentorPair(prev, tid, mentorPid, menteePid))
              }
              onRemoveMentorPair={(tid, menteePid) =>
                setState((prev) => removeMentorPair(prev, tid, menteePid))
              }
              onReleasePlayer={(pid) =>
                setState((prev) => releasePlayer(prev, pid, prev.settings.enabled ? true : undefined))
              }
              onResignPlayer={(pid) => {
                const res = signFreeAgent(state, state.userTid, pid);
                if (res.ok) setState(res.state);
              }}
            />
          )}

          {view === 'development' && (
            <DevelopmentView
              state={state}
              onSelectPlayer={openPlayer}
              onSetScrimFocus={(tid, focus) => setState((prev) => setTeamScrimFocus(prev, tid, focus))}
              onSetMentorPair={(tid, mentorPid, menteePid) =>
                setState((prev) => setMentorPair(prev, tid, mentorPid, menteePid))
              }
              onRemoveMentorPair={(tid, menteePid) =>
                setState((prev) => removeMentorPair(prev, tid, menteePid))
              }
              onToggleFocusProspect={(tid, pid) =>
                setState((prev) => toggleFocusProspect(prev, tid, pid))
              }
            />
          )}

          {view === 'standings' && (
            <StandingsView
              state={state}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
            />
          )}

          {view === 'lore' && (
            <LoreAndDreamView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {view === 'quests' && (
            <QuestsView
              state={state}
              onClaimQuest={(qid) => setState((prev) => claimQuestReward(prev, qid))}
              onSpendToken={(pid) => setState((prev) => spendDevMomentumToken(prev, pid))}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {(view === 'team_history' || view === 'watch_list') && (
            <TeamHistoryView
              key={view}
              state={state}
              initialTab={view === 'watch_list' ? 'watch' : 'players'}
              selectedTid={selectedTid}
              onSelectTid={setSelectedTid}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
            />
          )}

          {view === 'playoffs' && (
            <PlayoffsView
              state={state}
              onSimPlayoffGame={handleSimPlayoffGame}
              onSimNextDay={handleSimNextDay}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectPlayer={openPlayer}
            />
          )}

          {view === 'schedule' && (
            <ScheduleView
              state={state}
              onSelectGame={(gid) => openGame(gid, false)}
              onSimNextDay={handleSimNextDay}
            />
          )}

          {view === 'game' && (
            <GameView
              state={state}
              gid={selectedGid}
              autoPlayLive={autoPlayLive}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectPlayer={openPlayer}
              onBack={() => navigate(state.phase === 'PLAYOFFS' ? 'playoffs' : 'schedule')}
            />
          )}

          {view === 'player' && (
            <PlayerView
              state={state}
              pid={selectedPid}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
              onGodModeEditPlayer={(pid, patch) =>
                setState((prev) => godModeEditPlayer(prev, pid, patch))
              }
              onGodModeSendToFA={(pid) => setState((prev) => releasePlayer(prev, pid, true))}
            />
          )}

          {view === 'compare' && (
            <CompareView
              state={state}
              initialPids={comparePids}
              onUpdatePids={setComparePids}
              onSelectPlayer={openPlayer}
            />
          )}

          {view === 'awards' && (
            <AwardsHistoryView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {view === 'free_agents' && (
            <FreeAgentsView
              state={state}
              onSignPlayer={(pid, amount, years) => {
                const res = signFreeAgent(state, state.userTid, pid, amount, years);
                if (res.ok) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
            />
          )}

          {view === 'trade' && (
            <TradeView
              state={state}
              onExecuteTrade={(partnerTid, userGives, partnerGives) => {
                const res = executeTrade(state, state.userTid, partnerTid, userGives, partnerGives);
                if (res.ok) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onSelectPlayer={openPlayer}
              onComparePlayers={openCompareList}
            />
          )}

          {view === 'god_mode' && (
            <GodModeView
              state={state}
              onUpdateSettings={(patch) => setState((prev) => updateGodModeSettings(prev, patch))}
              onBulkAddFreeAgents={(opts) =>
                setState((prev) => godModeBulkAddFreeAgents(prev, opts))
              }
              onBulkRelease={(filter) => {
                const res = godModeBulkRelease(state, filter);
                setState(res.state);
                return res.releasedCount;
              }}
              onEditPlayer={(pid, patch) => setState((prev) => godModeEditPlayer(prev, pid, patch))}
              onSwitchTeam={(tid) => {
                setState((prev) => godModeSwitchTeam(prev, tid));
                setSelectedTid(tid);
              }}
              onExportLeague={handleExportLeague}
              onImportLeague={handleImportLeague}
              onResetLeague={handleResetLeague}
              onRebalanceRatings={() => setState((prev) => rebalanceExistingLeagueRatings(prev))}
              onSendToFreeAgency={(pid) => setState((prev) => releasePlayer(prev, pid, true))}
            />
          )}
        </main>
      </div>
    </div>
  );
}
