import { AcademyMold, LeagueState, Player, PlayerArchetype, RatingKey, Role, ROLES, Team, TimelineEvent } from '../types';
import { canAfford, chargeIfSeasonPaid, hasBudget } from './budget';
import { cloneState } from './cloneState';
import { concludeSeasonLoans } from './academyLoans';
import { generateIntlBids } from './transfers';
import { firstContractSeason, fitsCap, generatePlayer, NEW_ARRIVAL_SLOT, tidyRoster } from './league';
import { getTeamStarters } from './ratings';
import { rosterLock } from './worldsPrep';

/**
 * The academy raises 15 and 16 year olds, who arrive in the second round of the draft. A club pays
 * for its level, decides whether to sign each kid early, and has until they turn 20.
 */

/**
 * `tid` of a player outside the match rosters and free agency. With `academyTid` they are in that
 * team's academy; without it they are a prospect nobody has signed yet.
 */
export const ACADEMY_TID = -3;
export const ACADEMY_SIZE = 3;
/** Oldest a new prospect can be signed. */
export const PROSPECT_MAX_AGE = 16;
/** Oldest a roster player can be sent back down. */
export const SEND_DOWN_MAX_AGE = 19;
export const CALL_UP_AGE = 17;
const ACADEMY_LEAVE_AGE = 20;
const PROSPECTS_PER_YEAR = 16;
/** Shares of a youth class below the first mark (74–88 POT) and the second (64–73 POT). The rest are 54–63. */
const KID_BANDS = [0.12, 0.5];
/** Rosters this big have no place for a graduate, except the user's. */
const FULL_ROSTER = 9;
/** A graduate this good, or with this much potential, joins the roster at 20. */
const GRADUATE_OVR = 48;
export const PROMISING_POT = 68;
/** Below this, and still young, a rival's bench player is sent down. */
const SEND_DOWN_OVR = 48;

export type AcademyLevel = 1 | 2 | 3;
export const ACADEMY_LEVELS: Record<
  AcademyLevel,
  {
    /** Price of a season, in $K. */
    cost: number;
    /** How much faster players improve. */
    growth: number;
    /** Training teaches the basics: past this OVR only matches help. */
    upTo: number;
    /** How far off the club's reading of an unsigned kid's POT can be. */
    spread: number;
  }
> = {
  1: { cost: 0, growth: 1.35, upTo: 46, spread: 8 },
  2: { cost: 100, growth: 1.75, upTo: 51, spread: 5 },
  3: { cost: 225, growth: 2.15, upTo: 56, spread: 3 },
};

export interface AcademyMoldInfo {
  label: string;
  desc: string;
  keys: RatingKey[];
  targetArchetype?: PlayerArchetype;
}

export const ACADEMY_MOLD_INFO: Record<AcademyMold, AcademyMoldInfo> = {
  lane_bully: {
    label: 'Lane Bully',
    desc: 'Focuses on early pressure, CSing, and laning stats.',
    keys: ['laning', 'lastHitting', 'skillShots', 'riskTaking'],
    targetArchetype: 'lane_bully',
  },
  teamfight_carry: {
    label: 'Teamfight Carry',
    desc: 'Builds late-game 5v5 positioning and damage output.',
    keys: ['teamFighting', 'positioning', 'fortitude', 'consistency'],
    targetArchetype: 'teamfight_carry',
  },
  macro_brain: {
    label: 'Macro Brain',
    desc: 'Develops map awareness, shotcalling, and leadership.',
    keys: ['awareness', 'leadership', 'teamPlayer', 'consistency'],
    targetArchetype: 'shotcaller',
  },
  mechanical_prodigy: {
    label: 'Mechanical Prodigy',
    desc: 'Sharpens raw mechanics, skill shots, and reaction timing.',
    keys: ['skillShots', 'positioning', 'summonerSpells', 'adaptability'],
    targetArchetype: 'mechanical_prodigy',
  },
  flex_sub: {
    label: 'Flex Sub',
    desc: 'Cross-trains a secondary role and boosts adaptability.',
    keys: ['adaptability', 'teamPlayer', 'awareness', 'consistency'],
  },
};

