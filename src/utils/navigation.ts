import { LeagueState } from '../types';
import { isDraftOpen } from '../engine/draft';
import { seasonsUntilPuzzles } from '../engine/puzzles';
import { listOtherWorlds, seenYears } from '../engine/otherWorld';
import { latestRosterSeason } from '../engine/rosterLock';
import { pendingQuestions } from '../engine/pendingQuestions';

export type ViewId =
  | 'dashboard'
  | 'schedule'
  | 'playoffs'
  | 'standings'
  | 'stats'
  | 'world'
  | 'roster'
  | 'club'
  | 'quests'
  | 'free_agents'
  | 'trade'
  | 'draft'
  | 'compare'
  | 'awards'
  | 'lore'
  | 'other_world'
  | 'saves'
  | 'god_mode'
  | 'game'
  | 'player';

export interface ParsedRoute {
  view: ViewId;
  tab?: string;
  tid?: number;
  pid?: number;
  gid?: number;
  live?: boolean;
  comparePids?: number[];
  /** Open the player page with its editor showing. */
  edit?: boolean;
  /** Optional season deep-link for reviews, archives, playoffs, drafts and other worlds. */
  season?: number;
  /** Optional parallel world id deep-link for The Other World. */
  worldId?: string;
  /** What the World page shows: a league, a tab or a club. */
  path?: string;
}

export interface NavItem {
  id: ViewId;
  label: string;
  /** Icon key resolved by App.tsx / CommandPalette. */
  icon:
    | 'home'
    | 'calendar'
    | 'crown'
    | 'trophy'
    | 'table'
    | 'globe'
    | 'users'
    | 'building'
    | 'flame'
    | 'user_plus'
    | 'swap'
    | 'draft'
    | 'compare'
    | 'award'
    | 'history'
    | 'swords'
    | 'orbit'
    | 'save'
    | 'shield';
  god?: boolean;
}

export interface NavSection {
  section: string;
  items: NavItem[];
}

export interface PaletteTabTarget {
  id: string;
  label: string;
  subtitle: string;
  target: string;
  keywords?: string;
  /** Only show when this predicate holds for the current league. */
  when?: (state: LeagueState) => boolean;
}

export const NAV_SECTIONS: NavSection[] = [
  {
    section: 'Play',
    items: [
      { id: 'dashboard', label: 'Home', icon: 'home' },
      { id: 'schedule', label: 'Schedule', icon: 'calendar' },
      { id: 'playoffs', label: 'Playoffs & Worlds', icon: 'crown' },
    ],
  },
  {
    section: 'League & World',
    items: [
      { id: 'standings', label: 'Standings & Rankings', icon: 'trophy' },
      { id: 'stats', label: 'Stats & Reviews', icon: 'table' },
      { id: 'world', label: 'World', icon: 'globe' },
    ],
  },
  {
    section: 'Team',
    items: [
      { id: 'roster', label: 'Roster & Dev', icon: 'users' },
      { id: 'club', label: 'Club', icon: 'building' },
      { id: 'quests', label: 'Quests & Rivalries', icon: 'flame' },
    ],
  },
  {
    section: 'Market',
    items: [
      { id: 'free_agents', label: 'Free Agents', icon: 'user_plus' },
      { id: 'trade', label: 'Trade & Buyouts', icon: 'swap' },
      { id: 'draft', label: 'Draft', icon: 'draft' },
      { id: 'compare', label: 'Scouting', icon: 'compare' },
    ],
  },
  {
    section: 'History & Tools',
    items: [
      { id: 'awards', label: 'Awards & HOF', icon: 'award' },
      { id: 'lore', label: 'GOAT & Dream Matchups', icon: 'swords' },
      { id: 'other_world', label: 'What-Ifs & Trivia', icon: 'orbit' },
      { id: 'saves', label: 'Saves', icon: 'save' },
      { id: 'god_mode', label: 'God Mode', icon: 'shield', god: true },
    ],
  },
];

