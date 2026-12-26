import { GrowthChoice, LeagueState, MentorLesson, Player, SeriesPlan, StaffFocus, Team } from '../types';
import { evaluateMentorCompatibility, MENTOR_AGE_GAP, YearKind, YearOdds } from './archetypes';
import { ACADEMY_TID } from './academy';
import { cloneState } from './cloneState';
import { chooseLesson } from './mentoring';
import { userActive } from './memories';
import { EliminationSeries, offStyleChance, usualStyle } from './elimination';

/**
 * The season's few big choices: what the staff work on, whether to keep the squad together, how
 * boldly to play a series, and one long deal. Rivals choose by the same rules.
 * Edge is in win chance points: one is worth about 1.1 points of win chance in a match.
 */

export const NOW_EDGE = 5;
/** A Build season puts results second. */
export const BUILD_EDGE = -2;
export const HOLD_EDGE = 3;
export const SAFE_EDGE = 3;
/** What a bold call wins when the two outcomes are equally likely. A less likely one pays more. */
const BOLD_GAIN = 12;
/** What a bold call gives up on average when you know nothing about their coach. */
const BOLD_PREMIUM = 2;
/** Visiting clubs at Worlds arrive as ready as a club that prepared for it. */
export const VISITOR_PREP = 4;
export const GROW_PICKS = 3;
/** Added to the chance of a growth year. */
export const GROW_SHIFT = 0.35;
/** A trip to Seoul adds this for the same players. */
const SEOUL_SHIFT = 0.05;
export const BUILD_SHIFT = 0.15;
export const BUILD_MAX_AGE = 22;
/** The oldest player a growth token works on. */
export const TOKEN_MAX_AGE = 27;
/** Matches after this day are played with the bonus for a squad that stayed together. */
export const HOLD_FROM_DAY = 11;
/** The oldest player a mentor can teach. */
const MENTEE_MAX_AGE = 24;
const LAST_TRADE_DAY = 17;
const WIN_PER_EDGE = 0.011;
/** Kinds of year from worst to best. */
const YEAR_RANK: YearKind[] = ['regress', 'stall', 'growth', 'leap'];

const isUserClub = (state: LeagueState, tid: number) => tid === state.userTid && !state.settings.spectatorMode;
const clubOf = (p: Player) => (p.tid >= 0 ? p.tid : p.academyTid);
const squadPids = (state: LeagueState, tid: number) =>
  state.players.filter((p) => p.tid === tid).map((p) => p.pid).sort((a, b) => a - b);

/** This season's choices of a club, or undefined before it has made any. */
export const choicesOf = (state: LeagueState, team: Team | undefined) =>
  team?.choices?.season === state.season ? team.choices : undefined;

function openChoices(state: LeagueState, team: Team) {
  return choicesOf(state, team) ?? (team.choices = { season: state.season });
}

/** The user's record of this season's choices. Mutates the state. */
export function decisionsOf(state: LeagueState) {
  if (state.decisions?.season !== state.season) state.decisions = { season: state.season, series: [], growth: [] };
  return state.decisions;
}

/* ---------- Staff: win now or grow ---------- */

/** The staff's work and the season aim are settled by the first match. */
export const canPlanSeason = (state: LeagueState) =>
  !state.settings.spectatorMode &&
  !state.owner?.jobOffers &&
  (state.phase === 'PRESEASON' || (state.phase === 'REGULAR_SEASON' && state.day === 0));

/** Players at a club who still have room to grow, the biggest promise first. */
export function growable(state: LeagueState, tid: number): Player[] {
  return state.players
    .filter((p) => clubOf(p) === tid && (p.tid >= 0 || p.tid === ACADEMY_TID))
    .filter((p) => p.age <= 25 && p.ratings.pot - p.ratings.ovr >= 2)
    .sort((a, b) => b.ratings.pot - a.ratings.pot || a.pid - b.pid);
}

