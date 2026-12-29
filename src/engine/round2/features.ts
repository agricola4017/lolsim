import { LeagueState, Player, RetiredNumber, ROLE_LABELS, ROLES, StarPromise, Team, TraitId } from '../../types';
import { hasBudget, spendable } from '../budget';
import { cloneState } from '../cloneState';
import { bonusTerms, likesBonus } from '../contracts';
import { simulateGame } from '../gameSim';
import { giveHeirloom } from '../heirlooms';
import { getTeamPayroll, signFreeAgent } from '../league';
import { langGroup } from '../imports';
import { abroadBuyoutFee, abroadTransferProblem, buyOutAbroadPlayer } from '../transfers';
import { cheerUp, feeling, remember, userActive } from '../memories';
import { getFaTrust } from '../frontOffice';
import { isDraftOpen } from '../draft';
import { calcContractDemand } from '../ratings';
import { legendPremium, setOvr } from '../storyline';
import { TRAITS } from '../traits';
import { leagueOfClub } from '../worldLeagues';
import { hashText, r2 } from './state';
import { PlaceId } from './types';

/** The Midnight Scrim, the Kitchen Table and the Road Trip. */

const userTeam = (state: LeagueState) => state.teams.find((t) => t.tid === state.userTid)!;
const roster = (state: LeagueState) => state.players.filter((p) => p.tid === state.userTid);
const starters = (state: LeagueState) => roster(state).filter((p) => p.rosterSlot < 5).sort((a, b) => a.rosterSlot - b.rosterSlot);
const say = (state: LeagueState, id: string, text: string, pids?: number[]) =>
  state.events.push({ id, season: state.season, day: state.day, type: 'league', text, pids });

// The Midnight Scrim

interface Ghost {
  number: RetiredNumber;
  player: Player;
}

const GHOST_LEAD = 2;
const MAX_GHOST_WINS = 6;

/** The newest retired number in each role, for the roles that have one. */
export function ghosts(state: LeagueState): (Ghost | undefined)[] {
  const numbers = userTeam(state).retiredNumbers ?? [];
  return ROLES.map((role) => {
    for (const number of [...numbers].reverse()) {
      const player = state.players.find((p) => p.pid === number.pid && p.role === role);
      if (player) return { number, player };
    }
    return undefined;
  });
}

export const ghostCount = (state: LeagueState) => ghosts(state).filter(Boolean).length;

/** Once each offseason, when the retired numbers cover all five roles. */
export function scrimOpen(state: LeagueState): boolean {
  return (
    userActive(state) &&
    state.phase === 'PRESEASON' &&
    state.r2?.scrim?.season !== state.season &&
    starters(state).length === 5 &&
    ghostCount(state) === 5
  );
}

/**
 * The five as they were at their best, moved together so they average a little above today's
 * starters. Each keeps their own strengths.
 */
function ghostFive(state: LeagueState, five: Ghost[]): Player[] {
  const mean = (values: number[]) => values.reduce((n, v) => n + v, 0) / values.length;
  const peaks = five.map((g) => g.player.ratingsHistory.reduce((a, b) => (b.ovr > a.ovr ? b : a), g.player.ratings));
  const wins = Math.min(MAX_GHOST_WINS, state.r2?.ghostWins ?? 0);
  const shift = mean(starters(state).map((p) => p.ratings.ovr)) + GHOST_LEAD + wins - mean(peaks.map((r) => r.ovr));
  return five.map((g, i) => {
    const p: Player = { ...structuredClone(g.player), ratings: { ...peaks[i] }, tid: -99 };
    delete p.streak;
    delete p.duo;
    setOvr(p.ratings, p.role, Math.round(peaks[i].ovr + shift));
    return p;
  });
}

/** Best of three. Nothing that happens here reaches season stats, bonds or streaks. */
export function playScrim(state: LeagueState): LeagueState {
  if (!scrimOpen(state)) return state;
  const next = cloneState(state);
  const team = userTeam(next);
  const five = ghosts(next) as Ghost[];
  const theirs = ghostFive(next, five);
  const ghostClub: Team = {
    ...structuredClone(team),
    tid: -99,
    name: `${team.name}, all time`,
    abbrev: 'GHO',
    mentorPairs: [],
    history: [],
    gamePlan: undefined,
  };
  let won = 0;
  let lost = 0;
  const gap = ROLES.map(() => 0);
  while (won < 2 && lost < 2) {
    const game = simulateGame({
      gid: -1,
      season: next.season,
      day: next.day,
      blueTeam: team,
      redTeam: ghostClub,
      blueStarters: starters(next).map((p) => structuredClone(p)),
      redStarters: theirs,
      champions: next.champions,
      playoffs: true,
    });
    if (game.winnerTid === team.tid) won += 1;
    else lost += 1;
    ROLES.forEach((role, i) => {
      gap[i] += (game.blue.players.find((p) => p.role === role)?.mvpScore ?? 0) - (game.red.players.find((p) => p.role === role)?.mvpScore ?? 0);
    });
  }
  const scoreLine = `${won}–${lost}.`;
  if (won === 2) {
    r2(next).ghostWins = (next.r2?.ghostWins ?? 0) + 1;
    r2(next).scrim = { season: next.season, choose: true, result: `${scoreLine} You won. Choose one ghost to lay to rest.` };
    say(next, `scrim-${next.season}`, `The Midnight Scrim: your five beat the ghosts ${scoreLine}`);
    return next;
  }
  const lane = gap.indexOf(Math.min(...gap));
  const ghost = five[lane];
  const pupil = starters(next).find((p) => p.role === ROLES[lane]) ?? starters(next)[lane];
  const taught: string[] = [];
  for (const id of [ghost.number.gift, ghost.number.flaw] as TraitId[]) {
    if (pupil.traits?.some((x) => TRAITS[x.id].situation === TRAITS[id].situation)) continue;
    // Hidden until match play or a mentor shows it
    pupil.traits = [...(pupil.traits ?? []), { id, seen: 0 }];
    taught.push(id);
  }
  if (taught.length === 0) {
    remember(next, pupil, { id: `scrim-${next.season}-${pupil.pid}`, good: true, weight: 2, text: `${ghost.player.ign} came to talk to me at midnight (${next.season}).` });
  }
  const text = `${scoreLine} You lost. ${ghost.player.ign} took ${pupil.ign} aside${taught.length ? ', and taught them something. You will find out what' : ''}.`;
  r2(next).scrim = { season: next.season, result: text };
  say(next, `scrim-${next.season}`, `The Midnight Scrim: ${text}`);
  return next;
}

