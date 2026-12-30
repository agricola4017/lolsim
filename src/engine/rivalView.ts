import { LeagueState, Player, Role, ROLES } from '../types';
import { aggregateStats, formatMoney, ordinal } from '../utils/format';
import { buyoutFee, buyoutProblem, BUYOUT_DAYS } from './buyouts';
import { isCornerstone } from './decisions';
import { summarizeImpact } from './impact';
import { getStandings } from './league';
import { phasesOf } from './scoutReport';

/**
 * What makes another club's player worth a look: how they measure up to yours, how they have played
 * against you and the thing they are after. It all reads the league as it is, so nothing is saved and no
 * result changes.
 */

export const isRival = (state: LeagueState, p: Player) =>
  !state.settings.spectatorMode && p.tid !== -2 && p.tid !== state.userTid && p.academyTid !== state.userTid;

export const myStarter = (state: LeagueState, role: Role): Player | undefined =>
  state.players.find((p) => p.tid === state.userTid && p.rosterSlot === ROLES.indexOf(role));

export interface Line {
  player: Player;
  age: number;
  ovr: number;
  /** This season's, undefined before the first match. */
  kda?: number;
  impact?: number;
  lane: number;
  fight: number;
  macro: number;
}

export function lineOf(state: LeagueState, p: Player): Line {
  const rows = p.stats.filter((s) => s.season === state.season && !s.playoffs);
  const agg = aggregateStats(rows);
  return {
    player: p,
    age: p.age,
    ovr: p.ratings.ovr,
    kda: agg.gp > 0 ? agg.kda : undefined,
    impact: summarizeImpact(rows)?.impact,
    ...phasesOf(p),
  };
}

/** One line on what it would take to have this player in your shirt. */
export function howToGet(state: LeagueState, p: Player): string {
  if (p.tid === -1) return 'Free agent: you can sign them in free agency.';
  if (p.tid === -4) return 'Plays abroad: a buyout in free agency is the way in.';
  if (p.tid < 0) return '';
  const club = state.teams.find((t) => t.tid === p.tid)?.abbrev ?? 'their club';
  const parts: string[] = [];
  if (isCornerstone(state, p)) parts.push(`${club}’s cornerstone, not for sale`);
  else if (buyoutProblem(state, state.userTid, p.pid) === undefined)
    parts.push(`You can buy them out now for ${formatMoney(buyoutFee(state, p))}`);
  else {
    parts.push('You would need a trade for them');
    if (state.phase === 'REGULAR_SEASON' && state.day < BUYOUT_DAYS[0])
      parts.push(`buyouts open on day ${BUYOUT_DAYS[0]}`);
  }
  if (p.tradeRequested) parts.push('has asked to leave');
  if (p.contract.exp <= state.season) parts.push('out of contract after this season');
  return `${parts.join(' · ')}.`;
}

export interface Versus {
  them: Line;
  /** Missing when your starting spot in the role is open. */
  you?: Line;
}

export function versus(state: LeagueState, p: Player): Versus {
  const mine = myStarter(state, p.role);
  return { them: lineOf(state, p), you: mine && lineOf(state, mine) };
}

export interface History {
  games: number;
  /** Matches this player's side won against you. */
  wins: number;
  kda: number;
  /** Their KDA against everyone. */
  usualKda: number;
  mvps: number;
  /** Seasons they played for you. */
  playedForYou: number[];
}

/** How a player has done against your club, in every match still on record. */
export function historyVsYou(state: LeagueState, p: Player): History {
  let games = 0;
  let wins = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let mvps = 0;
  for (const g of state.games) {
    const theirs = [g.blue, g.red].find((box) => box.players.some((x) => x.pid === p.pid));
    if (!theirs || theirs.tid === state.userTid) continue;
    if ((theirs === g.blue ? g.red : g.blue).tid !== state.userTid) continue;
    const line = theirs.players.find((x) => x.pid === p.pid)!;
    games++;
    if (g.winnerTid === theirs.tid) wins++;
    if (g.mvpPid === p.pid) mvps++;
    kills += line.kills;
    deaths += line.deaths;
    assists += line.assists;
  }
  return {
    games,
    wins,
    kda: (kills + assists) / Math.max(1, deaths),
    usualKda: aggregateStats(p.stats).kda,
    mvps,
    playedForYou: [...new Set(p.stats.filter((s) => s.tid === state.userTid && s.gp > 0).map((s) => s.season))].sort(
      (a, b) => a - b
    ),
  };
}