/** What the coach would pick: contenders win now, everyone else brings on their most promising players. */
export function coachesStaffPlan(state: LeagueState, team: Team): { staff: StaffFocus; growPids: number[] } {
  if (team.strategy === 'win_now') return { staff: 'now', growPids: [] };
  const picks = growable(state, team.tid)
    .filter((p) => p.age <= 22)
    .slice(0, GROW_PICKS)
    .map((p) => p.pid);
  return picks.length > 0 ? { staff: 'grow', growPids: picks } : { staff: 'now', growPids: [] };
}

/** Set what the user's staff work on. It can be changed until the first match. */
export function chooseStaff(state: LeagueState, staff: StaffFocus, growPids: number[] = []): LeagueState {
  if (!canPlanSeason(state)) return state;
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === next.userTid)!;
  const open = new Set(growable(next, team.tid).map((p) => p.pid));
  const picks = [...new Set(growPids)].filter((pid) => open.has(pid)).slice(0, GROW_PICKS);
  if (staff === 'grow' && picks.length === 0) return state;
  Object.assign(openChoices(next, team), { staff, growPids: staff === 'grow' ? picks : [], byCoach: false });
  return next;
}

/** Players an older save was already developing become the staff's picks for the season. Mutates the state. */
export function chooseStaffFromOldSave(state: LeagueState, team: Team, wanted: number[]): void {
  const open = new Set(growable(state, team.tid).map((p) => p.pid));
  const growPids = [...new Set(wanted)].filter((pid) => open.has(pid)).slice(0, GROW_PICKS);
  if (growPids.length > 0) Object.assign(openChoices(state, team), { staff: 'grow', growPids });
}

/* ---------- One mentor pair ---------- */

/** Players who are young enough to be taught and have a teammate old enough to teach them. */
export const mentees = (state: LeagueState, tid: number): Player[] =>
  state.players
    .filter((p) => p.tid === tid && p.age <= MENTEE_MAX_AGE && mentorsFor(state, p).length > 0)
    .sort((a, b) => b.ratings.pot - a.ratings.pot || a.pid - b.pid);

/** Teammates who could mentor a player, the best match first. */
export const mentorsFor = (state: LeagueState, mentee: Player): Player[] =>
  state.players
    .filter((m) => m.tid === mentee.tid && m.age - mentee.age >= MENTOR_AGE_GAP)
    .map((m) => ({ m, score: evaluateMentorCompatibility(m, mentee).score }))
    .sort((a, b) => b.score - a.score)
    .map(({ m }) => m);

/** Set the user's mentor pair and what it works on. With no mentee, the coach decides. */
export function chooseMentor(state: LeagueState, menteePid?: number, mentorPid?: number, lesson?: MentorLesson): LeagueState {
  if (!canPlanSeason(state)) return state;
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === next.userTid)!;
  if (menteePid === undefined) {
    team.mentorPairs = [];
    return next;
  }
  const mentee = mentees(next, team.tid).find((p) => p.pid === menteePid);
  const mentors = mentee ? mentorsFor(next, mentee) : [];
  const mentor = mentors.find((m) => m.pid === mentorPid) ?? mentors[0];
  if (!mentee || !mentor) return state;
  team.mentorPairs = [{ mentorPid: mentor.pid, menteePid: mentee.pid, lesson: chooseLesson(mentor, mentee, lesson) }];
  return next;
}

/** The pair the coach would make: the best match among the players being worked on, or any young player. */
export function coachesPair(state: LeagueState, team: Team, growPids: number[] = []) {
  const all = mentees(state, team.tid);
  const wanted = all.filter((p) => growPids.includes(p.pid));
  return (wanted.length > 0 ? wanted : all.slice(0, GROW_PICKS))
    .map((mentee) => {
      const mentor = mentorsFor(state, mentee)[0];
      return { mentor, mentee, score: evaluateMentorCompatibility(mentor, mentee).score };
    })
    .sort((a, b) => b.score - a.score)[0];
}