/** After a win, pick the ghost whose number loses its flaw for good. */
export function layToRest(state: LeagueState, number: number): LeagueState {
  const ghost = ghosts(state).find((g) => g?.number.number === number);
  if (!state.r2?.scrim?.choose || !ghost) return state;
  const next = cloneState(state);
  const peace = (r2(next).peaceNumbers ??= []);
  if (!peace.includes(number)) peace.push(number);
  for (const p of next.players) if (p.tid === next.userTid && p.ghost?.number === number) p.ghost.atPeace = true;
  r2(next).scrim = { season: next.season, result: `${ghost.player.ign} is at rest. Number ${number} keeps its gift and loses its flaw.` };
  return next;
}

export function skipScrim(state: LeagueState): LeagueState {
  const next = cloneState(state);
  r2(next).scrim = { season: next.season };
  return next;
}

// The Kitchen Table

/** Signings this good are talked through, at most twice an offseason. */
export const TABLE_OVR = 63;
export const TABLES_PER_SEASON = 2;

export type NegotiationPriorityKey = 'money' | 'winning' | 'role' | 'culture';
export type ConcessionId =
  | 'starter_guarantee'
  | 'playoff_pledge'
  | 'growth_pledge'
  | 'heirloom'
  | 'familiar_face'
  | 'track_record';

export interface NegotiationOffer {
  amount: number;
  years: number;
  withBonus: boolean;
  concessions: ConcessionId[];
}

export interface ConcessionOption {
  id: ConcessionId;
  label: string;
  detail: string;
  binding?: string;
  impact: number;
}

export interface NegotiationEvaluation {
  score: number;
  chance: number;
  verdict: 'lock' | 'likely' | 'coinflip' | 'longshot' | 'insult';
  summary: string;
  factors: { label: string; delta: number }[];
  capError?: string;
}

export interface CounterOffer {
  offer: NegotiationOffer;
  line: string;
}

export interface TableRival {
  tid: number;
  name: string;
  abbrev: string;
  amount: number;
  years: number;
  appeal: 'Contender' | 'Rising' | 'Rebuild';
}

export interface Table {
  player: Player;
  asking: { amount: number; years: number };
  minAmount: number;
  maxAmount: number;
  preferredYears: number;
  priorities: Record<NegotiationPriorityKey, number>;
  relationshipNote: string;
  concessions: ConcessionOption[];
  canUseBonus: boolean;
  likesBonusDeal: boolean;
  rival?: TableRival;
  abroad?: { clubId: string; clubName: string; league: string; fee: number };
}

export interface TableOutcome {
  status: 'accepted' | 'counter' | 'walked' | 'error';
  message: string;
  state: LeagueState;
  counter?: CounterOffer;
  pid?: number;
}

const round5 = (value: number, floor = 50) => Math.max(floor, Math.round(value / 5) * 5);
const clampNum = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const tablesUsed = (state: LeagueState) => (state.r2?.tables?.season === state.season ? state.r2.tables.used : 0);
export const tablesRemaining = (state: LeagueState) => Math.max(0, TABLES_PER_SEASON - tablesUsed(state));

/**
 * Players who already trust the coach skip the sit-down negotiation and sign directly.
 */
export function hasGoodCoachRelationship(state: LeagueState, player: Player): boolean {
  if (player.tradeRequested || feeling(player, state.userTid) < 0) return false;
  if (player.tid === state.userTid) {
    return (
      (player.happiness ?? 65) >= 72 ||
      feeling(player, state.userTid) >= 2 ||
      (player.yearsWithTeam >= 3 && (player.happiness ?? 65) >= 62)
    );
  }
  return feeling(player, state.userTid) >= 3;
}

