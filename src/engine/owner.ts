import {
  GamePlan,
  LeagueState,
  OwnerGoal,
  OwnerMeeting,
  OwnerPromise,
  OwnerReport,
  OwnerType,
  Player,
  PromiseKind,
} from '../types';
import { hasBudget, spendable } from './budget';
import { cloneState } from './cloneState';
import { openChapter } from './dynasty';
import { createEmptyRivalryTracker, refreshFranchiseQuests } from './quests';
import { STAR_OVR } from './frontOffice';
import { seasonPerformance } from './impact';
import { STYLE_NAMES, styleOf } from './meta';

/**
 * The owner review: a short meeting each preseason, promises for extra budget, and a report card at
 * season end that moves job security. At zero, or after two F grades running, the manager is fired.
 */

export const START_SECURITY = 60;
export const MAX_PROMISES = 3;

export const OWNER_NAMES: Record<OwnerType, string> = {
  youth: 'Youth-minded owner',
  showman: 'Showman owner',
  accountant: 'Accountant owner',
  win_now: 'Win-now owner',
};
const OWNER_TYPES = Object.keys(OWNER_NAMES) as OwnerType[];

export const PROMISE_TERMS: Record<PromiseKind, { cash: number; points: number; level: string }> = {
  keep: { cash: 50, points: 5, level: 'Easy' },
  starts: { cash: 50, points: 5, level: 'Easy' },
  mentor: { cash: 100, points: 10, level: 'Medium' },
  resign: { cash: 100, points: 10, level: 'Medium' },
  style: { cash: 100, points: 10, level: 'Medium' },
  final: { cash: 200, points: 20, level: 'Hard' },
};

const ownerTypeOf = (season: number, tid: number): OwnerType => OWNER_TYPES[(season + tid) % OWNER_TYPES.length];
const rosterOf = (state: LeagueState, tid: number) => state.players.filter((p) => p.tid === tid);
const starting = (state: LeagueState, tid: number) => rosterOf(state, tid).filter((p) => p.rosterSlot < 5);
const isRookie = (p: Player, season: number) => p.age <= 21 && p.stats.every((s) => s.season >= season);
const managed = (state: LeagueState) => !state.settings.spectatorMode;

/** Where analysts expect the club to finish: by the strength of its five best players. */
export function expectedRank(state: LeagueState, tid: number): number {
  const power = (id: number) =>
    rosterOf(state, id)
      .map((p) => p.ratings.ovr)
      .sort((a, b) => b - a)
      .slice(0, 5)
      .reduce((n, ovr) => n + ovr, 0);
  const mine = power(tid);
  return 1 + state.teams.filter((t) => t.tid !== tid && power(t.tid) > mine).length;
}

function rivalOf(state: LeagueState, tid: number): number {
  const wins = (id: number) =>
    state.teams.find((t) => t.tid === id)!.history.find((h) => h.season === state.season - 1)?.wins ?? 0;
  return state.teams.filter((t) => t.tid !== tid).sort((a, b) => wins(b.tid) - wins(a.tid) || a.tid - b.tid)[0].tid;
}

function botLaneImpact(state: LeagueState, tid: number, season: number): number {
  const bot = starting(state, tid).filter((p) => p.role === 'ADC' || p.role === 'SUP');
  const rated = bot.map((p) => seasonPerformance(p.stats, season)).filter((s) => s.gp > 0);
  return rated.length > 0 ? Math.round(rated.reduce((n, s) => n + s.impact, 0) / rated.length) : 100;
}