/** Record the season's pair, made by the coach if nobody chose one. Mutates the state. */
function pairMentor(state: LeagueState, team: Team, pids: number[]): void {
  const chosen = team.mentorPairs[0];
  const byPid = (pid?: number) => state.players.find((p) => p.pid === pid && p.tid === team.tid);
  const [mentor, mentee] = [byPid(chosen?.mentorPid), byPid(chosen?.menteePid)];
  const best = mentor && mentee ? { mentor, mentee } : coachesPair(state, team, pids);
  team.mentorPairs = best ? [{ mentorPid: best.mentor.pid, menteePid: best.mentee.pid, lesson: chosen?.lesson }] : [];
  if (!best) return;
  announcePair(state, team, best.mentor, best.mentee);
}

function announcePair(state: LeagueState, team: Team, mentor: Player, mentee: Player): void {
  const history = ((state.rivalryTracker ??= { teamWinsVs: {}, teamLossesTo: {}, playerLossesTo: {} }).mentorHistory ??= []);
  if (!history.some((m) => m.mentorPid === mentor.pid && m.menteePid === mentee.pid)) {
    history.push({ mentorPid: mentor.pid, menteePid: mentee.pid });
  }
  mentee.storyline.push({
    id: `mnt-${state.season}-${mentor.pid}-${mentee.pid}`,
    season: state.season,
    day: state.day,
    type: 'mentor',
    text: `${mentor.ign} began mentoring ${mentee.ign} on ${team.name}.`,
    pids: [mentor.pid, mentee.pid],
    tids: [team.tid],
  });
}

/** On the first match day every club's staff get to work, and squads are noted. Mutates the state. */
export function settleSeasonPlans(state: LeagueState): void {
  for (const team of state.teams) {
    const choices = openChoices(state, team);
    if (choices.squad) continue;
    if (!choices.staff) Object.assign(choices, coachesStaffPlan(state, team), { byCoach: true });
    choices.squad = squadPids(state, team.tid);
    pairMentor(state, team, choices.growPids ?? []);
  }
}

/* ---------- Growth tokens ---------- */

/** Players a token can be used on. It raises their potential if it has to, so they don't need room. */
export function tokenTargets(state: LeagueState): Player[] {
  const used = tokenPids(state);
  return state.players
    .filter((p) => clubOf(p) === state.userTid && (p.tid >= 0 || p.tid === ACADEMY_TID))
    .filter((p) => p.age <= TOKEN_MAX_AGE && !used.includes(p.pid))
    .sort((a, b) => b.ratings.pot - a.ratings.pot || b.ratings.ovr - a.ratings.ovr);
}

export const tokenPids = (state: LeagueState): number[] =>
  choicesOf(state, state.teams.find((t) => t.tid === state.userTid))?.tokenPids ?? [];

/** Use a token on a player, or take it back. Growth is rolled when the season turns, so until then nothing is final. */
export function toggleToken(state: LeagueState, pid: number): LeagueState {
  if (!userActive(state)) return state;
  const used = tokenPids(state);
  const back = used.includes(pid);
  if (!back && (!state.growthTokens || !tokenTargets(state).some((p) => p.pid === pid))) return state;
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === next.userTid)!;
  openChoices(next, team).tokenPids = back ? used.filter((x) => x !== pid) : [...used, pid];
  next.growthTokens = (next.growthTokens ?? 0) + (back ? 1 : -1);
  return next;
}

/** One of this many of the best rival clubs earns a growth token each season, so it isn't always the same one. */
const RIVALS_IN_LINE = 6;

/** With tougher rivals on, one of the best other clubs uses a token on its most promising player. Mutates the state. */
export function spendRivalToken(state: LeagueState): void {
  if (!state.settings.toughRivals) return;
  const best = state.teams
    .filter((t) => !isUserClub(state, t.tid))
    .sort((a, b) => b.wins - a.wins)
    .slice(0, RIVALS_IN_LINE);
  const team = best[Math.floor(Math.random() * best.length)];
  const [pick] = state.players
    .filter((p) => p.tid === team?.tid && p.age <= TOKEN_MAX_AGE)
    .sort((a, b) => b.ratings.pot - a.ratings.pot || b.ratings.ovr - a.ratings.ovr);
  if (pick) openChoices(state, team).tokenPids = [pick.pid];
}

