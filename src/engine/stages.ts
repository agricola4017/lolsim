import { LeagueState } from '../types';
import { qualifierStatus } from './qualifier';
import { windowOpen } from './worldsPrep';

/**
 * Where the season is, worked out from the league itself with no saved "seen" flags. Home shows one
 * screen per stage. To add a stage, add an entry to STAGES where it belongs in the year.
 */

export type Stage =
  | 'fired'
  | 'setup'
  | 'opening'
  | 'season'
  | 'season_awards'
  | 'playoffs'
  | 'playoff_awards'
  | 'window'
  | 'qualifier'
  | 'worlds_draw'
  | 'worlds'
  | 'resign'
  | 'market';

export type SeasonGroup = 'preseason' | 'season' | 'playoffs' | 'qualifier' | 'worlds' | 'offseason';

export const GROUPS: { id: SeasonGroup; label: string }[] = [
  { id: 'preseason', label: 'Preseason' },
  { id: 'season', label: 'Season' },
  { id: 'playoffs', label: 'Playoffs' },
  { id: 'qualifier', label: 'Qualifier' },
  { id: 'worlds', label: 'Worlds' },
  { id: 'offseason', label: 'Offseason' },
];

export interface StageDef {
  id: Stage;
  group: SeasonGroup;
  label: string;
  /** What comes after it, in a few words. */
  next: string;
  /** A press that moves into this stage lands on Home. */
  lands: boolean;
  is: (state: LeagueState) => boolean;
}

const playedRegular = (state: LeagueState) => state.schedule.some((g) => g.played && !g.playoffs);
const playedPlayoffs = (state: LeagueState) => state.playoffs.some((s) => s.gids.length > 0);
const playedWorlds = (state: LeagueState) => Boolean(state.worlds?.games.length);

/** In the order of the year. */
export const STAGES: StageDef[] = [
  {
    id: 'fired', group: 'preseason', label: 'Looking for a job', next: 'Preseason', lands: true,
    is: (s) => s.phase === 'PRESEASON' && Boolean(s.owner?.jobOffers) && !s.settings.spectatorMode,
  },
  { id: 'setup', group: 'preseason', label: 'Set up your season', next: 'Opening day', lands: true, is: (s) => s.phase === 'PRESEASON' },
  {
    id: 'opening', group: 'preseason', label: 'Opening day', next: 'Regular season', lands: true,
    is: (s) => s.phase === 'REGULAR_SEASON' && !playedRegular(s),
  },
  { id: 'season', group: 'season', label: 'Regular season', next: 'Season awards, then playoffs', lands: false, is: (s) => s.phase === 'REGULAR_SEASON' },
  {
    id: 'season_awards', group: 'playoffs', label: 'Season awards', next: 'Playoffs', lands: true,
    is: (s) => s.phase === 'PLAYOFFS' && !playedPlayoffs(s),
  },
  { id: 'playoffs', group: 'playoffs', label: 'Playoffs', next: 'Playoff awards, then the roster window', lands: false, is: (s) => s.phase === 'PLAYOFFS' },
  {
    id: 'playoff_awards', group: 'playoffs', label: 'Playoff awards', next: 'Roster window, then the Worlds qualifier', lands: true,
    is: (s) => s.phase === 'WORLDS_PREP' && !windowOpen(s),
  },
  { id: 'window', group: 'qualifier', label: 'Roster window', next: 'Worlds qualifier', lands: true, is: (s) => s.phase === 'WORLDS_PREP' },
  { id: 'qualifier', group: 'qualifier', label: 'Worlds qualifier', next: 'Worlds', lands: true, is: (s) => s.phase === 'WORLDS_QUALIFIER' },
  {
    id: 'worlds_draw', group: 'worlds', label: 'Worlds draw', next: 'The first round', lands: true,
    is: (s) => s.phase === 'WORLDS' && !playedWorlds(s),
  },
  { id: 'worlds', group: 'worlds', label: 'Worlds', next: 'Season review and re-signing', lands: false, is: (s) => s.phase === 'WORLDS' },
  { id: 'resign', group: 'offseason', label: 'Review and re-signing', next: 'Draft and free agency', lands: true, is: (s) => s.phase === 'RESIGNING' },
  { id: 'market', group: 'offseason', label: 'Draft and free agency', next: 'Preseason', lands: true, is: (s) => s.phase === 'FREE_AGENCY' },
];

export function stageDef(state: LeagueState): StageDef {
  // Every phase has a stage that matches it
  return STAGES.find((s) => s.is(state))!;
}

export const getStage = (state: LeagueState): Stage => stageDef(state).id;

/** Whether a sim from `prev` to `next` reached a stage worth showing on Home. */
export function landsOnHome(prev: LeagueState, next: LeagueState): boolean {
  const to = stageDef(next);
  return to.lands && to.id !== getStage(prev);
}

export function getSeasonGuide(state: LeagueState) {
  const current = stageDef(state);
  const at = GROUPS.findIndex((g) => g.id === current.group);
  return GROUPS.map((g, i) => ({ ...g, status: i < at ? ('done' as const) : i === at ? ('now' as const) : ('next' as const) }));
}

export const whatsNext = (state: LeagueState): string => stageDef(state).next;

/** Whether the user's club can still win the tournament being played. True outside one. */
export function userStillIn(state: LeagueState): boolean {
  if (state.settings.spectatorMode) return false;
  const tid = state.userTid;
  if (state.phase === 'PLAYOFFS') {
    const mine = state.playoffs.filter((s) => s.highSeedTid === tid || s.lowSeedTid === tid);
    return mine.length > 0 && mine.every((s) => s.winnerTid === undefined || s.winnerTid === tid);
  }
  if (state.phase === 'WORLDS_QUALIFIER') return qualifierStatus(state.qualifier!, tid) !== 'out';
  if (state.phase === 'WORLDS') {
    const me = state.worlds?.participants.find((p) => p.tid === tid)?.id;
    if (!me) return false;
    // A loss with nowhere to drop to ends the run
    return !state.worlds!.series.some(
      (s) => s.winnerId && s.winnerId !== me && (s.blueId === me || s.redId === me) && !s.loserSeriesId
    );
  }
  return true;
}