function buildMeeting(state: LeagueState, type: OwnerType, patience: number): OwnerMeeting {
  const tid = state.userTid;
  const roster = rosterOf(state, tid);
  const byOvr = [...roster].sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  const star = byOvr[0];
  // The year after patience runs out, more is expected
  const rank = Math.max(1, expectedRank(state, tid) - (patience === 1 ? 3 : 0));

  let imperative: OwnerGoal =
    type === 'accountant' && hasBudget(state)
      ? { kind: 'budget' }
      : type === 'win_now' || type === 'accountant'
        ? { kind: 'playoffs' }
        : { kind: 'keep_star', pid: star?.pid };
  // Nobody is asked for playoffs with one of the weakest rosters
  if (imperative.kind === 'playoffs' && rank > 8) imperative = { kind: 'keep_star', pid: star?.pid };

  const teamGoal: OwnerGoal =
    type === 'showman'
      ? { kind: 'hype', value: Math.round((state.teams.find((t) => t.tid === tid)!.hype + 0.01) * 100) / 100 }
      : type === 'win_now'
        ? { kind: 'beat_rival', tid: rivalOf(state, tid) }
        : { kind: 'beat_rank', value: rank };

  const rookie = roster.find((p) => isRookie(p, state.season));
  const stars = roster.filter((p) => p.ratings.ovr >= STAR_OVR).length;
  const playerGoal: OwnerGoal =
    type === 'youth' && rookie
      ? { kind: 'rookie_impact' }
      : (type === 'showman' || type === 'win_now') && stars >= 2
        ? { kind: 'two_allstars' }
        : { kind: 'bot_lane', value: botLaneImpact(state, tid, state.season - 1) };

  const bench = [...roster].filter((p) => p.age <= 21).sort((a, b) => a.age - b.age)[0] ?? byOvr[5] ?? byOvr[4];
  const expiring = byOvr.find((p) => p.contract.exp <= state.season);
  const plan = styleOf(state.teams.find((t) => t.tid === tid)!);
  const offers: OwnerPromise[] = [];
  if (star) offers.push({ kind: 'keep', pid: star.pid });
  if (bench) offers.push({ kind: 'starts', pid: bench.pid });
  if (roster.some((p) => p.age <= 22) && roster.some((p) => p.age >= 24)) offers.push({ kind: 'mentor' });
  if (expiring) offers.push({ kind: 'resign', pid: expiring.pid });
  offers.push({ kind: 'style', style: plan }, { kind: 'final' });

  return { season: state.season, type, expectedRank: rank, imperative, teamGoal, playerGoal, offers, promises: [] };
}

/** Hold the season's meeting if there isn't one. Mutates the state. */
export function openOwnerMeeting(state: LeagueState): void {
  if (!managed(state)) return;
  const owner = (state.owner ??= { type: ownerTypeOf(state.season, state.userTid), security: START_SECURITY, reports: [] });
  // A sacked manager has no meeting until they have a club
  if (owner.jobOffers) return;
  if (owner.meeting?.season === state.season) return;
  owner.meeting = buildMeeting(state, owner.type, owner.patience ?? 0);
}

/** Promises can be made until the first match. */
export function canPromise(state: LeagueState): boolean {
  const meeting = state.owner?.meeting;
  return (
    managed(state) &&
    meeting?.season === state.season &&
    !meeting.agreed &&
    (state.phase === 'PRESEASON' || (state.phase === 'REGULAR_SEASON' && state.day === 0))
  );
}

/** Shake hands on up to three of the offers. Their budget is paid at once. */
export function makePromises(state: LeagueState, picks: number[]): LeagueState {
  if (!canPromise(state)) return state;
  const next = cloneState(state);
  const meeting = next.owner!.meeting!;
  meeting.agreed = true;
  meeting.promises = [...new Set(picks)].slice(0, MAX_PROMISES).flatMap((i) => meeting.offers[i] ?? []);
  const team = next.teams.find((t) => t.tid === next.userTid)!;
  team.cash += meeting.promises.reduce((n, p) => n + PROMISE_TERMS[p.kind].cash, 0);
  return next;
}

/** Ask for two seasons of patience: gentler reviews now, a tougher target in the second. */
export function askPatience(state: LeagueState): LeagueState {
  if (!canPromise(state) || state.owner!.patience || state.owner!.askedPatience) return state;
  const next = cloneState(state);
  next.owner!.patience = 3;
  next.owner!.askedPatience = true;
  return next;
}

/** A style promise breaks as soon as the plan is changed during the season. Mutates the state. */
export function checkStylePromise(state: LeagueState): void {
  const meeting = state.owner?.meeting;
  if (!meeting || meeting.season !== state.season || !managed(state)) return;
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const plan = styleOf(team);
  for (const p of meeting.promises) {
    if (p.kind === 'style' && plan !== p.style) p.broken = true;
  }
}

