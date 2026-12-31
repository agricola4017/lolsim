import { isUnseenProspect } from './engine/origin';
import { ChampionPeek } from './components/ChampionPeek';
import { getGameStory } from './engine/story/gameStory';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  ArrowLeftRight,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  GitCompare,
  Globe,
  History,
  Home,
  ListOrdered,
  Menu,
  Moon,
  Orbit,
  Save,
  Search,
  Shield,
  Sun,
  Swords,
  Table2,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  advanceFreeAgencyDay,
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
  makeLegendPlayer,
  rebalanceExistingLeagueRatings,
  releasePlayer,
  signFreeAgent,
  simDays,
  simNextDay,
  simPlayoffGame,
  simToPhaseEnd,
  swapRosterSlots,
  tidyRoster,
  updateGodModeSettings,
} from './engine/league';
import { simRemainingWorlds, simWorldsGame, simWorldsRound, simWorldsSeries } from './engine/international';
import { recordPuzzleReward } from './engine/puzzles';
import { addMissingClubs, declineClubs } from './engine/expansion';
import {
  BootResult,
  copyOtherWorld,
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
import { canQuickSim, isPaletteShortcut } from './utils/shortcuts';
import { LeagueState, PHASE_LABELS, WorldKind } from './types';
import { exportTextFile, toFileSlug } from './utils/exportFile';
import {
  buildHashUrl,
  computeNavBadges,
  NAV_SECTIONS,
  NavItem,
  parseHashRoute,
  ParsedRoute,
  resolveNavTarget,
  ViewId,
} from './utils/navigation';
import { useOverlayBack } from './utils/overlayBack';
import { getPlayActions, getPlayLinks } from './utils/playActions';
import { buildPlayerActions } from './utils/playerActions';
import { PaletteQuickAction } from './utils/paletteSearch';
import { CommandPalette } from './components/CommandPalette';
import { ConfirmDialogSpec, ConfirmModal } from './components/ConfirmModal';
import { LeagueUpgradeCards } from './components/LeagueUpgradeCards';
import { TeamLogo } from './components/TeamLogo';
import { PlayerHoverCard } from './components/PlayerHoverCard';
import { LeagueContext } from './components/StatWheel';
import { TeamPeek } from './components/TeamPeek';
import { isTouch } from './utils/touch';
import { QuickPlayerModal } from './components/QuickPlayerModal';
import { Notices } from './components/Notices';
import { SaveStatus } from './components/SaveStatus';
import { PlayButton, usePlayDefault } from './components/PlayButton';
import { markSeen } from './engine/explore';
import { StageLine } from './components/home/StageStrip';
import { WorldsTrophy } from './components/WorldsTrophy';
import { wonWorlds } from './engine/worldsFinish';
import { YearInReview } from './components/YearInReview';
import { picksOpponent } from './engine/pendingQuestions';
import { simToFinal, simToMyMatch } from './engine/skips';
import { landsOnHome, stageDef } from './engine/stages';
import { findGame, isClashGame, sameDayGames } from './utils/matchLookup';
import { clashOn, setClashPlan } from './engine/clash';
import { WorldView } from './views/WorldView';
import { getNewGames, getSimNotices, isUserGame, Notice } from './utils/notices';
import { DashboardView } from './views/DashboardView';
import { StandingsHubTab, StandingsHubView } from './views/StandingsHubView';
import { StatsHubTab, StatsHubView } from './views/StatsHubView';
import { PostseasonTab, PostseasonView } from './views/PostseasonView';
import { RosterHubTab, RosterHubView } from './views/RosterHubView';
import { DraftHubTab, DraftHubView } from './views/DraftHubView';
import { ScoutingTab, ScoutingView } from './views/ScoutingView';
import { WhatIfsTab, WhatIfsView } from './views/WhatIfsView';
import { ClubTab, ClubView } from './views/ClubView';
import { GameView } from './views/GameView';
import { ScheduleView } from './views/ScheduleView';
import { PlayerView } from './views/PlayerView';
import { AwardsHistoryView } from './views/AwardsHistoryView';
import { FreeAgentsUiState, FreeAgentsView, DEFAULT_FA_UI_STATE } from './views/FreeAgentsView';
import { TradeView } from './views/TradeView';
import { GodModeView } from './views/GodModeView';
import { SavesView } from './views/SavesView';
import { LoreAndDreamView } from './views/LoreAndDreamView';
import { QuestsView } from './views/QuestsView';
import { TeamHistoryView } from './views/TeamHistoryView';
import { draftPlayer } from './engine/draft';
import { TradeOfferCards } from './components/TradeOfferCards';
import { acceptTradeOffer, declineTradeOffer, takeStance } from './engine/tradeOffers';
import { buyReport } from './engine/scouting';
import { buyListed, sellToClub } from './engine/listings';
import { PlaybookCard } from './components/round2/PlaybookCard';
import { Round2Cards } from './components/round2/Round2Cards';
import { KitchenTable } from './components/round2/KitchenTable';
import { MineMarker } from './components/MineMarker';
import { MuseumView } from './views/MuseumView';
import { abroadTableFor, TABLE_OVR, tableNeeded, tablesRemaining } from './engine/round2/features';
import { Banners, ChapterCard, Retirements } from './components/CareerCards';
import { answerChapter } from './engine/dynasty';
import { MetaCard } from './components/MetaCard';
import { OwnerCard } from './components/OwnerCard';
import { TeamAnalystCardView } from './components/TeamAnalystCard';
import { acceptJob, chooseAim, demandsAtRisk } from './engine/owner';
import { MidseasonCard, SeasonReviewCard, SeriesPlanCard, StaffCard } from './components/ChoiceCards';
import { chooseMentor, chooseStaff, planSeries, toggleToken } from './engine/decisions';
import { userSeries } from './engine/elimination';
import { signCornerstone } from './engine/cornerstone';
import { knockoutRound } from './engine/round2/playbook';
import { BuyoutCard } from './components/BuyoutCard';
import { answerBid, buyOut } from './engine/buyouts';
import { addLegend, addPowerhouse, startStory } from './engine/storyline';
import { StorylineTools } from './components/StorylineTools';
import { answerCompetitiveOffer } from './engine/rivalClubs';
import { coachesPicks, setWorldsStyle, signForWorlds, toggleCamp, windowOpen } from './engine/worldsPrep';
import { answerBudgetOffer } from './engine/budget';
import {
  breakFaPromise,
  canSignFreeAgentToday,
  hireScoutAdvisor,
  isMultiDayFaActive,
  makeFaPromise,
} from './engine/freeAgency';
import { getContractRequest, PROMISE_TEXT } from './engine/frontOffice';
import { GamePlanRow } from './components/MatchPlanCard';
import { LineupPreview } from './components/LineupPreview';
import {
  answerKidOffer,
  callUp,
  joinAcademy,
  releaseFromAcademy,
  setAcademyMold,
  setAcademyPlan,
  setAcademyScoutRole,
  signProDeal,
} from './engine/academy';
import { toggleRestNextGame } from './engine/benchCalls';
import { KidOfferCard } from './components/AcademyPanel';
import { IntlBidCard } from './components/IntlBidCard';
import { PressQuoteCard } from './components/PressQuoteCard';
import { ShareCardModal, ShareCardSpec } from './components/ShareCardModal';
import { isSfxEnabled, playSfx, setSfxEnabled, suspendAudio, unlockAudio } from './utils/sfx';
import { recallLoan, sendOnLoan } from './engine/academyLoans';
import { swapImportProblem } from './engine/imports';
import { abroadBuyoutFee, acceptAbroadSale, answerIntlBid, buyOutAbroadPlayer } from './engine/transfers';
import { TapTips } from './components/TapTips';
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
import { RaisedMarker } from './components/RaisedRookies';
import { GoalsCard } from './components/GoalsCard';
import { useOtherWorld } from './utils/useOtherWorld';
import { useRosterWorlds } from './utils/useRosterWorlds';
import { SeasonEventsCard, SeasonQuestionCard } from './components/SeasonEventsCard';

const NAV_ICONS: Record<NavItem['icon'], typeof Home> = {
  home: Home,
  calendar: Calendar,
  crown: Crown,
  trophy: Trophy,
  table: Table2,
  globe: Globe,
  users: Users,
  building: Building2,
  flame: Flame,
  user_plus: UserPlus,
  swap: ArrowLeftRight,
  draft: ListOrdered,
  compare: GitCompare,
  award: Award,
  history: History,
  swords: Swords,
  orbit: Orbit,
  save: Save,
  shield: Shield,
};

export default function App({ boot }: { boot: BootResult }) {
  const [activeSlotId, setActiveSlotId] = useState<string>(boot.slotId);
  const [state, setState] = useState<LeagueState>(boot.state);
  const [table, setTable] = useState<{
    pid: number;
    amount?: number;
    years?: number;
    withBonus?: boolean;
    abroad?: { clubId: string; fee: number };
  } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState<string | null>(boot.loadError ?? null);
  const [leagueSlots, setLeagueSlots] = useState<LeagueSlotMeta[]>(() => listLeagueSlots());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());

  const initialRoute = useMemo(
    () => parseHashRoute(window.location.hash, state.userTid),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [view, setView] = useState<ViewId>(initialRoute.view);
  const [activeTab, setActiveTab] = useState<string | undefined>(initialRoute.tab);
  const [selectedTid, setSelectedTid] = useState<number>(initialRoute.tid ?? state.userTid);
  const [selectedPid, setSelectedPid] = useState<number>(initialRoute.pid ?? state.players[0]?.pid ?? 1);
  const [selectedGid, setSelectedGid] = useState<number | null>(initialRoute.gid ?? null);
  const [editPlayer, setEditPlayer] = useState<boolean>(Boolean(initialRoute.edit));
  const [autoPlayLive, setAutoPlayLive] = useState<boolean>(Boolean(initialRoute.live));
  const [comparePids, setComparePids] = useState<number[]>(initialRoute.comparePids ?? []);
  const [worldPath, setWorldPath] = useState(initialRoute.path);
  const [routeSeason, setRouteSeason] = useState<number | undefined>(initialRoute.season);
  const [routeWorldId, setRouteWorldId] = useState<string | undefined>(initialRoute.worldId);
  const [playMenuOpen, setPlayMenuOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogSpec | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [watching, setWatching] = useState<{ gid: number; prev: LeagueState; next: LeagueState } | null>(null);
  const [mainAction, chooseMainAction] = usePlayDefault();
  const [trophyOpen, setTrophyOpen] = useState(false);
  const [reviewSeason, setReviewSeason] = useState<number | null>(null);
  const [shareCard, setShareCard] = useState<ShareCardSpec | null>(null);
  const [sfxEnabled, setSfxEnabledState] = useState<boolean>(() => isSfxEnabled());
  const [quickScoutPid, setQuickScoutPid] = useState<number | null>(null);
  const [peekTid, setPeekTid] = useState<number | null>(null);
  const [peekChamp, setPeekChamp] = useState<string | null>(null);
  const [counterTid, setCounterTid] = useState<number>();
  const [faUiState, setFaUiState] = useState<FreeAgentsUiState>(() => ({
    ...DEFAULT_FA_UI_STATE,
    season: state.season,
    slotId: activeSlotId,
  }));

  useEffect(() => {
    setFaUiState((prev) =>
      prev.season === state.season && prev.slotId === activeSlotId
        ? prev
        : { ...DEFAULT_FA_UI_STATE, season: state.season, slotId: activeSlotId }
    );
  }, [state.season, activeSlotId]);
  const [tickerCollapsed, setTickerCollapsed] = useState<boolean>(
    () => localStorage.getItem('lolsim_ticker_collapsed') === '1'
  );
  const playMenuRef = useRef<HTMLDivElement>(null);
  const tickerRef = useRef<HTMLDivElement>(null);

  // Android hardware Back stack (registered bottom -> top)
  useOverlayBack(mobileSidebarOpen, () => setMobileSidebarOpen(false));
  useOverlayBack(trophyOpen, () => setTrophyOpen(false));
  useOverlayBack(reviewSeason !== null, () => setReviewSeason(null));
  useOverlayBack(shareCard !== null, () => setShareCard(null));
  useOverlayBack(table !== null, () => setTable(null));
  useOverlayBack(quickScoutPid !== null, () => setQuickScoutPid(null));
  useOverlayBack(peekTid !== null, () => setPeekTid(null));
  useOverlayBack(peekChamp !== null, () => setPeekChamp(null));
  useOverlayBack(paletteOpen, () => setPaletteOpen(false));
  useOverlayBack(confirmDialog !== null, () => {
    confirmDialog?.onCancel?.();
    setConfirmDialog(null);
  });

  const handleToggleSfx = useCallback(() => {
    setSfxEnabledState((prev) => {
      const next = !prev;
      setSfxEnabled(next);
      if (next) {
        unlockAudio();
        playSfx('toggle_on');
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const unlock = () => unlockAudio();
    const onVisibility = () => {
      if (document.hidden) suspendAudio();
    };
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    window.addEventListener('keydown', unlock, { passive: true, once: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const toggleTickerCollapsed = () => {
    setTickerCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem('lolsim_ticker_collapsed', next ? '1' : '0');
      return next;
    });
  };

  const addNotices = useCallback((added: Notice[]) => {
    const isResult = (n: Notice) => n.id.startsWith('result-');
    const ids = new Set(added.map((n) => n.id));
    const replaced = (n: Notice) => ids.has(n.id) || (isResult(n) && added.some(isResult));
    if (added.some((n) => n.kind === 'quest' || n.kind === 'signing' || n.kind === 'feat')) {
      playSfx('notice');
    }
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

  const applyRoute = useCallback((route: ParsedRoute) => {
    setView(route.view);
    setActiveTab(route.tab);
    setRouteSeason(route.season);
    setRouteWorldId(route.worldId);
    if (route.tid !== undefined) setSelectedTid(route.tid);
    if (route.pid !== undefined) setSelectedPid(route.pid);
    if (route.gid !== undefined) setSelectedGid(route.gid);
    if (route.view === 'world') setWorldPath(route.path);
    setAutoPlayLive(Boolean(route.live));
    setEditPlayer(Boolean(route.edit));
    if (route.comparePids !== undefined) setComparePids(route.comparePids);
    setQuickScoutPid(null);
    setPeekTid(null);
    setPeekChamp(null);
    setTable(null);
    setShareCard(null);
    setPaletteOpen(false);
    setMobileSidebarOpen(false);
    setPlayMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const pushRoute = useCallback(
    (route: ParsedRoute) => {
      const nextHash = buildHashUrl(route);
      if (window.location.hash !== nextHash) window.location.hash = nextHash;
      applyRoute(route);
    },
    [applyRoute]
  );

  useEffect(() => {
    if (!window.location.hash) window.history.replaceState(null, '', '#/dashboard');
    const onHashChange = () => applyRoute(parseHashRoute(window.location.hash, state.userTid));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [state.userTid, applyRoute]);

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
  useRosterWorlds(state, activeSlotId, setState);

  const seasonGroup = stageDef(state).group;
  useEffect(() => {
    markSeen(seasonGroup, view);
  }, [seasonGroup, view]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.body.style.overflow = mobileSidebarOpen || paletteOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileSidebarOpen, paletteOpen]);

  const userTeam = useMemo(
    () => state.teams.find((t) => t.tid === state.userTid) ?? state.teams[0],
    [state.teams, state.userTid]
  );
  const recentGames = useMemo(() => [...state.games].slice(-14).reverse(), [state.games]);
  const teamById = useMemo(() => new Map(state.teams.map((t) => [t.tid, t])), [state.teams]);
  const navBadges = useMemo(() => computeNavBadges(state), [state]);

  const navigate = useCallback(
    (nextTarget: string, teamId?: number) => {
      pushRoute(resolveNavTarget(nextTarget, state.userTid, teamId));
    },
    [pushRoute, state.userTid]
  );

  const openPlayer = useCallback((pid: number) => pushRoute({ view: 'player', pid }), [pushRoute]);
  const openGame = useCallback((gid: number, live = false) => pushRoute({ view: 'game', gid, live }), [pushRoute]);
  // On a touch screen a first tap peeks; the sheet leads to the full page
  const peekPlayer = useCallback(
    (pid: number) => {
      if (isTouch() && state.players.some((p) => p.pid === pid)) {
        setPeekTid(null);
        setQuickScoutPid(pid);
      } else openPlayer(pid);
    },
    [openPlayer, state.players]
  );
  const peekTeam = useCallback(
    (tid: number) => {
      if (isTouch() && state.teams.some((t) => t.tid === tid)) setPeekTid(tid);
      else navigate('roster', tid);
    },
    [navigate, state.teams]
  );

  const addComparePlayer = useCallback(
    (pid: number) => {
      const next = [...comparePids.filter((id) => id !== pid), pid].slice(-4);
      pushRoute({ view: 'compare', tab: 'compare', comparePids: next });
    },
    [comparePids, pushRoute]
  );
  const openCompareList = useCallback(
    (pids: number[]) => pushRoute({ view: 'compare', tab: 'compare', comparePids: pids.slice(0, 4) }),
    [pushRoute]
  );

  const withPromiseConfirm = (pid: number, run: () => void): boolean => {
    const player = state.players.find((p) => p.pid === pid);
    const req = player && getContractRequest(state, player);
    if (!player || !req || state.settings.spectatorMode) {
      run();
      return true;
    }
    const text = req.text || PROMISE_TEXT[req.kind];
    setConfirmDialog({
      title: `${player.ign} wants a promise`,
      badge: 'Contract Promise',
      tone: 'warning',
      body: `${player.ign} is asking for ${text}.`,
      detail: 'Breaking this promise costs 25% of their salary, hurts FA Trust, and may make them refuse to re-sign.',
      confirmLabel: 'Agree & Sign',
      cancelLabel: 'Cancel',
      onConfirm: run,
    });
    return false;
  };

  const withOwnerConfirm = (pids: number[], run: () => void): boolean => {
    const broken = demandsAtRisk(state, pids);
    if (broken.length === 0) {
      run();
      return true;
    }
    setConfirmDialog({
      title: 'Conflicts with Owner Mandate',
      badge: 'Owner Demand',
      tone: 'warning',
      body: `This goes against what the owner asked: ${broken.join('; ')}.`,
      detail: 'Proceeding will cost job security at season review.',
      confirmLabel: 'Go Ahead',
      cancelLabel: 'Cancel',
      onConfirm: run,
    });
    return false;
  };

  const handleSimResultNavigation = useCallback(
    (prev: LeagueState, next: LeagueState, { openUserGame = false, stay = false } = {}): number | undefined => {
      // A new season starting means the old one is complete, retirements and all
      if (next.season > prev.season && next.phase === 'PRESEASON') setReviewSeason(prev.season);
      if (stay) return undefined;
      if (landsOnHome(prev, next)) {
        pushRoute({ view: 'dashboard' });
        if (next.phase === 'RESIGNING' && wonWorlds(next)) {
          setTrophyOpen(true);
          playSfx('trophy');
        }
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

  const finishSim = useCallback(
    (next: LeagueState, opts: { live?: boolean; openUserGame?: boolean } = {}) => {
      setState(next);
      setPlayMenuOpen(false);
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

  const handleSimNextDay = useCallback(() => finishSim(simNextDay(state), { openUserGame: true }), [state, finishSim]);
  const handleLiveSimNextGame = useCallback(() => finishSim(simNextDay(state), { live: true }), [state, finishSim]);
  const handleSimDays = useCallback((n: number) => finishSim(simDays(state, n)), [state, finishSim]);
  const handleSimToPhaseEnd = useCallback(() => finishSim(simToPhaseEnd(state)), [state, finishSim]);
  const handleSimToSeasonEnd = useCallback(() => {
    let cur = state;
    let guard = 0;
    while (
      ['PRESEASON', 'REGULAR_SEASON', 'PLAYOFFS', 'WORLDS_PREP', 'WORLDS_QUALIFIER', 'WORLDS'].includes(cur.phase) &&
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
      setConfirmDialog({
        title: 'Move on to Free Agency?',
        badge: 'Offseason',
        tone: leaving.length > 0 ? 'warning' : 'default',
        body:
          leaving.length > 0
            ? `These expiring players will leave your club: ${leaving.join(', ')}.`
            : 'All expiring contracts are handled.',
        confirmLabel: 'Start Free Agency',
        cancelLabel: 'Stay in Re-Signing',
        onConfirm: () => finishSim(advancePhase(state)),
      });
      return;
    }
    finishSim(advancePhase(state));
  }, [state, finishSim]);

  // Hold a finger on a name to set that player beside yours in the same role
  useEffect(() => {
    let timer: number | undefined;
    let from = { x: 0, y: 0 };
    let held = false;
    const cancel = () => window.clearTimeout(timer);
    const nameAt = (target: EventTarget | null) =>
      target instanceof Element ? target.closest('[data-press-pid], [data-hover-pid], [data-pid]') : null;
    const onDown = (e: TouchEvent) => {
      held = false;
      const el = nameAt(e.target);
      if (!el || e.touches.length !== 1) return;
      const pid = Number(el.getAttribute('data-press-pid') ?? el.getAttribute('data-hover-pid') ?? el.getAttribute('data-pid'));
      const player = state.players.find((p) => p.pid === pid);
      // A kid you raised keeps their ratings out of sight until draft day
      if (!player || isUnseenProspect(state, player)) return;
      from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      cancel();
      timer = window.setTimeout(() => {
        held = true;
        const beside = state.players
          .filter((p) => p.tid === state.userTid && p.role === player.role && p.pid !== pid)
          .sort((a, b) => a.rosterSlot - b.rosterSlot)[0];
        setQuickScoutPid(null);
        setPeekTid(null);
        openCompareList(beside ? [beside.pid, pid] : [pid]);
      }, 550);
    };
    const onMove = (e: TouchEvent) => {
      if (Math.hypot(e.touches[0].clientX - from.x, e.touches[0].clientY - from.y) > 10) cancel();
    };
    // The finger lifting after a long press mustn't also count as a tap
    const swallow = (e: Event) => {
      if (!held) return;
      held = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onMenu = (e: Event) => {
      if (isTouch() && nameAt(e.target)) e.preventDefault();
    };
    document.addEventListener('touchstart', onDown, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', cancel);
    document.addEventListener('touchcancel', cancel);
    document.addEventListener('click', swallow, true);
    document.addEventListener('contextmenu', onMenu);
    return () => {
      cancel();
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', cancel);
      document.removeEventListener('touchcancel', cancel);
      document.removeEventListener('click', swallow, true);
      document.removeEventListener('contextmenu', onMenu);
    };
  }, [state, openCompareList]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!(e.target instanceof Element)) return;
      const champ = e.target.closest('[data-champ]');
      if (champ) {
        setPeekChamp(champ.getAttribute('data-champ'));
        return;
      }
      if (!isTouch()) return;
      const el = e.target.closest('[data-hover-pid], [data-pid]');
      if (!el || e.target.closest('button, a, input, select, label, summary, [role="button"]')) return;
      // A row that does something when tapped keeps doing only that
      if (window.getComputedStyle(el).cursor === 'pointer') return;
      const pid = Number(el.getAttribute('data-hover-pid') ?? el.getAttribute('data-pid'));
      if (state.players.some((p) => p.pid === pid)) setQuickScoutPid(pid);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [state.players]);

  const popupOpen =
    table !== null ||
    quickScoutPid !== null ||
    peekTid !== null ||
    peekChamp !== null ||
    paletteOpen ||
    shareCard !== null ||
    trophyOpen ||
    reviewSeason !== null ||
    confirmDialog !== null;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (playMenuRef.current && !playMenuRef.current.contains(e.target as Node)) {
        setPlayMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPaletteShortcut(e)) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setPlayMenuOpen((v) => !v);
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }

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
  }, [handleSimNextDay, handleSimDays, state.phase, popupOpen]);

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

  const handleExportLeague = useCallback(() => {
    const filename = `lolsim-${toFileSlug(state.name)}-s${state.season}.json`;
    exportTextFile(filename, JSON.stringify(state)).catch((err: unknown) => {
      showToast(
        'info',
        'Export failed',
        err instanceof Error ? err.message : 'Could not save the league file.',
        '#dc3545'
      );
    });
  }, [state, showToast]);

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

  const canLeaveLeague = async (): Promise<boolean> => {
    const res = await saveLeague(state, activeSlotId);
    if (res.ok) return true;
    return new Promise<boolean>((resolve) => {
      setConfirmDialog({
        title: 'Unsaved League Changes',
        badge: 'Save Warning',
        tone: 'danger',
        body: `"${state.name}" could not be saved (${res.error}). Leaving now will lose changes since the last save.`,
        detail: 'Stay to export a JSON backup first, or leave anyway.',
        confirmLabel: 'Leave Anyway',
        cancelLabel: 'Stay & Export',
        onConfirm: () => resolve(true),
        onCancel: () => resolve(false),
      });
    });
  };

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

  const handleCreateLeagueSlot = async (
    name: string,
    userTid: number,
    world: WorldKind,
    competitive: boolean
  ): Promise<boolean> => {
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
      const remainingDays = new Set(state.schedule.filter((s) => !s.playoffs && !s.played).map((s) => s.day));
      return `Day ${state.day}/${regDays.size || 18} (${remainingDays.size}d left)`;
    }
    if (state.phase === 'PLAYOFFS') return `${state.playoffs.filter((s) => s.winnerTid === undefined).length} series left`;
    if (state.phase === 'WORLDS_PREP') return windowOpen(state) ? 'Window open' : 'Playoffs over';
    if (state.phase === 'WORLDS_QUALIFIER') return `${state.qualifier?.series.filter((s) => s.winnerTid === undefined).length ?? 0} series left`;
    if (state.phase === 'WORLDS') return state.worlds?.series.find((s) => !s.winnerId && s.blueId && s.redId)?.roundName.replace(/^Worlds /, '') ?? 'Worlds';
    if (state.phase === 'PRESEASON') return `${2 * (state.teams.length - 1)}d season ready`;
    if (state.phase === 'FREE_AGENCY' && isMultiDayFaActive(state)) {
      return `FA Day ${state.freeAgency!.day}/${state.freeAgency!.totalDays}`;
    }
    return 'Offseason';
  }, [state.phase, state.schedule, state.day, state.playoffs, state.worlds, state.qualifier, state.clash, state.teams.length, state.freeAgency]);

  const [liveRevealedGid, setLiveRevealedGid] = useState<number | null>(null);
  const spoilerHiddenGid =
    view === 'game' && autoPlayLive && selectedGid !== liveRevealedGid ? selectedGid : null;
  const spoilerGame = spoilerHiddenGid !== null ? findGame(state, spoilerHiddenGid) : undefined;

  // The rest of that match day stays hidden too, so the ticker can't give the table away
  const spoilerGames = spoilerGame ? [spoilerGame, ...sameDayGames(state, spoilerGame)] : [];

  useEffect(() => {
    if (!watching || spoilerHiddenGid === watching.gid) return;
    const onScreen = view === 'game' && selectedGid === watching.gid;
    setWatching(null);
    handleSimResultNavigation(watching.prev, watching.next, { stay: true });
    addNotices(getSimNotices(watching.prev, watching.next, onScreen ? watching.gid : undefined));
  }, [watching, spoilerHiddenGid, view, selectedGid, handleSimResultNavigation, addNotices]);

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
    withPromiseConfirm(pid, () => {
      const res = signCornerstone(state, pid);
      if (!res.ok) return showToast('info', 'Not re-signed', res.error ?? '', '#dc3545');
      announceSigning(res.state, pid);
    });
  };

  const resignPlayer = (pid: number) => {
    if (tableNeeded(state, pid)) return setTable({ pid });
    withPromiseConfirm(pid, () => {
      const res = signFreeAgent(state, state.userTid, pid);
      if (!res.ok) return showToast('info', 'Not re-signed', res.error ?? '', '#dc3545');
      announceSigning(res.state, pid);
    });
  };

  const shownRecord = (team: { tid: number; wins: number; losses: number }): string => {
    const g = spoilerGames.find((x) => x.blue.tid === team.tid || x.red.tid === team.tid);
    const counted = g && !g.playoffs && g.season === state.season;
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

  const playActions = getPlayActions(state, {
    simNextDay: handleSimNextDay,
    liveSimNextGame: handleLiveSimNextGame,
    simDays: handleSimDays,
    simToPhaseEnd: handleSimToPhaseEnd,
    simToSeasonEnd: handleSimToSeasonEnd,
    simToMyMatch: () => finishSim(simToMyMatch(state)),
    simToFinal: () => finishSim(simToFinal(state)),
    simWorldsRound: () => finishSim(simWorldsRound(state)),
    advancePhase: handleAdvancePhase,
  });
  const main = mainAction(playActions);

  const handleSwapSlots = (tid: number, a: number, b: number) => {
    const prob = swapImportProblem(state, tid, a, b);
    if (prob) {
      showToast('info', 'Import limit reached', prob, '#dc3545');
      return;
    }
    setState((prev) => swapRosterSlots(prev, tid, a, b));
  };

  const handleBuyoutAbroad = (clubId: string, rivalPid: number) => {
    const club = state.internationalRivals?.find((r) => r.id === clubId);
    const starter = club?.starters.find((s) => s.pid === rivalPid);
    if (
      club &&
      starter &&
      starter.ratings.ovr >= TABLE_OVR &&
      tablesRemaining(state) > 0 &&
      abroadTableFor(state, clubId, rivalPid)
    ) {
      setTable({
        pid: rivalPid,
        abroad: { clubId, fee: abroadBuyoutFee(state, club, starter) },
      });
      return;
    }
    const res = buyOutAbroadPlayer(state, state.userTid, clubId, rivalPid);
    if (res.ok && res.pid) {
      setState(res.state);
      const arrived = res.state.players.find((p) => p.pid === res.pid);
      if (arrived) {
        showToast(
          'signing',
          `SIGNED: ${arrived.ign}!`,
          `${userTeam.name} bought out ${arrived.ign} from ${club?.name ?? 'abroad'}.`,
          userTeam.color
        );
      }
    } else if (res.error) {
      showToast('info', 'Buyout unavailable', res.error, '#dc3545');
    }
  };

  const handleSellAbroad = (pid: number, clubId: string) => {
    withOwnerConfirm([pid], () => {
      const player = state.players.find((p) => p.pid === pid);
      const res = acceptAbroadSale(state, pid, clubId);
      if (res.ok && res.fee !== undefined) {
        setState(res.state);
        showToast(
          'trade',
          `SOLD ABROAD: ${player?.ign ?? 'Player'}`,
          `Transferred to ${res.clubName ?? 'abroad'} for $${res.fee}K.`,
          userTeam.color
        );
      } else if (res.error) {
        showToast('info', 'Transfer unavailable', res.error, '#dc3545');
      }
    });
  };

  const handleBuyListed = (pid: number) => {
    const res = buyListed(state, state.userTid, pid);
    if (res.ok) {
      setState(res.state);
      const arrived = res.state.players.find((p) => p.pid === pid);
      if (arrived) {
        showToast('signing', `SIGNED: ${arrived.ign}!`, `${userTeam.name} bought out ${arrived.ign}.`, userTeam.color);
      }
    } else if (res.error) {
      showToast('info', 'Buyout unavailable', res.error, '#dc3545');
    }
  };

  const handleSellHome = (pid: number, tid: number) => {
    withOwnerConfirm([pid], () => {
      const player = state.players.find((p) => p.pid === pid);
      const res = sellToClub(state, pid, tid);
      if (res.ok && res.fee !== undefined) {
        setState(res.state);
        showToast(
          'trade',
          `SOLD: ${player?.ign ?? 'Player'}`,
          `Bought out by ${res.clubName} for $${res.fee}K.`,
          userTeam.color
        );
      } else if (res.error) {
        showToast('info', 'Transfer unavailable', res.error, '#dc3545');
      }
    });
  };

  const playerActions = (pid: number) =>
    buildPlayerActions(state, pid, {
      closeQuickScout: () => setQuickScoutPid(null),
      navigate,
      resignPlayer,
      swapSlots: handleSwapSlots,
      releasePlayer: (id) => {
        withOwnerConfirm([id], () =>
          setState((prev) => releasePlayer(prev, id, prev.settings.enabled ? true : undefined))
        );
      },
      tradeFor: (tid) => {
        setCounterTid(tid);
        pushRoute({ view: 'trade' });
      },
      callUp: (id) => setState((prev) => callUp(prev, id)),
      recallLoan: (id) => setState((prev) => recallLoan(prev, id)),
    });

  const paletteActions = useMemo<PaletteQuickAction[]>(
    () => [
      ...(canQuickSim({ phase: state.phase, repeat: false, popupOpen: false })
        ? [
            {
              id: 'sim-day',
              title: clashOn(state) ? 'Play next Clash match' : 'Advance 1 day',
              subtitle: 'Simulate the next day',
              keywords: 'sim play next day advance',
              badge: 'S',
              run: handleSimNextDay,
            },
            {
              id: 'watch-next',
              title: 'Watch next match',
              subtitle: 'Open live play-by-play replay',
              keywords: 'live broadcast watch game',
              run: handleLiveSimNextGame,
            },
          ]
        : []),
      {
        id: 'toggle-sfx',
        title: sfxEnabled ? 'Turn Match SFX Off' : 'Turn Match SFX On',
        subtitle: 'Audio cues for live replays',
        keywords: 'sound audio mute sfx volume',
        run: handleToggleSfx,
      },
      {
        id: 'share-dynasty',
        title: 'Share Dynasty Poster',
        subtitle: 'Export PNG/SVG franchise card',
        keywords: 'share card poster png svg export',
        run: () => setShareCard({ kind: 'dynasty', tid: state.userTid }),
      },
      {
        id: 'toggle-theme',
        title: theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode',
        subtitle: 'Appearance',
        keywords: 'theme dark light mode',
        run: () => setTheme((t) => (t === 'light' ? 'dark' : 'light')),
      },
      {
        id: 'export-backup',
        title: 'Export league backup',
        subtitle: 'Download JSON save file',
        keywords: 'save json backup download',
        run: handleExportLeague,
      },
    ],
    [state, theme, sfxEnabled, handleToggleSfx, handleSimNextDay, handleLiveSimNextGame, handleExportLeague]
  );

  const change = (make: (prev: LeagueState) => LeagueState) => setState((prev) => make(prev));
  const story = { state, onChange: change, onSelectPlayer: peekPlayer };
  const handleHireAnalyst = () => {
    const res = hireScoutAdvisor(state);
    if (res.ok) {
      setState(res.state);
      showToast('info', 'Team Analyst hired', 'Season brief, owner plan advice, and FA Scout Advisor are now active.');
    } else if (res.error) {
      showToast('info', 'Analyst unavailable', res.error, '#dc3545');
    }
  };
  const ownerCard = (
    <OwnerCard
      state={state}
      onAim={(aim) => setState((prev) => chooseAim(prev, aim))}
      onHireAnalyst={handleHireAnalyst}
    />
  );
  const staffCard = (
    <StaffCard
      state={state}
      onChoose={(staff, pids) => setState((prev) => chooseStaff(prev, staff, pids))}
      onMentor={(mentee, mentor, lesson) => setState((prev) => chooseMentor(prev, mentee, mentor, lesson))}
      onToken={(pid) => setState((prev) => toggleToken(prev, pid))}
      onSelectPlayer={peekPlayer}
    />
  );
  const series = userSeries(state);
  const seriesCard = picksOpponent(state)
    ? null
    : series && knockoutRound(state, series.id) === undefined
      ? <SeriesPlanCard state={state} onPlan={(plan) => setState((prev) => planSeries(prev, userSeries(prev)!, plan))} />
      : <PlaybookCard state={state} onChange={change} />;
  const buyoutCard = (
    <BuyoutCard
      state={state}
      onBuy={(pid) => setState((prev) => buyOut(prev, prev.userTid, pid, tidyRoster))}
      onAnswerBid={(accept) => {
        if (accept && state.buyoutBid) {
          withOwnerConfirm([state.buyoutBid.pid], () =>
            setState((prev) => answerBid(prev, true, tidyRoster))
          );
          return;
        }
        setState((prev) => answerBid(prev, accept, tidyRoster));
      }}
      onSelectPlayer={peekPlayer}
    />
  );

  const scrollTicker = (dir: -1 | 1) => {
    tickerRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const nowTab: { id: ViewId; label: string; icon: typeof Home } =
    ['PLAYOFFS', 'WORLDS_PREP', 'WORLDS_QUALIFIER', 'WORLDS'].includes(state.phase)
      ? {
          id: 'playoffs',
          label: state.phase === 'WORLDS' ? 'Worlds' : state.phase === 'WORLDS_QUALIFIER' ? 'Qualifier' : 'Playoffs',
          icon: Crown,
        }
      : state.phase === 'REGULAR_SEASON'
        ? { id: 'trade', label: 'Trade', icon: ArrowLeftRight }
        : navBadges.draftLive
          ? { id: 'draft', label: 'Draft', icon: ListOrdered }
          : { id: 'free_agents', label: 'Sign', icon: UserPlus };

  const renderBadge = (id: ViewId) => {
    if (id === 'dashboard' && navBadges.pendingCount > 0) {
      return (
        <span className="badge" style={{ background: 'var(--accent-green)', color: '#fff' }}>
          {navBadges.pendingCount}
        </span>
      );
    }
    if (id === 'draft' && navBadges.draftLive) {
      return (
        <span className="badge" style={{ background: 'var(--accent-green)', color: '#fff', fontSize: 10 }}>
          LIVE
        </span>
      );
    }
    if (id === 'compare' && navBadges.watchCount > 0) {
      return (
        <span className="badge" style={{ background: 'var(--bg-surface-alt)', color: 'var(--text-muted)', fontSize: 10 }}>
          {navBadges.watchCount}
        </span>
      );
    }
    if (id === 'other_world' && navBadges.otherWorldReady) {
      return <span className="team-dot" style={{ background: 'var(--god-purple)' }} title="New Other World season ready" />;
    }
    return null;
  };

  return (
    <LeagueContext.Provider value={state}>
    <div className="app-shell">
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

        <div className="play-menu-wrap" ref={playMenuRef}>
          <PlayButton
            actions={playActions}
            main={main}
            onChooseDefault={chooseMainAction}
            links={getPlayLinks(state, navigate)}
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
            {userTeam.abbrev} ({shownRecord(userTeam)}) · {spoilerGame ? 'Watching live' : seasonDaySummary}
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
          type="button"
          className="topbar-search-btn"
          onClick={() => setPaletteOpen(true)}
          title="Quick jump (Ctrl+K or /)"
          aria-label="Quick jump"
        >
          <Search size={16} />
          <span className="hint-mouse">Jump</span>
          <kbd className="topbar-search-kbd hint-mouse">Ctrl+K</kbd>
        </button>

        <button
          type="button"
          className="btn-icon desktop-only-icon"
          onClick={handleToggleSfx}
          title={sfxEnabled ? 'Match SFX On (click to mute)' : 'Match SFX Off (click to enable)'}
          aria-label={sfxEnabled ? 'Mute match SFX' : 'Enable match SFX'}
          aria-pressed={sfxEnabled}
        >
          {sfxEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
        </button>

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

      <div
        className={`sidebar-backdrop ${mobileSidebarOpen ? 'open' : ''}`}
        onClick={() => setMobileSidebarOpen(false)}
      />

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
          <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
            <button
              type="button"
              className="sidebar-quick-tools-btn"
              onClick={handleToggleSfx}
              aria-pressed={sfxEnabled}
              title={sfxEnabled ? 'Match SFX On' : 'Match SFX Off'}
            >
              {sfxEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
              <span>{sfxEnabled ? 'SFX' : 'Mute'}</span>
            </button>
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
        </div>

        <button
          type="button"
          className="sidebar-jump-btn"
          onClick={() => {
            setMobileSidebarOpen(false);
            setPaletteOpen(true);
          }}
        >
          <Search size={14} />
          <span>Jump to player, team, page…</span>
        </button>

        {NAV_SECTIONS.map((group) => (
          <div key={group.section}>
            <div className="sidebar-section-title">{group.section}</div>
            {group.items.map((item) => {
              const Icon = NAV_ICONS[item.icon];
              return (
                <button
                  key={item.id}
                  className={`sidebar-link ${view === item.id ? 'active' : ''} ${item.god ? 'god-mode' : ''}`}
                  onClick={() => navigate(item.id)}
                >
                  <Icon size={16} />
                  <span style={{ flex: 1 }}>{item.label}</span>
                  {renderBadge(item.id)}
                </button>
              );
            })}
          </div>
        ))}
        <div className="sidebar-version">Version {__APP_VERSION__}</div>
      </aside>

      <div className="main-area">
        {saveError && (
          <div role="alert" style={{ padding: '10px 12px', background: '#b91c1c', color: '#fff', fontSize: 13 }}>
            <strong>Your league is not being saved.</strong> Anything you do now will be lost when you
            close LoLSim. Export a backup before you close it. ({saveError}){' '}
            <button type="button" className="btn btn-sm" onClick={handleExportLeague}>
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
        {recentGames.length > 0 &&
          (tickerCollapsed ? (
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
              <button
                type="button"
                className="btn btn-sm"
                style={{ minHeight: 24, padding: '2px 8px' }}
                onClick={toggleTickerCollapsed}
              >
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
                  const hidden = spoilerGames.some((x) => x.gid === g.gid);
                  const userOutcomeClass = !hidden && isUser ? (userWon ? 'user-win' : 'user-loss') : '';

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
                          {blueT && <span className="ticker-rec">({shownRecord(blueT)})</span>}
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
                          {redT && <span className="ticker-rec">({shownRecord(redT)})</span>}
                          {!hidden && g.red.won && <span className="ticker-win-pill">W</span>}
                        </span>
                        <span>{hidden ? '—' : g.red.kills}</span>
                      </div>
                      {!hidden && (
                        <div className="ticker-headline">
                          {getGameStory(state, g, (box) => state.teams.find((t) => t.tid === box.tid)?.abbrev ?? '???').headline}
                        </div>
                      )}
                      <div className="ticker-sub">
                        <span>
                          {hidden
                            ? g.gid === spoilerHiddenGid ? 'LIVE WATCHING' : 'IN PROGRESS'
                            : `${g.playoffs ? `${g.roundName} G${g.gameNumber}` : `Day ${g.day}`} · ${g.durationMin}m`}
                        </span>
                        {isUser && (
                          <span
                            className="ticker-you-pill"
                            style={!hidden ? { background: userWon ? 'var(--accent-green)' : 'var(--accent-red)' } : undefined}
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
          ))}

        <main className="page-content">
          <MineMarker state={state} view={view} />
          <RaisedMarker state={state} />

          {view === 'dashboard' && (
            <DashboardView
              state={state}
              play={{ ...main, watch: playActions.find((a) => a.id === 'live')?.run }}
              badge={navBadges.pendingCount}
              onSelectPlayer={peekPlayer}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectTeam={peekTeam}
              onNavigate={navigate}
              onSkipToFinal={() => finishSim(simToFinal(state))}
              onToMyMatch={() => finishSim(simToMyMatch(state))}
              onResign={resignPlayer}
              onCornerstone={keepAsCornerstone}
              onShowTrophy={() => setTrophyOpen(true)}
              onWindowSign={(pid) => {
                withPromiseConfirm(pid, () => {
                  const res = signForWorlds(state, pid);
                  if (res.ok) setState(res.state);
                  else showToast('info', 'Not signed', res.error ?? '', '#dc3545');
                });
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
                <>
                  <LineupPreview state={state} onSelectPlayer={peekPlayer} />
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
                </>
              }
              playbook={seriesCard}
              analyst={
                <TeamAnalystCardView
                  state={state}
                  compact
                  onHire={handleHireAnalyst}
                  onSelectPlayer={peekPlayer}
                  onNavigate={navigate}
                />
              }
              onChange={change}
              questions={{
                press: <PressQuoteCard state={state} onChange={change} />,
                bid: state.buyoutBid && buyoutCard,
                trade: (
                  <TradeOfferCards
                    state={state}
                    onSelectPlayer={peekPlayer}
                    onAccept={(id) => {
                      const wants = state.tradeOffers?.find((o) => o.id === id)?.wants ?? [];
                      let syncRes: { ok: boolean; error?: string } = { ok: false };
                      const ranNow = withOwnerConfirm(wants, () => {
                        const res = acceptTradeOffer(state, id);
                        if (res.ok) setState(res.state);
                        else if (res.error && wants.length > 0) {
                          showToast('info', 'Trade unavailable', res.error, '#dc3545');
                        }
                        syncRes = { ok: res.ok, error: res.error };
                      });
                      return ranNow ? syncRes : { ok: false };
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
                    onSelectPlayer={peekPlayer}
                  />
                ),
                intlBid: (
                  <IntlBidCard
                    state={state}
                    onAnswer={(accept) => setState((prev) => answerIntlBid(prev, accept))}
                    onSelectPlayer={peekPlayer}
                    onNavigate={navigate}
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
                    onSelectPlayer={peekPlayer}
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
                  {['PRESEASON', 'RESIGNING', 'FREE_AGENCY'].includes(state.phase) && (
                    <>
                      <OffseasonNews state={state} onSelectPlayer={peekPlayer} />
                      <Retirements state={state} onSelectPlayer={peekPlayer} onNavigate={navigate} />
                    </>
                  )}
                </>
              }
            />
          )}

          {view === 'club' && (
            <ClubView
              state={state}
              tab={((activeTab === 'stories' || activeTab === 'trophies' || activeTab === 'history' || activeTab === 'museum') ? activeTab : 'office') as ClubTab}
              onTabChange={(next) => pushRoute(next === 'history' ? { view: 'club', tid: state.userTid, tab: 'history' } : { view: 'club', tab: next })}
              onNavigate={navigate}
              onShareDynasty={() => setShareCard({ kind: 'dynasty', tid: state.userTid })}
              banners={<Banners state={state} />}
              goals={<GoalsCard state={state} onOpenQuests={() => navigate('quests')} />}
              owner={ownerCard}
              analyst={
                <TeamAnalystCardView
                  state={state}
                  onHire={handleHireAnalyst}
                  onSelectPlayer={peekPlayer}
                  onNavigate={navigate}
                />
              }
              staff={staffCard}
              review={<SeasonReviewCard state={state} />}
              meta={<MetaCard state={state} />}
              shelf={<ShelfCard {...story} />}
              numbers={<NumbersCard {...story} />}
              history={
                <TeamHistoryView
                  embedded
                  state={state}
                  selectedTid={selectedTid}
                  onSelectTid={(tid) => pushRoute({ view: 'club', tid, tab: 'history' })}
                  onSelectPlayer={peekPlayer}
                  onComparePlayer={addComparePlayer}
                  onToggleWatch={handleToggleWatch}
                  onShareDynasty={(tid) => setShareCard({ kind: 'dynasty', tid })}
                />
              }
              museum={
                <MuseumView
                  state={state}
                  onChange={change}
                  onShareDynasty={() => setShareCard({ kind: 'dynasty', tid: state.userTid })}
                />
              }
              hasStories={Boolean(
                state.seasonReviews?.some((r) => r.tid === state.userTid) ||
                  state.evening?.result ||
                  openCase(state)?.result ||
                  originResult(state) ||
                  (state.seasonEvents && Object.keys(state.seasonEvents).length > 0) ||
                  state.r2?.ghostWins ||
                  state.r2?.scrim ||
                  state.r2?.trip ||
                  state.r2?.prophecy ||
                  state.r2?.bet
              )}
              stories={
                <>
                  {state.evening?.result && <EveningCard {...story} />}
                  {openCase(state)?.result && <MysteryCard {...story} />}
                  {originResult(state) && <OriginRunCard {...story} />}
                  <SeasonEventsCard state={state} />
                  <Round2Cards {...story} only={['ghosts', 'scrim', 'trip', 'prophecy', 'bet']} />
                </>
              }
            />
          )}

          {view === 'roster' && (
            <RosterHubView
              state={state}
              selectedTid={selectedTid}
              tab={((activeTab === 'academy' || activeTab === 'dev') ? activeTab : 'lineup') as RosterHubTab}
              onTabChange={(next) => pushRoute({ view: 'roster', tid: selectedTid, tab: next })}
              onSelectTid={(tid) => pushRoute({ view: 'roster', tid, tab: tid === state.userTid ? activeTab : 'lineup' })}
              onSelectPlayer={peekPlayer}
              onComparePlayer={addComparePlayer}
              onSwapSlots={handleSwapSlots}
              onReleasePlayer={(pid) => {
                withOwnerConfirm([pid], () =>
                  setState((prev) => releasePlayer(prev, pid, prev.settings.enabled ? true : undefined))
                );
              }}
              onResignPlayer={resignPlayer}
              onAutoSortRoster={(tid) => setState((prev) => autoSortTeamRoster(prev, tid))}
              onNavigate={navigate}
              onChange={change}
              onAcademyLevel={(level) => setState((prev) => setAcademyPlan(prev, prev.userTid, level))}
              onScoutRole={(role) => setState((prev) => setAcademyScoutRole(prev, prev.userTid, role))}
              onMold={(pid, mold, secondaryRole) => setState((prev) => setAcademyMold(prev, pid, mold, secondaryRole))}
              onToggleRest={(pid) => setState((prev) => toggleRestNextGame(prev, pid))}
              onSetManualBench={(manualBench) =>
                setState((prev) => ({
                  ...prev,
                  teams: prev.teams.map((t) => (t.tid === prev.userTid ? { ...t, manualBench } : t)),
                }))
              }
              onSignPro={(pid) => setState((prev) => signProDeal(prev, pid))}
              onSendDown={(pid) => setState((prev) => joinAcademy(prev, prev.userTid, pid))}
              onCallUp={(pid) => setState((prev) => callUp(prev, pid))}
              onReleaseAcademy={(pid) => setState((prev) => releaseFromAcademy(prev, pid))}
              onSendLoan={(pid, clubId) => {
                const res = sendOnLoan(state, state.userTid, pid, clubId);
                if (res.ok) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onRecallLoan={(pid) => setState((prev) => recallLoan(prev, pid))}
            />
          )}

          {view === 'standings' && (
            <StandingsHubView
              state={state}
              tab={((activeTab === 'rankings' || activeTab === 'preview' || activeTab === 'analysts') ? activeTab : 'table') as StandingsHubTab}
              onTabChange={(next) => pushRoute({ view: 'standings', tab: next })}
              onSelectTeam={peekTeam}
              onSelectPlayer={peekPlayer}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
              onQuickScoutPlayer={setQuickScoutPid}
              onNavigate={navigate}
              onChange={change}
            />
          )}

          {view === 'stats' && (
            <StatsHubView
              state={state}
              tab={((activeTab === 'ratings' || activeTab === 'archive' || activeTab === 'review' || activeTab === 'storylines') ? activeTab : 'players') as StatsHubTab}
              initialSeason={routeSeason}
              onTabChange={(next) => pushRoute({ view: 'stats', tab: next, season: routeSeason })}
              onSelectTeam={peekTeam}
              onSelectPlayer={peekPlayer}
              onSelectGame={(gid) => openGame(gid, false)}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
              onQuickScoutPlayer={setQuickScoutPid}
              onNavigate={navigate}
            />
          )}

          {view === 'world' && (
            <WorldView
              state={state}
              path={worldPath}
              onNavigate={navigate}
              onSelectGame={(gid) => openGame(gid, false)}
              onChange={change}
              onBuyoutAbroad={handleBuyoutAbroad}
              onSellAbroad={handleSellAbroad}
              onSelectPlayer={peekPlayer}
            />
          )}

          {view === 'draft' && (
            <DraftHubView
              state={state}
              tab={activeTab === 'room' || activeTab === 'lookback' ? (activeTab as DraftHubTab) : undefined}
              initialSeason={routeSeason}
              onTabChange={(next) => pushRoute({ view: 'draft', tab: next, season: next === 'lookback' ? routeSeason : undefined })}
              onDraft={(pid) => setState((prev) => draftPlayer(prev, pid))}
              onReleaseKid={(pid) => setState((prev) => releaseFromAcademy(prev, pid))}
              onSelectPlayer={peekPlayer}
            />
          )}

          {view === 'other_world' && (
            <WhatIfsView
              state={state}
              tab={(activeTab === 'puzzles' ? 'puzzles' : 'world') as WhatIfsTab}
              initialWorldId={routeWorldId}
              initialSeason={routeSeason}
              onTabChange={(next) => pushRoute({ view: 'other_world', tab: next, worldId: next === 'world' ? routeWorldId : undefined, season: next === 'world' ? routeSeason : undefined })}
              onChange={change}
              onRecordPuzzleReward={(puzzleId, points) => setState((prev) => recordPuzzleReward(prev, puzzleId, points))}
              onSelectPlayer={peekPlayer}
            />
          )}

          {view === 'lore' && (
            <LoreAndDreamView
              state={state}
              onSelectPlayer={peekPlayer}
              onSelectTeam={peekTeam}
              onSharePlayer={(pid) => setShareCard({ kind: 'player', pid })}
            />
          )}

          {view === 'quests' && (
            <QuestsView
              state={state}
              onSelectPlayer={peekPlayer}
              onSelectTeam={peekTeam}
              onSelectGame={(gid) => openGame(gid, false)}
            />
          )}

          {view === 'playoffs' && (
            <>
              <SeasonQuestionCard state={state} onChange={change} />
              <PostseasonView
                state={state}
                initialTab={((activeTab === 'history' || activeTab === 'review') ? activeTab : 'bracket') as PostseasonTab}
                initialSeason={routeSeason}
                onTabChange={(next) => pushRoute({ view: 'playoffs', tab: next, season: routeSeason })}
                onSimNextDay={handleSimNextDay}
                onSimPlayoffGame={handleSimPlayoffGame}
                onSimPlayoffSeries={handleSimPlayoffSeries}
                onSimWorldsGame={(seriesId, live) => finishSim(simWorldsGame(state, seriesId).nextState, { live })}
                onSimWorldsSeries={(seriesId) => finishSim(simWorldsSeries(state, seriesId))}
                onSimWorldsRound={() => finishSim(simWorldsRound(state))}
                onSimRemainingWorlds={() => finishSim(simRemainingWorlds(state))}
                onSelectGame={(gid) => openGame(gid, false)}
                onSelectPlayer={peekPlayer}
                onSelectTeam={peekTeam}
                onReadReview={(yr) => pushRoute({ view: 'playoffs', tab: 'review', season: yr })}
                onNavigate={navigate}
              />
            </>
          )}

          {view === 'schedule' && (
            <ScheduleView
              state={state}
              onSelectGame={(gid) => openGame(gid, false)}
              onSimNextDay={handleSimNextDay}
              onSelectTeam={peekTeam}
            />
          )}

          {view === 'game' && (
            <GameView
              state={state}
              gid={selectedGid}
              autoPlayLive={autoPlayLive}
              onLiveFinished={setLiveRevealedGid}
              onSelectGame={(gid) => openGame(gid, false)}
              onSelectPlayer={peekPlayer}
              onSelectTeam={peekTeam}
              onNavigate={navigate}
              onBack={() => window.history.back()}
              onChange={change}
              sfxEnabled={sfxEnabled}
              onToggleSfx={handleToggleSfx}
            />
          )}

          {view === 'player' && (
            <PlayerView
              onScout={(pid) => setState((prev) => buyReport(prev, pid))}
              state={state}
              pid={selectedPid}
              openEditor={editPlayer}
              onSelectPlayer={peekPlayer}
              onSelectTeam={peekTeam}
              onNavigate={navigate}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
              onGodModeEditPlayer={(pid, patch) => setState((prev) => godModeEditPlayer(prev, pid, patch))}
              onGodModeSendToFA={(pid) => setState((prev) => releasePlayer(prev, pid, true))}
              actions={playerActions(selectedPid)}
              onSharePlayer={(pid) => setShareCard({ kind: 'player', pid })}
              onSelectGame={(gid) => openGame(gid, false)}
            />
          )}

          {view === 'compare' && (
            <ScoutingView
              state={state}
              tab={(activeTab === 'watch' ? 'watch' : 'compare') as ScoutingTab}
              onTabChange={(next) =>
                pushRoute({ view: 'compare', tab: next, comparePids: next === 'compare' ? comparePids : undefined })
              }
              comparePids={comparePids}
              onUpdatePids={(pids) => pushRoute({ view: 'compare', tab: 'compare', comparePids: pids })}
              onSelectPlayer={peekPlayer}
              onComparePlayer={addComparePlayer}
              onToggleWatch={handleToggleWatch}
            />
          )}

          {view === 'awards' && (
            <AwardsHistoryView
              state={state}
              initialTab={activeTab === 'history' || activeTab === 'hof' || activeTab === 'races' ? activeTab : undefined}
              onSelectPlayer={peekPlayer}
              onSelectTeam={peekTeam}
              onNavigate={navigate}
            />
          )}

          {view === 'free_agents' && (
            <FreeAgentsView
              state={state}
              uiState={faUiState}
              onUiStateChange={setFaUiState}
              onSignPlayer={(pid, amount, years, withBonus) => {
                const target = state.players.find((p) => p.pid === pid);
                const isResign = target?.tid === state.userTid;
                if (!isResign && isMultiDayFaActive(state)) {
                  const dayCheck = canSignFreeAgentToday(state);
                  if (!dayCheck.ok) return { ok: false, error: dayCheck.reason };
                }
                if (tableNeeded(state, pid)) {
                  setTable({ pid, amount, years, withBonus });
                  return { ok: false, pending: true };
                }
                let syncRes: { ok: boolean; error?: string } = { ok: false };
                const ranNow = withPromiseConfirm(pid, () => {
                  const res = signFreeAgent(state, state.userTid, pid, amount, years, withBonus);
                  if (res.ok) {
                    setState(res.state);
                    const signed = res.state.players.find((p) => p.pid === pid);
                    if (target && signed) {
                      showToast(
                        'signing',
                        `${isResign ? 'RE-SIGNED' : 'SIGNED'}: ${signed.ign}!`,
                        `${userTeam.name} · ${signed.role} (${signed.ratings.ovr} OVR) · $${signed.contract.amount}K/yr`,
                        userTeam.color
                      );
                    }
                  } else if (res.error) {
                    showToast('info', 'Signing unavailable', res.error, '#dc3545');
                  }
                  if (!res.ok && res.state !== state) setState(res.state);
                  syncRes = { ok: res.ok, error: res.error };
                });
                return ranNow ? syncRes : { ok: false, pending: true };
              }}
              onMakePromise={(pid) => {
                const res = makeFaPromise(state, pid);
                if (res.ok) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onBreakPromise={(pid) => {
                const res = breakFaPromise(state, pid);
                if (res.ok) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onAdvanceFaDay={() => finishSim(advanceFreeAgencyDay(state))}
              onFinishFa={handleAdvancePhase}
              onHireAdvisor={() => {
                const res = hireScoutAdvisor(state);
                if (res.ok) setState(res.state);
                return { ok: res.ok, error: res.error };
              }}
              onSelectPlayer={peekPlayer}
              onComparePlayer={addComparePlayer}
              onQuickScoutPlayer={setQuickScoutPid}
              onBuyoutAbroad={handleBuyoutAbroad}
              onSellAbroad={handleSellAbroad}
              onBuyListed={handleBuyListed}
              onSellHome={handleSellHome}
              onScout={(pid) => setState((prev) => buyReport(prev, pid))}
              onScoutUpdate={(next) => setState(next)}
              onNavigate={navigate}
            />
          )}

          {view === 'trade' && buyoutCard}
          {view === 'trade' && (
            <TradeView
              state={state}
              initialPartnerTid={counterTid}
              onExecuteTrade={(partnerTid, userGives, partnerGives) => {
                let syncRes: { ok: boolean; error?: string } = { ok: false };
                const ranNow = withOwnerConfirm(userGives, () => {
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
                  } else if (res.error) {
                    showToast('info', 'Trade unavailable', res.error, '#dc3545');
                  }
                  if (!res.ok && res.state !== state) setState(res.state);
                  syncRes = { ok: res.ok, error: res.error };
                });
                return ranNow ? syncRes : { ok: false, pending: true };
              }}
              onSelectPlayer={peekPlayer}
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
              onBulkAddFreeAgents={(opts) => setState((prev) => godModeBulkAddFreeAgents(prev, opts))}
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

      {table && (
        <KitchenTable
          state={state}
          pid={table.pid}
          abroad={table.abroad}
          initialOffer={{ amount: table.amount, years: table.years, withBonus: table.withBonus }}
          onResult={setState}
          onClose={() => setTable(null)}
          onSkip={() => {
            const cur = table;
            setTable(null);
            if (cur.abroad) {
              const res = buyOutAbroadPlayer(state, state.userTid, cur.abroad.clubId, cur.pid);
              if (res.ok || res.state !== state) setState(res.state);
              if (!res.ok && res.error) showToast('info', 'Signing unavailable', res.error, '#dc3545');
              return;
            }
            withPromiseConfirm(cur.pid, () => {
              const res = signFreeAgent(state, state.userTid, cur.pid, cur.amount, cur.years, cur.withBonus);
              if (res.ok || res.state !== state) setState(res.state);
              if (!res.ok && res.error) showToast('info', 'Signing unavailable', res.error, '#dc3545');
            });
          }}
        />
      )}

      <ConfirmModal dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />

      <CommandPalette
        open={paletteOpen}
        state={state}
        quickActions={paletteActions}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigate}
        onOpenPlayer={openPlayer}
        onQuickScout={setQuickScoutPid}
        onComparePlayer={addComparePlayer}
      />

      <Notices notices={notices} onDismiss={dismissNotice} onOpenGame={(gid) => openGame(gid, false)} />
      {reviewSeason !== null && (
        <YearInReview
          state={state}
          season={reviewSeason}
          onClose={() => setReviewSeason(null)}
          onSelectPlayer={(pid) => { setReviewSeason(null); openPlayer(pid); }}
        />
      )}
      {trophyOpen && (
        <WorldsTrophy
          state={state}
          onClose={() => setTrophyOpen(false)}
          onShareWorlds={() => setShareCard({ kind: 'worlds' })}
        />
      )}
      {shareCard && (
        <ShareCardModal state={state} card={shareCard} onClose={() => setShareCard(null)} />
      )}
      <QuickPlayerModal
        state={state}
        pid={quickScoutPid}
        onClose={() => setQuickScoutPid(null)}
        onOpenProfile={openPlayer}
        onCompare={addComparePlayer}
        onToggleWatch={handleToggleWatch}
        actions={quickScoutPid === null ? [] : playerActions(quickScoutPid)}
      />
      <ChampionPeek state={state} name={peekChamp} onClose={() => setPeekChamp(null)} onPlayer={(pid) => { setPeekChamp(null); peekPlayer(pid); }} />
      <TeamPeek
        state={state}
        tid={peekTid}
        onClose={() => setPeekTid(null)}
        onPlayer={peekPlayer}
        onRoster={(tid) => {
          setPeekTid(null);
          navigate('roster', tid);
        }}
      />
      <PlayerHoverCard
        state={state}
        routeKey={`${view}:${activeTab ?? ''}:${selectedTid}:${selectedPid ?? ''}:${selectedGid ?? ''}`}
      />

      <TapTips />
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        <button
          type="button"
          className={`mobile-bottom-btn ${view === 'dashboard' ? 'active' : ''}`}
          onClick={() => navigate('dashboard')}
        >
          <Home size={18} />
          <span>Home</span>
          {navBadges.pendingCount > 0 && <span className="nav-badge nav-badge-corner">{navBadges.pendingCount}</span>}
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
    </LeagueContext.Provider>
  );
}