/* ---------- Growth ---------- */

export interface GrowthLift {
  choice: GrowthChoice;
  /** 1 means they are sure of a breakout year. */
  shift: number;
}

/** What a club's choices add to a player's chance of a growth year, in the order they are credited. */
export function growthLifts(state: LeagueState, p: Player): GrowthLift[] {
  const tid = clubOf(p);
  if (tid === undefined || p.tid === -1) return [];
  const lifts: GrowthLift[] = [];
  const meeting = isUserClub(state, tid) && state.owner?.meeting?.season === state.season ? state.owner.meeting : undefined;
  if (meeting?.aim === 'build' && p.age <= BUILD_MAX_AGE) lifts.push({ choice: 'build', shift: BUILD_SHIFT });
  const choices = choicesOf(state, state.teams.find((t) => t.tid === tid));
  if (choices?.staff === 'grow' && choices.growPids?.includes(p.pid)) {
    const trip = isUserClub(state, tid) ? state.r2?.trip : undefined;
    const seoul = trip?.season === state.season && trip.seoul ? SEOUL_SHIFT : 0;
    lifts.push({ choice: 'grow', shift: GROW_SHIFT + seoul });
  }
  if (choices?.tokenPids?.includes(p.pid)) lifts.push({ choice: 'token', shift: 1 });
  return lifts;
}

/** Move a player's odds toward growth. Half as much comes off the chance of a decline. */
export function liftOdds(odds: YearOdds, shift: number): YearOdds {
  if (!shift) return odds;
  if (shift >= 1) return { gain: 1, lose: 0, leapShare: 1 };
  const gain = Math.min(0.9, odds.gain + shift);
  return { ...odds, gain, lose: Math.min(1 - gain, Math.max(0.03, odds.lose - shift * 0.5)) };
}

/**
 * The player's year from one roll, read with and without each choice. When a choice turned the same
 * roll into a better year, that growth is its doing.
 */
export function rollWithLifts(
  odds: YearOdds,
  lifts: GrowthLift[],
  read: (odds: YearOdds, roll: number) => YearKind,
  roll = Math.random()
): { kind: YearKind; thanksTo?: GrowthChoice } {
  let kind = read(odds, roll);
  let shift = 0;
  let thanksTo: GrowthChoice | undefined;
  for (const lift of lifts) {
    shift += lift.shift;
    const lifted = read(liftOdds(odds, shift), roll);
    if (YEAR_RANK.indexOf(lifted) > YEAR_RANK.indexOf(kind)) thanksTo = lift.choice;
    kind = lifted;
  }
  return { kind, thanksTo };
}

/* ---------- Midseason: buy, sell or hold ---------- */

/** Whether a club still has the squad it opened the season with. */
export function squadHeld(state: LeagueState, team: Team | undefined): boolean {
  const choices = choicesOf(state, team);
  if (!team || !choices?.squad) return false;
  if (choices.held !== undefined) return choices.held;
  return choices.squad.join() === squadPids(state, team.tid).join();
}

/** The last trades are done: note which squads stayed together. Mutates the state. */
export function settleSquads(state: LeagueState): void {
  for (const team of state.teams) {
    const choices = choicesOf(state, team);
    if (choices) choices.held = squadHeld(state, team);
  }
}

/** The midseason choice is open from the break until the last day clubs make offers. */
export const midseasonOpen = (state: LeagueState) =>
  !state.settings.spectatorMode &&
  !state.owner?.jobOffers &&
  state.phase === 'REGULAR_SEASON' &&
  state.day >= HOLD_FROM_DAY &&
  state.day <= LAST_TRADE_DAY &&
  squadHeld(state, state.teams.find((t) => t.tid === state.userTid)) &&
  !(state.decisions?.season === state.season && state.decisions.midseason);

