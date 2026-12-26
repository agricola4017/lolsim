import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Globe,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  GitCompare,
  History,
  Orbit,
  Rewind,
  Home,
  Menu,
  Moon,
  Table2,
  ListOrdered,
  Puzzle,
  Save,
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
  godModeAutoPlaySeasons,
  godModeBulkAddFreeAgents,
  godModeBulkRelease,
  godModeEditPlayer,
  godModeEditTeam,
  godModeSwitchTeam,
  rebalanceExistingLeagueRatings,
  releasePlayer,
  signFreeAgent,
  simDays,
  simNextDay,
  simPlayoffGame,
  simToPhaseEnd,
  swapRosterSlots,
  updateGodModeSettings,
} from './engine/league';
import { simRemainingWorlds, simWorldsGame, simWorldsRound, simWorldsSeries } from './engine/international';
import { recordPuzzleReward, seasonsUntilPuzzles } from './engine/puzzles';
import { addMissingClubs, declineClubs } from './engine/expansion';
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
  copyOtherWorld,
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
import { Notices } from './components/Notices';
import { SaveStatus } from './components/SaveStatus';
import { PlayAction, PlayButton, usePlayDefault } from './components/PlayButton';
import { markSeen } from './engine/explore';
import { StageLine } from './components/home/StageStrip';
import { WorldsTrophy } from './components/WorldsTrophy';
import { wonWorlds } from './engine/worldsFinish';
import { pendingQuestions, picksOpponent } from './engine/pendingQuestions';
import { canSkipToFinal, finalName, simToFinal, simToMyMatch, waitingForMatch } from './engine/skips';
import { landsOnHome, stageDef } from './engine/stages';
import { findGame, isClashGame } from './utils/matchLookup';
import { clashOn, setClashPlan } from './engine/clash';
import { WorldView } from './views/WorldView';
import { getNewGames, getSimNotices, isUserGame, Notice } from './utils/notices';
import { DashboardView } from './views/DashboardView';
import { ClubFile } from './components/AroundLeague';
import { RosterView } from './views/RosterView';
import { StandingsView } from './views/StandingsView';
import { PostseasonView } from './views/PostseasonView';
import { GameView } from './views/GameView';
import { ScheduleView } from './views/ScheduleView';
import { PlayerView } from './views/PlayerView';
import { CompareView } from './views/CompareView';
import { AwardsHistoryView } from './views/AwardsHistoryView';
import { FreeAgentsView } from './views/FreeAgentsView';
import { TradeView } from './views/TradeView';
import { GodModeView } from './views/GodModeView';
import { SavesView } from './views/SavesView';
import { DevelopmentView } from './views/DevelopmentView';
import { LoreAndDreamView } from './views/LoreAndDreamView';
import { QuestsView } from './views/QuestsView';
import { TeamHistoryView } from './views/TeamHistoryView';
import { PowerRankingsView } from './views/PowerRankingsView';
import { SeasonStatsView } from './views/SeasonStatsView';
import { SeasonReportView } from './views/SeasonReportView';
import { WorldsReportView } from './views/WorldsReportView';
import { DraftView } from './views/DraftView';
import { draftPlayer, isDraftOpen } from './engine/draft';
import { TradeOfferCards } from './components/TradeOfferCards';
import { acceptTradeOffer, declineTradeOffer, takeStance } from './engine/tradeOffers';
import { buyReport } from './engine/scouting';
import { PlaybookCard } from './components/round2/PlaybookCard';
import { Round2Cards } from './components/round2/Round2Cards';
import { KitchenTable } from './components/round2/KitchenTable';
import { MineMarker } from './components/MineMarker';
import { MuseumView } from './views/MuseumView';
import { tableNeeded } from './engine/round2/features';
import { Banners, ChapterCard, Retirements } from './components/CareerCards';
import { answerChapter } from './engine/dynasty';
import { MetaCard } from './components/MetaCard';
import { OwnerCard } from './components/OwnerCard';
import { acceptJob, chooseAim, demandsAtRisk } from './engine/owner';
import { MidseasonCard, SeasonReviewCard, SeriesPlanCard, StaffCard } from './components/ChoiceCards';
import { chooseMentor, chooseStaff, isCornerstone, planSeries, toggleToken } from './engine/decisions';
import { userSeries } from './engine/elimination';
import { signCornerstone } from './engine/cornerstone';
import { knockoutRound } from './engine/round2/playbook';
import { BuyoutCard } from './components/BuyoutCard';
import { answerBid, buyOut, buyoutProblem } from './engine/buyouts';
import { makeLegendPlayer, tidyRoster } from './engine/league';
import { addLegend, addPowerhouse, startStory } from './engine/storyline';
import { StorylineTools } from './components/StorylineTools';
import { ROLES, WorldKind } from './types';
import { answerCompetitiveOffer } from './engine/rivalClubs';
import { coachesPicks, setWorldsStyle, signForWorlds, toggleCamp, userPlace, windowOpen } from './engine/worldsPrep';
import { answerBudgetOffer } from './engine/budget';
import { getStarPromise, PROMISE_TEXT } from './engine/frontOffice';
import { GamePlanRow } from './components/MatchPlanCard';
import { AcademyPanel, KidOfferCard } from './components/AcademyPanel';
import {
  ACADEMY_TID,
  answerKidOffer,
  callUp,
  callUpProblem,
  joinAcademy,
  releaseFromAcademy,
  setAcademyPlan,
  signProDeal,
} from './engine/academy';
import { TapTips } from './components/TapTips';
import { PlayerAction } from './components/PlayerActions';
import { PuzzlesView } from './views/PuzzlesView';
import {
  ComebackCard,
  EveningCard,
  MysteryCard,
  NumbersCard,
  OffseasonNews,
  ShelfCard,
} from './components/StoryCards';
import { openCase } from './engine/mystery';
import { originResult } from './engine/origin';
import { OriginRunCard } from './components/OriginRun';
import { RaisedMarker, RaisedRookies } from './components/RaisedRookies';
import { GoalsCard } from './components/GoalsCard';
import { ClubView } from './views/ClubView';
import { DraftLookBackView } from './views/DraftLookBackView';
import { OtherWorldView } from './views/OtherWorldView';
import { useOtherWorld } from './utils/useOtherWorld';
import { SeasonEventsCard, SeasonQuestionCard } from './components/SeasonEventsCard';