export function tableNeeded(state: LeagueState, pid: number): boolean {
  const p = state.players.find((x) => x.pid === pid);
  if (!userActive(state) || !p || p.ratings.ovr < TABLE_OVR || tablesUsed(state) >= TABLES_PER_SEASON) return false;
  if (p.refusesTid === state.userTid) return false;
  if (isDraftOpen(state) && state.draft!.pool.includes(pid)) return false;
  if (hasGoodCoachRelationship(state, p)) return false;
  if (p.tid === state.userTid) return state.phase === 'RESIGNING';
  return p.tid === -1 && ['RESIGNING', 'FREE_AGENCY', 'PRESEASON'].includes(state.phase);
}

function normalizePriorities(raw: Record<NegotiationPriorityKey, number>): Record<NegotiationPriorityKey, number> {
  const keys: NegotiationPriorityKey[] = ['money', 'winning', 'role', 'culture'];
  const clamped = {
    money: Math.max(8, raw.money),
    winning: Math.max(8, raw.winning),
    role: Math.max(8, raw.role),
    culture: Math.max(8, raw.culture),
  };
  const total = clamped.money + clamped.winning + clamped.role + clamped.culture;
  const out: Record<NegotiationPriorityKey, number> = {
    money: Math.round((clamped.money / total) * 100),
    winning: Math.round((clamped.winning / total) * 100),
    role: Math.round((clamped.role / total) * 100),
    culture: Math.round((clamped.culture / total) * 100),
  };
  const diff = 100 - (out.money + out.winning + out.role + out.culture);
  if (diff !== 0) {
    const largest = [...keys].sort((a, b) => out[b] - out[a])[0];
    out[largest] += diff;
  }
  return out;
}

function computePriorities(
  state: LeagueState,
  player: Player,
  isAbroad: boolean
): Record<NegotiationPriorityKey, number> {
  const p = { money: 30, winning: 25, role: 25, culture: 20 };
  if (player.archetype === 'mercenary') p.money += 22;
  else if (player.archetype === 'shotcaller' || player.archetype === 'high_iq_vet') p.winning += 15;
  else if (
    player.archetype === 'exciting_newbie' ||
    player.archetype === 'late_bloomer' ||
    player.archetype === 'mechanical_prodigy'
  ) {
    p.role += 14;
  } else if (player.archetype === 'teamfight_carry' || player.archetype === 'lane_bully') {
    p.winning += 8;
    p.money += 6;
  }

  if (player.age >= 27) {
    p.money += 10;
    p.winning += 6;
    p.role -= 10;
  } else if (player.age <= 21) {
    p.role += 12;
    p.money -= 8;
  }

  const hope = player.letter?.hope;
  if (hope === 'title') p.winning += 10;
  else if (hope === 'title_friends') p.culture += 10;
  else if (hope === 'starter') p.role += 10;

  if (feeling(player, state.userTid) < 0 || player.tradeRequested) p.culture += 10;
  if (isAbroad) {
    p.culture += 12;
    p.money += 6;
  }
  return normalizePriorities(p);
}

function computePreferredYears(player: Player, team: Team): number {
  if (player.age >= 29) return 1;
  if (player.age >= 27) return 2;
  if (player.age <= 21) return 3;
  return clampNum(team.strategy === 'win_now' ? 3 : 2, 1, 4);
}

function buildRelationshipNote(state: LeagueState, player: Player, isAbroad: boolean): string {
  if (isAbroad) return 'First formal pitch — relocating abroad is a major leap.';
  if (player.tradeRequested) return 'Frustrated with the club and previously asked out.';
  const feel = feeling(player, state.userTid);
  if (feel < 0) return 'Carries bad memories with the club — expects concrete reassurance.';
  if (player.tid === state.userTid) {
    const hap = Math.round(player.happiness ?? 65);
    return hap < 55
      ? `Cool toward the current direction (${hap}% mood).`
      : `Undecided on re-signing (${hap}% mood) — wants clear terms.`;
  }
  if (feel > 0) return 'Remembers you fondly, though still weighing all offers.';
  return 'Neutral camp — open to the best mix of money, role, and ambition.';
}

function rivalFor(state: LeagueState, player: Player, asking: { amount: number; years: number }): TableRival | undefined {
  const at = (tid: number) =>
    Math.max(0, ...state.players.filter((p) => p.tid === tid && p.role === player.role).map((p) => p.ratings.ovr));
  const best = state.teams
    .filter((t) => t.tid !== state.userTid)
    .filter((t) => state.settings.capType !== 'hard' || getTeamPayroll(state, t.tid) + asking.amount <= state.settings.salaryCap)
    .sort((a, b) => at(a.tid) - at(b.tid))[0];
  if (!best) return undefined;

  const mult = best.strategy === 'win_now' ? 1.07 : best.strategy === 'rebuild_5y' ? 0.95 : 1.01;
  const last = best.history[best.history.length - 1];
  const appeal: TableRival['appeal'] =
    best.strategy === 'win_now' ||
    last?.playoffResult === 'Champion' ||
    last?.playoffResult === 'Finals' ||
    last?.playoffResult === 'Semifinals'
      ? 'Contender'
      : last && !last.playoffResult.startsWith('Missed')
        ? 'Rising'
        : 'Rebuild';

  return {
    tid: best.tid,
    name: best.name,
    abbrev: best.abbrev,
    amount: round5(asking.amount * mult, state.settings.minContract),
    years: computePreferredYears(player, best),
    appeal,
  };
}