export function answerMidseason(state: LeagueState, answer: 'buy' | 'sell' | 'hold'): LeagueState {
  if (!midseasonOpen(state)) return state;
  const next = cloneState(state);
  decisionsOf(next).midseason = answer;
  return next;
}

/* ---------- Match edge ---------- */

/** What a club's own choices are worth in a match today. */
export function choiceEdge(state: LeagueState, tid: number): { now: number; hold: number; aim: number } {
  const team = state.teams.find((t) => t.tid === tid);
  if (!team) return { now: VISITOR_PREP, hold: 0, aim: 0 };
  const late = state.phase !== 'REGULAR_SEASON' || state.day > HOLD_FROM_DAY;
  return {
    now: choicesOf(state, team)?.staff === 'now' ? NOW_EDGE : 0,
    hold: late && squadHeld(state, team) ? HOLD_EDGE : 0,
    aim: isUserClub(state, tid) && state.owner?.meeting?.season === state.season && state.owner.meeting.aim === 'build' ? BUILD_EDGE : 0,
  };
}

/* ---------- Safe or bold ---------- */

export const seriesPlanOf = (state: LeagueState, seriesId: string): SeriesPlan =>
  (state.decisions?.season === state.season && state.decisions.series.find((s) => s.id === seriesId)?.plan) || 'safe';

/** Chance they open in their usual style, which is what a bold plan bets on. */
export const boldChance = (state: LeagueState, series: EliminationSeries) => 1 - offStyleChance(state, series.them);

/** Choose how to play a series before its first game. */
export function planSeries(state: LeagueState, series: EliminationSeries, plan: SeriesPlan): LeagueState {
  if (series.started) return state;
  const next = cloneState(state);
  const log = decisionsOf(next).series;
  const known = log.find((s) => s.id === series.id);
  if (known) known.plan = plan;
  else log.push({ id: series.id, plan, foe: series.them.abbrev, name: series.name });
  return next;
}

/**
 * What a bold call wins if it is right and costs if it is wrong. On the odds alone every bold call is
 * worth a little less than playing safe, so it takes a good read of their coach, or a need for luck.
 */
export function boldStakes(chance: number): { gain: number; cost: number } {
  const gain = Math.round(BOLD_GAIN + (0.5 - chance) * 20);
  return { gain, cost: Math.max(1, Math.round((chance * gain - SAFE_EDGE + BOLD_PREMIUM) / (1 - chance))) };
}

/** Chance on the odds alone that a call turns out right. */
export const planChance = (state: LeagueState, series: EliminationSeries, plan: SeriesPlan): number =>
  plan === 'surprise' ? 1 - boldChance(state, series) : boldChance(state, series);

/** Whether a call was right, given how they opened. Playing safe is never wrong. */
export const planRight = (plan: SeriesPlan, usual: boolean): boolean => plan === 'safe' || (plan === 'bold') === usual;

/** What the plan is worth now that they have opened in a style. */
export function seriesPlanEdge(state: LeagueState, series: EliminationSeries, plan: SeriesPlan, right: boolean): number {
  if (plan === 'safe') return SAFE_EDGE;
  const { gain, cost } = boldStakes(planChance(state, series, plan));
  return right ? gain : -cost;
}

/** Keep how the bet turned out for the season review. Mutates the state. */
export function noteSeriesPlan(state: LeagueState, series: EliminationSeries, opened: string): void {
  const call = decisionsOf(state).series.find((s) => s.id === series.id);
  if (call && call.right === undefined) call.right = planRight(call.plan, opened === usualStyle(series.them));
}

/* ---------- Cornerstone ---------- */

/** A cornerstone can't be traded, released or bought out while the club's promise to them runs. */
export const isCornerstone = (state: LeagueState, p: Player) =>
  p.cornerstone !== undefined && p.cornerstone.tid === p.tid && state.season <= p.cornerstone.until;