type ViewId =
  | 'dashboard'
  | 'club'
  | 'roster'
  | 'development'
  | 'team_history'
  | 'watch_list'
  | 'standings'
  | 'world'
  | 'power_rankings'
  | 'season_preview'
  | 'season_stats'
  | 'season_report'
  | 'worlds_report'
  | 'other_world'
  | 'draft_look_back'
  | 'draft'
  | 'playoffs'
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
  | 'saves'
  | 'god_mode';

interface ParsedRoute {
  view: ViewId;
  tid?: number;
  pid?: number;
  gid?: number;
  live?: boolean;
  comparePids?: number[];
  /** Open the player page with its editor showing. */
  edit?: boolean;
  /** What the World page shows: a league, a tab or a club. */
  path?: string;
}

const VALID_VIEWS = new Set<ViewId>([
  'dashboard',
  'club',
  'roster',
  'development',
  'team_history',
  'watch_list',
  'standings',
  'world',
  'power_rankings',
  'season_preview',
  'season_stats',
  'season_report',
  'worlds_report',
  'other_world',
  'draft_look_back',
  'draft',
  'playoffs',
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
  'saves',
  'god_mode',
]);

function parseHashRoute(hash: string, fallbackTid: number): ParsedRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  if (!cleaned) return { view: 'dashboard' };
  const [pathPart, queryPart] = cleaned.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const name = (parts[0] ?? 'dashboard').replace(/-/g, '_');
  // Worlds used to have its own page
  const rawView = (name === 'worlds' ? 'playoffs' : name) as ViewId;
  const view: ViewId = VALID_VIEWS.has(rawView) ? rawView : 'dashboard';
  const param = parts[1];
  const params = new URLSearchParams(queryPart ?? '');

  if (view === 'roster' || view === 'team_history') {
    const tid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : fallbackTid;
    return { view, tid };
  }
  if (view === 'player') {
    const pid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : undefined;
    return { view, pid, edit: params.get('edit') === '1' };
  }
  if (view === 'game') {
    const gid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : undefined;
    return { view, gid, live: params.get('live') === '1' };
  }
  if (view === 'world') return { view, path: param };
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
    return `#/${slug}/${route.pid}${route.edit ? '?edit=1' : ''}`;
  }
  if (route.view === 'game' && route.gid !== undefined) {
    return `#/${slug}/${route.gid}${route.live ? '?live=1' : ''}`;
  }
  if (route.view === 'compare' && route.comparePids && route.comparePids.length > 0) {
    return `#/${slug}/${route.comparePids.join(',')}`;
  }
  if (route.view === 'world' && route.path) return `#/${slug}/${route.path}`;
  return `#/${slug}`;
}

