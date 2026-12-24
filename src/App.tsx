import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  ArrowLeftRight,
  BarChart3,
  Bookmark,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  GitCompare,
  Globe,
  History,
  Home,
  Menu,
  Moon,
  Play,
  Puzzle,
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
  autoSortTeamRoster,
  createNewLeague,
  executeTrade,
  getStandings,
  getTeamPayroll,
  godModeAutoPlaySeasons,
  godModeBulkAddFreeAgents,
  godModeBulkRelease,
  godModeEditPlayer,
  godModeEditTeam,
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
import { simRemainingWorlds, simWorldsGame, simWorldsSeries } from './engine/international';
import { recordPuzzleReward } from './engine/puzzles';
import { addMissingClubs, declineClubs } from './engine/expansion';
import { spendDevMomentumToken } from './engine/quests';
import {
  BootResult,
  createNewSlotId,
  deleteLeagueSlot,
  findLeagueFileProblem,
  hydrateLeague,
  LeagueSlotMeta,
  listLeagueSlots,
  loadLeague,
  loadTheme,
  saveLeague,
  saveTheme,
  setActiveLeagueSlotId,
} from './engine/storage';
import { canQuickSim } from './utils/shortcuts';
import { LeagueState, PHASE_LABELS } from './types';
import { exportTextFile, toFileSlug } from './utils/exportFile';
import { LeagueUpgradeCards } from './components/LeagueUpgradeCards';
import { TeamLogo } from './components/TeamLogo';
import { QuickPlayerModal } from './components/QuickPlayerModal';
import {
  CelebrationModalData,
  CelebrationOverlay,
  ToastBanner,
} from './components/CelebrationOverlay';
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
import { PowerRankingsView } from './views/PowerRankingsView';
import { PuzzlesView } from './views/PuzzlesView';
import { WorldsView } from './views/WorldsView';

type ViewId =
  | 'dashboard'
  | 'roster'
  | 'development'
  | 'team_history'
  | 'watch_list'
  | 'standings'
  | 'power_rankings'
  | 'playoffs'
  | 'worlds'
  | 'schedule'
  | 'game'
  | 'player'
  | 'compare'
  | 'awards'
  | 'lore'
  | 'puzzles'
  | 'quests'
  | 'free_agents'
  | 'trade'
  | 'god_mode';

interface ParsedRoute {
  view: ViewId;
  tid?: number;
  pid?: number;
  gid?: number;
  live?: boolean;
  comparePids?: number[];
}

const VALID_VIEWS = new Set<ViewId>([
  'dashboard',
  'roster',
  'development',
  'team_history',
  'watch_list',
  'standings',
  'power_rankings',
  'playoffs',
  'worlds',
  'schedule',
  'game',
  'player',
  'compare',
  'awards',
  'lore',
  'puzzles',
  'quests',
  'free_agents',
  'trade',
  'god_mode',
]);

function parseHashRoute(hash: string, fallbackTid: number): ParsedRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  if (!cleaned) return { view: 'dashboard' };
  const [pathPart, queryPart] = cleaned.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const rawView = (parts[0] ?? 'dashboard').replace(/-/g, '_') as ViewId;
  const view: ViewId = VALID_VIEWS.has(rawView) ? rawView : 'dashboard';
  const param = parts[1];
  const params = new URLSearchParams(queryPart ?? '');

  if (view === 'roster' || view === 'team_history') {
    const tid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : fallbackTid;
    return { view, tid };
  }
  if (view === 'player') {
    const pid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : undefined;
    return { view, pid };
  }
  if (view === 'game') {
    const gid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : undefined;
    return { view, gid, live: params.get('live') === '1' };
  }
  if (view === 'compare' && param) {
    const ids = param
      .split(',')
      .map((s) => Number(s))
      .filter((n) => Number.isFinite(n) && n > 0)
      .slice(0, 4);
    return { view, comparePids: ids };
  }
  return { view };
}

function buildHashUrl(route: ParsedRoute): string {
  const slug = route.view.replace(/_/g, '-');
  if ((route.view === 'roster' || route.view === 'team_history') && route.tid !== undefined) {
    return `#/${slug}/${route.tid}`;
  }
  if (route.view === 'player' && route.pid !== undefined) {
    return `#/${slug}/${route.pid}`;
  }
  if (route.view === 'game' && route.gid !== undefined) {
    return `#/${slug}/${route.gid}${route.live ? '?live=1' : ''}`;
  }
  if (route.view === 'compare' && route.comparePids && route.comparePids.length > 0) {
    return `#/${slug}/${route.comparePids.join(',')}`;
  }
  return `#/${slug}`;
}