export const ACADEMY_MOLDS: AcademyMold[] = [
  'lane_bully',
  'teamfight_carry',
  'macro_brain',
  'mechanical_prodigy',
  'flex_sub',
];

/** Seasons in a first professional deal. */
export const PRO_YEARS = 4;
/** Yearly pay once on the roster, in minimum contracts. In the academy it is half. */
const PRO_PAY = 2;
/** The same when another club's offer has to be matched. */
const MATCH_PAY = 3;
/** What a club that takes a kid pays for them, in minimum contracts. */
const POACH_FEE = 6;
const POACH_CHANCE = 0.35;
/** Share of the usual price a homegrown player asks for, until they leave. */
const HOMEGROWN_SHARE = 0.75;
/** Matches in each half of the second team's season. */
const HALF_SEASON = 15;
/** Cash a rival keeps back when it pays for its academy. */
const AI_RESERVE = 250;

export const academySalary = (state: LeagueState) => Math.round(state.settings.minContract / 2);

export function getAcademy(state: LeagueState, tid: number): Player[] {
  return state.players
    .filter((p) => p.tid === ACADEMY_TID && p.academyTid === tid)
    .sort((a, b) => b.ratings.pot - a.ratings.pot);
}

export function getProspects(state: LeagueState): Player[] {
  return state.players
    .filter((p) => p.tid === ACADEMY_TID && p.academyTid === undefined)
    .sort((a, b) => b.ratings.pot - a.ratings.pot);
}

export const academyLevel = (state: LeagueState, tid: number): AcademyLevel =>
  state.teams.find((t) => t.tid === tid)?.academyLevel ?? 1;

export const proPay = (state: LeagueState) => state.settings.minContract * PRO_PAY;
export const matchPay = (state: LeagueState) => state.settings.minContract * MATCH_PAY;
export const poachFee = (state: LeagueState) => state.settings.minContract * POACH_FEE;

/** Homegrown players ask for less for as long as they stay with the club that raised them. */
export const homegrownPrice = (p: Player, tid: number) =>
  p.homegrownTid === tid && p.tid === tid ? HOMEGROWN_SHARE : 1;

/** A club's estimate of a kid's POT. The error is fixed per club and kid, and smaller at a better academy. */
export function readKid(state: LeagueState, tid: number, p: Player): number {
  const { spread } = ACADEMY_LEVELS[academyLevel(state, tid)];
  return p.ratings.pot + ((p.pid * 37 + tid * 101) % (2 * spread + 1)) - spread;
}

/** Replace last year's unsigned prospects with a new class of weak 15 and 16 year olds. */
export function refreshProspects(state: LeagueState, season: number): void {
  state.players = state.players.filter((p) => p.tid !== ACADEMY_TID || p.academyTid !== undefined);
  const usedIgns = new Set(state.players.map((p) => p.ign.toLowerCase()));
  const archetypes = ['exciting_newbie', 'mechanical_prodigy', 'late_bloomer', 'lane_bully', 'teamfight_carry'] as const;
  const userTeam = state.settings.spectatorMode ? undefined : state.teams.find((t) => t.tid === state.userTid);
  const scoutRole = userTeam?.academyScoutRole;
  for (let i = 0; i < PROSPECTS_PER_YEAR; i++) {
    // 12% high-ceiling (74-88), 38% solid (64-73), 50% developmental (54-63)
    const roll = Math.random();
    const targetPot = Math.round(
      roll < KID_BANDS[0] ? 74 + Math.random() * 14 : roll < KID_BANDS[1] ? 64 + Math.random() * 9 : 54 + Math.random() * 9
    );
    const role = i >= 10 && i < 15 && scoutRole ? scoutRole : ROLES[i % 5];
    const player = generatePlayer({
      pid: state.nextPid++,
      season,
      role,
      age: 15 + Math.floor(Math.random() * 2),
      targetOvr: 16 + Math.floor(Math.random() * 11),
      exactOvr: true,
      targetPot,
      archetype: archetypes[Math.floor(Math.random() * archetypes.length)],
      tid: ACADEMY_TID,
      rosterSlot: 5,
      champions: state.champions,
      settings: state.settings,
      usedIgns,
    });
    player.contract = { amount: academySalary(state), exp: season };
    state.players.push(player);
  }
  state.prospectSeason = season;
}