/** A word on the record, once there is enough of it to mean something. */
export function historyVerdict(h: History): string | undefined {
  if (h.games < 3 || h.usualKda <= 0) return undefined;
  if (h.kda >= h.usualKda * 1.25) return 'Saves their best for you.';
  if (h.kda <= h.usualKda * 0.75) return 'You have had their number.';
  return undefined;
}

export interface Matchup {
  role: Role;
  them: Line;
  you: Line;
}

export interface Matchups {
  /** Their player furthest ahead of yours, counting this season's form. */
  threat?: Matchup;
  /** The lane to go after: where yours stands best against theirs. */
  lane?: Matchup & { ahead: boolean };
}

/** How far this season's play lifts or lowers a rating, at most 6 either way. */
const formShift = (l: Line) => (l.impact === undefined ? 0 : Math.max(-6, Math.min(6, (l.impact - 100) * 0.15)));
/** A gap smaller than this isn't worth pointing at. */
const EDGE = 2;

export function matchups(state: LeagueState, tid: number): Matchups {
  if (state.settings.spectatorMode || tid === state.userTid) return {};
  const pairs = ROLES.flatMap((role, slot): Matchup[] => {
    const theirs = state.players.find((p) => p.tid === tid && p.rosterSlot === slot);
    const mine = myStarter(state, role);
    return theirs && mine ? [{ role, them: lineOf(state, theirs), you: lineOf(state, mine) }] : [];
  });
  const ahead = (m: Matchup) => m.them.ovr + formShift(m.them) - m.you.ovr - formShift(m.you);
  const laneLead = (m: Matchup) => m.you.lane - m.them.lane;
  const threat = [...pairs].sort((a, b) => ahead(b) - ahead(a))[0];
  const lane = [...pairs].sort((a, b) => laneLead(b) - laneLead(a))[0];
  return {
    threat: threat && ahead(threat) >= EDGE ? threat : undefined,
    lane: lane && { ...lane, ahead: laneLead(lane) >= EDGE },
  };
}

export type ThreadKind =
  | 'revenge'
  | 'wantsOut'
  | 'finallyWon'
  | 'defending'
  | 'milestone'
  | 'firstTitle'
  | 'waiting'
  | 'comeback'
  | 'rising'
  | 'newDeal';

/** The thing a player is after right now. */
export interface Thread {
  kind: ThreadKind;
  title: string;
  line: string;
  /** How much it is worth telling. */
  weight: number;
}