export const PALETTE_TAB_TARGETS: PaletteTabTarget[] = [
  { id: 'tab-power-rankings', label: 'Power Rankings', subtitle: 'Standings & Rankings', target: 'standings/rankings', keywords: 'odds title playoff' },
  { id: 'tab-season-preview', label: 'Season Preview', subtitle: 'Standings & Rankings', target: 'standings/preview', keywords: 'predictions' },
  { id: 'tab-analysts', label: 'Analysts', subtitle: 'Standings & Rankings', target: 'standings/analysts', keywords: 'picks odds desk' },
  { id: 'tab-player-stats', label: 'Player Stats', subtitle: 'Stats & Reviews', target: 'stats/players', keywords: 'kda dpm leaders' },
  { id: 'tab-player-ratings', label: 'Player Ratings', subtitle: 'Stats & Reviews', target: 'stats/ratings', keywords: 'ovr pot' },
  { id: 'tab-season-archive', label: 'Season Archive', subtitle: 'Stats & Reviews', target: 'stats/archive', keywords: 'season stats leaders' },
  { id: 'tab-season-review', label: 'Season Review', subtitle: 'Stats & Reviews', target: 'stats/review', keywords: 'season report recap story' },
  { id: 'tab-storylines', label: 'Storylines', subtitle: 'Stats & Reviews', target: 'stats/storylines', keywords: 'narrative chronicle duos nicknames history' },
  { id: 'tab-worlds-history', label: 'Worlds History', subtitle: 'Playoffs & Worlds', target: 'playoffs/history', keywords: 'past champions' },
  { id: 'tab-worlds-review', label: 'Worlds Review', subtitle: 'Playoffs & Worlds', target: 'playoffs/review', keywords: 'worlds report recap' },
  { id: 'tab-world-ranking', label: 'World Ranking', subtitle: 'World', target: 'world/ranking', keywords: 'global clubs' },
  { id: 'tab-midseason-clash', label: 'Midseason Clash', subtitle: 'World', target: 'world/clash', keywords: 'msi international' },
  { id: 'tab-academy-worlds', label: 'Academy Worlds', subtitle: 'World', target: 'world/academy', keywords: 'youth tournament draft kids' },
  { id: 'tab-world-transfers', label: 'Transfer Moves', subtitle: 'World', target: 'world/transfers', keywords: 'winter transfer log loans abroad imports' },
  { id: 'tab-academy', label: 'Academy', subtitle: 'Roster & Dev', target: 'roster/academy', keywords: 'youth prospects raised rookies' },
  { id: 'tab-dev', label: 'Development', subtitle: 'Roster & Dev', target: 'roster/dev', keywords: 'progression growth log scrims' },
  { id: 'tab-club-office', label: 'Front Office', subtitle: 'Club', target: 'club/office', keywords: 'owner goals staff budget meta' },
  { id: 'tab-club-stories', label: 'Stories & Decisions', subtitle: 'Club', target: 'club/stories', keywords: 'events evening mystery origin' },
  { id: 'tab-club-trophies', label: 'Trophy Room', subtitle: 'Club', target: 'club/trophies', keywords: 'retired numbers shelf banners' },
  { id: 'tab-club-history', label: 'Team History', subtitle: 'Club', target: 'club/history', keywords: 'franchise legends seasons records past players' },
  { id: 'tab-museum', label: 'Museum', subtitle: 'Club', target: 'club/museum', keywords: 'exhibits friend club' },
  { id: 'tab-draft-lookback', label: 'Draft Look-Back', subtitle: 'Draft', target: 'draft/lookback', keywords: 'redraft rookies' },
  { id: 'tab-watch-list', label: 'Watch List', subtitle: 'Scouting', target: 'compare/watch', keywords: 'flagged starred players' },
  { id: 'tab-awards-races', label: 'Live Award Races', subtitle: 'Awards & HOF', target: 'awards', keywords: 'mvp roy mip all league' },
  { id: 'tab-awards-hof', label: 'Hall of Fame', subtitle: 'Awards & HOF', target: 'awards/hof', keywords: 'hof legends retired inductees' },
  {
    id: 'tab-puzzles',
    label: 'Puzzles & Trivia',
    subtitle: 'What-Ifs & Trivia',
    target: 'other_world/puzzles',
    keywords: 'quiz history trivia',
    when: (state) => seasonsUntilPuzzles(state) <= 0,
  },
];

const VALID_VIEWS = new Set<ViewId>([
  'dashboard',
  'schedule',
  'playoffs',
  'standings',
  'stats',
  'world',
  'roster',
  'club',
  'quests',
  'free_agents',
  'trade',
  'draft',
  'compare',
  'awards',
  'lore',
  'other_world',
  'saves',
  'god_mode',
  'game',
  'player',
]);

const PLAYOFFS_TABS = new Set(['bracket', 'history', 'review']);
const STANDINGS_TABS = new Set(['table', 'rankings', 'preview', 'analysts']);
const STATS_TABS = new Set(['players', 'ratings', 'archive', 'review', 'storylines']);
const ROSTER_TABS = new Set(['lineup', 'academy', 'dev']);
const CLUB_TABS = new Set(['office', 'stories', 'trophies', 'history', 'museum']);
const DRAFT_TABS = new Set(['room', 'lookback']);
const AWARDS_TABS = new Set(['races', 'history', 'hof']);
const OTHER_WORLD_TABS = new Set(['world', 'puzzles']);