function buildConcessions(
  state: LeagueState,
  player: Player,
  team: Team,
  priorities: Record<NegotiationPriorityKey, number>,
  isAbroad: boolean
): ConcessionOption[] {
  const options: ConcessionOption[] = [];
  const roleScale = priorities.role / 25;
  const winScale = priorities.winning / 25;
  const cultureScale = priorities.culture / 20;
  const feel = feeling(player, state.userTid);

  const curStarter = starters(state).find((p) => p.role === player.role && p.pid !== player.pid);
  if (!curStarter || curStarter.ratings.ovr <= player.ratings.ovr + 2) {
    const impact = clampNum(Math.round(10 * roleScale + (feel < 0 ? 3 : 0)), 8, 16);
    options.push({
      id: 'starter_guarantee',
      label: `Guarantee ${ROLE_LABELS[player.role]} start`,
      detail: 'Locks in a day-one starting spot for the upcoming season.',
      binding: 'Binding: must start',
      impact,
    });
  }

  options.push({
    id: 'playoff_pledge',
    label: 'Commit to a playoff run',
    detail: 'Pledge the front office will build to reach the postseason.',
    binding: 'Binding: make playoffs',
    impact: clampNum(Math.round(9 * winScale), 7, 15),
  });

  if (player.age <= 23 || player.ratings.pot - player.ratings.ovr >= 5) {
    options.push({
      id: 'growth_pledge',
      label: 'Invest in growth & development',
      detail: 'Promise a Build season or Staff Growth focus next year.',
      binding: 'Binding: Build or Staff Growth',
      impact: clampNum(Math.round(9 * roleScale), 7, 13),
    });
  }

  const heirloom = state.heirlooms?.find((h) => h.holder === undefined);
  if (heirloom) {
    options.push({
      id: 'heirloom',
      label: `Present ${heirloom.name}`,
      detail: 'Entrust a legacy club heirloom to anchor their stay.',
      binding: 'Awards club heirloom',
      impact: clampNum(Math.round(11 * cultureScale), 10, 15),
    });
  }

  const pLang = langGroup(player.region);
  const bonded = roster(state).find(
    (p) =>
      p.pid !== player.pid &&
      ((team.bonds?.[`${Math.min(p.pid, player.pid)}-${Math.max(p.pid, player.pid)}`] ?? 0) >= 15 ||
        (isAbroad && langGroup(p.region) === pLang))
  );
  const compatriot =
    bonded ??
    (isAbroad ? undefined : roster(state).find((p) => p.pid !== player.pid && langGroup(p.region) === pLang));
  if (compatriot) {
    const label = isAbroad
      ? `${compatriot.ign} speaks their language`
      : `Familiar face: ${compatriot.ign}`;
    options.push({
      id: 'familiar_face',
      label,
      detail: isAbroad
        ? 'Eases the overseas transition with a shared language in the house.'
        : 'Highlights an existing teammate link to help them settle in.',
      impact: clampNum(Math.round((isAbroad ? 13 : 9) * cultureScale), 8, 16),
    });
  }

  const recentFinals = team.history.slice(-2).some((h) => h.playoffResult === 'Champion' || h.playoffResult === 'Finals');
  const report = state.owner?.reports[state.owner.reports.length - 1];
  const highTrust = getFaTrust(team) >= 82;
  if (recentFinals || (report && report.promises > 0) || highTrust) {
    options.push({
      id: 'track_record',
      label: recentFinals ? 'Pitch recent Finals pedigree' : 'Point to kept promises',
      detail: recentFinals
        ? 'Backed by your club’s recent championship-stage runs.'
        : `Club FA trust sits at ${getFaTrust(team)}/100.`,
      impact: clampNum(Math.round(7 * (recentFinals ? winScale : cultureScale)), 6, 11),
    });
  }

  return options;
}

export function tableFor(state: LeagueState, pid: number): Table | undefined {
  const player = state.players.find((p) => p.pid === pid);
  if (!player || !tableNeeded(state, pid)) return undefined;
  const team = userTeam(state);
  const demand = calcContractDemand(player, state.settings.minContract, state.settings.maxContract);
  const premium = player.legend ? 1 + legendPremium(player.age) : 1;
  const asking = {
    years: demand.years,
    amount: round5(demand.amount * premium, state.settings.minContract),
  };
  const priorities = computePriorities(state, player, false);
  const preferredYears = computePreferredYears(player, team);
  const rival = rivalFor(state, player, asking);
  const concessions = buildConcessions(state, player, team, priorities, false);
  return {
    player,
    asking,
    minAmount: Math.max(state.settings.minContract, round5(asking.amount * 0.65, state.settings.minContract)),
    maxAmount: round5(asking.amount * 1.45, state.settings.minContract),
    preferredYears,
    priorities,
    relationshipNote: buildRelationshipNote(state, player, false),
    concessions,
    canUseBonus: true,
    likesBonusDeal: likesBonus(state, player),
    rival,
  };
}