export default function App({ boot }: { boot: BootResult }) {
  const [activeSlotId, setActiveSlotId] = useState<string>(boot.slotId);
  const [state, setState] = useState<LeagueState>(boot.state);
  /** The signing being talked through at the kitchen table, with the terms first offered. */
  const [table, setTable] = useState<{ pid: number; amount?: number; years?: number; withBonus?: boolean } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null); // null while a save is running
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
  const [editPlayer, setEditPlayer] = useState<boolean>(Boolean(initialRoute.edit));
  const [autoPlayLive, setAutoPlayLive] = useState<boolean>(Boolean(initialRoute.live));
  const [comparePids, setComparePids] = useState<number[]>(initialRoute.comparePids ?? []);
  const [worldPath, setWorldPath] = useState(initialRoute.path);
  const [playMenuOpen, setPlayMenuOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [notices, setNotices] = useState<Notice[]>([]);
  // A match being watched live, whose result is announced once it ends
  const [watching, setWatching] = useState<{
    gid: number;
    prev: LeagueState;
    next: LeagueState;
  } | null>(null);
  const [mainAction, chooseMainAction] = usePlayDefault();
  const [trophyOpen, setTrophyOpen] = useState(false);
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

  const addNotices = useCallback((added: Notice[]) => {
    // A new result replaces the last one, so the stack never mixes old and new scores
    const isResult = (n: Notice) => n.id.startsWith('result-');
    const ids = new Set(added.map((n) => n.id));
    const replaced = (n: Notice) => ids.has(n.id) || (isResult(n) && added.some(isResult));
    setNotices((cur) => [...cur.filter((n) => !replaced(n)), ...added].slice(-3));
  }, []);
  const dismissNotice = useCallback((id: string) => {
    setNotices((cur) => cur.filter((n) => n.id !== id));
  }, []);
  const showToast = useCallback(
    (kind: Notice['kind'], title: string, subtitle: string, accentColor?: string) => {
      addNotices([{ id: `${kind}-${Date.now()}`, kind, title, subtitle, accentColor }]);
    },
    [addNotices]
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
    if (route.view === 'world') setWorldPath(route.path);
    setAutoPlayLive(Boolean(route.live));
    setEditPlayer(Boolean(route.edit));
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
      if (parsed.view === 'world') setWorldPath(parsed.path);
      setAutoPlayLive(Boolean(parsed.live));
      setEditPlayer(Boolean(parsed.edit));
      if (parsed.comparePids !== undefined) setComparePids(parsed.comparePids);
      setMobileSidebarOpen(false);
      setPlayMenuOpen(false);
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [state.userTid]);

  useEffect(() => {
    setSavedAt(null);
    void saveLeague(state, activeSlotId).then((res) => {
      if (res.ok && res.superseded) return;
      setSaveError(res.ok ? null : res.error);
      if (res.ok) setSavedAt(new Date());
      setLeagueSlots(listLeagueSlots());
    });
  }, [state, activeSlotId]);

  useOtherWorld(state, activeSlotId, setState);

  // Pages opened in each part of the year, so Home can point at the rest
  const seasonGroup = stageDef(state).group;
  useEffect(() => {
    markSeen(seasonGroup, view);
  }, [seasonGroup, view]);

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
    // Pages inside the World page are named by their address
    if (nextView.startsWith('world/')) return pushRoute(parseHashRoute(nextView, state.userTid));
    const v = nextView as ViewId;
    const tid =
      teamId !== undefined
        ? teamId
        : v === 'roster' || v === 'team_history'
          ? state.userTid
          : undefined;
    pushRoute({ view: v, tid });
  };

  const [counterTid, setCounterTid] = useState<number>();

  /** Stars want something for signing. Ask before agreeing on the user's behalf. */
  const acceptsPromise = (pid: number): boolean => {
    const player = state.players.find((p) => p.pid === pid);
    const kind = player && getStarPromise(state, player);
    if (!player || !kind || state.settings.spectatorMode) return true;
    return window.confirm(
      `${player.ign} wants a promise: ${PROMISE_TEXT[kind]}. Break it and you pay a quarter of their salary, and they may refuse to re-sign.\n\nSign them anyway?`
    );
  };

  /** Warn before a move that would go against what the owner asked for. */
  const keepsWord = (pids: number[]): boolean => {
    const broken = demandsAtRisk(state, pids);
    return broken.length === 0 || window.confirm(`This goes against what the owner asked: ${broken.join('; ')}.\n\nGo ahead?`);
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

  /**
   * Play shows you what that press did; everything else leaves you alone. A press into a new stage
   * lands on Home, and a single day with a match of yours opens it. Returns the match it opened.
   * With `stay`, nothing moves.
   */
  const handleSimResultNavigation = useCallback(
    (
      prev: LeagueState,
      next: LeagueState,
      { openUserGame = false, stay = false }: { openUserGame?: boolean; stay?: boolean }
    ): number | undefined => {
      if (stay) return undefined;
      if (landsOnHome(prev, next)) {
        pushRoute({ view: 'dashboard' });
        if (next.phase === 'RESIGNING' && wonWorlds(next)) setTrophyOpen(true);
        return undefined;
      }
      const userGame = openUserGame
        ? getNewGames(prev, next).reverse().find((g) => isUserGame(next, g))
        : undefined;
      if (userGame) pushRoute({ view: 'game', gid: userGame.gid, live: false });
      return userGame?.gid;
    },
    [pushRoute]
  );

  /**
   * Every sim button ends here, so every result is announced. With `live`, the new match is played
   * back first and its result is held until it ends.
   */
  const finishSim = useCallback(
    (next: LeagueState, opts: { live?: boolean; openUserGame?: boolean } = {}) => {
      setState(next);
      setPlayMenuOpen(false);
      // A sacked manager who never chose has just been given a club
      if (next.userTid !== state.userTid) setSelectedTid(next.userTid);
      if (opts.live) {
        const games = getNewGames(state, next).reverse();
        const target = games.find((g) => isUserGame(next, g)) ?? games[0];
        if (target) {
          setWatching({ gid: target.gid, prev: state, next });
          pushRoute({ view: 'game', gid: target.gid, live: true });
          return;
        }
      }
      const opened = handleSimResultNavigation(state, next, opts);
      addNotices(getSimNotices(state, next, opened));
    },
    [state, pushRoute, handleSimResultNavigation, addNotices]
  );

  const handleSimNextDay = useCallback(
    () => finishSim(simNextDay(state), { openUserGame: true }),
    [state, finishSim]
  );

  const handleLiveSimNextGame = useCallback(
    () => finishSim(simNextDay(state), { live: true }),
    [state, finishSim]
  );

  const handleSimDays = useCallback(
    (n: number) => finishSim(simDays(state, n)),
    [state, finishSim]
  );

  const handleSimToPhaseEnd = useCallback(
    () => finishSim(simToPhaseEnd(state)),
    [state, finishSim]
  );

  const handleSimToSeasonEnd = useCallback(() => {
    let cur = state;
    let guard = 0;
    while (
      (cur.phase === 'PRESEASON' ||
        cur.phase === 'REGULAR_SEASON' ||
        cur.phase === 'PLAYOFFS' ||
        cur.phase === 'WORLDS_PREP' ||
        cur.phase === 'WORLDS_QUALIFIER' ||
        cur.phase === 'WORLDS') &&
      guard < 80
    ) {
      cur = cur.phase === 'WORLDS' ? simRemainingWorlds(cur) : simToPhaseEnd(cur);
      guard++;
    }
    finishSim(cur);
  }, [state, finishSim]);

  const handleAdvancePhase = useCallback(() => {
    if (state.phase === 'RESIGNING') {
      const leaving = state.players
        .filter((p) => p.tid === state.userTid && p.contract.exp <= state.season)
        .map((p) => p.ign);
      const question =
        leaving.length > 0
          ? `Move on to free agency? These players will leave your team: ${leaving.join(', ')}.`
          : 'Move on to free agency? Your expiring contracts are all handled.';
      if (!window.confirm(question)) return;
    }
    finishSim(advancePhase(state));
  }, [state, finishSim]);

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

      const popupOpen = table !== null || quickScoutPid !== null;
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
    table,
    quickScoutPid,
  ]);

  const handleSimPlayoffGame = (seriesId: string, live = false) =>
    finishSim(simPlayoffGame(state, seriesId).nextState, { live });

  const handleSimPlayoffSeries = (seriesId: string) => {
    let cur = state;
    for (let i = 0; i < 5; i++) {
      const ser = [...cur.playoffs, ...(cur.qualifier?.series ?? [])].find((s) => s.id === seriesId);
      if (!ser || ser.winnerTid !== undefined) break;
      cur = simPlayoffGame(cur, seriesId).nextState;
    }
    finishSim(cur);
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

  const handleResetLeague = (newUserTid: number, world: WorldKind, competitive: boolean) => {
    const fresh = createNewLeague({ userTid: newUserTid, world, competitive });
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

  const handleCreateLeagueSlot = async (name: string, userTid: number, world: WorldKind, competitive: boolean): Promise<boolean> => {
    if (!(await canLeaveLeague())) return false;
    const newId = createNewSlotId();
    const fresh = createNewLeague({ name: name.trim() || 'Premier Rift League', userTid, world, competitive });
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
    void copyOtherWorld(activeSlotId, newId);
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
    const clashing = clashOn(state) && state.clash!.series.find((s) => !s.winnerId);
    if (clashing) return clashing.roundName;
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
    if (state.phase === 'WORLDS_PREP') return windowOpen(state) ? 'Window open' : 'Playoffs over';
    if (state.phase === 'WORLDS_QUALIFIER') {
      return `${state.qualifier?.series.filter((s) => s.winnerTid === undefined).length ?? 0} series left`;
    }
    if (state.phase === 'WORLDS') {
      const open = state.worlds?.series.find((s) => !s.winnerId && s.blueId && s.redId);
      return open?.roundName.replace(/^Worlds /, '') ?? 'Worlds';
    }
    if (state.phase === 'PRESEASON') {
      return `${2 * (state.teams.length - 1)}d season ready`;
    }
    return `Offseason`;
  }, [state.phase, state.schedule, state.day, state.playoffs, state.worlds, state.clash, state.teams.length]);

  // Mask live-watched game score in ticker so watching a game doesn't spoil the final result!
  const [liveRevealedGid, setLiveRevealedGid] = useState<number | null>(null);
  const spoilerHiddenGid =
    view === 'game' && autoPlayLive && selectedGid !== liveRevealedGid ? selectedGid : null;
  const spoilerGame = spoilerHiddenGid !== null ? findGame(state, spoilerHiddenGid) : undefined;

  // Announce a match that was watched live once it ends, or once the user leaves it
  useEffect(() => {
    if (!watching || spoilerHiddenGid === watching.gid) return;
    const onScreen = view === 'game' && selectedGid === watching.gid;
    setWatching(null);
    handleSimResultNavigation(watching.prev, watching.next, { stay: true });
    addNotices(getSimNotices(watching.prev, watching.next, onScreen ? watching.gid : undefined));
  }, [watching, spoilerHiddenGid, view, selectedGid, handleSimResultNavigation, addNotices]);

  /** What the Play button can do in this phase. The first action is the fallback default. */
  const getPlayActions = (): PlayAction[] => {
    const skips = (): PlayAction[] => [
      ...(waitingForMatch(state)
        ? [{ id: 'next_match', label: 'To my next match', short: 'My match', run: () => finishSim(simToMyMatch(state)) }]
        : []),
      ...(canSkipToFinal(state)
        ? [{ id: 'final', label: `Skip to ${finalName(state)}`, short: state.phase === 'WORLDS_QUALIFIER' ? 'To Worlds' : 'To final', run: () => finishSim(simToFinal(state)) }]
        : []),
    ];
    const season: PlayAction = {
      id: 'season',
      label: 'Sim to season end',
      short: 'Season end',
      run: handleSimToSeasonEnd,
    };
    const day: PlayAction = {
      id: 'day',
      label: clashOn(state) ? 'Play the next Clash match' : 'Advance 1 day',
      short: '1 day',
      hint: 'S',
      run: handleSimNextDay,
    };
    const live: PlayAction = {
      id: 'live',
      label: 'Watch next match',
      short: 'Watch',
      run: handleLiveSimNextGame,
    };
    const rest = (label: string, short: string): PlayAction => ({
      id: 'phase',
      label,
      short,
      run: handleSimToPhaseEnd,
    });
    switch (state.phase) {
      case 'PRESEASON':
        return [{ id: 'start', label: 'Start season', short: 'Start', run: handleAdvancePhase }];
      case 'REGULAR_SEASON':
        return [
          day,
          live,
          { id: 'days3', label: 'Advance 3 days', short: '3 days', run: () => handleSimDays(3) },
          {
            id: 'days6',
            label: 'Advance 6 days',
            short: '6 days',
            hint: 'Alt+W',
            run: () => handleSimDays(6),
          },
          rest('Sim to playoffs', 'To playoffs'),
          season,
        ];
      case 'PLAYOFFS':
        return [day, live, ...skips(), rest('Finish the playoffs', 'Finish'), season];
      case 'WORLDS_PREP':
        return [
          windowOpen(state)
            ? { id: 'next', label: 'Start the qualifier', short: 'Start', run: handleAdvancePhase }
            : userPlace(state) !== undefined
              ? { id: 'next', label: 'Open the roster window', short: 'Next', run: handleAdvancePhase }
              : { id: 'next', label: 'On to the Worlds qualifier', short: 'Next', run: handleAdvancePhase },
          season,
        ];
      case 'WORLDS_QUALIFIER':
        return [day, live, ...skips(), rest('Sim to Worlds', 'To Worlds'), season];
      case 'WORLDS':
        return [
          day,
          live,
          { id: 'round', label: 'Play the whole round', short: 'Round', run: () => finishSim(simWorldsRound(state)) },
          ...skips(),
          season,
        ];
      case 'RESIGNING':
        return [
          { id: 'next', label: 'Move on to free agency', short: 'Next', run: handleAdvancePhase },
        ];
      case 'FREE_AGENCY':
        return [
          {
            id: 'next',
            label: `Advance to Season ${state.season + 1}`,
            short: 'Next',
            run: handleAdvancePhase,
          },
        ];
    }
  };

  const announceSigning = (next: LeagueState, pid: number) => {
    setState(next);
    const signed = next.players.find((p) => p.pid === pid);
    if (signed) {
      showToast(
        'signing',
        `RE-SIGNED: ${signed.ign}!`,
        `Locked in through S${signed.contract.exp} ($${signed.contract.amount}K/yr)`,
        userTeam.color
      );
    }
  };

  const keepAsCornerstone = (pid: number) => {
    if (!acceptsPromise(pid)) return;
    const res = signCornerstone(state, pid);
    if (!res.ok) return showToast('info', 'Not re-signed', res.error ?? '', '#dc3545');
    announceSigning(res.state, pid);
  };

  const resignPlayer = (pid: number) => {
    if (tableNeeded(state, pid)) return setTable({ pid });
    if (!acceptsPromise(pid)) return;
    const res = signFreeAgent(state, state.userTid, pid);
    if (!res.ok) return showToast('info', 'Not re-signed', res.error ?? '', '#dc3545');
    announceSigning(res.state, pid);
  };

  const getPlayLinks = (): { label: string; run: () => void }[] => {
    if (state.phase === 'PLAYOFFS') {
      return [{ label: 'Open playoffs bracket', run: () => navigate('playoffs') }];
    }
    if (state.phase === 'WORLDS_QUALIFIER') {
      return [{ label: 'Open the qualifier', run: () => navigate('playoffs') }];
    }
    if (state.phase === 'WORLDS') {
      return [{ label: 'Open Worlds bracket', run: () => navigate('playoffs') }];
    }
    if (state.phase === 'RESIGNING') {
      return [{ label: 'Re-sign expiring players', run: () => navigate('dashboard') }];
    }
    if (state.phase === 'FREE_AGENCY') {
      return [{ label: 'Browse free agents', run: () => navigate('free_agents') }];
    }
    return [];
  };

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
    : !spoilerGame.playoffs || isClashGame(spoilerGame)
      ? 'REGULAR_SEASON'
      : state.playoffs.some((s) => s.gids.includes(spoilerGame.gid))
        ? 'PLAYOFFS'
        : state.qualifier?.series.some((s) => s.gids.includes(spoilerGame.gid))
          ? 'WORLDS_QUALIFIER'
          : 'WORLDS';

  const playActions = getPlayActions();
  const main = mainAction(playActions);
  const pending = pendingQuestions(state);

  /** What can be done with a player, by whose player they are. */
  const playerActions = (pid: number): PlayerAction[] => {
    const p = state.players.find((x) => x.pid === pid);
    if (!p || state.settings.spectatorMode || state.owner?.jobOffers) return [];
    const tid = state.userTid;
    const go = (view: ViewId) => () => {
      setQuickScoutPid(null);
      pushRoute({ view });
    };
    if (p.tid === tid) {
      const starter = state.players.find((x) => x.tid === tid && x.rosterSlot === ROLES.indexOf(p.role));
      const list: PlayerAction[] = [];
      if (state.phase === 'RESIGNING' && p.contract.exp <= state.season) {
        list.push({ label: 'Re-sign', primary: true, run: () => resignPlayer(pid) });
      }
      if (p.rosterSlot >= 5 && starter) {
        list.push({ label: `Start over ${starter.ign}`, run: () => setState((prev) => swapRosterSlots(prev, tid, pid, starter.pid)) });
      }
      list.push({ label: 'Growth', run: go('development') });
      list.push({
        label: 'Release',
        confirm: `Release ${p.ign}?`,
        problem: isCornerstone(state, p) && !state.settings.enabled ? `Your cornerstone until the end of season ${p.cornerstone!.until}` : undefined,
        run: () => keepsWord([pid]) && setState((prev) => releasePlayer(prev, pid, prev.settings.enabled ? true : undefined)),
      });
      return list;
    }
    if (p.tid >= 0) {
      return [
        {
          label: 'Trade for',
          primary: true,
          run: () => {
            setCounterTid(p.tid);
            go('trade')();
          },
        },
        ...(buyoutProblem(state, tid, pid) ? [] : [{ label: 'Buy out', run: go('trade') }]),
      ];
    }
    if (p.tid === -1) return [{ label: 'Sign as a free agent', primary: true, run: go('free_agents') }];
    if (p.tid === ACADEMY_TID && p.academyTid === tid) {
      return [{ label: 'Call up', primary: true, problem: callUpProblem(state, p), run: () => setState((prev) => callUp(prev, pid)) }];
    }
    if (p.tid === ACADEMY_TID && p.academyTid === undefined) {
      return [{ label: 'Draft board', run: go('draft') }];
    }
    return [];
  };

  // Cards that more than one page shows
  const change = (make: (prev: LeagueState) => LeagueState) => setState((prev) => make(prev));
  const story = { state, onChange: change, onSelectPlayer: openPlayer };
  const ownerCard = <OwnerCard state={state} onAim={(aim) => setState((prev) => chooseAim(prev, aim))} />;
  const staffCard = (
    <StaffCard
      state={state}
      onChoose={(staff, pids) => setState((prev) => chooseStaff(prev, staff, pids))}
      onMentor={(mentee, mentor, lesson) => setState((prev) => chooseMentor(prev, mentee, mentor, lesson))}
      onToken={(pid) => setState((prev) => toggleToken(prev, pid))}
      onSelectPlayer={openPlayer}
    />
  );
  const series = userSeries(state);
  const seriesCard =
    picksOpponent(state) ? null : series && knockoutRound(state, series.id) === undefined ? (
      <SeriesPlanCard state={state} onPlan={(plan) => setState((prev) => planSeries(prev, userSeries(prev)!, plan))} />
    ) : (
      <PlaybookCard state={state} onChange={change} />
    );
  const buyoutCard = (
    <BuyoutCard
      state={state}
      onBuy={(pid) => setState((prev) => buyOut(prev, prev.userTid, pid, tidyRoster))}
      onAnswerBid={(accept) => {
        if (accept && state.buyoutBid && !keepsWord([state.buyoutBid.pid])) return;
        setState((prev) => answerBid(prev, accept, tidyRoster));
      }}
      onSelectPlayer={openPlayer}
    />
  );

  const scrollTicker = (dir: -1 | 1) => {
    if (tickerRef.current) {
      tickerRef.current.scrollBy({ left: dir * 320, behavior: 'smooth' });
    }
  };

  const draftOn = state.phase === 'FREE_AGENCY' && isDraftOpen(state);
  /** The bottom bar's one changing button: the page this part of the season is about. */
  const nowTab: { id: ViewId; label: string; icon: typeof Home } =
    ['PLAYOFFS', 'WORLDS_PREP', 'WORLDS_QUALIFIER', 'WORLDS'].includes(state.phase)
      ? {
          id: 'playoffs',
          label: state.phase === 'WORLDS' ? 'Worlds' : state.phase === 'WORLDS_QUALIFIER' ? 'Qualifier' : 'Playoffs',
          icon: Crown,
        }
      : state.phase === 'REGULAR_SEASON'
        ? { id: 'trade', label: 'Trade', icon: ArrowLeftRight }
        : draftOn
          ? { id: 'draft', label: 'Draft', icon: ListOrdered }
          : { id: 'free_agents', label: 'Sign', icon: UserPlus };

  const navItems: {
    section: string;
    items: { id: ViewId; label: string; icon: typeof Home; god?: boolean; badge?: number }[];
  }[] = [
    {
      section: 'Play',
      items: [
        { id: 'dashboard', label: 'Home', icon: Home, badge: pending.length },
        { id: 'schedule', label: 'Schedule & Games', icon: Calendar },
        { id: 'playoffs', label: 'Playoffs & Worlds', icon: Crown },
      ],
    },
    {
      section: 'This Season',
      items: [
        { id: 'standings', label: 'Standings & Stats', icon: Trophy },
        { id: 'world', label: 'World', icon: Globe },
        { id: 'power_rankings', label: 'Power Rankings', icon: BarChart3 },
        { id: 'season_stats', label: 'Season Stats', icon: Table2 },
        { id: 'season_report', label: 'Season Review', icon: BookOpen },
        { id: 'worlds_report', label: 'Worlds Review', icon: BookOpen },
      ],
    },
    {
      section: 'Team',
      items: [
        { id: 'roster', label: 'Roster & Academy', icon: Users },
        { id: 'development', label: 'Development', icon: TrendingUp },
        { id: 'club', label: 'Club', icon: Building2 },
        { id: 'quests', label: 'Quests & Rivalries', icon: Flame },
      ],
    },
    {
      section: 'Market',
      items: [
        { id: 'free_agents', label: 'Free Agents', icon: UserPlus },
        { id: 'trade', label: 'Trade Machine', icon: ArrowLeftRight },
        { id: 'compare', label: 'Scouting', icon: GitCompare },
        ...(draftOn ? [{ id: 'draft' as const, label: 'Draft', icon: ListOrdered }] : []),
      ],
    },
    {
      section: 'History & Extras',
      items: [
        { id: 'awards', label: 'Awards & History', icon: Award },
        { id: 'team_history', label: 'Team Legends & History', icon: History },
        { id: 'lore', label: 'GOAT & Dream Matchups', icon: Swords },
        { id: 'other_world', label: 'The Other World', icon: Orbit },
        { id: 'draft_look_back', label: 'Draft Look-Back', icon: Rewind },
        ...(seasonsUntilPuzzles(state) <= 0
          ? [{ id: 'puzzles' as const, label: 'History Puzzles & Trivia', icon: Puzzle }]
          : []),
      ],
    },
    {
      section: 'Tools',
      items: [
        { id: 'saves', label: 'Saves', icon: Save },
        { id: 'god_mode', label: 'God Mode', icon: Shield, god: true },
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
          <PlayButton
            actions={playActions}
            main={main}
            onChooseDefault={chooseMainAction}
            links={getPlayLinks()}
            menuLabel={
              state.phase === 'WORLDS_PREP'
                ? windowOpen(state)
                  ? 'Roster window'
                  : 'Playoffs over'
                : state.phase === 'RESIGNING'
                ? 'Re-signing'
                : state.phase === 'FREE_AGENCY'
                  ? 'Free agency'
                  : undefined
            }
            spectator={state.settings.spectatorMode}
            open={playMenuOpen}
            onToggle={() => setPlayMenuOpen((v) => !v)}
          />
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

        <SaveStatus savedAt={savedAt} failed={saveError !== null} />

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

        {view !== 'dashboard' && <StageLine state={spoilerGame ? { ...state, phase: shownPhase } : state} />}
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
            onClick={() => navigate('saves')}
            title="Save slots, export and new leagues"
          >
            <Save size={13} />
            <span>Saves</span>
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
                  className={`sidebar-link ${view === item.id || (item.id === 'power_rankings' && view === 'season_preview') ? 'active' : ''} ${item.god ? 'god-mode' : ''}`}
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
          <MineMarker state={state} view={view} />
          <RaisedMarker state={state} />
          {view === 'dashboard' && (
            <DashboardView
              state={state}
              play={main}
              badge={pending.length}
              onSelectPlayer={openPlayer}
              onSelectGame={(gid) => openGame(gid, false)}
              onNavigate={navigate}
              onSkipToFinal={() => finishSim(simToFinal(state))}
              onToMyMatch={() => finishSim(simToMyMatch(state))}
              onResign={resignPlayer}
              onCornerstone={keepAsCornerstone}
              onShowTrophy={() => setTrophyOpen(true)}
              onWindowSign={(pid) => {
                if (!acceptsPromise(pid)) return;
                const res = signForWorlds(state, pid);
                if (res.ok) setState(res.state);
                else showToast('info', 'Not signed', res.error ?? '', '#dc3545');
              }}
              onCamp={(pid) => setState((prev) => toggleCamp(prev, pid))}
              onClashPlan={(id, plan) => setState((prev) => setClashPlan(prev, id, plan))}
              onWorldsStyle={(style) => setState((prev) => setWorldsStyle(prev, style))}
              onCoachesPicks={() => setState((prev) => coachesPicks(prev))}
              onTakeJob={(tid) => {
                setState((prev) => acceptJob(prev, tid));
                setSelectedTid(tid);
              }}
              planRow={
                <GamePlanRow
                  state={state}
                  onChoose={(plan) =>
                    setState((prev) => ({
                      ...prev,
                      teams: prev.teams.map((t) => (t.tid === prev.userTid ? { ...t, gamePlan: plan } : t)),
                    }))
                  }
                  onSetManualBench={(manualBench) =>
                    setState((prev) => ({
                      ...prev,
                      teams: prev.teams.map((t) => (t.tid === prev.userTid ? { ...t, manualBench } : t)),
                    }))
                  }
                />
              }
              playbook={seriesCard}
              onChange={change}
              questions={{
                bid: state.buyoutBid && buyoutCard,
                trade: (
                  <TradeOfferCards
                    state={state}
                    onSelectPlayer={openPlayer}
                    onAccept={(id) => {
                      if (!keepsWord(state.tradeOffers?.find((o) => o.id === id)?.wants ?? [])) return { ok: false };
                      const res = acceptTradeOffer(state, id);
                      if (res.ok) setState(res.state);
                      return { ok: res.ok, error: res.error };
                    }}
                    onDecline={(id) => setState((prev) => declineTradeOffer(prev, id))}
                    onCounter={(tid) => {
                      setCounterTid(tid);
                      pushRoute({ view: 'trade' });
                    }}
                  />
                ),
                question: <SeasonQuestionCard state={state} onChange={change} />,
                kid: (
                  <KidOfferCard
                    state={state}
                    onAnswer={(match) => setState((prev) => answerKidOffer(prev, match))}
                    onSelectPlayer={openPlayer}
                  />
                ),
                aim: ownerCard,
                staff: staffCard,
                midseason: <MidseasonCard state={state} onAnswer={(answer) => setState((prev) => takeStance(prev, answer))} />,
                evening: <EveningCard {...story} />,
                mystery: <MysteryCard {...story} />,
                chapter: (
                  <ChapterCard
                    state={state}
                    onAnswer={(choice) => setState((prev) => answerChapter(prev, choice))}
                    onSelectPlayer={openPlayer}
                  />
                ),
                comeback: <ComebackCard {...story} />,
                origin: <OriginRunCard {...story} />,
                night: <Round2Cards {...story} only={['night']} />,
                nickname: <Round2Cards {...story} only={['nickname']} />,
                prophecy: <Round2Cards {...story} only={['prophecy']} />,
                scrim: <Round2Cards {...story} only={['scrim']} />,
                trip: <Round2Cards {...story} only={['trip']} />,
                upgrade: (
                  <LeagueUpgradeCards
                    state={state}
                    onAddClubs={(pids) => setState((prev) => addMissingClubs(prev, pids))}
                    onDeclineClubs={() => setState(declineClubs)}
                    onBudget={(accept) => setState((prev) => answerBudgetOffer(prev, accept))}
                    onCompetitive={(accept) => setState((prev) => answerCompetitiveOffer(prev, accept))}
                    onRebalance={(accept) =>
                      setState((prev) => ({
                        ...(accept ? rebalanceExistingLeagueRatings(prev) : prev),
                        rebalanceOffer: false,
                      }))
                    }
                  />
                ),
              }}
              lately={
                <>
                  {state.phase === 'PRESEASON' && <SeasonReviewCard state={state} />}
                  <OffseasonNews state={state} onSelectPlayer={openPlayer} />
                  <Retirements state={state} onSelectPlayer={openPlayer} />
                  <SeasonEventsCard state={state} />
                </>
              }
            />
          )}

          {view === 'club' && (
            <ClubView
              state={state}
              onNavigate={navigate}
              banners={<Banners state={state} />}
              goals={<GoalsCard state={state} onOpenQuests={() => navigate('quests')} />}
              owner={ownerCard}
              staff={staffCard}
              review={<SeasonReviewCard state={state} />}
              meta={<MetaCard state={state} />}
              shelf={<ShelfCard {...story} />}
              numbers={<NumbersCard {...story} />}
              stories={
                <>
                  {state.evening?.result && <EveningCard {...story} />}
                  {openCase(state)?.result && <MysteryCard {...story} />}
                  {originResult(state) && <OriginRunCard {...story} />}
                  <RaisedRookies state={state} onSelectPlayer={openPlayer} />
                  <Round2Cards {...story} only={['ghosts', 'scrim', 'trip', 'prophecy', 'bet']} />
                </>
              }
            />
          )}

          {view === 'roster' && (
            <>
            {selectedTid !== state.userTid && <ClubFile state={state} tid={selectedTid} onSelectPlayer={openPlayer} onChange={change} />}
            <RosterView
              state={state}
              selectedTid={selectedTid}
              onSelectTid={(tid) => pushRoute({ view: 'roster', tid })}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
              onSwapSlots={(tid, a, b) => setState((prev) => swapRosterSlots(prev, tid, a, b))}
              onReleasePlayer={(pid) =>
                keepsWord([pid]) &&
                setState((prev) => releasePlayer(prev, pid, prev.settings.enabled ? true : undefined))
              }
              onResignPlayer={resignPlayer}
              onAutoSortRoster={(tid) => setState((prev) => autoSortTeamRoster(prev, tid))}
              onNavigate={navigate}
            />
            {selectedTid === state.userTid && <RaisedRookies state={state} onSelectPlayer={openPlayer} />}
            {selectedTid === state.userTid && (
              <AcademyPanel
                state={state}
                onSelectPlayer={openPlayer}
                onLevel={(level) => setState((prev) => setAcademyPlan(prev, prev.userTid, level))}
                onSignPro={(pid) => setState((prev) => signProDeal(prev, pid))}
                onSendDown={(pid) => setState((prev) => joinAcademy(prev, prev.userTid, pid))}
                onCallUp={(pid) => setState((prev) => callUp(prev, pid))}
                onRelease={(pid) => setState((prev) => releaseFromAcademy(prev, pid))}
              />
            )}
            </>
          )}

          {view === 'development' && (
            <DevelopmentView
              state={state}
              onSelectPlayer={openPlayer}
              staff={staffCard}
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

          {view === 'world' && (
            <WorldView state={state} path={worldPath} onNavigate={navigate} onSelectGame={(gid) => openGame(gid, false)} onChange={change} />
          )}

          {view === 'draft' && (
            <DraftView
              state={state}
              onDraft={(pid) => setState((prev) => draftPlayer(prev, pid))}
              onReleaseKid={(pid) => setState((prev) => releaseFromAcademy(prev, pid))}
              onSelectPlayer={openPlayer}
            />
          )}

          {view === 'other_world' && (
            <OtherWorldView state={state} onChange={(change) => setState((prev) => change(prev))} onSelectPlayer={openPlayer} />
          )}

          {view === 'draft_look_back' && <DraftLookBackView state={state} onSelectPlayer={openPlayer} />}

          {view === 'season_stats' && (
            <SeasonStatsView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onSelectGame={openGame}
            />
          )}

          {view === 'season_report' && (
            <SeasonReportView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectGame={openGame}
              onNavigate={navigate}
            />
          )}

          {view === 'worlds_report' && (
            <WorldsReportView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectGame={openGame}
              onNavigate={navigate}
            />
          )}

          {(view === 'power_rankings' || view === 'season_preview') && (
            <PowerRankingsView
              key={view}
              initialTab={view === 'season_preview' ? 'preview' : 'rankings'}
              onSelectPlayer={openPlayer}
              state={state}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onChange={(change) => setState((prev) => change(prev))}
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
              onRecordPuzzleReward={(puzzleId, points) => setState((prev) => recordPuzzleReward(prev, puzzleId, points))
              }
              onSelectPlayer={openPlayer}
            />
          )}

          {view === 'quests' && (
            <QuestsView
              state={state}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onSelectGame={(gid) => openGame(gid, false)}
            />
          )}

          {(view === 'compare' || view === 'watch_list') && (
            <div className="tabs">
              <button
                type="button"
                className={`tab-btn ${view === 'compare' ? 'active' : ''}`}
                onClick={() => navigate('compare')}
              >
                Compare
              </button>
              <button
                type="button"
                className={`tab-btn ${view === 'watch_list' ? 'active' : ''}`}
                onClick={() => navigate('watch_list')}
              >
                Watch List
              </button>
            </div>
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
              museum={<MuseumView state={state} onChange={(change) => setState((prev) => change(prev))} />}
            />
          )}

          {view === 'playoffs' && (
            <>
            <SeasonQuestionCard state={state} onChange={(change) => setState((prev) => change(prev))} />
            <PostseasonView
              state={state}
              onSimNextDay={handleSimNextDay}
              onSimPlayoffGame={handleSimPlayoffGame}
              onSimPlayoffSeries={handleSimPlayoffSeries}
              onSimWorldsGame={(seriesId, live) =>
                finishSim(simWorldsGame(state, seriesId).nextState, { live })
              }
              onSimWorldsSeries={(seriesId) => finishSim(simWorldsSeries(state, seriesId))}
              onSimWorldsRound={() => finishSim(simWorldsRound(state))}
              onSimRemainingWorlds={() => finishSim(simRemainingWorlds(state))}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onReadReview={() => navigate('worlds_report')}
              onNavigate={navigate}
            />
            </>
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
              onScout={(pid) => setState((prev) => buyReport(prev, pid))}
              state={state}
              pid={selectedPid}
              openEditor={editPlayer}
              onSelectPlayer={openPlayer}
              onSelectTeam={(tid) => navigate('roster', tid)}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
              onGodModeEditPlayer={(pid, patch) =>
                setState((prev) => godModeEditPlayer(prev, pid, patch))
              }
              onGodModeSendToFA={(pid) => setState((prev) => releasePlayer(prev, pid, true))}
              actions={playerActions(selectedPid)}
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
              onSignPlayer={(pid, amount, years, withBonus) => {
                const target = state.players.find((p) => p.pid === pid);
                if (tableNeeded(state, pid)) {
                  setTable({ pid, amount, years, withBonus });
                  return { ok: false, pending: true };
                }
                if (!acceptsPromise(pid)) return { ok: false };
                const res = signFreeAgent(state, state.userTid, pid, amount, years, withBonus);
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
                // A lost bidding war still moves the rookie to the other team
                if (!res.ok && res.state !== state) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onSelectPlayer={openPlayer}
              onComparePlayer={addComparePlayer}
              onQuickScoutPlayer={setQuickScoutPid}
            />
          )}

          {view === 'trade' && buyoutCard}
          {view === 'trade' && (
            <TradeView
              state={state}
              initialPartnerTid={counterTid}
              onExecuteTrade={(partnerTid, userGives, partnerGives) => {
                if (!keepsWord(userGives)) return { ok: false };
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
                // A refusal from a manager with a grudge is remembered
                if (!res.ok && res.state !== state) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onSelectPlayer={openPlayer}
              onComparePlayers={openCompareList}
            />
          )}

          {view === 'saves' && (
            <SavesView
              state={state}
              onExportLeague={handleExportLeague}
              onImportLeague={handleImportLeague}
              onResetLeague={handleResetLeague}
              onRebalanceRatings={() => setState((prev) => rebalanceExistingLeagueRatings(prev))}
              activeSlotId={activeSlotId}
              leagueSlots={leagueSlots}
              onSwitchLeagueSlot={handleSwitchLeagueSlot}
              onCreateLeagueSlot={handleCreateLeagueSlot}
              onCloneLeagueSlot={handleCloneLeagueSlot}
              onDeleteLeagueSlot={handleDeleteLeagueSlot}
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
              onOpenPlayer={(pid) => pushRoute({ view: 'player', pid, edit: true })}
              onSwitchTeam={(tid) => {
                setState((prev) => godModeSwitchTeam(prev, tid));
                setSelectedTid(tid);
              }}
              storyTools={
                <StorylineTools
                  state={state}
                  onStart={() => setState((prev) => startStory(prev, makeLegendPlayer, tidyRoster))}
                  onAddLegend={(id, age, tid) =>
                    setState((prev) => addLegend(prev, id, age, tid, makeLegendPlayer, tidyRoster))
                  }
                  onAddPowerhouse={(club, tid) =>
                    setState((prev) => addPowerhouse(prev, club, tid, makeLegendPlayer, tidyRoster))
                  }
                  onPlayAs={(playAsPowerhouse) => setState((prev) => ({ ...prev, playAsPowerhouse }))}
                />
              }
              onEditTeam={(tid, patch) => setState((prev) => godModeEditTeam(prev, tid, patch))}
              onAutoPlaySeasons={(count) => {
                const next = godModeAutoPlaySeasons(state, count);
                setState(next);
                setSelectedTid(next.userTid);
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

      {/* Signing toasts and the kitchen table */}
      {table && (
        <KitchenTable
          state={state}
          pid={table.pid}
          onResult={setState}
          onClose={() => setTable(null)}
          onSkip={() => {
            setTable(null);
            if (!acceptsPromise(table.pid)) return;
            const res = signFreeAgent(state, state.userTid, table.pid, table.amount, table.years, table.withBonus);
            if (res.ok || res.state !== state) setState(res.state);
            if (!res.ok && res.error) window.alert(res.error);
          }}
        />
      )}

      <Notices
        notices={notices}
        onDismiss={dismissNotice}
        onOpenGame={(gid) => openGame(gid, false)}
      />
      {trophyOpen && <WorldsTrophy state={state} onClose={() => setTrophyOpen(false)} />}
      {/* BBGM-style Quick-Peek Player Scout Modal */}
      <QuickPlayerModal
        state={state}
        pid={quickScoutPid}
        onClose={() => setQuickScoutPid(null)}
        onOpenProfile={openPlayer}
        onCompare={addComparePlayer}
        onToggleWatch={handleToggleWatch}
        actions={quickScoutPid === null ? [] : playerActions(quickScoutPid)}
      />

      {/* Mobile Bottom App Tab Bar */}
      <TapTips />
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`mobile-bottom-btn ${view === 'dashboard' ? 'active' : ''}`}
          onClick={() => navigate('dashboard')}
        >
          <Home size={18} />
          <span>Home</span>
          {pending.length > 0 && <span className="nav-badge nav-badge-corner">{pending.length}</span>}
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
          className={`mobile-bottom-btn ${view === 'standings' ? 'active' : ''}`}
          onClick={() => navigate('standings')}
        >
          <Trophy size={18} />
          <span>Standings</span>
        </button>
        <button
          type="button"
          className={`mobile-bottom-btn ${view === nowTab.id ? 'active' : ''}`}
          onClick={() => navigate(nowTab.id)}
        >
          <nowTab.icon size={18} />
          <span>{nowTab.label}</span>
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
