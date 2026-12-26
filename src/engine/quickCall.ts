import { LeagueState } from '../types';
import { aggregateSeasonStats, computeLiveAwardRaces } from './awards';
import { cloneState } from './cloneState';
import { userActive } from './memories';
import { calcTeamOvr } from './ratings';
import { getTeamPayroll } from './league';
import { hashText, r2 } from './round2/state';
import { CallPick, QuickCallState } from './round2/types';

/**
 * One small guess at a time on Home: who wins a match elsewhere, how long your series goes, or
 * something about the league whose answer has a page of its own. It pays nothing and is only for fun.
 */

export interface CallOption {
  id: string;
  label: string;
  /** A club's logo to show. */
  tid?: number;
}

export interface QuickCall {
  /** New for every guess, so an answer belongs to one question. */
  key: string;
  ask: string;
  options: CallOption[];
  /** For questions whose answer is known now. */
  answer?: { id: string; text: string };
  /** For matches still to be played. */
  pick?: CallPick;
  /** The page with the rest of the answer. */
  view: string;
  viewLabel: string;
}

/** A know-it question comes round every this many match days. The rest are match picks. */
const KNOW_EVERY = 3;
const SHOWN = 3;

const abbrev = (state: LeagueState, tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? '?';
const clubName = (state: LeagueState, tid: number) => state.teams.find((t) => t.tid === tid)?.name ?? 'Nobody';

/** Three options in an order that gives nothing away. Undefined if there is no clear leader. */
function leaders<T>(items: T[], value: (x: T) => number, option: (x: T) => CallOption, key: string) {
  const top = [...items].sort((a, b) => value(b) - value(a)).slice(0, SHOWN);
  if (top.length < SHOWN || value(top[0]) <= value(top[1])) return undefined;
  const best = option(top[0]);
  const options = top.map(option).sort((a, b) => hashText(key + a.id) - hashText(key + b.id));
  return { best, options, value: value(top[0]) };
}

type Maker = (state: LeagueState, key: string) => QuickCall | undefined;

const KNOW: Maker[] = [
  (state, key) => {
    const line = new Map(state.players.map((p) => [p.pid, p.tid >= 0 ? aggregateSeasonStats(p.stats, state.season, false, p.tid) : null]));
    const kills = (pid: number) => line.get(pid)?.kills ?? 0;
    const q = leaders(state.players.filter((p) => kills(p.pid) > 0), (p) => kills(p.pid), (p) => ({ id: String(p.pid), label: p.ign, tid: p.tid }), key);
    return q && { key, ask: 'Who has the most kills in the league?', options: q.options, answer: { id: q.best.id, text: `${q.best.label}, with ${q.value}.` }, view: 'season_stats', viewLabel: 'Season stats' };
  },
  (state, key) => {
    const q = leaders(state.teams, (t) => calcTeamOvr(state.players, t.tid), (t) => ({ id: String(t.tid), label: t.abbrev, tid: t.tid }), key);
    return q && { key, ask: 'Which club has the strongest five?', options: q.options, answer: { id: q.best.id, text: `${clubName(state, Number(q.best.id))}, at ${q.value} OVR.` }, view: 'power_rankings', viewLabel: 'Power rankings' };
  },
  (state, key) => {
    if (state.phase !== 'REGULAR_SEASON') return undefined;
    const race = computeLiveAwardRaces(state).mvpRace.slice(0, SHOWN);
    if (race.length < SHOWN) return undefined;
    const options = race.map((r) => ({ id: String(r.pid), label: r.ign, tid: r.tid })).sort((a, b) => hashText(key + a.id) - hashText(key + b.id));
    return { key, ask: 'Who leads the MVP race?', options, answer: { id: String(race[0].pid), text: `${race[0].ign} of ${clubName(state, race[0].tid)}.` }, view: 'awards', viewLabel: 'Award races' };
  },
  (state, key) => {
    const mine = state.players.filter((p) => p.tid === state.userTid);
    const q = leaders(mine, (p) => p.ratings.pot - p.ratings.ovr, (p) => ({ id: String(p.pid), label: p.ign }), key);
    return q && { key, ask: 'Which of your players has the most room to grow?', options: q.options, answer: { id: q.best.id, text: `${q.best.label}, by ${q.value} points.` }, view: 'development', viewLabel: 'Development' };
  },
  (state, key) => {
    const q = leaders(state.players.filter((p) => p.tid === -1), (p) => p.ratings.ovr, (p) => ({ id: String(p.pid), label: `${p.ign} (${p.role})` }), key);
    return q && { key, ask: 'Who is the best player without a club?', options: q.options, answer: { id: q.best.id, text: `${q.best.label}, at ${q.value} OVR.` }, view: 'free_agents', viewLabel: 'Free agents' };
  },
  (state, key) => {
    const q = leaders(state.teams, (t) => getTeamPayroll(state, t.tid), (t) => ({ id: String(t.tid), label: t.abbrev, tid: t.tid }), key);
    return q && { key, ask: 'Which club pays the most in salaries?', options: q.options, answer: { id: q.best.id, text: `${clubName(state, Number(q.best.id))}. See who they could spare.` }, view: 'trade', viewLabel: 'Trade Machine' };
  },
];

/** A question with a page behind it. Moves on to the next kind each time. */
function knowCall(state: LeagueState, key: string): QuickCall | undefined {
  const from = hashText(key) % KNOW.length;
  for (let i = 0; i < KNOW.length; i++) {
    const call = KNOW[(from + i) % KNOW.length](state, key);
    if (call) return call;
  }
  return undefined;
}

/** How many games your own series will take. */
function lengthCall(key: string, id: string, bestOf: number): QuickCall | undefined {
  const need = Math.ceil(bestOf / 2);
  if (need < 2) return undefined;
  const options = Array.from({ length: bestOf - need + 1 }, (_, i) => ({ id: String(need + i), label: `${need + i} games` }));
  return { key, ask: 'How many games will your series go?', options, pick: { series: id }, view: 'playoffs', viewLabel: 'Bracket' };
}

/** The best match elsewhere that hasn't begun, or the length of your own series. */
function matchCall(state: LeagueState, key: string): QuickCall | undefined {
  const mine = state.userTid;
  if (state.phase === 'REGULAR_SEASON') {
    const next = state.schedule.find((g) => !g.played && !g.playoffs);
    const ovr = (tid: number) => calcTeamOvr(state.players, tid);
    const game = state.schedule
      .filter((g) => !g.played && g.day === next?.day && ![g.blueTid, g.redTid].includes(mine))
      .sort((a, b) => Math.min(ovr(b.blueTid), ovr(b.redTid)) - Math.min(ovr(a.blueTid), ovr(a.redTid)))[0];
    if (!game) return undefined;
    const option = (tid: number) => ({ id: String(tid), label: abbrev(state, tid), tid });
    return {
      key,
      ask: 'Match of the day: who wins?',
      options: [option(game.blueTid), option(game.redTid)],
      pick: { match: game.id },
      view: 'schedule',
      viewLabel: 'Schedule',
    };
  }
  if (state.phase === 'WORLDS' && state.worlds) {
    const club = (id: string) => state.worlds!.participants.find((p) => p.id === id);
    const open = state.worlds.series.filter((s) => !s.winnerId && s.blueId && s.redId && s.gids.length === 0);
    const isMine = (s: (typeof open)[number]) => [s.blueId, s.redId].some((id) => club(id)?.tid === mine);
    const other = open.find((s) => !isMine(s));
    if (other) {
      return {
        key,
        ask: `Worlds, ${other.roundName}: who wins?`,
        options: [other.blueId, other.redId].map((id) => ({ id, label: club(id)?.abbrev ?? id })),
        pick: { series: other.id },
        view: 'playoffs',
        viewLabel: 'Meet the clubs',
      };
    }
    const own = open.find(isMine);
    return own && lengthCall(key, own.id, own.bestOf);
  }
  const list = state.phase === 'PLAYOFFS' ? state.playoffs : state.phase === 'WORLDS_QUALIFIER' ? state.qualifier?.series ?? [] : [];
  const open = list.filter((s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0 && s.gids.length === 0);
  const other = open.find((s) => ![s.highSeedTid, s.lowSeedTid].includes(mine));
  if (other) {
    return {
      key,
      ask: `${other.roundName}: who wins?`,
      options: [other.highSeedTid, other.lowSeedTid].map((tid) => ({ id: String(tid), label: abbrev(state, tid), tid })),
      pick: { series: other.id },
      view: 'playoffs',
      viewLabel: 'Bracket',
    };
  }
  const own = open.find((s) => [s.highSeedTid, s.lowSeedTid].includes(mine));
  return own && lengthCall(key, own.id, own.bestOf);
}

export interface CallResult {
  right: boolean;
  text: string;
  gid?: number;
}

/** How a match pick turned out, or undefined while it is still being played. */
export function callResult(state: LeagueState, call: QuickCallState): CallResult | undefined {
  const { pick, choice, season } = call;
  if (!pick || season !== state.season) return undefined;
  if (pick.match) {
    const game = state.games.find((g) => g.gid === state.schedule.find((x) => x.id === pick.match)?.gid && g.season === season);
    if (!game) return undefined;
    const [w, l] = game.blue.won ? [game.blue, game.red] : [game.red, game.blue];
    return { right: String(game.winnerTid) === choice, text: `${abbrev(state, w.tid)} beat ${abbrev(state, l.tid)} ${w.kills}–${l.kills}`, gid: game.gid };
  }
  const inWorlds = state.worlds?.series.find((s) => s.id === pick.series);
  if (inWorlds) {
    if (!inWorlds.winnerId) return undefined;
    const club = (id: string) => state.worlds!.participants.find((p) => p.id === id)?.abbrev ?? '?';
    const loser = inWorlds.blueId === inWorlds.winnerId ? inWorlds.redId : inWorlds.blueId;
    const score = [inWorlds.blueWins, inWorlds.redWins].sort((a, b) => b - a).join('–');
    return {
      right: call.length ? String(inWorlds.gids.length) === choice : inWorlds.winnerId === choice,
      text: `${club(inWorlds.winnerId)} beat ${club(loser)} ${score}`,
      gid: inWorlds.gids.at(-1),
    };
  }
  const s = [...state.playoffs, ...(state.qualifier?.series ?? [])].find((x) => x.id === pick.series);
  if (!s || s.winnerTid === undefined) return undefined;
  const loser = s.highSeedTid === s.winnerTid ? s.lowSeedTid : s.highSeedTid;
  return {
    right: call.length ? String(s.gids.length) === choice : String(s.winnerTid) === choice,
    text: `${abbrev(state, s.winnerTid)} beat ${abbrev(state, loser)} ${[s.highWins, s.lowWins].sort((a, b) => b - a).join('–')}`,
    gid: s.gids.at(-1),
  };
}

const keyOf = (state: LeagueState) => `${state.season}-${state.phase}-${state.day}`;

/** Whether the last answer was a pick whose match isn't over yet, so nothing new is asked. */
export function callWaiting(state: LeagueState): boolean {
  const last = state.r2?.call;
  return Boolean(last?.pick && last.season === state.season && stillPlayed(state, last.pick) && !callResult(state, last));
}

/** A pick can lose its match, such as when Worlds is skipped past. Then it is dropped. */
const stillPlayed = (state: LeagueState, pick: CallPick) =>
  pick.match
    ? state.phase === 'REGULAR_SEASON' && state.schedule.some((g) => g.id === pick.match && !g.played)
    : [...state.playoffs, ...(state.qualifier?.series ?? []), ...(state.worlds?.series ?? [])].some((s) => s.id === pick.series);

/** Today's guess. Undefined once it is answered, while a pick is being played, or with nothing to ask. */
export function openCall(state: LeagueState): QuickCall | undefined {
  if (!userActive(state) || state.owner?.jobOffers || callWaiting(state)) return undefined;
  const key = keyOf(state);
  if (state.r2?.call?.key === key) return undefined;
  const know = state.phase === 'REGULAR_SEASON' && state.day % KNOW_EVERY === KNOW_EVERY - 1;
  return know ? knowCall(state, key) ?? matchCall(state, key) : matchCall(state, key) ?? knowCall(state, key);
}

/** Guesses made and how many were right, counting a pick that has just been decided. */
export function callScore(state: LeagueState): { right: number; total: number } {
  const [right, total] = state.r2?.callScore ?? [0, 0];
  const result = state.r2?.call && callResult(state, state.r2.call);
  return { right: right + (result?.right ? 1 : 0), total: total + (result ? 1 : 0) };
}

export function answerCall(state: LeagueState, choice: string): LeagueState {
  const call = openCall(state);
  if (!call?.options.some((o) => o.id === choice)) return state;
  const next = cloneState(state);
  const mine = r2(next);
  let { right, total } = callScore(state);
  if (call.answer) {
    total += 1;
    if (call.answer.id === choice) right += 1;
  }
  mine.callScore = [right, total];
  const label = call.options.find((o) => o.id === choice)!.label;
  mine.call = {
    key: call.key,
    season: next.season,
    choice,
    label,
    pick: call.pick,
    length: call.ask.startsWith('How many') || undefined,
    known: call.answer && { right: call.answer.id === choice, text: call.answer.text },
    view: call.view,
    viewLabel: call.viewLabel,
  };
  return next;
}
