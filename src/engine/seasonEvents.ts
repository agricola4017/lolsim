import { LeagueState, Player, PlayoffSeries } from '../types';
import { cloneState } from './cloneState';
import { hasBudget, spendable } from './budget';
import { EVENING_DAYS } from './evenings';
import { TRADE_DAY_LIST } from './events/days';
import { academyCup } from './events/academyCup';
import { bootcamp } from './events/bootcamp';
import { bounty } from './events/bounty';
import { calledOut } from './events/calledOut';
import { documentary } from './events/documentary';
import { midseason } from './events/midseason';
import { proveIt } from './events/proveIt';
import { charity, holdCharity } from './events/charity';
import { atRisk, Ctx, EventId, EventModule, LeagueTools, Question, SeasonEventsState, subFor } from './events/common';
import { fluWeek } from './events/fluWeek';
import { homecoming } from './events/homecoming';
import { announceFinal, hostCity } from './events/hostCity';
import { kickoffCup } from './events/kickoffCup';
import { lateArrival } from './events/lateArrival';
import { mediaDay } from './events/mediaDay';
import { keepWinNow, newMoney, newOwner } from './events/newMoney';
import { pickOpponent, placeSemifinalists } from './events/pickOpponent';
import { race } from './events/race';
import { recordChase } from './events/recordChase';
import { rivalryWeek } from './events/rivalryWeek';
import { rumours } from './events/rumours';
import { showmatch } from './events/showmatch';
import { sponsorShoot } from './events/sponsorShoot';
import { spoilers } from './events/spoilers';
import { streakRuns } from './events/streakRuns';
import { tiebreaker } from './events/tiebreaker';
import { travelPlan } from './events/travelPlan';
import { offerStar, settleStar, worldsStar } from './events/worldsStar';

/**
 * Season events: the scheduler, the limits, answers, match edges and the hooks league.ts calls.
 * Each event lives in its own file under events/.
 */

export const EVENTS: EventModule[] = [
  mediaDay, kickoffCup, lateArrival,
  rivalryWeek, bounty, streakRuns, homecoming, fluWeek,
  showmatch, sponsorShoot, academyCup,
  race, spoilers, rumours, recordChase,
  { id: 'tiebreaker' },
  pickOpponent, hostCity, travelPlan,
  newMoney, worldsStar, charity,
  midseason, bootcamp, documentary, proveIt, calledOut,
];

/** Optional questions a season, on top of Media Day, the midseason review and the two that depend on winning. */
export const OPTIONAL_QUESTIONS = 4;
export const EDGE_CAP = 2;
export const QUESTION_DAYS = [0, 3, 6, 9, 12, 16, 19, 23, 26];
const STORIES_KEPT = 40;

/** The latest match day each optional question can still come up. 100 is the offseason. */
const WINDOW: Partial<Record<EventId, number>> = {
  kickoffCup: 0, lateArrival: 0, fluWeek: 14, homecoming: 15, showmatch: 16,
  sponsorShoot: 20, academyCup: 20, worldsStar: 100, charity: 101,
  bootcamp: 9, documentary: 12, proveIt: 16, calledOut: 19,
};

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

const rollFor = (seed: number, season: number, keys: (string | number)[]) =>
  hash(`${seed}|${season}|${keys.join('|')}`) / 4294967296;

/**
 * The season's optional questions in order of preference. The rare ones come first when their roll
 * comes up, and no random question repeats two seasons running.
 */
export function buildPlan(seed: number, season: number, fired: Record<string, number>): EventId[] {
  const roll = (...keys: string[]) => rollFor(seed, season, keys);
  const rare: EventId[] = [];
  if ((season + seed) % 3 === 0) rare.push('worldsStar');
  if (roll('plan', 'flu') < 0.8) rare.push('fluWeek');
  if (roll('plan', 'late') < 0.25) rare.push('lateArrival');
  if (roll('plan', 'charity') < 0.3) rare.push('charity');
  const usual: EventId[] = [
    'showmatch', 'academyCup', 'homecoming', 'sponsorShoot', 'kickoffCup',
    'bootcamp', 'documentary', 'proveIt', 'calledOut',
  ];
  usual.sort((a, b) => roll('order', a) - roll('order', b));
  return [...rare, ...usual].filter((id) => fired[id] !== season - 1);
}