export const cornerstoneOf = (state: LeagueState, tid: number) =>
  state.players.find((p) => p.tid === tid && isCornerstone(state, p));

/* ---------- Season review ---------- */

const matchesOf = (state: LeagueState) =>
  [...state.games, ...(state.worlds?.games ?? [])].filter(
    (g) => g.season === state.season && [g.blue.tid, g.red.tid].includes(state.userTid)
  );

const wins = (edge: number, matches: number) => {
  const n = Math.round(edge * matches * WIN_PER_EDGE * 2) / 2;
  if (n < 0.5) return 'less than half a win';
  if (n === 0.5) return 'about half a win';
  return `about ${n} ${n === 1 ? 'win' : 'wins'}`;
};

const names = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);

function seriesResult(state: LeagueState, id: string): boolean | undefined {
  const league = [...state.playoffs, ...(state.qualifier?.series ?? [])].find((s) => s.id === id);
  if (league) return league.winnerTid === state.userTid;
  const me = state.worlds?.participants.find((p) => p.tid === state.userTid)?.id;
  const world = state.worlds?.series.find((s) => s.id === id);
  return world?.winnerId ? world.winnerId === me : undefined;
}

/** Say what each of the season's choices did. Call once growth is rolled. Mutates the state. */
export function writeSeasonReview(state: LeagueState): void {
  if (state.settings.spectatorMode) return;
  const team = state.teams.find((t) => t.tid === state.userTid);
  const choices = choicesOf(state, team);
  if (!team || !choices) return;
  const made = decisionsOf(state);
  const lines: { choice: string; text: string; good?: boolean }[] = [];
  const played = matchesOf(state);
  const grown = (choice: GrowthChoice) => names(made.growth.filter((g) => g.choice === choice).map((g) => g.ign));

  if (made.aim) lines.push({ choice: made.aim.name, text: made.aim.text, good: made.aim.good });
  if (grown('build')) lines.push({ choice: 'Build', text: `${grown('build')} grew because of it.`, good: true });
  const picked = choices.byCoach ? 'Your coach chose this. ' : '';
  if (choices.staff === 'now') {
    lines.push({ choice: 'Win now', text: `${picked}It was worth ${wins(NOW_EDGE, played.length)} over the season.`, good: true });
  } else if (choices.staff === 'grow') {
    const who = grown('grow');
    lines.push({
      choice: 'Grow',
      text: `${picked}${who ? `${who} grew because of it.` : 'It made no difference this time: nobody grew who would not have anyway.'}`,
      good: Boolean(who),
    });
  }
  if (choices.tokenPids?.length) {
    const who = grown('token');
    lines.push({
      choice: 'Growth token',
      text: who ? `${who} grew because of it.` : 'It made no difference this time.',
      good: Boolean(who),
    });
  }
  if (choices.held !== undefined) {
    const late = played.filter((g) => g.playoffs || g.day > HOLD_FROM_DAY).length;
    lines.push(
      choices.held
        ? { choice: 'Held the squad', text: `Keeping everyone together was worth ${wins(HOLD_EDGE, late)}.`, good: true }
        : { choice: 'Changed the squad', text: `You gave up ${wins(HOLD_EDGE, late)} that a settled squad brings.` }
    );
  }
  for (const s of made.series.filter((x) => x.plan !== 'safe' && x.right !== undefined)) {
    const won = seriesResult(state, s.id);
    lines.push({
      choice: 'Bold',
      text: `${s.name} against ${s.foe}: you read them ${s.right ? 'right' : 'wrong'}${won === undefined ? '' : ` and ${won ? 'won' : 'lost'}`}.`,
      good: s.right,
    });
  }
  state.seasonReviews = [...(state.seasonReviews ?? []).filter((r) => r.season !== state.season), { season: state.season, tid: team.tid, lines }];
}

/** Last season's review, shown until the new season starts. */
export const latestReview = (state: LeagueState) =>
  state.seasonReviews?.find((r) => r.season === state.season - 1 && r.tid === state.userTid && r.lines.length > 0);
