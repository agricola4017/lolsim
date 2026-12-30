import { titleRaise } from './cycles';
import { worldsPremium } from './worldsAwards';
import { LeagueState, Player, PlayerRatings, ROLES, TimelineEvent } from '../types';
import { committedSalaries, hasBudget } from './budget';
import { cloneState } from './cloneState';
import { ERAS, Legend, LEGENDS, legendAge, legendClub, legendOvr, STORY_END } from './legends';
import { homegrownPrice } from './academy';
import { calcContractDemand, calcOvr, limitRating, RATING_KEYS } from './ratings';
import { memoryPrice } from './memories';

/**
 * Storyline mode. Legends follow written careers and lean toward written clubs; nothing about match
 * results is rigged, and the user can break the story by taking a legend for a premium.
 */

/** Stand-in clubs for when the user runs one the story needs. */
const BACKUPS: Record<string, string> = {
  SEL: 'INC', PAR: 'LDN', BEI: 'TYO', SHZ: 'MEX', SYD: 'MEX', SAO: 'TYO', LAX: 'SEA', MEX: 'SEA',
  TYO: 'SEA', LDN: 'SEA', INC: 'SEA',
};

export const isStory = (state: LeagueState) => state.world === 'storyline' || state.world === 'fixed';

const definition = (p: Player) => LEGENDS.find((l) => l.id === p.legend);

/** Move every rating together until the overall lands on the target. Mutates the ratings. */
export function setOvr(ratings: PlayerRatings, role: Player['role'], target: number): void {
  for (let i = 0; i < 60; i++) {
    const diff = target - calcOvr(ratings, role);
    if (diff === 0) break;
    for (const key of RATING_KEYS) ratings[key] = limitRating(ratings[key] + diff, false);
  }
  ratings.ovr = calcOvr(ratings, role);
}

/** Write a legend's rating, ceiling and trait for a season. Mutates the player. */
export function writeLegend(p: Player, season: number): void {
  const legend = definition(p);
  if (!legend) return;
  const ratings = { ...p.ratings, season };
  setOvr(ratings, p.role, legendOvr(legend, season));
  ratings.pot = Math.max(ratings.ovr, season - legend.from < 4 ? legend.peak : ratings.ovr);
  p.ratings = ratings;
  p.peakOvr = Math.max(p.peakOvr, ratings.ovr);
  const cured = legend.cured !== undefined && season >= legend.cured;
  p.traits = cured ? [] : [{ id: legend.trait, seen: p.traits?.[0]?.seen ?? 0, revealed: p.traits?.[0]?.revealed }];
}

/** The season's progression for a legend: the written rating and nothing else. Mutates the player. */
export function progressLegend(p: Player, season: number): void {
  writeLegend(p, season);
  p.ratingsHistory.push(p.ratings);
}

export const legendDone = (p: Player, season: number) => season >= (definition(p)?.to ?? Infinity);