export function abroadTableFor(state: LeagueState, clubId: string, rivalPid: number): Table | undefined {
  if (!userActive(state) || tablesRemaining(state) <= 0) return undefined;
  const club = state.internationalRivals?.find((r) => r.id === clubId);
  const player = club?.starters.find((s) => s.pid === rivalPid);
  if (!club || !player || player.ratings.ovr < TABLE_OVR) return undefined;
  if (hasGoodCoachRelationship(state, player)) return undefined;

  const team = userTeam(state);
  const demand = calcContractDemand(player, state.settings.minContract, state.settings.maxContract);
  const asking = {
    years: demand.years,
    amount: round5(demand.amount, state.settings.minContract),
  };
  const fee = abroadBuyoutFee(state, club, player);
  const priorities = computePriorities(state, player, true);
  const preferredYears = computePreferredYears(player, team);
  const concessions = buildConcessions(state, player, team, priorities, true);

  return {
    player,
    asking,
    minAmount: Math.max(state.settings.minContract, round5(asking.amount * 0.65, state.settings.minContract)),
    maxAmount: round5(asking.amount * 1.45, state.settings.minContract),
    preferredYears,
    priorities,
    relationshipNote: buildRelationshipNote(state, player, true),
    concessions,
    canUseBonus: false,
    likesBonusDeal: false,
    abroad: { clubId, clubName: club.name, league: leagueOfClub(club.id), fee },
  };
}

export function defaultTableOffer(table: Table, initial?: Partial<NegotiationOffer>): NegotiationOffer {
  const uniqueConcessions = [...new Set(initial?.concessions ?? [])]
    .filter((id) => table.concessions.some((c) => c.id === id))
    .slice(0, 2);
  return {
    amount: clampNum(
      round5(initial?.amount ?? table.asking.amount, table.minAmount),
      table.minAmount,
      table.maxAmount
    ),
    years: clampNum(Math.round(initial?.years ?? table.preferredYears), 1, 4),
    withBonus: table.canUseBonus ? Boolean(initial?.withBonus) : false,
    concessions: uniqueConcessions,
  };
}