const nameOf = (state: LeagueState, pid?: number) => state.players.find((p) => p.pid === pid)?.ign ?? 'a player';

export function describePromise(state: LeagueState, p: OwnerPromise): string {
  switch (p.kind) {
    case 'keep':
      return `Keep ${nameOf(state, p.pid)} all season`;
    case 'starts':
      return `Give ${nameOf(state, p.pid)} at least 11 starts`;
    case 'mentor':
      return 'Mentor a prospect successfully';
    case 'resign':
      return `Re-sign ${nameOf(state, p.pid)} before free agency`;
    case 'style':
      return `Play the ${STYLE_NAMES[p.style!]} game plan all year`;
    case 'final':
      return 'Reach the final';
  }
}

export function describeGoal(state: LeagueState, goal: OwnerGoal): string {
  switch (goal.kind) {
    case 'playoffs':
      return 'Make the playoffs';
    case 'budget':
      return 'Stay in budget';
    case 'keep_star':
      return `Don’t sell ${nameOf(state, goal.pid)}`;
    case 'beat_rank':
      return `Finish above ${goal.value}${goal.value === 1 ? 'st' : goal.value === 2 ? 'nd' : goal.value === 3 ? 'rd' : 'th'}, where analysts have you`;
    case 'beat_rival':
      return `Beat ${state.teams.find((t) => t.tid === goal.tid)?.name ?? 'your rival'} more often than they beat you`;
    case 'hype':
      return 'Raise your club’s hype';
    case 'rookie_impact':
      return 'Get a rookie to 100 Impact';
    case 'two_allstars':
      return 'Have two All-Stars';
    case 'bot_lane':
      return `Improve bot lane Impact on ${goal.value}`;
  }
}

/** Final standing: playoff results first, then wins. */
function finishRank(state: LeagueState, tid: number): number {
  const score = (id: number) => {
    const record = state.teams.find((t) => t.tid === id)!.history.find((h) => h.season === state.season);
    const stage = ['Quarterfinals', 'Semifinals', 'Finals', 'Champion'].indexOf(record?.playoffResult ?? '') + 1;
    return stage * 1000 + (record?.wins ?? 0);
  };
  return 1 + state.teams.filter((t) => t.tid !== tid && score(t.tid) > score(tid)).length;
}

const resultOf = (state: LeagueState) =>
  state.teams.find((t) => t.tid === state.userTid)?.history.find((h) => h.season === state.season)?.playoffResult ??
  'Missed Playoffs';

/** Whether a goal is met as things stand. Also used for the midseason check-in. */
export function goalMet(state: LeagueState, meeting: OwnerMeeting, goal: OwnerGoal): boolean {
  const tid = state.userTid;
  const over = state.teams.find((t) => t.tid === tid)!.history.some((h) => h.season === state.season);
  switch (goal.kind) {
    case 'playoffs': {
      if (over) return !resultOf(state).startsWith('Missed');
      const wins = (id: number) => state.teams.find((t) => t.tid === id)!.wins;
      return state.teams.filter((t) => wins(t.tid) > wins(tid)).length < 6;
    }
    case 'budget':
      return spendable(state, tid) >= 0;
    case 'keep_star': {
      const star = state.players.find((p) => p.pid === goal.pid);
      return !star || star.tid === -2 || star.tid === tid;
    }
    case 'beat_rank': {
      const rank = over
        ? finishRank(state, tid)
        : 1 + state.teams.filter((t) => t.wins > state.teams.find((x) => x.tid === tid)!.wins).length;
      return rank < goal.value! || rank === 1;
    }
    case 'beat_rival': {
      const between = state.games.filter(
        (g) =>
          g.season === state.season &&
          [g.blue.tid, g.red.tid].includes(tid) &&
          [g.blue.tid, g.red.tid].includes(goal.tid!)
      );
      return between.filter((g) => g.winnerTid === tid).length * 2 > between.length;
    }
    case 'hype':
      return state.teams.find((t) => t.tid === tid)!.hype >= goal.value!;
    case 'rookie_impact':
      return rosterOf(state, tid).some(
        (p) => isRookie(p, meeting.season) && seasonPerformance(p.stats, state.season).impact >= 100 &&
          seasonPerformance(p.stats, state.season).gp >= 8
      );
    case 'two_allstars': {
      const awards = state.awards.find((a) => a.season === state.season);
      return Boolean(awards && [...awards.allStarBlue, ...awards.allStarRed].filter((r) => r.tid === tid).length >= 2);
    }
    case 'bot_lane':
      return botLaneImpact(state, tid, state.season) > goal.value!;
  }
}