function normalizeAlias(rawName: string, fallbackTid: number): ParsedRoute | null {
  switch (rawName) {
    case 'worlds':
      return { view: 'playoffs', tab: 'bracket' };
    case 'worlds_report':
      return { view: 'playoffs', tab: 'review' };
    case 'power_rankings':
      return { view: 'standings', tab: 'rankings' };
    case 'season_preview':
      return { view: 'standings', tab: 'preview' };
    case 'season_stats':
      return { view: 'stats', tab: 'archive' };
    case 'season_report':
      return { view: 'stats', tab: 'review' };
    case 'development':
      return { view: 'roster', tid: fallbackTid, tab: 'dev' };
    case 'draft_look_back':
      return { view: 'draft', tab: 'lookback' };
    case 'watch_list':
      return { view: 'compare', tab: 'watch' };
    case 'puzzles':
      return { view: 'other_world', tab: 'puzzles' };
    default:
      return null;
  }
}

export function parseHashRoute(hash: string, fallbackTid: number): ParsedRoute {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  if (!cleaned) return { view: 'dashboard' };
  const [pathPart, queryPart] = cleaned.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const rawName = (parts[0] ?? 'dashboard').replace(/-/g, '_');
  const params = new URLSearchParams(queryPart ?? '');
  const rawSeason = params.get('season');
  const parsedSeason = rawSeason ? Number(rawSeason) : NaN;
  const season = Number.isInteger(parsedSeason) && parsedSeason > 0 ? parsedSeason : undefined;
  const rawWorld = params.get('world')?.trim();
  const worldId = rawWorld ? rawWorld : undefined;
  const withContext = (r: ParsedRoute): ParsedRoute => ({
    ...r,
    ...(season !== undefined ? { season } : {}),
    ...(worldId !== undefined ? { worldId } : {}),
  });

  const aliased = normalizeAlias(rawName, fallbackTid);
  if (aliased) return withContext(aliased);

  if (rawName === 'team_history') {
    if (parts[1] === 'museum' || parts[2] === 'museum') {
      return withContext({ view: 'club', tab: 'museum' });
    }
    const tid = parts[1] !== undefined && !Number.isNaN(Number(parts[1])) ? Number(parts[1]) : fallbackTid;
    return withContext({ view: 'club', tid, tab: 'history' });
  }

  const view: ViewId = VALID_VIEWS.has(rawName as ViewId) ? (rawName as ViewId) : 'dashboard';
  const param = parts[1];
  const param2 = parts[2];

  if (view === 'playoffs') {
    const tab = param && PLAYOFFS_TABS.has(param) ? param : 'bracket';
    return withContext({ view, tab });
  }
  if (view === 'standings') {
    const tab = param && STANDINGS_TABS.has(param) ? param : 'table';
    return withContext({ view, tab });
  }
  if (view === 'stats') {
    const tab = param && STATS_TABS.has(param) ? param : 'players';
    return withContext({ view, tab });
  }
  if (view === 'club') {
    if (param !== undefined && CLUB_TABS.has(param)) {
      if (param === 'history') {
        return withContext({ view: 'club', tid: fallbackTid, tab: 'history' });
      }
      return withContext({ view: 'club', tab: param });
    }
    if (param !== undefined && !Number.isNaN(Number(param))) {
      const tid = Number(param);
      const tab = param2 && CLUB_TABS.has(param2) ? param2 : 'history';
      return withContext(tab === 'history' ? { view: 'club', tid, tab } : { view: 'club', tab });
    }
    return withContext({ view: 'club', tab: 'office' });
  }
  if (view === 'draft') {
    const tab = param && DRAFT_TABS.has(param) ? param : undefined;
    return withContext(tab ? { view, tab } : { view });
  }
  if (view === 'awards') {
    const tab = param && AWARDS_TABS.has(param) ? param : undefined;
    return withContext(tab ? { view, tab } : { view });
  }
  if (view === 'other_world') {
    const tab = param && OTHER_WORLD_TABS.has(param) ? param : 'world';
    return withContext({ view, tab });
  }
  if (view === 'roster') {
    if (param !== undefined && ROSTER_TABS.has(param)) {
      return { view, tid: fallbackTid, tab: param };
    }
    const tid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : fallbackTid;
    const tab = param2 && ROSTER_TABS.has(param2) ? param2 : 'lineup';
    return { view, tid: tid === fallbackTid ? tid : tid, tab: tid === fallbackTid ? tab : 'lineup' };
  }
  if (view === 'player') {
    const pid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : undefined;
    return { view, pid, edit: params.get('edit') === '1' };
  }
  if (view === 'game') {
    const gid = param !== undefined && !Number.isNaN(Number(param)) ? Number(param) : undefined;
    return { view, gid, live: params.get('live') === '1' };
  }
  if (view === 'world') {
    return param ? { view, path: param } : { view };
  }
  if (view === 'compare') {
    // Disambiguate explicit tab names before parsing numeric PID lists
    if (param === 'watch') return { view, tab: 'watch' };
    if (param === 'compare') return { view, tab: 'compare' };
    if (param) {
      const ids = param
        .split(',')
        .map((s) => Number(s))
        .filter((n) => Number.isFinite(n) && n > 0)
        .slice(0, 4);
      return { view, tab: 'compare', comparePids: ids };
    }
    return { view, tab: 'compare' };
  }
  return { view };
}