export function setAcademyScoutRole(state: LeagueState, tid: number, role?: Role): LeagueState {
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  if (!team) return state;
  if (role) team.academyScoutRole = role;
  else delete team.academyScoutRole;
  return next;
}

export function setAcademyMold(
  state: LeagueState,
  pid: number,
  mold?: AcademyMold,
  secondaryRole?: Role
): LeagueState {
  const next = cloneState(state);
  const player = inAcademy(next, pid);
  if (!player) return state;
  if (!mold) {
    delete player.academyMold;
    delete player.academySecondaryRole;
    delete player.academyMoldYears;
    return next;
  }
  if (player.academyMold !== mold) {
    player.academyMoldYears = 0;
  }
  player.academyMold = mold;
  if (mold === 'flex_sub') {
    const fallback = ROLES[(ROLES.indexOf(player.role) + 1) % ROLES.length];
    player.academySecondaryRole = secondaryRole && secondaryRole !== player.role ? secondaryRole : fallback;
  } else {
    delete player.academySecondaryRole;
  }
  return next;
}

/** Why a player can't join a team's academy, or undefined if they can. */
export function academyProblem(state: LeagueState, tid: number, player: Player): string | undefined {
  const prospect = player.tid === ACADEMY_TID && player.academyTid === undefined;
  if (!prospect && player.tid !== tid) return 'Player is not available.';
  if (prospect && player.age > PROSPECT_MAX_AGE) {
    return `Only players ${PROSPECT_MAX_AGE} or younger can be signed to the academy.`;
  }
  if (!prospect && player.age > SEND_DOWN_MAX_AGE) {
    return `Only players ${SEND_DOWN_MAX_AGE} or younger can be sent down.`;
  }
  const locked = rosterLock(state);
  if (locked) return locked;
  if (getAcademy(state, tid).length >= ACADEMY_SIZE) return 'The academy is full.';
  if (!prospect && state.players.filter((p) => p.tid === tid).length <= 5) {
    return 'The roster needs at least 5 players.';
  }
  if (prospect && !fitsCap(state, tid, academySalary(state))) return 'There isn’t the cash or cap room for their salary.';
  return undefined;
}

function place(state: LeagueState, tid: number, player: Player): void {
  if (!academyProblem(state, tid, player)) moveIn(state, tid, player);
}

function moveIn(state: LeagueState, tid: number, player: Player): void {
  const team = state.teams.find((t) => t.tid === tid)!;
  // A player sent down keeps the contract they had
  const fromRoster = player.tid === tid;
  if (!fromRoster) {
    player.contract = { amount: academySalary(state), exp: state.season + 1 };
    player.joinedAcademyAge = player.age;
  }
  player.tid = ACADEMY_TID;
  player.academyTid = tid;
  player.yearsWithTeam = 0;
  player.yearsStarted = 0;
  player.rosterSlot = NEW_ARRIVAL_SLOT;
  team.mentorPairs = team.mentorPairs.filter((m) => m.mentorPid !== player.pid && m.menteePid !== player.pid);
  if (fromRoster) {
    player.proDeal = true;
    tidyRoster(state, tid);
  }
}

/** A first professional deal: half pay in the academy, and the full amount on the roster. */
function giveProDeal(state: LeagueState, player: Player, amount: number): void {
  const half = Math.round(amount / 2);
  const team = state.teams.find((t) => t.tid === player.academyTid);
  if (team) chargeIfSeasonPaid(state, team, Math.max(0, half - player.contract.amount));
  player.contract = { amount: half, exp: firstContractSeason(state) + PRO_YEARS - 1 };
  player.rosterPay = amount;
  player.proDeal = true;
}