/** The saved event state, made or rolled over to this season. Mutates the state. */
export function ensureEvents(state: LeagueState): SeasonEventsState {
  let se = state.seasonEvents;
  if (!se) {
    // Taken from the league itself, so two loads of one save agree
    const seed = hash(state.name + state.players.slice(0, 30).map((p) => p.ign).join(','));
    se = state.seasonEvents = {
      seed, season: state.season, plan: buildPlan(seed, state.season, {}), asked: 0, done: [],
      queue: [], edges: [], out: [], rumours: [], stories: [], fired: {}, bounty: [],
    };
  }
  if (se.season !== state.season) {
    Object.assign(se, {
      season: state.season, plan: buildPlan(se.seed, state.season, se.fired), asked: 0, done: [],
      queue: [], edges: [], out: [], rumours: [], bounty: [],
    });
    delete se.billed;
    delete se.mysteryDay;
    delete se.star;
    delete se.vow;
    delete se.film;
    delete se.trial;
    delete se.callout;
  }
  return se;
}

function context(state: LeagueState, tools: LeagueTools): Ctx {
  const se = ensureEvents(state);
  const team = (tid: number) => state.teams.find((t) => t.tid === tid)!;
  return {
    state,
    se,
    tools,
    team,
    roll: (...keys) => rollFor(se.seed, state.season, keys),
    isAi: (tid) => tid !== state.userTid || state.settings.spectatorMode,
    hype: (tid, change) => {
      const club = team(tid);
      if (club) club.hype = Math.round(Math.max(0.05, Math.min(1, club.hype + change)) * 100) / 100;
    },
    canPay: (tid, cost) => (hasBudget(state) ? spendable(state, tid) : team(tid).cash) >= cost,
    story: (event, text, ...tids) => {
      se.stories = [...se.stories, { season: state.season, day: state.day, event, text, tids }].slice(-STORIES_KEPT);
    },
    mayAsk: (event) => {
      const rank = se.plan.indexOf(event);
      if (rank < 0) return false;
      // Hold room for better ranked questions whose time is still to come
      const waiting = se.plan.slice(0, rank).filter((e) => (WINDOW[e] ?? 0) > (WINDOW[event] ?? 0) && !se.done.includes(`asked:${e}`));
      return se.asked + waiting.length < OPTIONAL_QUESTIONS;
    },
    // One question at a time, counting other people's
    openDay: (day) =>
      !state.buyoutBid && !state.tradeOffers?.length &&
      QUESTION_DAYS.includes(day) && !EVENING_DAYS.includes(day) && !TRADE_DAY_LIST.includes(day) && day !== se.mysteryDay,
    ask: (question) => {
      se.queue.push({ n: {}, ...question, tid: state.userTid, season: state.season });
      if (question.event in WINDOW) {
        se.asked += 1;
        se.done.push(`asked:${question.event}`);
        se.fired[question.event] = state.season;
      }
    },
  };
}

function resolve(ctx: Ctx, q: Question, choice: string): void {
  // The user may have changed clubs since it was asked
  if (q.tid !== ctx.state.userTid || q.season !== ctx.state.season) return;
  EVENTS.find((e) => e.id === q.event)?.resolve?.(ctx, q, choice);
}

/** Take the default for every question still open. */
function lapse(ctx: Ctx, only?: (q: Question) => boolean): void {
  const due = ctx.se.queue.filter((q) => !only || only(q));
  ctx.se.queue = ctx.se.queue.filter((q) => !due.includes(q));
  for (const q of due) resolve(ctx, q, q.fallback);
}

/** The one question waiting on the user. */
export function openQuestion(state: LeagueState): Question | undefined {
  const q = state.seasonEvents?.queue[0];
  return q && q.tid === state.userTid && q.season === state.season && !state.settings.spectatorMode ? q : undefined;
}

export function answerQuestion(state: LeagueState, choice: string, tools: LeagueTools): LeagueState {
  const q = openQuestion(state);
  if (!q?.choices.some((c) => c.id === choice && !c.disabled)) return state;
  const next = cloneState(state);
  const ctx = context(next, tools);
  ctx.se.queue.shift();
  resolve(ctx, q, choice);
  return next;
}

/** Rosters are set and the season is about to start. */
export function eventsSeasonStart(state: LeagueState, tools: LeagueTools): void {
  const ctx = context(state, tools);
  for (const event of EVENTS) event.start?.(ctx);
}

export function beforeMatchDay(state: LeagueState, day: number, tools: LeagueTools): void {
  const ctx = context(state, tools);
  lapse(ctx);
  ctx.se.out = ctx.se.out.filter((a) => a.day >= day);
}

/** The starting five after illness or late paperwork. The absent player isn't in the match at all. */
export function eventLineup(state: LeagueState, tid: number, lineup: Player[]): Player[] {
  const out = state.seasonEvents?.season === state.season ? state.seasonEvents.out : [];
  return lineup.map((p) => {
    const away = out.some((a) => a.tid === tid && a.pid === p.pid && a.day === state.day);
    if (!away || atRisk(state, p)) return p;
    const sub = subFor(state, p);
    return sub && !lineup.includes(sub) ? sub : p;
  });
}