export function evaluateTableOffer(
  state: LeagueState,
  table: Table,
  offer: NegotiationOffer
): NegotiationEvaluation {
  const team = userTeam(state);
  const factors: { label: string; delta: number }[] = [];
  let score = 50;

  const push = (label: string, raw: number) => {
    const delta = Math.round(raw);
    if (delta === 0) return;
    score += delta;
    factors.push({ label, delta });
  };

  // 1. Salary vs ask (weighted by money priority)
  const pctDiff = (offer.amount - table.asking.amount) / Math.max(1, table.asking.amount);
  const moneyWeight = 0.65 + (table.priorities.money / 100) * 1.4;
  const salaryDelta = pctDiff >= 0 ? Math.min(32, pctDiff * 115 * moneyWeight) : Math.max(-48, pctDiff * 155 * moneyWeight);
  if (Math.abs(salaryDelta) >= 1) {
    push(pctDiff >= 0 ? 'Salary above ask' : 'Salary below ask', salaryDelta);
  }

  // Competing rival benchmark
  if (table.rival) {
    const rDiff = (offer.amount - table.rival.amount) / Math.max(1, table.rival.amount);
    const rivalDelta = clampNum(rDiff * 40, -14, 10);
    if (Math.abs(rivalDelta) >= 1) {
      push(rDiff >= 0 ? `Beats ${table.rival.abbrev} bid` : `Trails ${table.rival.abbrev} bid`, rivalDelta);
    }
  }

  // 2. Contract term vs preferred years
  const yearGap = offer.years - table.preferredYears;
  const yearDelta = yearGap === 0 ? 8 : yearGap === 1 ? 2 : yearGap === -1 ? -3 : yearGap >= 2 ? -10 : -14;
  push(
    yearGap === 0
      ? `Ideal ${offer.years}-yr term`
      : yearGap > 0
        ? `Longer term (${offer.years} yr vs ${table.preferredYears})`
        : `Shorter term (${offer.years} yr vs ${table.preferredYears})`,
    yearDelta
  );

  // 3. Performance bonus deal (domestic only)
  if (table.canUseBonus && offer.withBonus) {
    push(table.likesBonusDeal ? 'Bonus upside appeals' : 'Prefers guaranteed pay', table.likesBonusDeal ? 6 : -12);
  }

  // 4. Club competitiveness, trust, coach relationship, relocation
  const last = team.history[team.history.length - 1];
  let clubRaw = 0;
  if (last?.playoffResult === 'Champion' || last?.playoffResult === 'Finals') clubRaw = 10;
  else if (last?.playoffResult === 'Semifinals' || team.strategy === 'win_now') clubRaw = 6;
  else if (!last || last.playoffResult.startsWith('Missed')) clubRaw = -6;
  if (clubRaw !== 0) {
    const scaled = clampNum(clubRaw * (table.priorities.winning / 25), -8, 10);
    push(scaled > 0 ? 'Contending club' : 'Rebuilding outlook', scaled);
  }

  const trustDelta = clampNum((getFaTrust(team) - 75) / 5, -8, 6);
  if (Math.abs(trustDelta) >= 1) {
    push(trustDelta > 0 ? 'Strong FA trust' : 'Shaky FA trust', trustDelta);
  }

  const feel = feeling(table.player, state.userTid);
  if (feel !== 0) {
    push(feel > 0 ? 'Good coach history' : 'Strained history', clampNum(feel * 3.5, -18, 10));
  }
  if (table.player.tradeRequested) push('Asked for a trade', -12);
  if (table.abroad) push('Relocation hurdle', -10);

  // 5. Up to 2 unique valid concessions
  const usedIds = [...new Set(offer.concessions)].slice(0, 2);
  for (const id of usedIds) {
    const opt = table.concessions.find((c) => c.id === id);
    if (opt) push(opt.label, opt.impact);
  }

  const chance = clampNum(Math.round(score), 5, 98);
  const verdict: NegotiationEvaluation['verdict'] =
    chance >= 82 ? 'lock' : chance >= 66 ? 'likely' : chance >= 45 ? 'coinflip' : chance >= 25 ? 'longshot' : 'insult';

  // Cap / cash validation
  let capError: string | undefined;
  if (table.abroad) {
    capError = abroadTransferProblem(state, state.userTid, table.abroad.clubId, table.player.pid, offer.amount);
  } else {
    const effective = offer.withBonus
      ? bonusTerms(offer.amount, state.settings.minContract).amount
      : offer.amount;
    const ownSalary = table.player.tid === state.userTid ? table.player.contract.amount : 0;
    const payrollAfter = getTeamPayroll(state, state.userTid) - ownSalary + effective;
    if (state.settings.capType === 'hard' && payrollAfter > state.settings.salaryCap) {
      capError = `Exceeds hard salary cap by $${payrollAfter - state.settings.salaryCap}K.`;
    } else if (hasBudget(state) && effective - ownSalary > spendable(state, state.userTid)) {
      capError = `Not enough budget (need $${effective - ownSalary}K, have $${spendable(state, state.userTid)}K).`;
    }
  }

  const weakest = [...factors].sort((a, b) => a.delta - b.delta)[0];
  let summary: string;
  if (verdict === 'lock') {
    summary = `${table.player.ign} is ready to sign this package right away.`;
  } else if (verdict === 'likely') {
    summary = weakest && weakest.delta < 0
      ? `Strong pitch — addressing "${weakest.label.toLowerCase()}" would seal it.`
      : `Close to closing. A small sweetening locks it in.`;
  } else if (verdict === 'coinflip') {
    summary = weakest && weakest.delta < 0
      ? `On the fence. Biggest snag: ${weakest.label.toLowerCase()}.`
      : `Borderline offer — expect a counter-offer if it falls short.`;
  } else if (verdict === 'longshot') {
    summary = weakest && weakest.delta < 0
      ? `Far apart — ${weakest.label.toLowerCase()} is dragging this down.`
      : `Unlikely to land without more money or a stronger commitment.`;
  } else {
    summary = `Too low — sending this risks ${table.player.ign} walking out immediately.`;
  }

  return {
    score: Math.round(score),
    chance,
    verdict,
    summary,
    factors: factors.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 4),
    capError,
  };
}

export function buildCounterOffer(
  state: LeagueState,
  table: Table,
  offer: NegotiationOffer
): CounterOffer | undefined {
  const counter: NegotiationOffer = {
    amount: offer.amount,
    years: offer.years,
    withBonus: offer.withBonus,
    concessions: [...new Set(offer.concessions)].slice(0, 2),
  };
  const changes: string[] = [];

  if (counter.withBonus && !table.likesBonusDeal) {
    counter.withBonus = false;
    changes.push('guaranteed salary (no bonus split)');
  }
  if (counter.years !== table.preferredYears) {
    counter.years = table.preferredYears;
    changes.push(`${counter.years}-yr term`);
  }

  const pickBestConcession = () => {
    if (counter.concessions.length >= 2) return undefined;
    const prefOrder: ConcessionId[] = [
      'starter_guarantee',
      'playoff_pledge',
      'familiar_face',
      'growth_pledge',
      'heirloom',
      'track_record',
    ];
    return table.concessions
      .filter((c) => !counter.concessions.includes(c.id))
      .sort((a, b) => b.impact - a.impact || prefOrder.indexOf(a.id) - prefOrder.indexOf(b.id))[0];
  };

  if (evaluateTableOffer(state, table, counter).chance < 82) {
    const added = pickBestConcession();
    if (added) {
      counter.concessions.push(added.id);
      changes.push(added.label.toLowerCase());
    }
  }

  let ev = evaluateTableOffer(state, table, counter);
  while (ev.chance < 82 && counter.amount < table.maxAmount) {
    const nextAmt = Math.min(table.maxAmount, counter.amount + 15);
    const probe = { ...counter, amount: nextAmt };
    if (evaluateTableOffer(state, table, probe).capError && counter.amount > offer.amount) break;
    counter.amount = nextAmt;
    ev = evaluateTableOffer(state, table, counter);
  }
  if (ev.chance < 82) {
    const added = pickBestConcession();
    if (added) {
      counter.concessions.push(added.id);
      changes.push(added.label.toLowerCase());
      ev = evaluateTableOffer(state, table, counter);
    }
  }
  if (counter.amount > offer.amount) {
    changes.unshift(`$${counter.amount}K/yr`);
  }

  const line =
    changes.length > 0
      ? `“Get me ${changes.join(', ')} and I’ll sign today.”`
      : `“We’re right there — make this final offer and I’ll put pen to paper.”`;

  return { offer: counter, line };
}