/** Why the user can't sign a kid to a professional deal now, or undefined if they can. */
export function proDealProblem(state: LeagueState, player: Player): string | undefined {
  if (player.proDeal) return 'Already has a professional deal.';
  if (player.age < CALL_UP_AGE) return `Too young for a professional deal until ${CALL_UP_AGE}.`;
  const raise = Math.round(proPay(state) / 2) - player.contract.amount;
  return fitsCap(state, player.academyTid!, raise) ? undefined : 'There isn’t the cash or cap room for their salary.';
}

export function signProDeal(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = inAcademy(next, pid);
  if (!player || proDealProblem(next, player)) return state;
  giveProDeal(next, player, proPay(next));
  return next;
}

/** Players without a professional deal get one when they are called up. */
const calledUpSalary = (state: LeagueState, player: Player) =>
  player.proDeal ? Math.max(player.rosterPay ?? player.contract.amount, state.settings.minContract) : proPay(state);

/** Why a player can't be called up, or undefined if they can. */
export function callUpProblem(state: LeagueState, player: Player): string | undefined {
  if (player.age < CALL_UP_AGE) return `Too young to play matches until ${CALL_UP_AGE}.`;
  if (player.loan) return `On loan at ${player.loan.clubName}. Recall them first.`;
  const locked = rosterLock(state);
  if (locked) return locked;
  const raise = calledUpSalary(state, player) - player.contract.amount;
  return fitsCap(state, player.academyTid!, raise) ? undefined : 'There isn’t the cash or cap room for their salary.';
}

function promote(state: LeagueState, player: Player): void {
  if (callUpProblem(state, player)) return;
  const tid = player.academyTid!;
  if (!player.proDeal) giveProDeal(state, player, proPay(state));
  const amount = calledUpSalary(state, player);
  chargeIfSeasonPaid(state, state.teams.find((t) => t.tid === tid)!, amount - player.contract.amount);
  player.contract = { amount, exp: Math.max(player.contract.exp, state.season) };
  // Raised here, not a rookie who only passed through
  if (player.joinedAcademyAge !== undefined && player.age > player.joinedAcademyAge) player.homegrownTid = tid;
  player.tid = tid;
  player.academyTid = undefined;
  player.rosterSlot = NEW_ARRIVAL_SLOT;
  tidyRoster(state, tid);
}

const inAcademy = (state: LeagueState, pid: number) =>
  state.players.find((p) => p.pid === pid && p.tid === ACADEMY_TID && p.academyTid !== undefined);

/** Out of the academy: back among the prospects if still young enough, otherwise a free agent. */
function cut(player: Player): void {
  delete player.loan;
  player.tid = player.age <= PROSPECT_MAX_AGE ? ACADEMY_TID : -1;
  player.academyTid = undefined;
  player.rosterSlot = 5;
}

export function joinAcademy(state: LeagueState, tid: number, pid: number): LeagueState {
  const next = cloneState(state);
  const player = next.players.find((p) => p.pid === pid);
  if (player) place(next, tid, player);
  return next;
}

export function callUp(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = inAcademy(next, pid);
  if (player) promote(next, player);
  return next;
}

export function releaseFromAcademy(state: LeagueState, pid: number): LeagueState {
  const next = cloneState(state);
  const player = inAcademy(next, pid);
  if (player) cut(player);
  return next;
}

const isAi = (state: LeagueState, tid: number) =>
  tid !== state.userTid || state.settings.spectatorMode;

const isUsers = (state: LeagueState, tid: number) => !isAi(state, tid);

const goodEnough = (p: Player) => p.ratings.ovr >= GRADUATE_OVR || p.ratings.pot >= PROMISING_POT;