export function afterMatchDay(state: LeagueState, day: number, tools: LeagueTools): void {
  const ctx = context(state, tools);
  const today = state.schedule.filter((g) => g.day === day && g.played);
  // Spent edges go before new ones are made
  ctx.se.edges = ctx.se.edges.filter((e) => {
    if (e.series || e.worlds) return true;
    return !today.some((g) => {
      const other = g.blueTid === e.tid ? g.redTid : g.redTid === e.tid ? g.blueTid : undefined;
      return other !== undefined && (e.vs === undefined || e.vs === other);
    });
  });
  ctx.se.out = ctx.se.out.filter((a) => a.day > day);
  // The mystery keeps its day to itself
  if (state.mystery?.season === state.season && ctx.se.mysteryDay === undefined) ctx.se.mysteryDay = day;
  keepWinNow(state);
  if (day >= state.schedule[state.schedule.length - 1].day) lapse(ctx);
  for (const event of EVENTS) event.afterDay?.(ctx, day);
}

/** Win chance points events give a team in one match, within the cap. */
export function eventEdge(state: LeagueState, tid: number, opponent: number, seriesId?: string): number {
  const se = state.seasonEvents;
  if (se?.season !== state.season) return 0;
  const total = se.edges
    .filter((e) => e.tid === tid && !e.worlds)
    .filter((e) => (e.series ? e.series === seriesId : e.vs === undefined || e.vs === opponent))
    .filter((e) => e.pid === undefined || state.players.some((p) => p.pid === e.pid && p.tid === tid && p.rosterSlot < 5))
    .reduce((sum, e) => sum + e.value, 0);
  return Math.max(-EDGE_CAP, Math.min(EDGE_CAP, total));
}

/** Before the table is turned into a bracket. */
export function eventsRegularEnd(state: LeagueState, tools: LeagueTools): void {
  const ctx = context(state, tools);
  lapse(ctx);
  tiebreaker(ctx, (tid, other) => eventEdge(state, tid, other));
}

/** A new bracket: the #1 seed will pick its semifinal in this one. */
export function markBracket(state: LeagueState): void {
  const se = ensureEvents(state);
  se.pickSeason = state.season;
  // Regular season edges don't carry into the playoffs
  se.edges = [];
  se.out = [];
}

/** True when the events have placed this series' winner themselves. */
export function holdSemifinals(state: LeagueState, series: PlayoffSeries, tools: LeagueTools): boolean {
  return placeSemifinalists(context(state, tools), series);
}

export function afterSeries(state: LeagueState, tools: LeagueTools): void {
  announceFinal(context(state, tools));
}

export function beforePlayoffGame(state: LeagueState, series: PlayoffSeries, tools: LeagueTools): void {
  // The semifinal pick stands until a semifinal is played
  if (series.round > 0) lapse(context(state, tools), (q) => q.event === 'pickOpponent');
}

export function eventsWorldsStart(state: LeagueState, tools: LeagueTools): void {
  const ctx = context(state, tools);
  lapse(ctx);
}

/** Lapse the travel question and give early arrivals their edge in their first series. */
export function worldsEdge(
  state: LeagueState,
  seriesId: string,
  tids: [number | undefined, number | undefined],
  tools: LeagueTools
): [number, number] {
  const ctx = context(state, tools);
  lapse(ctx, (q) => q.event === 'travelPlan');
  return tids.map((tid) => {
    if (tid === undefined) return 0;
    for (const e of ctx.se.edges) {
      if (e.worlds && e.tid === tid) {
        e.worlds = false;
        e.series = seriesId;
      }
    }
    return eventEdge(state, tid, -1, seriesId);
  }) as [number, number];
}

/** Before expiring contracts are settled. */
export function eventsResigning(state: LeagueState, tools: LeagueTools): void {
  const ctx = context(state, tools);
  lapse(ctx);
  newOwner(ctx);
}

export function eventsFreeAgencyOpen(state: LeagueState, tools: LeagueTools): void {
  const ctx = context(state, tools);
  offerStar(ctx);
  holdCharity(ctx);
}

/** Before the draft and the AI's signings. */
export function eventsFreeAgencyClose(state: LeagueState, tools: LeagueTools): void {
  const ctx = context(state, tools);
  lapse(ctx);
  settleStar(ctx);
}

export function eventsNewSeason(state: LeagueState): void {
  ensureEvents(state);
  keepWinNow(state);
}
