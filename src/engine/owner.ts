import {
  LeagueState,
  OwnerGoal,
  OwnerMeeting,
  OwnerReport,
  OwnerType,
  Player,
  SeasonAim,
} from '../types';
import { hasBudget, spendable } from './budget';
import { cloneState } from './cloneState';
import { BUILD_EDGE, BUILD_MAX_AGE, BUILD_SHIFT, canPlanSeason, decisionsOf } from './decisions';
import { openChapter } from './dynasty';
import { createEmptyRivalryTracker, refreshFranchiseQuests } from './quests';
import { STAR_OVR } from './frontOffice';
import { seasonPerformance } from './impact';

/**
 * The owner review: a short meeting each preseason, where the user sets the season's aim, and a report
 * card at season end that moves job security. At zero, or after two F grades running, the manager is fired.
 */

export const START_SECURITY = 60;
/** Paid at the season's end for making the playoffs. */
export const COMPETE_CASH = 200;
export const ALL_IN_CASH = 600;
export const ALL_IN_DEBT = 1000;
export const ALL_IN_SECURITY = 25;
/** A Build season wants this many young players to grow by at least this much. */
const GROWN_FOR_AIM = 2;
const GROWN_BY = 2;

export const OWNER_NAMES: Record<OwnerType, string> = {
  youth: 'Youth-minded owner',
  showman: 'Showman owner',
  accountant: 'Accountant owner',
  win_now: 'Win-now owner',
};
const OWNER_TYPES = Object.keys(OWNER_NAMES) as OwnerType[];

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

  return { season: state.season, type, expectedRank: rank, imperative, teamGoal, playerGoal };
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

/** The season's aim can be set until the first match, once. */
export const canChooseAim = (state: LeagueState): boolean =>
  canPlanSeason(state) && state.owner?.meeting?.season === state.season && !state.owner.meeting.aim;

export const AIMS: Record<SeasonAim, { name: string; gives: string; costs: string }> = {
  build: {
    name: 'Build',
    get gives() {
      return `Players aged ${BUILD_MAX_AGE} and under are more likely to grow (+${Math.round(BUILD_SHIFT * 100)} points). You are judged on their growth, not on results.`;
    },
    get costs() {
      return `No extra money, and results come second: about ${-BUILD_EDGE} points less win chance in every match.`;
    },
  },
  compete: {
    name: 'Compete',
    gives: `$${COMPETE_CASH}K if you make the playoffs.`,
    costs: 'You are judged on results.',
  },
  all_in: {
    name: 'All-in',
    gives: `$${ALL_IN_CASH}K to spend now.`,
    costs: `You pay back $${ALL_IN_DEBT}K at the end of the season unless you reach the final. Missing the playoffs costs ${ALL_IN_SECURITY} job security.`,
  },
};

/** Why an aim can't be chosen, or undefined if it can. */
export function aimProblem(state: LeagueState, aim: SeasonAim): string | undefined {
  if (!canChooseAim(state)) return 'The aim is set before the first match.';
  if (aim === 'all_in' && state.owner!.allInFailed === state.season - 1) {
    return 'Last season’s all-in fell short, so the owner won’t pay for another yet.';
  }
  return undefined;
}

/** Settle what the season is for. It can't be taken back, because the money may be spent. */
export function chooseAim(state: LeagueState, aim: SeasonAim): LeagueState {
  if (aimProblem(state, aim)) return state;
  const next = cloneState(state);
  const meeting = next.owner!.meeting!;
  meeting.aim = aim;
  if (aim === 'all_in') next.teams.find((t) => t.tid === next.userTid)!.cash += ALL_IN_CASH;
  // An owner who agreed to wait for youth doesn't also demand the playoffs
  if (aim === 'build' && meeting.imperative.kind === 'playoffs') meeting.imperative = { kind: 'grow', value: GROWN_FOR_AIM };
  return next;
}

const reachedFinal = (state: LeagueState) => ['Finals', 'Champion'].includes(resultOf(state));

/** Pay or collect what the season's aim promised, once the playoffs are over. Mutates the state. */
export function settleAimMoney(state: LeagueState): void {
  const owner = state.owner;
  const meeting = owner?.meeting;
  if (!owner || meeting?.season !== state.season || !managed(state) || owner.jobOffers) return;
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const aim = meeting.aim ?? 'compete';
  let text: string | undefined;
  if (aim === 'compete' && !resultOf(state).startsWith('Missed')) {
    team.cash += COMPETE_CASH;
    text = `The owner paid $${COMPETE_CASH}K because you aimed to compete and made the playoffs.`;
  } else if (aim === 'all_in' && !reachedFinal(state)) {
    team.cash = Math.max(0, team.cash - ALL_IN_DEBT);
    owner.allInFailed = state.season;
    text = `You went all-in and didn’t reach the final, so $${ALL_IN_DEBT}K went back to the owner.`;
  } else if (aim === 'all_in') {
    text = 'You went all-in and reached the final, so there is nothing to pay back.';
  }
  if (text) {
    state.events.push({ id: `aim-${state.season}`, season: state.season, day: state.day, type: 'league', text, tids: [team.tid] });
  }
}

