import { GameRecord, LeagueState, Player, Role, Team } from '../../types';
import type { generatePlayer } from '../league';

/** Shared shapes for the season events. Nothing here may import league.ts at run time. */

export type EventId =
  | 'mediaDay' | 'kickoffCup' | 'lateArrival'
  | 'rivalryWeek' | 'bounty' | 'streakRuns' | 'homecoming' | 'fluWeek'
  | 'showmatch' | 'sponsorShoot' | 'academyCup'
  | 'race' | 'spoilers' | 'rumours' | 'recordChase' | 'tiebreaker'
  | 'pickOpponent' | 'hostCity' | 'travelPlan'
  | 'newMoney' | 'worldsStar' | 'charity'
  | 'midseason' | 'bootcamp' | 'documentary' | 'proveIt' | 'calledOut';

export interface Choice {
  id: string;
  label: string;
  disabled?: boolean;
}

export interface Question {
  event: EventId;
  /** The user's team when it was asked. */
  tid: number;
  season: number;
  title: string;
  text: string;
  choices: Choice[];
  /** Taken if the question is still open at the next match. */
  fallback: string;
  /** Numbers the answer needs, such as player ids. */
  n: Record<string, number>;
}

/** Win chance points an event adds to or takes from a team. */
export interface EventEdge {
  tid: number;
  value: number;
  event: EventId;
  /** Only in the next meeting with this team. */
  vs?: number;
  /** Every game of this playoff or Worlds series. */
  series?: string;
  /** Waiting for the team's first Worlds series. */
  worlds?: boolean;
  /** Only while this player is starting. */
  pid?: number;
}

export interface Absence {
  tid: number;
  pid: number;
  day: number;
  reason: 'flu' | 'paperwork';
}

export interface Story {
  season: number;
  day: number;
  event: EventId;
  text: string;
  tids?: number[];
}

export interface Rumour {
  fromTid: number;
  pid: number;
  /** Whether there was real interest when it was heard. Never shown. */
  real: boolean;
  text: string;
}

export interface SeasonEventsState {
  /** Fixed for the life of the league, so reloading a save can't reroll an event. */
  seed: number;
  season: number;
  /** This season's optional questions, most wanted first. */
  plan: EventId[];
  /** Optional questions asked this season. */
  asked: number;
  /** Things that have already happened this season. */
  done: string[];
  queue: Question[];
  edges: EventEdge[];
  out: Absence[];
  rumours: Rumour[];
  stories: Story[];
  /** Season each random event last happened, to stop repeats. */
  fired: Record<string, number>;
  bounty: number[];
  billed?: { day: number; tids: [number, number] };
  mysteryDay?: number;
  tiebreaker?: { season: number; winnerTid: number; loserTid: number; score: string };
  /** Season whose bracket was set with the #1 seed's pick in force. */
  pickSeason?: number;
  newMoney?: { tid: number; until: number };
  /** The international star, until someone signs them. */
  star?: Player;
  /** The promise made at the midseason review. */
  vow?: { kind: 'playoffs' } | { kind: 'job'; pid: number };
  /** The player the documentary crew is following. */
  film?: { pid: number; tid: number; scenes: number; wins: number };
  /** A bench player on trial in the starting five, and the mark they have to beat. */
  trial?: { pid: number; forPid: number; tid: number; played: number; total: number; bar: number };
  /** A player answering a rival, until the two clubs meet. */
  callout?: { pid: number; tid: number; vs: number };
}

export interface TableRow {
  tid: number;
  wins: number;
  losses: number;
  teamOvr: number;
}

/** What the events need from league.ts, passed in to avoid an import cycle. */
export interface LeagueTools {
  standings: (state: LeagueState) => TableRow[];
  fitsCap: (state: LeagueState, tid: number, amount: number) => boolean;
  tidyRoster: (state: LeagueState, tid: number) => void;
  generatePlayer: typeof generatePlayer;
  /** Day-17 style trade interest in the user's players. */
  tradeInterest: (state: LeagueState) => { fromTid: number; pid: number }[];
}

export interface Ctx {
  state: LeagueState;
  se: SeasonEventsState;
  tools: LeagueTools;
  /** A number from 0 to 1 fixed by the league seed, the season and the keys. */
  roll: (...keys: (string | number)[]) => number;
  isAi: (tid: number) => boolean;
  team: (tid: number) => Team;
  hype: (tid: number, change: number) => void;
  canPay: (tid: number, cost: number) => boolean;
  story: (event: EventId, text: string, ...tids: number[]) => void;
  /** Whether this season's question budget has room for this one. */
  mayAsk: (event: EventId) => boolean;
  /** Whether a question may open today, away from evenings, trade days and the mystery. */
  openDay: (day: number) => boolean;
  ask: (question: Omit<Question, 'tid' | 'season' | 'n'> & { n?: Record<string, number> }) => void;
}

export interface EventModule {
  id: EventId;
  /** Rosters are set and no match has been played. */
  start?: (ctx: Ctx) => void;
  afterDay?: (ctx: Ctx, day: number) => void;
  resolve?: (ctx: Ctx, question: Question, choice: string) => void;
}

export const starters = (state: LeagueState, tid: number) =>
  state.players.filter((p) => p.tid === tid && p.rosterSlot < 5).sort((a, b) => a.rosterSlot - b.rosterSlot);

export const roster = (state: LeagueState, tid: number) => state.players.filter((p) => p.tid === tid);

export const regularGames = (state: LeagueState): GameRecord[] =>
  state.games.filter((g) => g.season === state.season && !g.playoffs);

export const gamesLeft = (state: LeagueState, tid: number) =>
  state.schedule.filter((g) => !g.played && !g.playoffs && (g.blueTid === tid || g.redTid === tid)).length;

/** A team's next unplayed match. */
export const nextMatch = (state: LeagueState, tid: number) =>
  state.schedule.find((g) => !g.played && !g.playoffs && (g.blueTid === tid || g.redTid === tid));

export const nextDay = (state: LeagueState) => state.schedule.find((g) => !g.played && !g.playoffs)?.day;

export const gamesPlayed = (state: LeagueState, p: Player) =>
  p.stats.filter((s) => s.season === state.season && !s.playoffs).reduce((n, s) => n + s.gp, 0);

/** Matches needed to be considered for season awards. */
const AWARD_GAMES = 16;

/** Missing one match would threaten a promise or award eligibility. */
export function atRisk(state: LeagueState, p: Player): boolean {
  if (state.promises?.some((x) => x.pid === p.pid && x.season === state.season)) return true;
  return gamesPlayed(state, p) + gamesLeft(state, p.tid) - 1 < AWARD_GAMES;
}

/** The best bench player in the same role. */
export function subFor(state: LeagueState, p: Player, role: Role = p.role): Player | undefined {
  return roster(state, p.tid)
    .filter((x) => x.pid !== p.pid && x.rosterSlot >= 5 && x.role === role)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
}