function applyConcessions(state: LeagueState, table: Table, pid: number, concessions: ConcessionId[]): LeagueState {
  let next = state;
  const unique = [...new Set(concessions)].slice(0, 2);
  const heirloom = unique.includes('heirloom') ? next.heirlooms?.find((h) => h.holder === undefined) : undefined;
  if (heirloom) next = giveHeirloom(next, heirloom.id, pid);

  const player = next.players.find((x) => x.pid === pid);
  if (!player) return next;

  const offseason =
    next.phase === 'WORLDS_PREP' || next.phase === 'RESIGNING' || next.phase === 'FREE_AGENCY';
  const targetSeason = next.season + (offseason ? 1 : 0);
  const promiseKinds: StarPromise['kind'][] = [];
  if (unique.includes('starter_guarantee')) promiseKinds.push('starter');
  if (unique.includes('playoff_pledge')) promiseKinds.push('playoffs');
  if (unique.includes('growth_pledge')) promiseKinds.push('growth_team');

  if (promiseKinds.length > 0) {
    const existing = (next.promises ?? []).filter((pr) => pr.pid !== pid);
    next.promises = [
      ...existing,
      ...promiseKinds.map((kind) => ({
        pid,
        tid: next.userTid,
        kind,
        season: targetSeason,
        salary: player.contract.amount,
      })),
    ];
  }
  return next;
}

export function submitTableOffer(
  state: LeagueState,
  table: Table,
  offer: NegotiationOffer,
  round: 1 | 2
): TableOutcome {
  const ev = evaluateTableOffer(state, table, offer);
  if (ev.capError) {
    return { status: 'error', message: ev.capError, state };
  }

  const count = (s: LeagueState) => {
    r2(s).tables = { season: s.season, used: tablesUsed(s) + 1 };
  };

  const accepted = ev.chance >= 82 || (ev.chance >= 25 && Math.random() * 100 < ev.chance);
  if (accepted) {
    let next: LeagueState;
    let signedPid: number;
    let message: string;
    if (table.abroad) {
      const bought = buyOutAbroadPlayer(state, state.userTid, table.abroad.clubId, table.player.pid, {
        customAmount: offer.amount,
        customYears: offer.years,
      });
      if (!bought.ok || !bought.pid) {
        return { status: 'error', message: bought.error ?? 'The buyout fell through.', state: bought.state };
      }
      next = bought.state;
      signedPid = bought.pid;
      message = `${table.player.ign} agreed to join from ${table.abroad.clubName} for $${offer.amount}K/yr (${offer.years} yr).`;
    } else {
      const signed = signFreeAgent(
        state,
        state.userTid,
        table.player.pid,
        offer.amount,
        offer.years,
        offer.withBonus
      );
      if (!signed.ok) {
        return { status: 'error', message: signed.error ?? 'The deal fell through.', state: signed.state };
      }
      next = signed.state;
      signedPid = table.player.pid;
      message = `${table.player.ign} signed for $${offer.amount}K/yr (${offer.years} yr).`;
    }
    count(next);
    next = applyConcessions(next, table, signedPid, offer.concessions);
    const p = next.players.find((x) => x.pid === signedPid);
    if (p) {
      p.tradeRequested = false;
      cheerUp(p, 8);
      remember(next, p, {
        id: table.abroad ? `table-abroad-${next.season}-${p.pid}` : `table-${next.season}-${p.pid}`,
        good: true,
        weight: 2,
        text: table.abroad
          ? `You flew out to talk with me before my move (${next.season}).`
          : `We worked out a fair deal face to face (${next.season}).`,
      });
    }
    return { status: 'accepted', message, state: next, pid: signedPid };
  }

  if (round === 1 && ev.chance >= 25) {
    const counter = buildCounterOffer(state, table, offer);
    if (counter) {
      return { status: 'counter', message: counter.line, counter, state };
    }
  }

  // Walk away: insult (< 25) or failed Round 2
  const next = cloneState(state);
  count(next);
  let message: string;
  if (table.abroad) {
    next.intlDeclined = [
      ...(next.intlDeclined ?? []),
      { season: next.season, clubId: table.abroad.clubId, pid: table.player.pid },
    ];
    message = `${table.player.ign} walked away from talks and chose to stay at ${table.abroad.clubName}.`;
    say(next, `table-abroad-${next.season}-${table.player.pid}`, message);
  } else if (table.player.tid === -1 && table.rival) {
    const p = next.players.find((x) => x.pid === table.player.pid)!;
    p.tid = table.rival.tid;
    p.rosterSlot = 99;
    p.yearsWithTeam = 0;
    p.contract = { amount: table.rival.amount, exp: next.season + table.rival.years };
    message = `${table.player.ign} walked out and signed with ${table.rival.name}.`;
    say(next, `table-${next.season}-${table.player.pid}`, message, [table.player.pid]);
  } else {
    const p = next.players.find((x) => x.pid === table.player.pid);
    if (p) {
      p.happiness = Math.max(0, (p.happiness ?? 65) - 5);
      remember(next, p, {
        id: `table-fail-${next.season}-${p.pid}`,
        good: false,
        weight: 1,
        text: `Contract talks broke down (${next.season}).`,
      });
    }
    message = `${table.player.ign} ended contract talks without a deal.`;
  }
  return { status: 'walked', message, state: next };
}

