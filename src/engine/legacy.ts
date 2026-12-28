import { LeagueState, Player, ROLES, TimelineEvent } from '../types';
import { cloneState } from './cloneState';
import { remember, userActive } from './memories';
import { calcContractDemand } from './ratings';
import { setOvr } from './storyline';

/** Careers that don't quite end: a retired player's child turns pro, or the player comes back. */

/** Seasons between a parent's retirement and their child's debut. */
export const CHILD_GAP = 10;
const CHILD_CHANCE = 0.4;
/** Retirements this recent can still be undone. */
const COMEBACK_YEARS = 3;
const COMEBACK_CHANCE = 0.5;
/** A starter below this leaves a club needing help. */
const NEED_OVR = 50;

const notable = (p: Player) => p.hof || p.peakOvr >= 70;

const playedFor = (p: Player, tid: number) => new Set(p.stats.filter((s) => s.tid === tid).map((s) => s.season)).size;

/** Perhaps make one of the new rookies the child of a retired player. Mutates the state. */
export function addChild(state: LeagueState, rookiePids: number[]): void {
  const parents = state.players.filter(
    (p) =>
      p.tid === -2 &&
      !p.legend &&
      p.retiredYear !== undefined &&
      state.season + 1 - p.retiredYear >= CHILD_GAP &&
      (notable(p) || playedFor(p, state.userTid) >= 3) &&
      !state.players.some((c) => c.parentPid === p.pid)
  );
  if (parents.length === 0 || Math.random() >= CHILD_CHANCE) return;
  const parent = parents[Math.floor(Math.random() * parents.length)];
  const rookies = state.players.filter((p) => rookiePids.includes(p.pid) && !p.origin);
  const child = rookies.find((r) => r.role === parent.role) ?? rookies[0];
  const name = `${parent.ign}Jr`;
  if (!child || state.players.some((p) => p.ign.toLowerCase() === name.toLowerCase())) return;

  child.parentPid = parent.pid;
  child.ign = name;
  child.lastName = parent.lastName;
  child.region = parent.region;
  child.country = parent.country;
  const inherited = parent.traits?.[0];
  if (inherited) child.traits = [{ id: inherited.id, seen: 0 }];
  const text = `${child.ign}, the child of ${parent.ign}, is in this year’s draft.`;
  child.storyline = [{ id: `child-${child.pid}`, season: state.season + 1, day: 0, type: 'debut', text, pids: [child.pid, parent.pid] }];
  state.events.push({ id: `child-${child.pid}`, season: state.season, day: state.day, type: 'league', text, pids: [child.pid] });
  if (userActive(state) && playedFor(parent, state.userTid) > 0) inherit(state, child, parent);
}

/** A child knows how you treated their parent: they carry the strongest memory of you, a little lighter. */
function inherit(state: LeagueState, child: Player, parent: Player): void {
  const mine = (parent.memories ?? []).filter((m) => m.tid === state.userTid);
  const bad = mine.some((m) => !m.good);
  const strongest = [...mine].sort((a, b) => b.weight - a.weight || b.season - a.season)[0];
  remember(state, child, {
    id: `parent-${child.pid}`,
    good: bad ? strongest.good : true,
    weight: bad ? Math.max(1, strongest.weight - 1) : 1,
    text: bad ? `${parent.ign} told me: “${strongest.text}”` : `I grew up on ${parent.ign}’s stories about your club.`,
  });
}