/** Players aged 22 or under at the user's club, academy included, and how much each just grew. */
function youthGrowth(state: LeagueState): number[] {
  const report = state.progressionHistory?.[state.season + 1] ?? [];
  const ours = new Set(state.players.filter((p) => p.tid === state.userTid || p.academyTid === state.userTid).map((p) => p.pid));
  return report.filter((r) => ours.has(r.pid) && r.age <= BUILD_MAX_AGE + 1).map((r) => r.newOvr - r.oldOvr);
}
const grownCount = (state: LeagueState) => youthGrowth(state).filter((n) => n >= GROWN_BY).length;

/** Points for the season's aim, and how it went in words. */
function judgeAim(state: LeagueState, aim: SeasonAim): { points: number; text: string; good?: boolean } {
  const result = resultOf(state);
  const missed = result.startsWith('Missed');
  if (aim === 'build') {
    const n = grownCount(state);
    return {
      points: n >= GROWN_FOR_AIM ? 20 : n === 1 ? 10 : -10,
      text: `${n === 0 ? 'None' : n} of your players aged 22 and under grew by ${GROWN_BY} OVR or more. The owner wanted ${GROWN_FOR_AIM}.`,
      good: n >= GROWN_FOR_AIM,
    };
  }
  if (aim === 'all_in') {
    return {
      points: reachedFinal(state) ? 20 : missed ? -20 : 0,
      text: reachedFinal(state)
        ? `You spent an extra $${ALL_IN_CASH}K, reached the final and owed nothing back.`
        : `You spent an extra $${ALL_IN_CASH}K, missed the final and paid back $${ALL_IN_DEBT}K.${missed ? ` Missing the playoffs cost ${ALL_IN_SECURITY} job security.` : ''}`,
      good: reachedFinal(state),
    };
  }
  return {
    points: reachedFinal(state) ? 20 : missed ? -10 : 10,
    text: missed ? 'You missed the playoffs, so the owner paid nothing extra.' : `You made the playoffs and the owner paid $${COMPETE_CASH}K.`,
    good: !missed,
  };
}

const nameOf = (state: LeagueState, pid?: number) => state.players.find((p) => p.pid === pid)?.ign ?? 'a player';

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
    case 'grow':
      return `Have ${goal.value} players aged 22 or under grow by ${GROWN_BY} OVR or more`;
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
    case 'grow':
      return grownCount(state) >= goal.value!;
  }
}

/** Before free agency, lock in everything a later roster change could blur. Mutates the state. */
export function settleBeforeFreeAgency(state: LeagueState): void {
  const meeting = state.owner?.meeting;
  if (!meeting || meeting.season !== state.season || !managed(state)) return;
  if (meeting.imperative.kind === 'grow') return; // growth is rolled later in the offseason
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
  const aim = meeting.aim ?? 'compete';
  const youth = youthGrowth(state);
  const results = aim === 'build'
    ? Math.max(0, Math.min(30, Math.round(10 + (youth.reduce((n, g) => n + g, 0) / Math.max(1, youth.length)) * 5)))
    : resultOf(state) === 'Champion' ? 30 : Math.max(0, Math.min(30, 18 + (meeting.expectedRank - rank) * 4));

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

  const verdict = judgeAim(state, aim);
  decisionsOf(state).aim = { name: AIMS[aim].name, text: verdict.text, good: verdict.good };

  const patient = (owner.patience ?? 0) > 1;
  let score = Math.max(0, results + players + goals + verdict.points);
  if (!imperativeMet && !patient) score = Math.min(score, 54);
  const grade = gradeFor(score);
  const gamble = aim === 'all_in' && resultOf(state).startsWith('Missed') ? ALL_IN_SECURITY : 0;
  const change = SECURITY_CHANGE[grade];
  const security = Math.max(0, Math.min(100, owner.security + (patient && change < 0 ? Math.round(change / 2) : change) - gamble));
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
    promises: verdict.points,
    aim,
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
  state.tradeOffers = [];
  delete state.buyoutBid;
  delete state.comebackOffer;
  delete state.press;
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

/** Which of the owner's demands letting these players go would break, for a warning before it happens. */
export function demandsAtRisk(state: LeagueState, pids: number[]): string[] {
  const meeting = state.owner?.meeting;
  if (!meeting || meeting.season !== state.season || !managed(state)) return [];
  return meeting.imperative.kind === 'keep_star' && pids.includes(meeting.imperative.pid!) ? [describeGoal(state, meeting.imperative)] : [];
}