/** Tell the league, and the kid's own page, what happened in an academy. */
function report(state: LeagueState, id: string, text: string, pids: number[], tids: number[]): void {
  const event: TimelineEvent = {
    id: `academy-${id}-${state.season}-${pids[0] ?? tids[0]}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text,
    pids,
    tids,
  };
  for (const pid of pids) state.players.find((p) => p.pid === pid)?.storyline.push(event);
  state.events.push(event);
}

/** At 20 a promising player joins the roster and anyone else is free to go. Mutates the state. */
export function graduateAcademies(state: LeagueState): void {
  for (const team of state.teams) {
    getAcademy(state, team.tid).forEach((player, i) => {
      if (player.age < ACADEMY_LEAVE_AGE && i < ACADEMY_SIZE) {
        // Academy deals roll over until the player is too old for them
        if (player.contract.exp <= state.season) player.contract.exp = state.season + 1;
        return;
      }
      const mine = isUsers(state, team.tid);
      const room = mine || state.players.filter((p) => p.tid === team.tid).length < FULL_ROSTER;
      if (room && goodEnough(player)) promote(state, player);
      const joined = player.tid === team.tid;
      if (!joined) cut(player);
      if (mine) {
        const text = joined
          ? `${player.ign} is 20 and moves up from the academy to your roster.`
          : `${player.ign} is 20 and leaves the academy as a free agent.`;
        report(state, 'left', text, [player.pid], [team.tid]);
      }
    });
  }
  // Leaving once ends the homegrown price
  for (const p of state.players) if (p.homegrownTid !== undefined && p.tid !== p.homegrownTid) delete p.homegrownTid;
}

/** Whether a kid will join the roster when they turn 20, going by today's ratings. */
export const willGraduate = goodEnough;

/** Other clubs send promising bench teenagers down and choose a level. */
export function stockAiAcademies(state: LeagueState): void {
  for (const team of state.teams) {
    if (!isAi(state, team.tid)) continue;
    const starting = new Set(getTeamStarters(state.players, team.tid).map((p) => p.pid));
    for (const p of state.players.filter((x) => x.tid === team.tid && !starting.has(x.pid))) {
      if (p.ratings.ovr < SEND_DOWN_OVR && p.ratings.pot >= PROMISING_POT && p.age < SEND_DOWN_MAX_AGE) {
        place(state, team.tid, p);
      }
    }
    const want: AcademyLevel = team.strategy === 'rebuild_5y' ? 3 : team.strategy === 'win_now' ? 1 : 2;
    team.academyPlan = ([3, 2, 1] as const).find(
      (level) => level <= want && (level === 1 || canPayFor(state, team, ACADEMY_LEVELS[level].cost + AI_RESERVE))
    );
  }
}

/** Other clubs call up anyone who is now better than their starter. */
export function aiCallUps(state: LeagueState): void {
  for (const team of state.teams) {
    if (!isAi(state, team.tid)) continue;
    for (const p of getAcademy(state, team.tid)) {
      const starter = getTeamStarters(state.players, team.tid)[ROLES.indexOf(p.role)];
      if (!starter || p.ratings.ovr > starter.ratings.ovr) promote(state, p);
    }
  }
}

// Levels

/** Without a real budget no salaries are owed, so the cash itself has to cover it. */
const canPayFor = (state: LeagueState, team: Team, cost: number) =>
  hasBudget(state) ? canAfford(state, team.tid, cost) : team.cash >= cost;

export function setAcademyPlan(state: LeagueState, tid: number, level: AcademyLevel): LeagueState {
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  if (team) team.academyPlan = level;
  return next;
}

/** As the season starts each club pays for its academy, whose level moves one step that way. Mutates the state. */
export function payAcademies(state: LeagueState): void {
  for (const team of state.teams) {
    const wanted = team.academyPlan ?? 1;
    const paid = ([3, 2, 1] as const).find(
      (level) => level <= wanted && (level === 1 || canPayFor(state, team, ACADEMY_LEVELS[level].cost))
    )!;
    team.cash -= ACADEMY_LEVELS[paid].cost;
    const level = team.academyLevel ?? 1;
    team.academyLevel = (level + Math.sign(paid - level)) as AcademyLevel;
    if (paid < wanted && isUsers(state, team.tid)) {
      report(state, 'short', `There wasn’t the cash for a level ${wanted} academy, so you paid for level ${paid}.`, [], [team.tid]);
    }
  }
}

// The second team

/** Half a season for the user's second team: stronger kids than the other academies win more. */
function playHalf(state: LeagueState, team: Team): { wins: number; losses: number } {
  const level = (players: Player[]) => players.reduce((sum, p) => sum + p.ratings.ovr, 0) / Math.max(1, players.length);
  const others = state.players.filter((p) => p.tid === ACADEMY_TID && p.academyTid !== undefined && p.academyTid !== team.tid);
  const edge = others.length ? (level(getAcademy(state, team.tid)) - level(others)) * 0.03 : 0;
  const chance = Math.max(0.15, Math.min(0.85, 0.5 + edge));
  const wins = Array.from({ length: HALF_SEASON }, () => Math.random() < chance).filter(Boolean).length;
  return { wins, losses: HALF_SEASON - wins };
}

const usersTeam = (state: LeagueState) =>
  state.settings.spectatorMode ? undefined : state.teams.find((t) => t.tid === state.userTid);

/**
 * Midseason: everyone in an academy now has earned the year's training, and the user hears how the
 * second team is doing. Mutates the state.
 */
export function academyMidseason(state: LeagueState): void {
  for (const p of state.players) if (p.tid === ACADEMY_TID && p.academyTid !== undefined) p.academySeason = state.season;
  const team = usersTeam(state);
  const kids = team ? getAcademy(state, team.tid) : [];
  if (!team || kids.length === 0) return;
  const half = playHalf(state, team);
  team.academyRecord = { season: state.season, ...half };
  const best = [...kids].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
  report(state, 'mid', `Your second team is ${half.wins}-${half.losses} at midseason, led by ${best.ign} (${best.ratings.ovr} OVR).`, [best.pid], [team.tid]);
}

/** The season is over: the second team's record is final, and a rival may want one of the kids. Mutates the state. */
export function academySeasonEnd(state: LeagueState): void {
  concludeSeasonLoans(state);
  generateIntlBids(state);
  const team = usersTeam(state);
  if (!team) return;
  const record = team.academyRecord;
  if (record?.season === state.season && record.wins + record.losses === HALF_SEASON && getAcademy(state, team.tid).length > 0) {
    const half = playHalf(state, team);
    record.wins += half.wins;
    record.losses += half.losses;
    report(state, 'end', `Your second team finished ${record.wins}-${record.losses}.`, [], [team.tid]);
  }
  delete state.kidOffer;
  for (const kid of getAcademy(state, team.tid)) {
    if (kid.loan || kid.lastLoan?.season === state.season) continue;
    const buyer = wanted(kid) ? findBuyer(state, kid) : undefined;
    if (!buyer) continue;
    state.kidOffer = { season: state.season, pid: kid.pid, tid: buyer.tid };
    return;
  }
}

/** How the user's academy players came out of the offseason. Mutates the state. */
export function academyGrowth(state: LeagueState): void {
  const team = usersTeam(state);
  if (!team) return;
  const lines = getAcademy(state, team.tid).flatMap((p) => {
    const change = lastGrowth(p);
    return change ? [`${p.ign} ${change.from} → ${change.to}`] : [];
  });
  if (lines.length) report(state, 'growth', `Academy report: ${lines.join(', ')} OVR.`, [], [team.tid]);
}

/** A player's OVR before and after the latest offseason. */
export function lastGrowth(p: Player): { from: number; to: number } | undefined {
  const [before, after] = p.ratingsHistory.slice(-2);
  return before && after ? { from: before.ovr, to: after.ovr } : undefined;
}

// Rivals who want a kid

const wanted = (p: Player) =>
  !p.proDeal && p.age >= CALL_UP_AGE && p.ratings.pot >= PROMISING_POT && Math.random() < POACH_CHANCE;

function findBuyer(state: LeagueState, kid: Player): Team | undefined {
  const able = state.teams.filter(
    (t) =>
      t.tid !== kid.academyTid &&
      isAi(state, t.tid) &&
      getAcademy(state, t.tid).length < ACADEMY_SIZE &&
      canPayFor(state, t, poachFee(state) + matchPay(state))
  );
  return able[Math.floor(Math.random() * able.length)];
}

function sellKid(state: LeagueState, kid: Player, buyer: Team): void {
  const from = state.teams.find((t) => t.tid === kid.academyTid)!;
  const fee = poachFee(state);
  buyer.cash -= fee;
  from.cash += fee;
  kid.academyTid = buyer.tid;
  giveProDeal(state, kid, matchPay(state));
  report(state, 'sold', `${buyer.name} signed ${kid.ign} out of the ${from.name} academy for $${fee}K.`, [kid.pid], [buyer.tid, from.tid]);
}

const canMatch = (state: LeagueState, kid: Player) =>
  fitsCap(state, kid.academyTid!, Math.round(matchPay(state) / 2) - kid.contract.amount);

/** The offer waiting on the user, if it still stands. */
export function openKidOffer(state: LeagueState): { kid: Player; buyer: Team; canMatch: boolean } | undefined {
  const offer = state.kidOffer;
  if (!offer || offer.season !== state.season || state.phase !== 'RESIGNING' || state.settings.spectatorMode) return undefined;
  const kid = inAcademy(state, offer.pid);
  const buyer = state.teams.find((t) => t.tid === offer.tid);
  if (!kid || !buyer || kid.academyTid !== state.userTid || kid.proDeal) return undefined;
  return { kid, buyer, canMatch: canMatch(state, kid) };
}

function settleOffer(state: LeagueState, match: boolean): void {
  const open = openKidOffer(state);
  delete state.kidOffer;
  if (!open) return;
  if (match && open.canMatch) giveProDeal(state, open.kid, matchPay(state));
  else sellKid(state, open.kid, open.buyer);
}

export function answerKidOffer(state: LeagueState, match: boolean): LeagueState {
  const next = cloneState(state);
  settleOffer(next, match);
  return next;
}

/** Free agency is about to open. An offer left unanswered is matched if the user can pay. Mutates the state. */
export function settleKids(state: LeagueState): void {
  settleOffer(state, true);
  for (const kid of state.players) {
    if (kid.tid !== ACADEMY_TID || kid.academyTid === undefined || !isAi(state, kid.academyTid)) continue;
    if (kid.proDeal || kid.age < CALL_UP_AGE || kid.ratings.pot < PROMISING_POT) continue;
    if (!proDealProblem(state, kid)) giveProDeal(state, kid, proPay(state));
    else {
      const buyer = wanted(kid) ? findBuyer(state, kid) : undefined;
      if (buyer) sellKid(state, kid, buyer);
    }
  }
}

// Joining

/** A club's pick in the youth round. Mutates the state. */
export function draftKid(state: LeagueState, tid: number, kid: Player): void {
  place(state, tid, kid);
  const team = state.teams.find((t) => t.tid === tid)!;
  report(state, 'joined', `${team.name} drafted ${kid.ign} (${kid.role}, age ${kid.age}) into their academy.`, [kid.pid], [tid]);
}

/** A new league hands every club one kid at random, so nobody chooses from a full class first. Mutates the state. */
export function dealFirstKids(state: LeagueState): void {
  const kids = getProspects(state).sort(() => Math.random() - 0.5);
  state.teams.forEach((team, i) => {
    team.academyLevel = 1;
    if (kids[i]) moveIn(state, team.tid, kids[i]);
  });
}

/** Leagues from before academy levels: everyone starts at level 1, and keeps this year's training. Mutates the state. */
export function openAcademies(state: LeagueState): void {
  if (state.teams.every((t) => t.academyLevel)) return;
  for (const t of state.teams) t.academyLevel ??= 1;
  for (const p of state.players) {
    if (p.tid === ACADEMY_TID && p.academyTid !== undefined) {
      p.academySeason = state.season;
      p.joinedAcademyAge ??= p.age;
    }
  }
}