/** True, false, or undefined while it can't be told yet. A retired player excuses a promise. */
export function promiseKept(state: LeagueState, p: OwnerPromise): boolean | undefined {
  if (p.kept !== undefined) return p.kept;
  const player = state.players.find((x) => x.pid === p.pid);
  switch (p.kind) {
    case 'keep':
      return player?.tid === state.userTid ? true : false;
    case 'starts': {
      const games = player?.stats
        .filter((s) => s.season === state.season && !s.playoffs)
        .reduce((n, s) => n + s.gp, 0);
      return (games ?? 0) >= 11 ? true : undefined;
    }
    case 'mentor':
      return rosterOf(state, state.userTid).some((x) => x.lessonSeason === state.season) ? true : undefined;
    case 'resign':
      return player && player.tid === state.userTid && player.contract.exp > state.season ? true : undefined;
    case 'style':
      return p.broken ? false : undefined;
    case 'final':
      return state.teams.find((t) => t.tid === state.userTid)!.history.some((h) => h.season === state.season)
        ? ['Finals', 'Champion'].includes(resultOf(state))
        : undefined;
  }
}

/** Before free agency, lock in everything a later roster change could blur. Mutates the state. */
export function settleBeforeFreeAgency(state: LeagueState): void {
  const meeting = state.owner?.meeting;
  if (!meeting || meeting.season !== state.season || !managed(state)) return;
  for (const p of meeting.promises) {
    if (p.kind === 'mentor') continue; // lessons are rolled later in the offseason
    p.kept = promiseKept(state, p) ?? p.kind === 'style';
  }
  meeting.imperativeMet = goalMet(state, meeting, meeting.imperative);
}

export function gradeFor(score: number): OwnerReport['grade'] {
  return score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
}
const SECURITY_CHANGE = { A: 20, B: 8, C: 0, D: -15, F: -30 };