const KILL_MARKS = [500, 1000, 1500, 2000, 3000];
/** A career mark shows once it is this close. */
const MARK_IN_SIGHT = 60;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Every story running for one player, the biggest first. */
export function threadsOf(state: LeagueState, p: Player, standings = getStandings(state)): Thread[] {
  if (p.tid === -2) return [];
  const out: Thread[] = [];
  const add = (kind: ThreadKind, weight: number, title: string, line: string) =>
    out.push({ kind, weight, title, line });
  const played = [...new Set(p.stats.filter((s) => s.gp > 0).map((s) => s.season))];
  const titles = p.awards.filter((a) => a.type === 'Champion').map((a) => a.season);
  const place = standings.findIndex((t) => t.tid === p.tid);
  const team = standings[place];
  const table = team && team.wins + team.losses > 0 ? ` ${team.abbrev} sit ${ordinal(place + 1)}.` : '';
  const starter = p.tid >= 0 && p.rosterSlot < 5;
  const mine = !state.settings.spectatorMode && p.tid === state.userTid;

  if (!mine && !state.settings.spectatorMode && p.tid >= 0) {
    const yours = [...new Set(p.stats.filter((s) => s.tid === state.userTid && s.gp > 0).map((s) => s.season))].sort(
      (a, b) => a - b
    );
    if (yours.length > 0) add('revenge', 90, 'Out to show you', `Played for you in S${yours.join(', S')}.`);
  }
  if (p.tradeRequested) add('wantsOut', 80, 'Wants out', 'Has asked their club for a move.');
  const last = state.season - 1;
  if (titles.length === 1 && titles[0] === last) {
    const waited = played.filter((s) => s < last).length;
    if (waited >= 2) add('finallyWon', 75, 'Finally a champion', `Waited ${plural(waited, 'season')} for it. Now for a second.`);
  }
  if (starter && titles.includes(last))
    add('defending', 70, 'Defending the title', `Champion last season, ${plural(titles.length, 'title')} in all.${table}`);
  const kills = p.stats.reduce((n, s) => n + s.kills, 0);
  const mark = KILL_MARKS.find((m) => m > kills && m - kills <= MARK_IN_SIGHT);
  if (mark) add('milestone', 65, `Closing in on ${mark} kills`, `${plural(mark - kills, 'kill')} to go in their career.`);
  const tries = played.filter((s) => s < state.season).length;
  if (starter && titles.length === 0 && tries >= 3 && p.ratings.ovr >= 58)
    add(
      'firstTitle',
      55 + Math.min(tries, 8) + (place >= 0 && place < 3 && table ? 8 : 0),
      'Chasing a first title',
      `${plural(tries, 'season')} without one.${table}`
    );
  if (p.tid >= 0 && !starter) {
    const ahead = state.players.find((x) => x.tid === p.tid && x.role === p.role && x.rosterSlot < 5);
    if (ahead && p.ratings.ovr >= ahead.ratings.ovr - 2 && p.ratings.ovr >= 55)
      add('waiting', 50, 'Waiting for a spot', `On the bench behind ${ahead.ign}.`);
  }
  if (p.age >= 25 && p.peakOvr - p.ratings.ovr >= 4)
    add('comeback', 45 + Math.min(10, p.peakOvr - p.ratings.ovr), 'Fighting to get back', `Peaked at ${p.peakOvr} OVR, now ${p.ratings.ovr}.`);
  if (p.age <= 20 && p.ratings.pot - p.ratings.ovr >= 8)
    add('rising', 45 + (p.ratings.pot - p.ratings.ovr) / 2, 'On the way up', `${p.age} years old with room to grow.`);
  if (starter && p.contract.exp <= state.season && p.ratings.ovr >= 58)
    add('newDeal', 40, 'Playing for a new deal', `Out of contract after this season at ${formatMoney(p.contract.amount)}.`);
  return out.sort((a, b) => b.weight - a.weight);
}

export interface Watched {
  player: Player;
  thread: Thread;
}

/** A few players at other clubs with something on the line, at most one a club. */
export function playersToWatch(state: LeagueState, count = 3): Watched[] {
  const standings = getStandings(state);
  const all = state.players
    .filter((p) => p.tid >= 0 && p.tid !== state.userTid && p.ratings.ovr >= 55)
    .flatMap((player): Watched[] => {
      const thread = threadsOf(state, player, standings)[0];
      return thread ? [{ player, thread }] : [];
    })
    .sort(
      (a, b) =>
        b.thread.weight + b.player.ratings.ovr - (a.thread.weight + a.player.ratings.ovr) || a.player.pid - b.player.pid
    );
  const clubs = new Set<number>();
  const kinds = new Set<ThreadKind>();
  const out: Watched[] = [];
  for (const w of all) {
    if (clubs.has(w.player.tid) || kinds.has(w.thread.kind)) continue;
    clubs.add(w.player.tid);
    kinds.add(w.thread.kind);
    out.push(w);
    if (out.length >= count) break;
  }
  return out;
}