/** The club a player is most remembered for. */
export function legacyClub(p: Player): number | undefined {
  const games = new Map<number, number>();
  for (const s of p.stats) if (s.tid >= 0) games.set(s.tid, (games.get(s.tid) ?? 0) + s.gp);
  return [...games].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Age now, counting the years away. */
const ageNow = (state: LeagueState, p: Player) => p.age + (state.season - (p.retiredYear ?? state.season));
const returnOvr = (state: LeagueState, p: Player) =>
  Math.max(40, p.ratings.ovr - (state.season - (p.retiredYear ?? state.season)));

/** Bring a player out of retirement to a club for one season. Mutates the player. */
function comeBack(state: LeagueState, p: Player, tid: number, season: number): void {
  const ovr = returnOvr(state, p);
  p.age = ageNow(state, p);
  const ratings = { ...p.ratings, season };
  setOvr(ratings, p.role, ovr);
  ratings.pot = ratings.ovr;
  p.ratings = ratings;
  p.ratingsHistory = [...p.ratingsHistory, ratings];
  p.tid = tid;
  p.rosterSlot = 99;
  p.yearsWithTeam = 0;
  p.yearsStarted = 0;
  delete p.retiredYear;
  p.comeback = state.season;
  const demand = calcContractDemand(p, state.settings.minContract, state.settings.maxContract);
  p.contract = { amount: demand.amount, exp: season };
  const team = state.teams.find((t) => t.tid === tid)!;
  const ev: TimelineEvent = {
    id: `comeback-${season}-${p.pid}`,
    season: state.season,
    day: state.day,
    type: 'signing',
    text: `${p.ign} is coming out of retirement for ${team.name}.`,
    pids: [p.pid],
    tids: [tid],
  };
  p.storyline.push(ev);
  state.events.push(ev);
}

/**
 * In the offseason, a club short at a position may tempt an old great back. At most one a year. The
 * user is asked; other clubs just sign. Mutates the state.
 */
export function offerComeback(state: LeagueState, tidy: (s: LeagueState, tid: number) => void): void {
  delete state.comebackOffer;
  const candidates = state.players.filter((p) => {
    if (p.tid !== -2 || p.legend || p.comeback !== undefined || p.retiredYear === undefined) return false;
    const away = state.season - p.retiredYear;
    return away >= 1 && away <= COMEBACK_YEARS && ageNow(state, p) <= 34 && p.peakOvr >= 65;
  });
  for (const p of candidates.sort((a, b) => b.peakOvr - a.peakOvr)) {
    const tid = legacyClub(p);
    if (tid === undefined) continue;
    const slot = ROLES.indexOf(p.role);
    const starter = state.players.find((x) => x.tid === tid && x.rosterSlot === slot);
    const ovr = starter?.ratings.ovr ?? 0;
    if (ovr >= NEED_OVR || returnOvr(state, p) < ovr + 4) continue;
    if (Math.random() >= COMEBACK_CHANCE) return;
    if (tid === state.userTid && userActive(state)) {
      state.comebackOffer = { pid: p.pid, season: state.season + 1 };
    } else {
      comeBack(state, p, tid, state.season + 1);
      tidy(state, tid);
    }
    return;
  }
}

export function comebackTerms(state: LeagueState): { player: Player; ovr: number; age: number; amount: number } | undefined {
  const offer = state.comebackOffer;
  const player = offer && state.players.find((p) => p.pid === offer.pid && p.tid === -2);
  if (!offer || !player || offer.season !== state.season) return undefined;
  // The offer was made last season, so count the years from then
  const then = { ...state, season: state.season - 1 };
  const ovr = returnOvr(then, player);
  const age = ageNow(then, player);
  const amount = calcContractDemand(
    { ...player, age, ratings: { ...player.ratings, ovr, pot: ovr } },
    state.settings.minContract,
    state.settings.maxContract
  ).amount;
  return { player, ovr, age, amount };
}

export function answerComeback(
  state: LeagueState,
  accept: boolean,
  fits: (s: LeagueState, tid: number, amount: number) => boolean,
  tidy: (s: LeagueState, tid: number) => void
): LeagueState {
  const terms = comebackTerms(state);
  if (!terms) return state;
  if (accept && !fits(state, state.userTid, terms.amount)) return state;
  const next = cloneState(state);
  delete next.comebackOffer;
  if (!accept) return next;
  const p = next.players.find((x) => x.pid === terms.player.pid)!;
  next.season -= 1;
  comeBack(next, p, next.userTid, next.season + 1);
  next.season += 1;
  remember(next, p, {
    id: `comeback-${next.season}-${p.pid}`,
    good: true,
    weight: 2,
    text: `You took me back when I came out of retirement (${next.season}).`,
  });
  tidy(next, next.userTid);
  return next;
}