/** Write the season's report card and act on it. Call once lessons are rolled. Mutates the state. */
export function writeReport(state: LeagueState): void {
  const owner = state.owner;
  const meeting = owner?.meeting;
  if (!owner || !meeting || meeting.season !== state.season || !managed(state)) return;
  if (owner.reports.some((r) => r.season === state.season)) return;
  const tid = state.userTid;

  const rank = finishRank(state, tid);
  const results =
    resultOf(state) === 'Champion' ? 30 : Math.max(0, Math.min(30, 18 + (meeting.expectedRank - rank) * 4));

  // Impact and growth of the players, whatever the record
  const lines = rosterOf(state, tid)
    .map((p) => ({ now: seasonPerformance(p.stats, state.season), before: seasonPerformance(p.stats, state.season - 1) }))
    .filter((l) => l.now.gp > 0);
  const games = lines.reduce((n, l) => n + l.now.gp, 0);
  const impact = games > 0 ? lines.reduce((n, l) => n + l.now.impact * l.now.gp, 0) / games : 100;
  const grew = lines.filter((l) => l.before.gp > 0);
  const growth = grew.length > 0 ? grew.reduce((n, l) => n + l.now.impact - l.before.impact, 0) / grew.length : 0;
  const players = Math.round(Math.max(0, Math.min(20, 12 + (impact - 100) * 0.4 + growth * 0.4)));

  const imperativeMet = meeting.imperativeMet ?? goalMet(state, meeting, meeting.imperative);
  const teamMet = goalMet(state, meeting, meeting.teamGoal);
  const playerMet = goalMet(state, meeting, meeting.playerGoal);
  const goals = 10 * [imperativeMet, teamMet, playerMet].filter(Boolean).length;

  let promiseSum = 0;
  for (const p of meeting.promises) {
    const excused = state.players.find((x) => x.pid === p.pid)?.tid === -2;
    p.kept = promiseKept(state, p) ?? false;
    if (excused && !p.kept) continue;
    promiseSum += p.kept ? PROMISE_TERMS[p.kind].points : -PROMISE_TERMS[p.kind].points;
  }
  const promises = Math.max(-20, Math.min(20, promiseSum));

  const patient = (owner.patience ?? 0) > 1;
  let score = Math.max(0, results + players + goals + promises);
  if (!imperativeMet && !patient) score = Math.min(score, 54);
  const grade = gradeFor(score);
  const change = SECURITY_CHANGE[grade];
  const security = Math.max(0, Math.min(100, owner.security + (patient && change < 0 ? Math.round(change / 2) : change)));
  const twoFails = grade === 'F' && owner.reports[owner.reports.length - 1]?.grade === 'F';
  const fired = !state.settings.disableFiring && (security <= 0 || twoFails);

  owner.security = security;
  if (owner.patience) owner.patience -= 1;
  if (!owner.patience) delete owner.patience;
  owner.reports.push({
    season: state.season,
    tid,
    results,
    players,
    goals,
    promises,
    score,
    grade,
    security,
    imperativeMet,
    teamMet,
    playerMet,
    ...(fired && { fired }),
  });
  state.events.push({
    id: `review-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `Owner review: grade ${grade} (${score}). Job security is now ${security}.${fired ? ' You have been let go.' : ''}`,
    tids: [tid],
  });
  if (fired) {
    // Three struggling clubs, each with a different kind of owner
    owner.jobOffers = state.teams
      .filter((t) => t.tid !== tid)
      .sort((a, b) => finishRank(state, b.tid) - finishRank(state, a.tid))
      .slice(0, 3)
      .map((t, i) => ({ tid: t.tid, type: OWNER_TYPES[(state.season + i) % OWNER_TYPES.length] }));
  }
}

/** Move to a new club after being fired, keeping the record. Mutates the state. */
export function takeJob(state: LeagueState, tid: number): void {
  const offer = state.owner?.jobOffers?.find((o) => o.tid === tid);
  if (!offer) return;
  state.userTid = tid;
  state.owner = { type: offer.type, security: START_SECURITY, reports: state.owner!.reports };
}

/**
 * Take a job and set up the new club: its owner, its players' careers and its own quests. What
 * belonged to the old club is cleared. Mutates the state.
 */
export function settleIntoClub(state: LeagueState, tid: number): void {
  if (!state.owner?.jobOffers?.some((o) => o.tid === tid)) return;
  takeJob(state, tid);
  state.quests = (state.quests ?? []).filter((q) => q.completed);
  state.rivalryTracker = createEmptyRivalryTracker();
  state.boostedPids = [];
  state.tradeOffers = [];
  delete state.buyoutBid;
  delete state.comebackOffer;
  openOwnerMeeting(state);
  openChapter(state);
  refreshFranchiseQuests(state);
}

export function acceptJob(state: LeagueState, tid: number): LeagueState {
  if (!state.owner?.jobOffers?.some((o) => o.tid === tid)) return state;
  const next = cloneState(state);
  settleIntoClub(next, tid);
  return next;
}

/** Why letting these players go would break a promise, for a warning before it happens. */
export function promisesAtRisk(state: LeagueState, pids: number[]): string[] {
  const meeting = state.owner?.meeting;
  if (!meeting || meeting.season !== state.season || !managed(state)) return [];
  const out = meeting.promises
    .filter((p) => p.kept === undefined && p.pid !== undefined && pids.includes(p.pid))
    .map((p) => describePromise(state, p));
  if (meeting.imperative.kind === 'keep_star' && pids.includes(meeting.imperative.pid!)) {
    out.push(describeGoal(state, meeting.imperative));
  }
  return out;
}