export default function App({ boot }: { boot: BootResult }) {
  const [activeSlotId, setActiveSlotId] = useState<string>(boot.slotId);
  const [state, setState] = useState<LeagueState>(boot.state);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(boot.loadError ?? null);
  const [leagueSlots, setLeagueSlots] = useState<LeagueSlotMeta[]>(() => listLeagueSlots());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());

  const initialRoute = useMemo(
    () => parseHashRoute(window.location.hash, state.userTid),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [view, setView] = useState<ViewId>(initialRoute.view);
  const [selectedTid, setSelectedTid] = useState<number>(initialRoute.tid ?? state.userTid);
  const [selectedPid, setSelectedPid] = useState<number>(
    initialRoute.pid ?? state.players[0]?.pid ?? 1
  );
  const [selectedGid, setSelectedGid] = useState<number | null>(initialRoute.gid ?? null);
  const [autoPlayLive, setAutoPlayLive] = useState<boolean>(Boolean(initialRoute.live));
  const [comparePids, setComparePids] = useState<number[]>(initialRoute.comparePids ?? []);
  const [playMenuOpen, setPlayMenuOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [toast, setToast] = useState<ToastBanner | null>(null);
  const [celebrationModal, setCelebrationModal] = useState<CelebrationModalData | null>(null);
  const [resignModalOpen, setResignModalOpen] = useState(false);
  const [quickScoutPid, setQuickScoutPid] = useState<number | null>(null);
  const [tickerCollapsed, setTickerCollapsed] = useState<boolean>(
    () => localStorage.getItem('lolsim_ticker_collapsed') === '1'
  );
  const playMenuRef = useRef<HTMLDivElement>(null);
  const tickerRef = useRef<HTMLDivElement>(null);

  const toggleTickerCollapsed = () => {
    setTickerCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('lolsim_ticker_collapsed', next ? '1' : '0');
      return next;
    });
  };

  const showToast = useCallback(
    (kind: ToastBanner['kind'], title: string, subtitle: string, accentColor?: string) => {
      setToast({ id: Date.now(), kind, title, subtitle, accentColor });
    },
    []
  );

  // Sync browser Back/Forward hash navigation cleanly
  const pushRoute = useCallback((route: ParsedRoute) => {
    const nextHash = buildHashUrl(route);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    setView(route.view);
    if (route.tid !== undefined) setSelectedTid(route.tid);
    if (route.pid !== undefined) setSelectedPid(route.pid);
    if (route.gid !== undefined) setSelectedGid(route.gid);
    setAutoPlayLive(Boolean(route.live));
    if (route.comparePids !== undefined) setComparePids(route.comparePids);
    setMobileSidebarOpen(false);
    setPlayMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#/dashboard');
    }
    const onHashChange = () => {
      const parsed = parseHashRoute(window.location.hash, state.userTid);
      setView(parsed.view);
      if (parsed.tid !== undefined) setSelectedTid(parsed.tid);
      if (parsed.pid !== undefined) setSelectedPid(parsed.pid);
      if (parsed.gid !== undefined) setSelectedGid(parsed.gid);
      setAutoPlayLive(Boolean(parsed.live));
      if (parsed.comparePids !== undefined) setComparePids(parsed.comparePids);
      setMobileSidebarOpen(false);
      setPlayMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [state.userTid]);

  useEffect(() => {
    void saveLeague(state, activeSlotId).then((res) => {
      if (res.ok && res.superseded) return;
      setSaveError(res.ok ? null : res.error);
      setLeagueSlots(listLeagueSlots());
    });
  }, [state, activeSlotId]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (mobileSidebarOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileSidebarOpen]);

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
    const tid =
      teamId !== undefined
        ? teamId
        : v === 'roster' || v === 'team_history'
          ? state.userTid
          : undefined;
    pushRoute({ view: v, tid });
  };

  const openPlayer = (pid: number) => {
    pushRoute({ view: 'player', pid });
  };

  const openGame = (gid: number, live = false) => {
    pushRoute({ view: 'game', gid, live });
  };

  const addComparePlayer = (pid: number) => {
    const next = [...comparePids.filter((id) => id !== pid), pid].slice(-4);
    pushRoute({ view: 'compare', comparePids: next });
  };

  const openCompareList = (pids: number[]) => {
    pushRoute({ view: 'compare', comparePids: pids.slice(0, 4) });
  };

  const handleSimResultNavigation = useCallback(
    (prev: LeagueState, next: LeagueState, openUserGameOnSingleDay: boolean) => {
      const ordinal = (n: number) =>
        n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;

      if (prev.phase !== 'PLAYOFFS' && next.phase === 'PLAYOFFS') {
        const standings = getStandings(next);
        const rank = standings.findIndex((t) => t.tid === next.userTid) + 1;
        const myTeam = standings[rank - 1];
        const qualified = rank >= 1 && rank <= 6;
        setCelebrationModal({
          kind: 'playoff_qual',
          title: `Season ${next.season} Regular Season Complete!`,
          subtitle: qualified
            ? `You finished ${ordinal(rank)} (${myTeam.wins}-${myTeam.losses}) — Qualified as #${rank} Seed!`
            : `You finished ${ordinal(rank)} (${myTeam?.wins ?? 0}-${myTeam?.losses ?? 0}) — Missed Playoffs`,
          detail:
            rank <= 2
              ? 'Top-2 finish! You earned a First-Round Bye straight into the Semifinals.'
              : qualified
                ? 'Your squad punched its ticket to the Best-of-5 Quarterfinals!'
                : 'Your season ended early—follow the bracket in Spectator Mode or sim ahead to the offseason.',
          qualified,
          accentColor: qualified ? '#22a055' : '#d97706',
          actionLabel: 'Open Playoffs Bracket',
          onAction: () => pushRoute({ view: 'playoffs' }),
        });
        pushRoute({ view: 'playoffs' });
        return;
      }

      if (prev.phase !== 'WORLDS' && next.phase === 'WORLDS') {
        const latestAwd = next.awards[next.awards.length - 1];
        const champ = next.teams.find((t) => t.tid === latestAwd?.championTid);
        const userWonTitle = latestAwd?.championTid === next.userTid;
        const userInWorlds = next.worlds?.participants.some((p) => p.tid === next.userTid);
        setCelebrationModal({
          kind: 'champion',
          title: userWonTitle
            ? `SEASON ${next.season} CHAMPIONS!`
            : `${champ?.name ?? 'Champion'} Wins Season ${next.season}!`,
          subtitle: userInWorlds
            ? `You Qualified for Worlds ${next.season}!`
            : `Worlds ${next.season} 8-Team Bracket Is Set`,
          detail: latestAwd?.finalsMvp
            ? `Finals MVP: ${latestAwd.finalsMvp.ign}. Now the Top 3 PRL teams take on LCK, LPL, LEC, and PCS champions!`
            : 'Top 3 regional teams advance to the 8-team Worlds knockout bracket!',
          qualified: Boolean(userWonTitle || userInWorlds),
          accentColor: userWonTitle ? '#eab308' : '#2563eb',
          actionLabel: 'Open Worlds Bracket',
          onAction: () => pushRoute({ view: 'worlds' }),
        });
        pushRoute({ view: 'worlds' });
        return;
      }

      if (prev.phase !== 'RESIGNING' && next.phase === 'RESIGNING') {
        const expiring = next.players.filter(
          (p) => p.tid === next.userTid && p.contract.exp <= next.season
        );
        if (expiring.length > 0 && !next.settings.spectatorMode) {
          setResignModalOpen(true);
        }
        pushRoute({ view: 'awards' });
        return;
      }

      if (openUserGameOnSingleDay && next.games.length > prev.games.length) {
        const newGames = next.games.slice(prev.games.length);
        const userGame = [...newGames]
          .reverse()
          .find((g) => g.blue.tid === next.userTid || g.red.tid === next.userTid);
        if (userGame) {
          pushRoute({ view: 'game', gid: userGame.gid, live: false });
        }
      }
    },
    [pushRoute]
  );

  const handleSimNextDay = useCallback(() => {
    const next = simNextDay(state);
    setState(next);
    setPlayMenuOpen(false);
    handleSimResultNavigation(state, next, true);
  }, [state, handleSimResultNavigation]);

  const handleLiveSimNextGame = useCallback(() => {
    const next = simNextDay(state);
    setState(next);
    setPlayMenuOpen(false);
    if (next.games.length > state.games.length) {
      const newGames = next.games.slice(state.games.length);
      const userGame = [...newGames]
        .reverse()
        .find((g) => g.blue.tid === next.userTid || g.red.tid === next.userTid);
      const target = userGame ?? newGames[newGames.length - 1];
      if (target) {
        pushRoute({ view: 'game', gid: target.gid, live: true });
        return;
      }
    }
    handleSimResultNavigation(state, next, false);
  }, [state, pushRoute, handleSimResultNavigation]);

  const handleSimDays = useCallback(
    (n: number) => {
      const next = simDays(state, n);
      setState(next);
      setPlayMenuOpen(false);
      handleSimResultNavigation(state, next, false);
    },
    [state, handleSimResultNavigation]
  );

  const handleSimToPhaseEnd = useCallback(() => {
    const next = simToPhaseEnd(state);
    setState(next);
    setPlayMenuOpen(false);
    handleSimResultNavigation(state, next, false);
  }, [state, handleSimResultNavigation]);

  const handleSimToSeasonEnd = useCallback(() => {
    let cur = state;
    let guard = 0;
    while (
      (cur.phase === 'PRESEASON' ||
        cur.phase === 'REGULAR_SEASON' ||
        cur.phase === 'PLAYOFFS' ||
        cur.phase === 'WORLDS') &&
      guard < 80
    ) {
      cur = cur.phase === 'WORLDS' ? simRemainingWorlds(cur) : simToPhaseEnd(cur);
      guard++;
    }
    setState(cur);
    setPlayMenuOpen(false);
    const expiring = cur.players.filter(
      (p) => p.tid === cur.userTid && p.contract.exp <= cur.season
    );
    if (cur.phase === 'RESIGNING' && expiring.length > 0 && !cur.settings.spectatorMode) {
      setResignModalOpen(true);
    }
    pushRoute({ view: 'awards' });
  }, [state, pushRoute]);

  const handleAdvancePhase = useCallback(() => {
    const next = advancePhase(state);
    setState(next);
    setPlayMenuOpen(false);
    handleSimResultNavigation(state, next, false);
  }, [state, handleSimResultNavigation]);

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
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }

      const popupOpen = resignModalOpen || celebrationModal !== null || quickScoutPid !== null;
      const allowed = canQuickSim({ phase: state.phase, repeat: e.repeat, popupOpen });

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (allowed) handleSimNextDay();
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (!allowed) return;
        if (state.phase === 'REGULAR_SEASON') handleSimDays(6);
        else handleSimNextDay();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [
    handleSimNextDay,
    handleSimDays,
    state.phase,
    resignModalOpen,
    celebrationModal,
    quickScoutPid,
  ]);

  const handleSimPlayoffGame = (seriesId: string, openLive = false) => {
    const res = simPlayoffGame(state, seriesId);
    setState(res.nextState);
    if (openLive && res.game) {
      openGame(res.game.gid, true);
    }
  };

  const handleSimPlayoffSeries = (seriesId: string) => {
    setState((prev) => {
      let cur = prev;
      for (let i = 0; i < 5; i++) {
        const ser = cur.playoffs.find((s) => s.id === seriesId);
        if (!ser || ser.winnerTid !== undefined) break;
        const res = simPlayoffGame(cur, seriesId);
        cur = res.nextState;
      }
      return cur;
    });
  };

  const handleToggleWatch = (pid: number) => {
    setState((prev) => ({
      ...prev,
      players: prev.players.map((p) => (p.pid === pid ? { ...p, watch: !p.watch } : p)),
    }));
  };

  const handleExportLeague = () => {
    const filename = `lolsim-${toFileSlug(state.name)}-s${state.season}.json`;
    exportTextFile(filename, JSON.stringify(state)).catch((err: unknown) => {
      showToast(
        'info',
        'Export failed',
        err instanceof Error ? err.message : 'Could not save the league file.',
        '#dc3545'
      );
    });
  };

  const handleImportLeague = (json: string): { ok: boolean; error?: string } => {
    try {
      const parsed: unknown = JSON.parse(json);
      const problem = findLeagueFileProblem(parsed);
      if (problem) return { ok: false, error: problem };
      const imported = hydrateLeague(parsed as LeagueState);
      setState(imported);
      setSelectedTid(imported.userTid);
      setSelectedPid(imported.players[0].pid);
      setSelectedGid(null);
      setComparePids([]);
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
    pushRoute({ view: 'dashboard' });
  };

  /** True if the current league is safely saved, or the user agrees to lose what isn't. */
  const canLeaveLeague = async (): Promise<boolean> => {
    const res = await saveLeague(state, activeSlotId);
    return (
      res.ok ||
      window.confirm(
        `"${state.name}" could not be saved (${res.error}). If you leave it now, everything since its last save is lost.\n\nPress Cancel to stay and export a backup first, or OK to leave anyway.`
      )
    );
  };

  /** Open another save slot. If it can't be read, stay in the current league and say so. */
  const openLeagueSlot = async (slotId: string): Promise<boolean> => {
    const res = await loadLeague(slotId);
    if (res.status !== 'ok') {
      const name = leagueSlots.find((s) => s.id === slotId)?.name ?? 'That save';
      const reason = res.status === 'failed' ? res.error : 'No saved data was found.';
      setLoadError(`"${name}" could not be opened (${reason}). It has not been changed.`);
      return false;
    }
    const loaded = res.state;
    setLoadError(null);
    setActiveLeagueSlotId(slotId);
    setActiveSlotId(slotId);
    setState(loaded);
    setSelectedTid(loaded.userTid);
    setSelectedPid(loaded.players[0]?.pid ?? 1);
    setSelectedGid(null);
    setComparePids([]);
    pushRoute({ view: 'dashboard' });
    return true;
  };

  const handleSwitchLeagueSlot = async (slotId: string): Promise<boolean> =>
    (await canLeaveLeague()) && (await openLeagueSlot(slotId));

  const handleCreateLeagueSlot = async (name: string, userTid: number): Promise<boolean> => {
    if (!(await canLeaveLeague())) return false;
    const newId = createNewSlotId();
    const fresh = createNewLeague({ name: name.trim() || 'Premier Rift League', userTid });
    setActiveLeagueSlotId(newId);
    setActiveSlotId(newId);
    setState(fresh);
    setSelectedTid(userTid);
    setSelectedPid(fresh.players[0]?.pid ?? 1);
    setSelectedGid(null);
    setComparePids([]);
    pushRoute({ view: 'dashboard' });
    return true;
  };

  const handleCloneLeagueSlot = () => {
    const newId = createNewSlotId();
    const copy: LeagueState = structuredClone(state);
    copy.name = `${state.name} (Copy)`;
    setActiveLeagueSlotId(newId);
    setActiveSlotId(newId);
    setState(copy);
  };

  const handleDeleteLeagueSlot = async (slotId: string) => {
    // Leave the slot before deleting it, so autosave can't write it back
    if (slotId === activeSlotId) {
      const nextId = leagueSlots.find((s) => s.id !== slotId)?.id;
      if (!nextId || !(await openLeagueSlot(nextId))) return;
    }
    await deleteLeagueSlot(slotId);
    setLeagueSlots(listLeagueSlots());
  };

  const seasonDaySummary = useMemo(() => {
    if (state.phase === 'REGULAR_SEASON') {
      const regDays = new Set(state.schedule.filter((s) => !s.playoffs).map((s) => s.day));
      const remainingDays = new Set(
        state.schedule.filter((s) => !s.playoffs && !s.played).map((s) => s.day)
      );
      const total = regDays.size || 18;
      const left = remainingDays.size;
      return `Day ${state.day}/${total} (${left}d left)`;
    }
    if (state.phase === 'PLAYOFFS') {
      const remainingSeries = state.playoffs.filter((s) => s.winnerTid === undefined).length;
      return `${remainingSeries} series left`;
    }
    if (state.phase === 'WORLDS') {
      const remainingSeries =
        state.worlds?.series.filter((s) => !s.winnerId).length ?? 0;
      return `${remainingSeries} series left`;
    }
    if (state.phase === 'PRESEASON') {
      return `${2 * (state.teams.length - 1)}d season ready`;
    }
    return `Offseason`;
  }, [state.phase, state.schedule, state.day, state.playoffs, state.worlds, state.teams.length]);

  // Mask live-watched game score in ticker so watching a game doesn't spoil the final result!
  const [liveRevealedGid, setLiveRevealedGid] = useState<number | null>(null);
  const spoilerHiddenGid =
    view === 'game' && autoPlayLive && selectedGid !== liveRevealedGid ? selectedGid : null;
  const spoilerGame =
    spoilerHiddenGid !== null ? state.games.find((g) => g.gid === spoilerHiddenGid) : undefined;

  /** A team's record, leaving out the game being watched live until it finishes. */
  const shownRecord = (team: { tid: number; wins: number; losses: number }): string => {
    const g = spoilerGame;
    const counted =
      g && !g.playoffs && g.season === state.season && (g.blue.tid === team.tid || g.red.tid === team.tid);
    const won = counted && g.winnerTid === team.tid;
    return `${team.wins - (won ? 1 : 0)}-${team.losses - (counted && !won ? 1 : 0)}`;
  };

  const shownPhase = !spoilerGame
    ? state.phase
    : !spoilerGame.playoffs
      ? 'REGULAR_SEASON'
      : state.playoffs.some((s) => s.gids.includes(spoilerGame.gid))
        ? 'PLAYOFFS'
        : 'WORLDS';

  const scrollTicker = (dir: -1 | 1) => {
    if (tickerRef.current) {
      tickerRef.current.scrollBy({ left: dir * 320, behavior: 'smooth' });
    }
  };

  const navItems: {
    section: string;
    items: { id: ViewId; label: string; icon: typeof Home; god?: boolean; badge?: number }[];
  }[] = [
    {
      section: 'League',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: Home },
        { id: 'standings', label: 'Standings & Stats', icon: Trophy },
        { id: 'power_rankings', label: 'Power Rankings', icon: BarChart3 },
        { id: 'playoffs', label: 'Playoffs Bracket', icon: Crown },
        { id: 'worlds', label: 'Worlds Championship', icon: Globe },
        { id: 'schedule', label: 'Schedule & Games', icon: Calendar },
        { id: 'awards', label: 'Awards & History', icon: Award },
        { id: 'lore', label: 'GOAT & Dream Matchups', icon: Swords },
        { id: 'puzzles', label: 'History Puzzles & Trivia', icon: Puzzle },
      ],
    },
    {
      section: 'Team & Roster',
      items: [
        { id: 'roster', label: 'Roster', icon: Users },
        { id: 'development', label: 'Development & Scrims', icon: TrendingUp },
        { id: 'quests', label: 'Rivalries & Quests', icon: Flame },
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
            title="Play / Simulate (Alt+P menu · S = Sim 1 Day · Alt+W = Sim 6 Days)"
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
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}><span className="hint-mouse">[S] </span>+1d</span>
                  </button>
                  <button onClick={handleLiveSimNextGame}>
                    <span>Live Sim Next Game</span>
                    <span style={{ fontSize: 11, color: 'var(--accent-blue)', fontWeight: 700 }}>LIVE</span>
                  </button>
                  <button onClick={() => handleSimDays(3)}>
                    <span>Sim 3 Match Days</span>
                    <span>+3d</span>
                  </button>
                  <button onClick={() => handleSimDays(6)}>
                    <span>Sim 6 Match Days</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}><span className="hint-mouse">[Alt+W] </span>+6d</span>
                  </button>
                  <button onClick={handleSimToPhaseEnd}>
                    <span>Sim to Playoffs</span>
                    <span>⚡</span>
                  </button>
                  <button onClick={handleSimToSeasonEnd}>
                    <span>End Season (to Awards)</span>
                    <span>🏅</span>
                  </button>
                </>
              )}
              {state.phase === 'PLAYOFFS' && (
                <>
                  <button onClick={handleSimNextDay}>
                    <span>Sim Next Playoff Game Day</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}><span className="hint-mouse">[S] </span>+1g</span>
                  </button>
                  <button onClick={handleLiveSimNextGame}>
                    <span>Live Sim Next Playoff Game</span>
                    <span style={{ fontSize: 11, color: 'var(--accent-blue)', fontWeight: 700 }}>LIVE</span>
                  </button>
                  <button onClick={handleSimToPhaseEnd}>
                    <span>Sim Remaining Playoffs</span>
                    <span>🏆</span>
                  </button>
                  <button onClick={handleSimToSeasonEnd}>
                    <span>End Season (to Awards)</span>
                    <span>🏅</span>
                  </button>
                  <button onClick={() => navigate('playoffs')}>
                    <span>Open Bracket (Watch Live)</span>
                    <span>👀</span>
                  </button>
                </>
              )}
              {state.phase === 'WORLDS' && (
                <>
                  <button onClick={handleSimNextDay}>
                    <span>Sim Next Worlds Game Day</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}><span className="hint-mouse">[S] </span>+1g</span>
                  </button>
                  <button
                    onClick={() => {
                      const next = simRemainingWorlds(state);
                      setState(next);
                      setPlayMenuOpen(false);
                      handleSimResultNavigation(state, next, false);
                    }}
                  >
                    <span>End Season (Sim Worlds → Awards)</span>
                    <span>🏅</span>
                  </button>
                  <button onClick={() => navigate('worlds')}>
                    <span>Open Worlds Bracket</span>
                    <span>👀</span>
                  </button>
                </>
              )}
              {state.phase === 'RESIGNING' && (
                <>
                  <button
                    onClick={() => {
                      setResignModalOpen(true);
                      setPlayMenuOpen(false);
                    }}
                  >
                    <span>Re-Sign Expiring Contracts</span>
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
            S{state.season} · {PHASE_LABELS[shownPhase]}
          </strong>
          <span>
            {userTeam.abbrev} ({shownRecord(userTeam)}) ·{' '}
            {spoilerGame ? 'Watching live' : seasonDaySummary}
          </span>
        </div>

        <div className="topbar-spacer" />

        {state.settings.enabled && (
          <button
            className="badge god-badge topbar-god-pill"
            onClick={() => navigate('god_mode')}
            title="God Mode is Active"
          >
            <span className="god-pill-full">GOD MODE</span>
            <span className="god-pill-short">GOD</span>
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
        <div className="sidebar-mobile-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <TeamLogo
              abbrev={userTeam.abbrev}
              color={userTeam.color}
              secondaryColor={userTeam.secondaryColor}
              icon={userTeam.icon}
              size={22}
            />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 13,
                  color: '#fff',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {userTeam.name}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-sidebar-muted)' }}>
                Season {state.season} · ${userTeam.cash}K
              </div>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-quick-tools-btn"
            onClick={() => navigate('god_mode')}
            title="God Mode, Save Slots & League Config"
          >
            <Shield size={13} />
            <span>Tools</span>
          </button>
        </div>

        {navItems.map((group) => (
          <div key={group.section}>
            <div className="sidebar-section-title">{group.section}</div>
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  className={`sidebar-link ${view === item.id ? 'active' : ''} ${item.god ? 'god-mode' : ''}`}
                  onClick={() => navigate(item.id)}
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
        <div className="sidebar-version">Version {__APP_VERSION__}</div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        {saveError && (
          <div role="alert" style={{ padding: '10px 12px', background: '#b91c1c', color: '#fff', fontSize: 13 }}>
            <strong>Your league is not being saved.</strong> Anything you do now will be lost when you
            close LoLSim. Export a backup before you close it. ({saveError}){' '}
            <button type="button" className="btn btn-sm" onClick={() => void handleExportLeague()}>
              Export backup
            </button>
          </div>
        )}
        {loadError && (
          <div role="alert" style={{ padding: '10px 12px', background: '#92400e', color: '#fff', fontSize: 13 }}>
            {loadError}{' '}
            <button type="button" className="btn btn-sm" onClick={() => setLoadError(null)}>
              Dismiss
            </button>
          </div>
        )}
        {/* Recent Games Score Ticker (Collapsible BBGM-style!) */}
        {recentGames.length > 0 && (
          tickerCollapsed ? (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '3px 12px',
                background: 'var(--bg-surface)',
                borderBottom: '1px solid var(--border)',
                fontSize: 11.5,
                color: 'var(--text-muted)',
              }}
            >
              <span>Recent Games Ticker (Hidden)</span>
              <button type="button" className="btn btn-sm" style={{ minHeight: 24, padding: '2px 8px' }} onClick={toggleTickerCollapsed}>
                Show Ticker ▾
              </button>
            </div>
          ) : (
            <div className="score-ticker-wrap" aria-label="Recent Games">
              <button
                type="button"
                className="btn btn-sm ticker-arrow-btn"
                style={{ border: 'none', borderRadius: 0, minHeight: 44 }}
                onClick={() => scrollTicker(-1)}
                aria-label="Scroll Ticker Left"
              >
                <ChevronLeft size={15} />
              </button>
              <div className="score-ticker" ref={tickerRef}>
                {recentGames.map((g) => {
                  const blueT = teamById.get(g.blue.tid);
                  const redT = teamById.get(g.red.tid);
                  const isUser = g.blue.tid === state.userTid || g.red.tid === state.userTid;
                  const userWon = isUser && g.winnerTid === state.userTid;
                  const hidden = spoilerHiddenGid === g.gid;
                  const userOutcomeClass =
                    !hidden && isUser ? (userWon ? 'user-win' : 'user-loss') : '';

                  return (
                    <div
                      key={g.gid}
                      className={`ticker-card ${isUser ? 'user-game' : ''} ${userOutcomeClass}`}
                      onClick={() => openGame(g.gid, false)}
                    >
                      <div className={`ticker-row ${!hidden && g.blue.won ? 'winner' : ''}`}>
                        <span className="ticker-team-cell">
                          <TeamLogo
                            abbrev={blueT?.abbrev ?? 'BLU'}
                            color={blueT?.color ?? '#2563eb'}
                            secondaryColor={blueT?.secondaryColor}
                            icon={blueT?.icon}
                            size={16}
                          />
                          <span>{blueT?.abbrev ?? 'BLU'}</span>
                          {blueT && (
                            <span className="ticker-rec">
                              ({shownRecord(blueT)})
                            </span>
                          )}
                          {!hidden && g.blue.won && <span className="ticker-win-pill">W</span>}
                        </span>
                        <span>{hidden ? '—' : g.blue.kills}</span>
                      </div>
                      <div className={`ticker-row ${!hidden && g.red.won ? 'winner' : ''}`} style={{ marginTop: 2 }}>
                        <span className="ticker-team-cell">
                          <TeamLogo
                            abbrev={redT?.abbrev ?? 'RED'}
                            color={redT?.color ?? '#dc2626'}
                            secondaryColor={redT?.secondaryColor}
                            icon={redT?.icon}
                            size={16}
                          />
                          <span>{redT?.abbrev ?? 'RED'}</span>
                          {redT && (
                            <span className="ticker-rec">
                              ({shownRecord(redT)})
                            </span>
                          )}
                          {!hidden && g.red.won && <span className="ticker-win-pill">W</span>}
                        </span>
                        <span>{hidden ? '—' : g.red.kills}</span>
                      </div>
                      <div className="ticker-sub">
                        <span>
                          {hidden
                            ? 'LIVE WATCHING'
                            : `${g.playoffs ? `${g.roundName} G${g.gameNumber}` : `Day ${g.day}`} · ${g.durationMin}m`}
                        </span>
                        {isUser && (
                          <span
                            className="ticker-you-pill"
                            style={
                              !hidden
                                ? {
                                    background: userWon
                                      ? 'var(--accent-green)'
                                      : 'var(--accent-red)',
                                  }
                                : undefined
                            }
                          >
                            {hidden ? 'YOURS' : userWon ? 'YOUR W' : 'YOUR L'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn btn-sm ticker-arrow-btn"
                style={{ border: 'none', borderRadius: 0, minHeight: 44 }}
                onClick={() => scrollTicker(1)}
                aria-label="Scroll Ticker Right"
              >
                <ChevronRight size={15} />
              </button>
              <button
                type="button"
                className="btn btn-sm ticker-collapse-btn"
                style={{ border: 'none', borderLeft: '1px solid var(--border)', borderRadius: 0, minHeight: 44, fontSize: 11 }}
                onClick={toggleTickerCollapsed}
                title="Collapse Score Ticker"
                aria-label="Collapse Score Ticker"
              >
                ▴
              </button>
            </div>
          )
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
              upgradeCards={
                <LeagueUpgradeCards
                  state={state}
                  onAddClubs={(pids) => setState((prev) => addMissingClubs(prev, pids))}
                  onDeclineClubs={() => setState(declineClubs)}
                  onRebalance={(accept) =>
                    setState((prev) => ({
                      ...(accept ? rebalanceExistingLeagueRatings(prev) : prev),
                      rebalanceOffer: false,
                    }))
                  }
                />
              }
            />
          )}

          {view === 'roster' && (
            <RosterView
              state={state}
              selectedTid={selectedTid}
              onSelectTid={(tid) => pushRoute({ view: 'roster', tid })}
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
              onAutoSortRoster={(tid) => setState((prev) => autoSortTeamRoster(prev, tid))}
              onNavigate={navigate}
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
              onQuickScoutPlayer={setQuickScoutPid}
            />
          )}

          {view === 'power_rankings' && (
            <PowerRankingsView
              state={state}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {view === 'lore' && (
            <LoreAndDreamView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {view === 'puzzles' && (
            <PuzzlesView
              state={state}
              onRecordPuzzleReward={(puzzleId, points, cashK, pieces) =>
                setState((prev) => recordPuzzleReward(prev, puzzleId, points, cashK, pieces))
              }
              onSelectPlayer={openPlayer}
            />
          )}

          {view === 'quests' && (
            <QuestsView
              state={state}

              onSpendToken={(pid) => setState((prev) => spendDevMomentumToken(prev, pid))}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onSelectGame={(gid) => openGame(gid, false)}
            />
          )}

          {(view === 'team_history' || view === 'watch_list') && (
            <TeamHistoryView
              key={view}
              state={state}
              initialTab={view === 'watch_list' ? 'watch' : 'players'}
              selectedTid={selectedTid}
              onSelectTid={(tid) => pushRoute({ view: 'team_history', tid })}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
            />
          )}

          {view === 'playoffs' && (
            <PlayoffsView
              state={state}
              onSimPlayoffGame={handleSimPlayoffGame}
              onSimSeries={handleSimPlayoffSeries}
              onSimNextDay={handleSimNextDay}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {view === 'worlds' && (
            <WorldsView
              state={state}
              onSimWorldsGame={(seriesId) =>
                setState((prev) => simWorldsGame(prev, seriesId).nextState)
              }
              onSimWorldsSeries={(seriesId) =>
                setState((prev) => simWorldsSeries(prev, seriesId))
              }
              onSimRemainingWorlds={() => setState((prev) => simRemainingWorlds(prev))}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {view === 'schedule' && (
            <ScheduleView
              state={state}
              onSelectGame={(gid) => openGame(gid, false)}
              onSimNextDay={handleSimNextDay}
              onSelectTeam={(tid) => navigate('roster', tid)}
            />
          )}

          {view === 'game' && (
            <GameView
              state={state}
              gid={selectedGid}
              autoPlayLive={autoPlayLive}
              onLiveFinished={setLiveRevealedGid}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectPlayer={openPlayer}
              onBack={() => window.history.back()}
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
              onUpdatePids={(pids) => pushRoute({ view: 'compare', comparePids: pids })}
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
                const target = state.players.find((p) => p.pid === pid);
                const res = signFreeAgent(state, state.userTid, pid, amount, years);
                if (res.ok) {
                  setState(res.state);
                  const signed = res.state.players.find((p) => p.pid === pid);
                  if (target && signed) {
                    showToast(
                      'signing',
                      `${target.tid === state.userTid ? 'RE-SIGNED' : 'SIGNED'}: ${signed.ign}!`,
                      `${userTeam.name} · ${signed.role} (${signed.ratings.ovr} OVR) · $${signed.contract.amount}K/yr`,
                      userTeam.color
                    );
                  }
                }
                return { ok: res.ok, error: res.error };
              }}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
              onQuickScoutPlayer={setQuickScoutPid}
            />
          )}

          {view === 'trade' && (
            <TradeView
              state={state}
              onExecuteTrade={(partnerTid, userGives, partnerGives) => {
                const res = executeTrade(state, state.userTid, partnerTid, userGives, partnerGives);
                if (res.ok) {
                  setState(res.state);
                  const partner = state.teams.find((t) => t.tid === partnerTid);
                  showToast(
                    'trade',
                    'TRADE COMPLETE!',
                    `${userTeam.abbrev} & ${partner?.abbrev ?? 'Partner'} swapped ${userGives.length + partnerGives.length} player(s).`,
                    '#2563eb'
                  );
                }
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
              activeSlotId={activeSlotId}
              leagueSlots={leagueSlots}
              onSwitchLeagueSlot={handleSwitchLeagueSlot}
              onCreateLeagueSlot={handleCreateLeagueSlot}
              onCloneLeagueSlot={handleCloneLeagueSlot}
              onDeleteLeagueSlot={handleDeleteLeagueSlot}
              onEditTeam={(tid, patch) => setState((prev) => godModeEditTeam(prev, tid, patch))}
              onAutoPlaySeasons={(count) => {
                const next = godModeAutoPlaySeasons(state, count);
                setState(next);
                showToast(
                  'info',
                  `Auto-Played ${count} Season${count > 1 ? 's' : ''}!`,
                  `Now at Season ${next.season} (${PHASE_LABELS[next.phase]}).`,
                  '#6f42c1'
                );
              }}
            />
          )}
        </main>
      </div>

      {/* Animated Signing Toasts, Season End / Qualification Celebrations & Re-Sign Contracts Event */}
      <CelebrationOverlay
        toast={toast}
        onDismissToast={() => setToast(null)}
        modal={celebrationModal}
        onDismissModal={() => setCelebrationModal(null)}
        resignModalOpen={resignModalOpen}
        expiringPlayers={state.players.filter(
          (p) => p.tid === state.userTid && p.contract.exp <= state.season
        )}
        userTeam={userTeam}
        minContract={state.settings.minContract}
        maxContract={state.settings.maxContract}
        payroll={getTeamPayroll(state, state.userTid)}
        salaryCap={state.settings.salaryCap}
        onResignPlayer={(pid) => {
          const res = signFreeAgent(state, state.userTid, pid);
          if (res.ok) {
            setState(res.state);
            const signed = res.state.players.find((p) => p.pid === pid);
            if (signed) {
              showToast(
                'signing',
                `RE-SIGNED: ${signed.ign}!`,
                `Locked in through S${signed.contract.exp} ($${signed.contract.amount}K/yr)`,
                userTeam.color
              );
            }
          }
        }}
        onProceedToFA={handleAdvancePhase}
        onCloseResignModal={() => setResignModalOpen(false)}
      />

      {/* BBGM-style Quick-Peek Player Scout Modal */}
      <QuickPlayerModal
        state={state}
        pid={quickScoutPid}
        onClose={() => setQuickScoutPid(null)}
        onOpenProfile={openPlayer}
        onCompare={addComparePlayer}
        onToggleWatch={handleToggleWatch}
      />

      {/* Mobile Bottom App Tab Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`mobile-bottom-btn ${view === 'dashboard' ? 'active' : ''}`}
          onClick={() => navigate('dashboard')}
        >
          <Home size={18} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-btn ${view === 'roster' ? 'active' : ''}`}
          onClick={() => navigate('roster')}
        >
          <Users size={18} />
          <span>Roster</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-btn ${view === 'playoffs' || view === 'worlds' ? 'active' : ''}`}
          onClick={() => navigate(state.phase === 'WORLDS' ? 'worlds' : 'playoffs')}
        >
          <Crown size={18} />
          <span>{state.phase === 'WORLDS' ? 'Worlds' : 'Playoffs'}</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-btn ${view === 'standings' ? 'active' : ''}`}
          onClick={() => navigate('standings')}
        >
          <Trophy size={18} />
          <span>Stats</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-btn ${mobileSidebarOpen ? 'active' : ''}`}
          onClick={() => setMobileSidebarOpen((v) => !v)}
        >
          <Menu size={18} />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