function announce(state: LeagueState, key: string, text: string, pids?: number[]): void {
  state.storySeen ??= [];
  if (state.storySeen.includes(key)) return;
  state.storySeen.push(key);
  const ev: TimelineEvent = {
    id: `story-${key}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text,
    pids,
  };
  state.events.push(ev);
}

/** The club a legend leans to this season, or a backup when the user runs it. */
export function storyClub(state: LeagueState, legend: Legend): number | undefined {
  const tidOf = (abbrev: string) => state.teams.find((t) => t.abbrev === abbrev)?.tid;
  const wanted = legendClub(legend, state.season);
  const tid = tidOf(wanted);
  const userRuns = tid === state.userTid && !state.settings.spectatorMode && !state.playAsPowerhouse;
  return userRuns ? tidOf(BACKUPS[wanted]) : tid;
}

/** Turn a generated player into a legend. */
function dress(state: LeagueState, p: Player, legend: Legend, season: number): void {
  p.legend = legend.id;
  p.ign = legend.ign;
  p.role = legend.role;
  p.age = legendAge(legend, season);
  delete p.rumor;
  delete p.secondaryRole;
  writeLegend(p, season);
  p.ratingsHistory = [{ ...p.ratings }];
}

export type MakePlayer = (state: LeagueState, legend: Legend, age: number, ovr: number) => Player;
type Tidy = (s: LeagueState, tid: number) => void;

/**
 * Each preseason: bring in legends due this season, let free ones drift to their written club, make
 * scripted moves, and tell the news. Mutates the state. `make` and `tidy` come from the league
 * engine, which this file does not import.
 */
export function storyTurn(state: LeagueState, make: MakePlayer, tidy: (s: LeagueState, tid: number) => void): void {
  if (!isStory(state) || state.season > STORY_END) return;
  const era = ERAS.find((e) => state.season >= e.from && state.season <= e.to);
  if (era) announce(state, `era-${era.from}`, `A new era: ${era.name}. ${era.story}`);

  for (const legend of LEGENDS) {
    if (state.season < legend.from || state.season > legend.to) continue;
    let player = state.players.find((p) => p.legend === legend.id);
    if (!player) {
      player = make(state, legend, legendAge(legend, state.season), legendOvr(legend, state.season));
      dress(state, player, legend, state.season);
      state.players.push(player);
      announce(state, `debut-${legend.id}`, `${legend.ign}, a ${legend.role} aged ${player.age}, has turned professional.`, [player.pid]);
    }
    const club = storyClub(state, legend);
    if (club === undefined || player.tid === club || player.tid === -2) continue;
    // The user keeps what they sign or draft. Clubs move for a legend only when free or scripted
    const scripted = legend.moves?.some((m) => m.season === state.season) || state.day === 0 && player.stats.length === 0;
    const users = player.tid === state.userTid && !state.settings.spectatorMode;
    if (users || (player.tid !== -1 && !scripted)) continue;
    const from = player.tid;
    const demand = calcContractDemand(player, state.settings.minContract, state.settings.maxContract);
    player.tid = club;
    player.rosterSlot = 99;
    player.yearsWithTeam = 0;
    player.yearsStarted = 0;
    player.contract = { amount: demand.amount, exp: state.season + 2 };
    if (from >= 0) tidy(state, from);
    tidy(state, club);
  }

  for (const abbrev of era?.clubs ?? []) {
    const legend = LEGENDS.find((l) => legendClub(l, state.season) === abbrev && state.season >= l.from && state.season <= l.to);
    const club = legend && storyClub(state, legend);
    if (club !== undefined) recruitCast(state, club, tidy);
  }
}

/** The best non-legend a powerhouse chases, and how many it can add a year. */
const CAST_OVR = 58;
const CAST_MOVES = 2;

/**
 * The era's powerhouse tries to keep a good cast around its legends: it replaces its weakest starting
 * roles with better players, free agents or bought from other clubs. Never from the user.
 */
function recruitCast(state: LeagueState, club: number, tidy: Tidy): void {
  const roster = () => state.players.filter((p) => p.tid === club);
  const starterAt = (role: Player['role']) =>
    roster()
      .filter((p) => p.role === role)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
  const weakest = ROLES.map((role) => ({ role, ovr: starterAt(role)?.ratings.ovr ?? 0 })).sort((a, b) => a.ovr - b.ovr);
  let moves = 0;
  for (const { role, ovr } of weakest) {
    if (moves >= CAST_MOVES) return;
    const target = state.players
      .filter((p) => !p.legend && p.role === role && p.tid >= -1 && p.tid !== club)
      .filter((p) => state.settings.spectatorMode || p.tid !== state.userTid)
      .filter((p) => p.ratings.ovr > ovr + 3 && p.ratings.ovr <= CAST_OVR)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    if (!target) continue;
    const from = target.tid;
    const demand = calcContractDemand(target, state.settings.minContract, state.settings.maxContract);
    const replaced = starterAt(role);
    if (replaced && !replaced.legend) {
      replaced.tid = -1;
      replaced.rosterSlot = 5;
    }
    target.tid = club;
    target.rosterSlot = 99;
    target.yearsWithTeam = 0;
    target.yearsStarted = 0;
    target.contract = { amount: demand.amount, exp: state.season + 1 };
    if (from >= 0) tidy(state, from);
    tidy(state, club);
    moves += 1;
  }
  // A powerhouse has backers: they cover whatever wages the club cannot
  const team = state.teams.find((t) => t.tid === club)!;
  if (hasBudget(state)) team.cash = Math.max(team.cash, committedSalaries(state, club));
}

/** A first final is news. Call once the playoffs are over. */
export function storyFinals(state: LeagueState, finalists: number[]): void {
  if (!isStory(state)) return;
  for (const p of state.players) {
    if (!p.legend || !finalists.includes(p.tid)) continue;
    announce(state, `final-${p.legend}`, `${p.ign} played in a first final.`, [p.pid]);
  }
}

export function storyFarewell(state: LeagueState, p: Player): void {
  const legend = definition(p);
  if (legend) announce(state, `farewell-${legend.id}`, `Farewell, ${p.ign}. ${legend.arc}.`, [p.pid]);
}

/** After the last written season, look back. */
export function storyRetrospective(state: LeagueState): void {
  if (!isStory(state) || state.season !== STORY_END) return;
  const titles = new Map<number, number>();
  for (const a of state.awards) titles.set(a.championTid, (titles.get(a.championTid) ?? 0) + 1);
  const best = [...titles]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([tid, n]) => `${state.teams.find((t) => t.tid === tid)?.name} ${n}`)
    .join(', ');
  announce(state, 'retrospective', `Fifty seasons of history end here. Most titles: ${best}. What happens next is unwritten.`);
}

/** What the user's club pays on top for a legend: 50% to age 26, nothing from 30. */
export function legendPremium(age: number): number {
  return age <= 26 ? 0.5 : age === 27 ? 0.35 : age === 28 ? 0.2 : age === 29 ? 0.1 : 0;
}

/** Today's asking price for the user's club, premium included. May pass the maximum contract. */
export function askingPrice(state: LeagueState, p: Player): { amount: number; years: number } {
  const demand = calcContractDemand(p, state.settings.minContract, state.settings.maxContract);
  const raise = 1 + titleRaise(state, p);
  // What they remember about the club, a great Worlds and being raised here move the user's price, on top of any legend premium
  const factor = state.settings.spectatorMode
    ? raise
    : raise * (p.legend ? 1 + legendPremium(p.age) : 1) * memoryPrice(p, state.userTid) * worldsPremium(state, p.pid) * homegrownPrice(p, state.userTid);
  return factor === 1 ? demand : { ...demand, amount: Math.round((demand.amount * factor) / 5) * 5 };
}

/** A legend the user trades or buys for gets a new deal with the premium. Mutates the player. */
export function chargePremium(state: LeagueState, p: Player): void {
  if (!p.legend || p.tid !== state.userTid || state.settings.spectatorMode) return;
  p.contract = { ...p.contract, amount: Math.max(p.contract.amount, askingPrice(state, p).amount) };
}

/** In a fixed history, everyone else's career is set too: the same player always turns out the same. */
export function fixedOvr(p: Player, age: number): number {
  const roll = ((p.pid * 7919) % 100) / 100;
  const { ovr, pot } = p.ratings;
  if (age <= 25) return Math.round(ovr + (pot - ovr) * (0.15 + roll * 0.4));
  if (age >= 28) return Math.round(ovr - 1 - roll * 4);
  return ovr;
}

/** God Mode: start the written history in a league already under way. */
export function startStory(state: LeagueState, make: MakePlayer, tidy: Tidy): LeagueState {
  const next = cloneState(state);
  next.world = 'storyline';
  storyTurn(next, make, tidy);
  return next;
}

/** God Mode: put any legend on any team, or in free agency (tid -1), at any age. Mutates the state. */
function placeLegend(state: LeagueState, id: string, age: number, tid: number, make: MakePlayer, tidy: Tidy): void {
  const legend = LEGENDS.find((l) => l.id === id);
  if (!legend) return;
  // The written season that goes with this age
  const season = legend.from + Math.max(0, Math.min(legend.to - legend.from, age - 17));
  let player = state.players.find((p) => p.legend === id);
  if (!player) {
    player = make(state, legend, age, legendOvr(legend, season));
    state.players.push(player);
  }
  const from = player.tid;
  dress(state, player, legend, season);
  player.age = age;
  player.ratings.season = state.season;
  player.ratingsHistory = [{ ...player.ratings }];
  player.tid = tid;
  player.rosterSlot = tid >= 0 ? 99 : 5;
  delete player.retiredYear;
  const demand = calcContractDemand(player, state.settings.minContract, state.settings.maxContract);
  player.contract = { amount: demand.amount, exp: state.season + 1 };
  if (from >= 0) tidy(state, from);
  if (tid >= 0) tidy(state, tid);
}

export function addLegend(state: LeagueState, id: string, age: number, tid: number, make: MakePlayer, tidy: Tidy): LeagueState {
  const next = cloneState(state);
  placeLegend(next, id, age, tid, make, tidy);
  return next;
}

/** God Mode: drop a whole written side onto a club, each in their prime. */
export function addPowerhouse(state: LeagueState, club: string, tid: number, make: MakePlayer, tidy: Tidy): LeagueState {
  const next = cloneState(state);
  for (const legend of LEGENDS.filter((l) => l.club === club)) placeLegend(next, legend.id, 22, tid, make, tidy);
  return next;
}