/** Parse either a view id or a shorthand target such as `stats/review`, `world/LCK`, or `roster/3/academy`. */
export function resolveNavTarget(target: string, fallbackTid: number, teamId?: number): ParsedRoute {
  const parsed = parseHashRoute(target, fallbackTid);
  if ((parsed.view === 'roster' || (parsed.view === 'club' && parsed.tab === 'history')) && teamId !== undefined) {
    return { ...parsed, tid: teamId, tab: parsed.view === 'roster' && teamId !== fallbackTid ? 'lineup' : parsed.tab };
  }
  return parsed;
}

export function buildHashUrl(route: ParsedRoute): string {
  const slug = route.view.replace(/_/g, '-');
  const qs = new URLSearchParams();
  if (route.view === 'player' && route.edit) qs.set('edit', '1');
  if (route.view === 'game' && route.live) qs.set('live', '1');
  if (route.worldId !== undefined) qs.set('world', route.worldId);
  if (route.season !== undefined) qs.set('season', String(route.season));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  if (route.view === 'roster' && route.tid !== undefined) {
    return route.tab && route.tab !== 'lineup'
      ? `#/${slug}/${route.tid}/${route.tab}${suffix}`
      : `#/${slug}/${route.tid}${suffix}`;
  }
  if (route.view === 'playoffs' && route.tab && route.tab !== 'bracket') {
    return `#/${slug}/${route.tab}${suffix}`;
  }
  if (route.view === 'standings' && route.tab && route.tab !== 'table') {
    return `#/${slug}/${route.tab}${suffix}`;
  }
  if (route.view === 'stats' && route.tab && route.tab !== 'players') {
    return `#/${slug}/${route.tab}${suffix}`;
  }
  if (route.view === 'club') {
    if (route.tab === 'history') {
      return route.tid !== undefined ? `#/${slug}/${route.tid}/history${suffix}` : `#/${slug}/history${suffix}`;
    }
    return route.tab && route.tab !== 'office' ? `#/${slug}/${route.tab}${suffix}` : `#/${slug}${suffix}`;
  }
  if (route.view === 'draft' && route.tab) {
    return `#/${slug}/${route.tab}${suffix}`;
  }
  if (route.view === 'awards' && route.tab) {
    return `#/${slug}/${route.tab}${suffix}`;
  }
  if (route.view === 'other_world' && route.tab && route.tab !== 'world') {
    return `#/${slug}/${route.tab}${suffix}`;
  }
  if (route.view === 'player' && route.pid !== undefined) {
    return `#/${slug}/${route.pid}${suffix}`;
  }
  if (route.view === 'game' && route.gid !== undefined) {
    return `#/${slug}/${route.gid}${suffix}`;
  }
  if (route.view === 'compare') {
    if (route.tab === 'watch') return `#/${slug}/watch${suffix}`;
    if (route.comparePids && route.comparePids.length > 0) {
      return `#/${slug}/${route.comparePids.join(',')}${suffix}`;
    }
    return `#/${slug}${suffix}`;
  }
  if (route.view === 'world' && route.path) return `#/${slug}/${route.path}${suffix}`;
  return `#/${slug}${suffix}`;
}

export interface NavBadges {
  pendingCount: number;
  draftLive: boolean;
  watchCount: number;
  otherWorldReady: boolean;
}

export function computeNavBadges(state: LeagueState): NavBadges {
  const pendingCount = pendingQuestions(state).length;
  const draftLive = state.phase === 'FREE_AGENCY' && isDraftOpen(state);
  const watchCount = state.players.filter((p) => p.watch).length;
  const otherWorldReady =
    listOtherWorlds(state).some((w) => seenYears(state, w).length > 0) || latestRosterSeason(state) !== undefined;
  return { pendingCount, draftLive, watchCount, otherWorldReady };
}