// The Road Trip

export const PLACES: Record<PlaceId, { name: string; detail: string }> = {
  seoul: { name: 'Seoul', detail: 'Hard scrims: the players your staff worked on are more likely to grow (+5 points), but one starter comes home cold.' },
  home: { name: 'A player’s home town', detail: 'You meet the family, and they never forget it.' },
  beach: { name: 'The beach', detail: 'No practice. The two who talk least get to know each other.' },
  mountain: { name: 'A cabin in the mountains', detail: 'Sleep and long walks. Everyone comes back happier.' },
  arena: { name: 'The old arena', detail: 'Stand where finals are played. One player finds a new champion.' },
  expo: { name: 'A fan expo', detail: 'Signatures all day. More fans and a little money.' },
};

const STOPS: [PlaceId, PlaceId][] = [
  ['seoul', 'home'],
  ['beach', 'mountain'],
  ['arena', 'expo'],
];

/** Staff who spent the year on growth take the players on a trip in free agency once the draft is over. */
export function tripOpen(state: LeagueState): boolean {
  const choices = userTeam(state).choices;
  return Boolean(
    userActive(state) &&
      state.phase === 'FREE_AGENCY' &&
      !isDraftOpen(state) &&
      choices?.season === state.season &&
      choices.staff === 'grow' &&
      state.r2?.trip?.season !== state.season
  );
}

export function planTrip(state: LeagueState): LeagueState {
  if (!tripOpen(state)) return state;
  const next = cloneState(state);
  r2(next).trip = { season: next.season, stops: STOPS, notes: [] };
  return next;
}

export const tripStop = (state: LeagueState) => {
  const trip = state.r2?.trip;
  return trip && trip.season === state.season && state.phase === 'FREE_AGENCY' ? trip.stops[trip.notes.length] : undefined;
};

export function visit(state: LeagueState, place: PlaceId): LeagueState {
  if (!tripStop(state)?.includes(place)) return state;
  const next = cloneState(state);
  const trip = r2(next).trip!;
  const five = starters(next);
  if (five.length < 2) return state;
  const pick = (salt: string, list = five) => list[hashText(`${next.season}-${salt}`) % list.length];
  const cheer = (p: Player, by: number) => (p.happiness = Math.max(0, Math.min(100, (p.happiness ?? 65) + by)));
  let note: string;
  if (place === 'seoul') {
    trip.seoul = true;
    const tired = pick('seoul');
    tired.streak = { hot: false, left: 4 };
    note = `Seoul: the scrims were brutal. ${tired.ign} comes home cold.`;
  } else if (place === 'home') {
    const raised = five.filter((x) => x.origin);
    const p = pick('home', raised.length ? raised : five);
    cheer(p, 10);
    remember(next, p, { id: `home-${next.season}-${p.pid}`, good: true, weight: 3, text: `You came to meet my family (${next.season}).` });
    note = `${p.country}: dinner with ${p.ign}’s family ran very late.`;
  } else if (place === 'beach') {
    const bonds = (userTeam(next).bonds ??= {});
    const key = (a: Player, b: Player) => `${Math.min(a.pid, b.pid)}-${Math.max(a.pid, b.pid)}`;
    const pairs = five.flatMap((a, i) => five.slice(i + 1).map((b) => [a, b] as [Player, Player]));
    const [a, b] = pairs.sort((x, y) => (bonds[key(...x)] ?? 0) - (bonds[key(...y)] ?? 0))[0];
    bonds[key(a, b)] = (bonds[key(a, b)] ?? 0) + 10;
    note = `The beach: ${a.ign} and ${b.ign} talked for about six hours.`;
  } else if (place === 'mountain') {
    for (const p of roster(next)) cheerUp(p, 6);
    note = 'The cabin: no signal, a lot of soup, and everyone slept.';
  } else if (place === 'arena') {
    const p = pick('arena');
    const pool = next.champions.filter((c) => c.primaryRole === p.role);
    const champ = pool[hashText(`${next.season}-${p.pid}`) % pool.length];
    if (champ) p.champMastery[champ.id] = Math.min(100, Math.max(p.champMastery[champ.id] ?? 50, p.ratings.ovr) + 10);
    note = `The old arena: ${p.ign} stood on the stage for a while, then asked to practise ${champ?.name ?? 'something new'}.`;
  } else {
    const team = userTeam(next);
    team.hype = Math.min(1, team.hype + 0.03);
    team.cash += 60;
    note = 'The fan expo: sore hands, and the club shop sold out.';
  }
  trip.notes.push(note);
  say(next, `trip-${next.season}-${trip.notes.length}`, note);
  return next;
}
