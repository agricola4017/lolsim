import { LeagueState } from '../types';
import { seasonsUntilPuzzles } from './puzzles';
import { GROUPS, SeasonGroup } from './stages';

/** What each part of the year has to look at, for the line of stages on Home. */

export interface Sight {
  /** The page it is on. */
  view: string;
  title: string;
  why: string;
}

const SIGHTS: Record<SeasonGroup, { about: string; sights: Sight[] }> = {
  preseason: {
    about: 'Set the club up: an aim, your staff’s work and your five.',
    sights: [
      { view: 'standings/preview', title: 'Season preview', why: 'where the analysts put you, and who they fear' },
      { view: 'roster/dev', title: 'Development', why: 'who grew over the break and who can still grow' },
      { view: 'club/office', title: 'Club', why: 'the owner’s goals and your staff' },
      { view: 'quests', title: 'Quests & rivalries', why: 'what pays, and who hates you' },
      { view: 'trade', title: 'Trade & Buyouts', why: 'swap players before the first match' },
    ],
  },
  season: {
    about: 'Twenty-two match days, with the Midseason Clash halfway. The top six make the playoffs.',
    sights: [
      { view: 'schedule', title: 'Schedule & games', why: 'watch any match play out, or open its box score' },
      { view: 'standings', title: 'Standings & rankings', why: 'the table, playoff odds and analysts' },
      { view: 'world', title: 'World', why: 'how the other leagues are going, and who would be at Worlds today' },
      { view: 'awards', title: 'Award races', why: 'who is ahead for MVP today' },
      { view: 'stats/archive', title: 'Stats & reviews', why: 'sort everyone by anything or read the season so far' },
      { view: 'compare', title: 'Scouting', why: 'compare players or check your watch list' },
    ],
  },
  playoffs: {
    about: 'Six clubs, best of five. Lose a series and you are out.',
    sights: [
      { view: 'playoffs', title: 'Bracket', why: 'who you could meet on the way to the final' },
      { view: 'schedule', title: 'Playoff games', why: 'watch the other series play out' },
      { view: 'awards', title: 'Season awards', why: 'who voted for whom' },
      { view: 'stats/review', title: 'Season review', why: 'the full recap of how the regular season went' },
      { view: 'lore', title: 'GOAT & dream matchups', why: 'send your five against a great side of the past' },
    ],
  },
  qualifier: {
    about: 'The champion is through. The next seven play for the league’s other places at Worlds.',
    sights: [
      { view: 'playoffs', title: 'Qualifier ladder', why: 'how many series you need to win' },
      { view: 'roster', title: 'Roster & academy', why: 'your bench may be fresher than your five' },
      { view: 'free_agents', title: 'Free agents', why: 'one more signing before the qualifier starts' },
    ],
  },
  worlds: {
    about: 'Sixteen clubs from every region. Three series wins reach the quarterfinals.',
    sights: [
      { view: 'playoffs', title: 'Worlds page', why: 'meet the clubs, the stars and the bracket' },
      { view: 'playoffs/review', title: 'Worlds review', why: 'the full story once Worlds wraps up' },
      { view: 'awards', title: 'Past Worlds', why: 'who has won it before' },
      { view: 'club/history', title: 'Club legends', why: 'the names your five are chasing' },
      { view: 'lore', title: 'GOAT & dream matchups', why: 'is this side the best ever?' },
    ],
  },
  offseason: {
    about: 'Re-sign, draft, trade and buy. Then it all starts again.',
    sights: [
      { view: 'draft', title: 'Draft', why: 'the new rookies, before anyone else picks' },
      { view: 'draft/lookback', title: 'Draft look-back', why: 'see who you passed over in past classes' },
      { view: 'free_agents', title: 'Free agents', why: 'who is out of contract' },
      { view: 'trade', title: 'Trade & Buyouts', why: 'clubs listen more in the summer' },
      { view: 'stats/review', title: 'Season review', why: 'read how last season unfolded' },
      { view: 'other_world', title: 'The Other World', why: 'check how your parallel timeline played out' },
      { view: 'other_world/puzzles', title: 'History puzzles', why: 'how well do you know your league?' },
    ],
  },
};

/** Pages that show the same thing under two names. */
const SAME: Record<string, string> = { season_preview: 'standings', power_rankings: 'standings', 'standings/preview': 'standings' };

export function sightsOf(state: LeagueState, group: SeasonGroup): { about: string; sights: Sight[] } {
  const { about, sights } = SIGHTS[group];
  // The roster window shuts when the qualifier starts
  const shut = group === 'qualifier' && state.phase === 'WORLDS_QUALIFIER';
  const open = (s: Sight) =>
    !(shut && s.view === 'free_agents') &&
    (s.view !== 'draft' || Boolean(state.draft)) &&
    (s.view !== 'other_world/puzzles' || seasonsUntilPuzzles(state) <= 0);
  return { about, sights: sights.filter(open) };
}

const SEEN_KEY = 'lolsim_seen_pages_v1';

/** Pages opened on this device, by part of the year: a page can show something new in each. */
function readSeen(): Set<string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]');
    return new Set(Array.isArray(kept) ? kept.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

const entry = (group: SeasonGroup, view: string) => `${group}:${SAME[view] ?? view}`;

export function markSeen(group: SeasonGroup, view: string): void {
  const seen = readSeen();
  const id = entry(group, view);
  if (seen.has(id)) return;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, id]));
  } catch {
    // Without storage every page simply stays new
  }
}

export function unseen(state: LeagueState, group: SeasonGroup): Sight[] {
  const seen = readSeen();
  return sightsOf(state, group).sights.filter((s) => !seen.has(entry(group, s.view)));
}

export const groupLabel = (group: SeasonGroup) => GROUPS.find((g) => g.id === group)!.label;
