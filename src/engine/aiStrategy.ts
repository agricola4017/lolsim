import {
  LeagueState,
  Player,
  ROLES,
  Role,
  TEAM_STRATEGY_LABELS,
  TeamStrategy,
  TimelineEvent,
} from '../types';
import {
  calcPlayerValue,
  calcTeamOvr,
  effectiveRating,
  getRoleFitMultiplier,
  getTeamStarters,
} from './ratings';
import { fadingLift, moodFromMemories } from './memories';

/**
 * Dynamically classify a team's multi-year franchise strategy based on roster OVR,
 * youth core, superstar presence, and current season record.
 */
export function computeTeamStrategy(state: LeagueState, tid: number): TeamStrategy {
  const team = state.teams.find((t) => t.tid === tid);
  if (!team) return 'balanced';
  const starters = getTeamStarters(state.players, tid);
  if (starters.length === 0) return 'rebuild_5y';

  const teamOvr = calcTeamOvr(state.players, tid);
  const avgAge = starters.reduce((s, p) => s + p.age, 0) / starters.length;
  const hasStar = starters.some((p) => p.ratings.ovr >= 63);
  const youthCore = starters.filter((p) => p.age <= 21 && p.ratings.pot >= 62).length;
  const gp = team.wins + team.losses;
  const winPct = gp >= 6 ? team.wins / gp : 0.5;

  if (teamOvr >= 56 || (gp >= 8 && winPct >= 0.62) || (hasStar && teamOvr >= 53 && avgAge >= 23)) {
    return 'win_now';
  }
  if (teamOvr <= 48 || (gp >= 8 && winPct <= 0.32 && avgAge <= 23.5)) {
    return 'rebuild_5y';
  }
  if (youthCore >= 2 || (avgAge <= 22.5 && teamOvr >= 49)) {
    return 'retool_2_3y';
  }
  return 'balanced';
}

/** Seasons a team sticks with each plan. */
export const PLAN_YEARS: Record<TeamStrategy, number> = {
  win_now: 2,
  retool_2_3y: 3,
  rebuild_5y: 5,
  balanced: 1,
};

const PLAN_NEWS: Record<TeamStrategy, string> = {
  win_now: 'are going all in to win now',
  retool_2_3y: 'are retooling over the next few seasons',
  rebuild_5y: 'are rebuilding around young players',
  balanced: 'are staying the course',
};

const PLAYOFF_BONUS: Record<string, number> = {
  Champion: 15,
  Finals: 10,
  Semifinals: 6,
  Quarterfinals: 3,
};

/** Teams best first, by last season's results and the roster they hold now. */
function rankForPlans(state: LeagueState) {
  const ovrs = new Map(state.teams.map((t) => [t.tid, calcTeamOvr(state.players, t.tid)]));
  const average = [...ovrs.values()].reduce((a, b) => a + b, 0) / Math.max(1, ovrs.size);
  const score = (team: LeagueState['teams'][number]) => {
    const roster = (ovrs.get(team.tid)! - average) * 4;
    const last = team.history.find((h) => h.season === state.season - 1);
    if (!last) return 50 + roster;
    const winPct = last.wins / Math.max(1, last.wins + last.losses);
    return winPct * 100 + (PLAYOFF_BONUS[last.playoffResult] ?? 0) + roster;
  };
  return [...state.teams].sort((a, b) => score(b) - score(a));
}

function adoptPlan(state: LeagueState, tid: number, plan: TeamStrategy): void {
  const team = state.teams.find((t) => t.tid === tid)!;
  const changed = team.planSince !== undefined && team.strategy !== plan;
  team.strategy = plan;
  team.planSince = state.season;
  if (!changed) return;
  state.events.push({
    id: `plan-${state.season}-${state.day}-${tid}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `${team.name} ${PLAN_NEWS[plan]}.`,
    tids: [tid],
  });
}

/**
 * Give every team a plan and hold them to it. A new one is chosen before a season when the old
 * one has run its course, a contender has sunk, or a rebuild has already worked.
 */
export function refreshAllTeamStrategies(state: LeagueState): void {
  const ranked = rankForPlans(state);
  const beforeSeason = state.teams.every((t) => t.wins + t.losses === 0);
  ranked.forEach((team, place) => {
    const fresh: TeamStrategy =
      place < 4 ? 'win_now' : place >= ranked.length - 3 ? 'rebuild_5y' : 'retool_2_3y';
    const held = team.planSince !== undefined && team.strategy !== undefined;
    if (held && !beforeSeason) return;
    if (held) {
      const expired = state.season - team.planSince! >= PLAN_YEARS[team.strategy!];
      const sunk = team.strategy === 'win_now' && place >= ranked.length - 3;
      const arrived = team.strategy === 'rebuild_5y' && place < 4;
      if (!expired && !sunk && !arrived) return;
    }
    adoptPlan(state, team.tid, fresh);
  });
}

/** Halfway through, a contender that is losing sells and a surprise leader goes for it. */
export function reviewPlansMidseason(state: LeagueState): void {
  const table = [...state.teams].sort((a, b) => b.wins - a.wins || a.losses - b.losses);
  table.forEach((team, place) => {
    if (team.strategy === 'win_now' && place >= table.length - 3) {
      adoptPlan(state, team.tid, 'retool_2_3y');
    } else if (team.strategy !== 'win_now' && place < 3) {
      adoptPlan(state, team.tid, 'win_now');
    }
  });
}

/** A small nudge between similar free agents: rebuilders take the younger one, contenders the proven one. */
export function planLean(player: Player, strategy: TeamStrategy | undefined): number {
  if (strategy === 'rebuild_5y') return player.age <= 21 ? 3 : 0;
  if (strategy === 'win_now') return player.age >= 22 && player.age <= 27 ? 3 : 0;
  return 0;
}

/** Whether a team wants to keep a player whose contract is ending. */
export function wantsToKeep(player: Player, strategy: TeamStrategy | undefined): boolean {
  const { age, ratings } = player;
  const { ovr, pot } = ratings;
  if (strategy === 'win_now') return ovr >= 54 || (age <= 21 && pot >= 66);
  if (strategy === 'rebuild_5y') {
    return (age <= 22 && (ovr >= 48 || pot >= 62)) || (age <= 25 && ovr >= 57);
  }
  if (strategy === 'retool_2_3y') return (age <= 26 && ovr >= 53) || (age <= 22 && pot >= 62);
  return ovr >= 53 || (age <= 21 && pot >= 63);
}

/**
 * Strategy-aware player valuation used in rational AI trades and FA decisions!
 * - Win Now teams pay a premium for immediate OVR & veterans; discount raw teen projects.
 * - 5yr Rebuild teams pay a premium for young high-POT prospects (<=21) and discount 25+ vets.
 * - Restless stars requesting a trade carry a slight discount for their current team (motivation to move them).
 */
export function calcStrategyAdjustedValue(
  player: Player,
  strategy: TeamStrategy,
  isOutgoingForOwner = false,
  competitive = false
): number {
  const base = calcPlayerValue(player, competitive && strategy !== 'rebuild_5y' ? COMPETITIVE_AGING : undefined);
  const ovr = effectiveRating(player.ratings.ovr);
  const pot = effectiveRating(player.ratings.pot);
  let mult = 1.0;

  if (strategy === 'win_now') {
    if (ovr >= 60) mult += 0.16;
    else if (ovr >= 54) mult += 0.08;
    if (player.age <= 19 && ovr < 48) mult -= 0.18;
    if (player.archetype === 'mercenary' && ovr >= 55) mult += 0.1;
  } else if (strategy === 'rebuild_5y') {
    if (player.age <= 20 && pot >= 62) mult += 0.25;
    else if (player.age <= 22 && pot >= 58) mult += 0.12;
    if (player.age >= 25) mult -= 0.18;
    if (player.age >= 27) mult -= 0.12;
  } else if (strategy === 'retool_2_3y') {
    if (player.age >= 20 && player.age <= 24 && pot >= 58) mult += 0.1;
    if (player.age >= 27) mult -= 0.1;
  }

  // If a star has formally requested a trade, their current org is more willing to accept fair value
  if (isOutgoingForOwner && player.tradeRequested) {
    mult -= 0.12;
  }

  return Math.round(Math.max(5, base * mult) * 10) / 10;
}

/** Rating points below this are replacement level: free agents that good are always available. */
const REPLACEMENT_VALUE = 40;

/** Share of the outgoing value an AI team needs back to accept a trade. */
const TRADE_ACCEPT_RATIO = 0.93;

/** Under the Competitive rules a club wants a little more than it gives up. */
const COMPETITIVE_ACCEPT_RATIO = 1.1;
/** Yearly discount past 25 under those rules, except to rebuilding clubs. */
const COMPETITIVE_AGING = 0.02;
/** A club sells for no less than this share of what a contender would pay. */
const MARKET_FLOOR = 0.95;

export const tradeAcceptRatio = (state: LeagueState): number =>
  state.settings.toughRivals ? COMPETITIVE_ACCEPT_RATIO : TRADE_ACCEPT_RATIO;

/** What a contender would pay, less a little, under the Competitive rules. */
const marketValue = (player: Player) => calcStrategyAdjustedValue(player, 'win_now', true, true) * MARKET_FLOOR;

/** Whether a player's price comes from what contenders would pay, not from the club's own plan. */
export const pricedByMarket = (player: Player, strategy: TeamStrategy): boolean =>
  marketValue(player) > Math.max(REPLACEMENT_VALUE, calcStrategyAdjustedValue(player, strategy, true, true));

/** Most players an AI team will hold after a trade. */
export const MAX_AI_ROSTER = 10;

/**
 * What a player is worth in a trade. Only value above replacement level counts, and it rises
 * steeply, because just five players can start. Several average players can't add up to a star.
 */
export function calcTradeValue(
  player: Player,
  strategy: TeamStrategy,
  isOutgoingForOwner = false,
  competitive = false
): number {
  const own = calcStrategyAdjustedValue(player, strategy, isOutgoingForOwner, competitive);
  // A club with no use for a veteran still knows what a contender would pay for them
  const market = competitive && isOutgoingForOwner ? marketValue(player) : 0;
  const above = Math.max(0, Math.max(own, market) - REPLACEMENT_VALUE);
  return Math.max(0.5, Math.round(100 * Math.pow(above / 40, 1.7) * 10) / 10);
}

/** Hard cap rule: a team must end under the cap, or at least not add salary. */
export function isTradeCapOk(
  state: LeagueState,
  teamATid: number,
  teamBTid: number,
  aGivesPids: number[],
  bGivesPids: number[]
): boolean {
  if (state.settings.capType !== 'hard') return true;
  const salary = (match: (p: Player) => boolean) =>
    state.players.filter(match).reduce((sum, p) => sum + p.contract.amount, 0);
  const aOut = salary((p) => p.tid === teamATid && aGivesPids.includes(p.pid));
  const bOut = salary((p) => p.tid === teamBTid && bGivesPids.includes(p.pid));
  const fits = (tid: number, change: number) =>
    change <= 0 || salary((p) => p.tid === tid) + change <= state.settings.salaryCap;
  return fits(teamATid, bOut - aOut) && fits(teamBTid, aOut - bOut);
}

/** An AI team must be able to field a lineup afterwards, and won't hoard players. */
export function isTradeRosterOk(
  state: LeagueState,
  aiTid: number,
  incoming: number,
  outgoing: number
): boolean {
  const before = state.players.filter((p) => p.tid === aiTid).length;
  const after = before - outgoing + incoming;
  if (after < before && after < 5) return false;
  return after <= before || after <= MAX_AI_ROSTER;
}

export interface TradeCounterOffer {
  label: string;
  userGivesPids: number[];
  partnerGivesPids: number[];
  reason: string;
}

export type TradeDesperation = 0 | 1 | 2 | 3; // 0 Cap Room, 1 Cap-Tight, 2 Saving $, 3 Desperate $

export interface TeamTradeProfile {
  tid: number;
  strategy: TeamStrategy;
  rank: number;
  payroll: number;
  capRoom: number; // salaryCap - payroll (or Infinity when capType === 'none')
  overCap: boolean;
  cash: number;
  isMidseason: boolean;
  desperation: TradeDesperation;
  desperationScore: number; // 0..100
  desperationLabel: string;
  stance: 'buying' | 'selling' | 'saving_money' | 'retooling' | 'balanced';
  stanceLabel: string;
  needRoles: Role[];
  goalSummary: string;
}

const fmtK = (amount: number) =>
  Math.abs(amount) >= 1000 ? `$${(amount / 1000).toFixed(2)}M` : `$${Math.round(amount)}K`;

/**
 * Snapshot a team's trade outlook, roster needs, cap/budget pressure, and mid-season urgency.
 * Zero imports from league.ts so it stays safe from circular dependencies.
 */
export function getTeamTradeProfile(state: LeagueState, tid: number): TeamTradeProfile {
  const team = state.teams.find((t) => t.tid === tid);
  if (!team) {
    return {
      tid,
      strategy: 'balanced',
      rank: state.teams.length,
      payroll: 0,
      capRoom: Infinity,
      overCap: false,
      cash: 0,
      isMidseason: false,
      desperation: 0,
      desperationScore: 0,
      desperationLabel: 'Cap Room',
      stance: 'balanced',
      stanceLabel: 'Balanced',
      needRoles: [],
      goalSummary: 'Balanced outlook.',
    };
  }

  const strategy = team.strategy ?? computeTeamStrategy(state, tid);
  const payroll = state.players
    .filter((p) => p.tid === tid)
    .reduce((sum, p) => sum + p.contract.amount, 0);
  const cap = state.settings.salaryCap;
  const capType = state.settings.capType;
  const overCap = capType !== 'none' && payroll > cap;
  const capRoom = capType === 'none' ? Infinity : cap - payroll;
  const capRatio = capType === 'none' || cap <= 0 ? 0.5 : payroll / cap;
  const isMidseason = state.phase === 'REGULAR_SEASON' && state.day >= 6;
  const rank =
    1 +
    state.teams.filter(
      (t) => t.wins > team.wins || (t.wins === team.wins && t.losses < team.losses)
    ).length;

  let score = 0;
  const softCapRich =
    capType === 'soft' &&
    (!state.settings.realBudget || team.cash >= payroll + 1000);
  if (overCap) {
    const capExcess = Math.min(35, ((payroll - cap) / 100) * 14);
    score +=
      capType === 'hard'
        ? 60 + capExcess
        : softCapRich
          ? 12
          : 45 + capExcess;
  } else if (capRatio >= 0.95) {
    score += softCapRich ? 6 : 28;
  }

  if (state.settings.realBudget) {
    if (team.cash <= 100) score += 40;
    else if (team.cash <= 250) score += 22;
    else if (team.cash <= 450) score += 8;
    else if (team.cash >= 1400 && (!overCap || softCapRich)) score -= 20;
  }

  if (
    isMidseason &&
    (strategy === 'rebuild_5y' || (rank >= 8 && strategy !== 'win_now')) &&
    (capRatio >= 0.72 || (state.settings.realBudget && team.cash < 600))
  ) {
    score += 25;
  }
  if (
    strategy === 'win_now' &&
    rank <= 4 &&
    !overCap &&
    (!state.settings.realBudget || team.cash >= 400)
  ) {
    score -= 20;
  }

  const desperationScore = Math.max(0, Math.min(100, Math.round(score)));
  const desperation: TradeDesperation =
    desperationScore >= 70 ? 3 : desperationScore >= 42 ? 2 : desperationScore >= 20 ? 1 : 0;
  const desperationLabel =
    desperation === 3
      ? 'Desperate $'
      : desperation === 2
        ? 'Saving $'
        : desperation === 1
          ? 'Cap-Tight'
          : 'Cap Room';

  const starters = getTeamStarters(state.players, tid);
  const slotScores = ROLES.map((role, idx) => {
    const p = starters[idx];
    if (!p) return { role, eff: 0, priority: -20 };
    const outOfRole = p.role !== role;
    const eff = Math.round(p.ratings.ovr * getRoleFitMultiplier(p, role));
    return { role, eff, priority: (outOfRole ? -20 : 0) + eff };
  }).sort((a, b) => a.priority - b.priority);

  const urgentSlots = slotScores.filter((s) => s.priority < 0);
  const needRoles: Role[] =
    urgentSlots.length > 0
      ? urgentSlots.slice(0, 2).map((s) => s.role)
      : slotScores
          .filter((s, idx) => idx === 0 || s.eff < 58)
          .slice(0, 2)
          .map((s) => s.role);

  let stance: TeamTradeProfile['stance'] = 'balanced';
  let stanceLabel = 'Balanced';
  if (desperation >= 3) {
    stance = 'saving_money';
    stanceLabel = 'Dumping $';
  } else if (desperation === 2 && (isMidseason || overCap || strategy !== 'win_now')) {
    stance = 'saving_money';
    stanceLabel = 'Saving $';
  } else if (strategy === 'win_now') {
    stance = 'buying';
    stanceLabel = 'Buying';
  } else if (strategy === 'rebuild_5y') {
    stance = 'selling';
    stanceLabel = 'Selling';
  } else if (strategy === 'retool_2_3y') {
    stance = 'retooling';
    stanceLabel = 'Retooling';
  }

  const stratName = TEAM_STRATEGY_LABELS[strategy].short;
  const capText =
    capType === 'none'
      ? 'No cap'
      : overCap
        ? `${fmtK(payroll - cap)} over cap`
        : `${fmtK(capRoom)} cap room`;
  const needText = needRoles.length > 0 ? ` Looking to upgrade ${needRoles.join('/')}.` : '';
  const moneyText =
    desperation >= 3
      ? ' Actively desperate to shed payroll.'
      : desperation === 2
        ? isMidseason
          ? ' Looking to save contract money mid-season.'
          : ' Trying to trim payroll.'
        : desperation === 1
          ? ' Watching cap space carefully.'
          : ' Flexible payroll to take on contracts.';

  return {
    tid,
    strategy,
    rank,
    payroll,
    capRoom,
    overCap,
    cash: team.cash,
    isMidseason,
    desperation,
    desperationScore,
    desperationLabel,
    stance,
    stanceLabel,
    needRoles,
    goalSummary: `#${rank} · ${stratName} (${capText}).${moneyText}${needText}`,
  };
}

/**
 * Context adjustment added to Team A's value from Team B's (partnerProfile's) perspective:
 * captures budget/cap relief desperation, mid-season expiring vet dumps, and role/outlook fit.
 */
export function calcTradeContextAdjustment(
  state: LeagueState,
  partnerProfile: TeamTradeProfile,
  incoming: Player[],
  outgoing: Player[]
): { delta: number; notes: string[] } {
  let delta = 0;
  const notes: string[] = [];

  const outgoingSalary = outgoing.reduce((s, p) => s + p.contract.amount, 0);
  const incomingSalary = incoming.reduce((s, p) => s + p.contract.amount, 0);
  const salarySaved = outgoingSalary - incomingSalary;

  // 1. Salary relief / Budget desperation
  if (salarySaved >= 50 && partnerProfile.desperation >= 1) {
    const rate = partnerProfile.desperation === 3 ? 3.4 : partnerProfile.desperation === 2 ? 2.1 : 0.9;
    const capLimit = partnerProfile.desperation === 3 ? 22 : partnerProfile.desperation === 2 ? 14 : 6;
    let relief = Math.min(capLimit, (salarySaved / 100) * rate);
    const clearsCap =
      partnerProfile.overCap &&
      partnerProfile.payroll - salarySaved <= state.settings.salaryCap;
    if (clearsCap) relief += 3.5;
    if (outgoing.some((p) => p.ratings.ovr >= 75 && p.age <= 24)) relief *= 0.5;
    relief = Math.round(relief * 10) / 10;
    if (relief >= 0.5) {
      delta += relief;
      notes.push(
        `+${relief.toFixed(1)} Salary relief (${clearsCap ? 'clears cap' : partnerProfile.desperationLabel})`
      );
    }
  } else if (salarySaved <= -75 && partnerProfile.desperation >= 1) {
    const winNowStarExempt =
      partnerProfile.strategy === 'win_now' &&
      !partnerProfile.overCap &&
      incoming.some((p) => p.ratings.ovr >= 64);
    if (!winNowStarExempt) {
      const rate = partnerProfile.desperation === 3 ? 3.0 : partnerProfile.desperation === 2 ? 1.8 : 0.7;
      const capLimit = partnerProfile.desperation === 3 ? 18 : partnerProfile.desperation === 2 ? 12 : 5;
      const pen = Math.round(Math.min(capLimit, (Math.abs(salarySaved) / 100) * rate) * 10) / 10;
      if (pen >= 0.5) {
        delta -= pen;
        notes.push(`-${pen.toFixed(1)} Tight budget resists +${fmtK(Math.abs(salarySaved))} payroll`);
      }
    }
  }

  // 2. Mid-season expiring veteran dump
  if (
    partnerProfile.isMidseason &&
    (partnerProfile.strategy === 'rebuild_5y' ||
      (partnerProfile.rank >= 8 && partnerProfile.strategy !== 'win_now') ||
      partnerProfile.desperation >= 2)
  ) {
    const expiringCount = outgoing.filter(
      (p) =>
        p.contract.exp <= state.season &&
        p.age >= 24 &&
        p.contract.amount >= 250 &&
        !p.cornerstone
    ).length;
    if (expiringCount > 0) {
      const expBonus = Math.round(
        Math.min(7, expiringCount * (2.2 + partnerProfile.desperation * 1.1)) * 10
      ) / 10;
      delta += expBonus;
      notes.push(`+${expBonus.toFixed(1)} Moving expiring vet mid-season`);
    }
  }

  // 3. Role need / Outlook goal fit (skip for equal-or-worse 1-for-1 baseline trades)
  const skipNeed =
    incoming.length === 1 &&
    outgoing.length === 1 &&
    incoming[0].ratings.ovr <= outgoing[0].ratings.ovr &&
    incoming[0].ratings.pot <= outgoing[0].ratings.pot &&
    (partnerProfile.strategy === 'balanced' || incoming[0].role === outgoing[0].role);

  if (!skipNeed && partnerProfile.needRoles.length > 0) {
    const starters = getTeamStarters(state.players, partnerProfile.tid);
    for (const p of incoming) {
      if (!partnerProfile.needRoles.includes(p.role)) continue;
      const roleIdx = ROLES.indexOf(p.role);
      const curStarter = roleIdx >= 0 ? starters[roleIdx] : undefined;
      const curEff = curStarter
        ? Math.round(curStarter.ratings.ovr * getRoleFitMultiplier(curStarter, p.role))
        : 0;
      const minGap = partnerProfile.strategy === 'balanced' ? 3 : 2;
      if (partnerProfile.strategy === 'win_now' || partnerProfile.strategy === 'balanced') {
        if (!curStarter || p.ratings.ovr >= curEff + minGap) {
          const b = Math.round(Math.min(4.5, Math.max(1.5, (p.ratings.ovr - curEff) * 0.45)) * 10) / 10;
          delta += b;
          notes.push(`+${b.toFixed(1)} Fills ${p.role} need`);
        }
      } else if (p.age <= 22 && p.ratings.pot >= 60) {
        const b = Math.round(Math.min(5.0, 2.0 + (p.ratings.pot - 58) * 0.25) * 10) / 10;
        delta += b;
        notes.push(
          `+${b.toFixed(1)} Young ${p.role} fit (${partnerProfile.strategy === 'rebuild_5y' ? 'Rebuild' : 'Retool'})`
        );
      }
    }
  }

  // 4. Starter-hole reluctance (ignored when tanking or dumping salary for budget relief)
  const ignoringStarterHole =
    partnerProfile.strategy === 'rebuild_5y' ||
    (partnerProfile.desperation >= 2 && salarySaved >= 100);
  if (!ignoringStarterHole) {
    const outgoingIds = new Set(outgoing.map((p) => p.pid));
    const remainingRoster = state.players.filter(
      (p) => p.tid === partnerProfile.tid && !outgoingIds.has(p.pid)
    );
    for (const p of outgoing) {
      if (p.rosterSlot >= 5 || p.tradeRequested) continue;
      const slotRole = ROLES[p.rosterSlot] ?? p.role;
      const getsRoleBack = incoming.some(
        (inc) => inc.role === slotRole || inc.secondaryRole === slotRole
      );
      const hasBackup = remainingRoster.some(
        (r) => r.role === slotRole || r.secondaryRole === slotRole
      );
      if (!getsRoleBack && !hasBackup) {
        const pen = partnerProfile.strategy === 'win_now' ? 6.5 : 4.5;
        delta -= pen;
        notes.push(`-${pen.toFixed(1)} Leaves ${slotRole} starter hole (no backup)`);
      }
    }
  }

  return { delta: Math.round(delta * 10) / 10, notes };
}

/**
 * BBGM-style "What Would Make This Work?" counter-offer generator!
 * Given a user's proposed trade (typically declined), finds up to 3 rational adjustments
 * that the AI partner (based on its franchise strategy, cap pressure, and needs) WOULD accept.
 */
export function findTradeCounterOffers(
  state: LeagueState,
  userTid: number,
  partnerTid: number,
  userGivesPids: number[],
  partnerGivesPids: number[]
): TradeCounterOffer[] {
  const partner = state.teams.find((t) => t.tid === partnerTid);
  if (!partner) return [];
  const profile = getTeamTradeProfile(state, partnerTid);
  const strategy = profile.strategy;

  const competitive = Boolean(state.settings.toughRivals);
  const ratio = tradeAcceptRatio(state);

  const userRoster = state.players.filter((p) => p.tid === userTid);
  const partnerRoster = state.players.filter((p) => p.tid === partnerTid);

  const partnerOut = partnerRoster.filter((p) => partnerGivesPids.includes(p.pid));
  const userOut = userRoster.filter((p) => userGivesPids.includes(p.pid));

  const outVal = partnerOut.reduce((s, p) => s + calcTradeValue(p, strategy, true, competitive), 0);
  const inVal = userOut.reduce((s, p) => s + calcTradeValue(p, strategy, false, competitive), 0);
  const baseCtx = calcTradeContextAdjustment(state, profile, userOut, partnerOut);

  const targetNeeded = outVal * (ratio + 0.001);
  const gap = Math.max(0, targetNeeded - (inVal + baseCtx.delta));

  // Never suggest a deal the league would then refuse
  const isLegal = (userPids: number[], partnerPids: number[]) =>
    isTradeCapOk(state, userTid, partnerTid, userPids, partnerPids) &&
    isTradeRosterOk(state, partnerTid, userPids.length, partnerPids.length);

  const accepts = (userPids: number[], partnerPids: number[]) => {
    if (!isLegal(userPids, partnerPids)) return false;
    const uPlayers = userRoster.filter((p) => userPids.includes(p.pid));
    const pPlayers = partnerRoster.filter((p) => partnerPids.includes(p.pid));
    const uVal = uPlayers.reduce((s, p) => s + calcTradeValue(p, strategy, false, competitive), 0);
    const pVal = pPlayers.reduce((s, p) => s + calcTradeValue(p, strategy, true, competitive), 0);
    const ctx = calcTradeContextAdjustment(state, profile, uPlayers, pPlayers);
    return Math.round((uVal + ctx.delta) * 10) / 10 >= Math.round(pVal * 10) / 10 * ratio;
  };

  const vacatedRoles = new Set<Role>(
    partnerOut.filter((p) => p.rosterSlot < 5).map((p) => ROLES[p.rosterSlot] ?? p.role)
  );
  const availableUserPlayers = userRoster
    .filter((p) => !userGivesPids.includes(p.pid))
    .map((p) => ({
      player: p,
      val: calcTradeValue(p, strategy, false, competitive),
      fillsVacated:
        vacatedRoles.has(p.role) || (p.secondaryRole ? vacatedRoles.has(p.secondaryRole) : false),
    }))
    .sort((a, b) => {
      if (profile.desperation >= 2) {
        const diff = a.player.contract.amount - b.player.contract.amount;
        if (Math.abs(diff) >= 100) return diff;
      }
      if (profile.strategy !== 'rebuild_5y' && a.fillsVacated !== b.fillsVacated) {
        return a.fillsVacated ? -1 : 1;
      }
      return Math.abs(a.val - gap) - Math.abs(b.val - gap);
    });

  const offers: TradeCounterOffer[] = [];

  // Option 1 & 2: Add a single user player that bridges the value gap cleanly
  for (const cand of availableUserPlayers) {
    if (offers.length >= 2) break;
    const userPids = [...userGivesPids, cand.player.pid];
    if (cand.val <= gap * 2.5 + 30 && accepts(userPids, partnerGivesPids)) {
      const ctx = calcTradeContextAdjustment(
        state,
        profile,
        userRoster.filter((p) => userPids.includes(p.pid)),
        partnerOut
      );
      offers.push({
        label: `Add ${cand.player.ign} (${cand.player.role}, ${cand.player.ratings.ovr} OVR)`,
        userGivesPids: userPids,
        partnerGivesPids: [...partnerGivesPids],
        reason:
          ctx.notes.length > 0
            ? `${partner.abbrev} (${profile.stanceLabel}) likes ${cand.player.ign} — ${ctx.notes[0]}.`
            : `${partner.abbrev} (${strategy.replace(/_/g, ' ')}) likes adding ${cand.player.ign} (+${cand.val} value).`,
      });
    }
  }

  // Option 3: If user is asking for multiple players from partner, suggest dropping the smallest piece
  if (partnerGivesPids.length >= 2) {
    const sortedPartnerOut = [...partnerOut].sort(
      (a, b) => calcTradeValue(a, strategy, true, competitive) - calcTradeValue(b, strategy, true, competitive)
    );
    const dropped = sortedPartnerOut[0];
    const reducedPids = partnerGivesPids.filter((id) => id !== dropped.pid);
    if (accepts(userGivesPids, reducedPids)) {
      offers.push({
        label: `Remove ${dropped.ign} from ${partner.abbrev}'s side`,
        userGivesPids: [...userGivesPids],
        partnerGivesPids: reducedPids,
        reason: `Keeping ${dropped.ign} brings the value close enough for ${partner.abbrev} to accept.`,
      });
    }
  }

  // Fallback Option: package the user's top 2-4 available assets if the gap is huge (e.g. a superstar)
  if (offers.length === 0) {
    const topByVal = [...availableUserPlayers].sort((a, b) => b.val - a.val);
    for (let size = 2; size <= Math.min(4, topByVal.length); size++) {
      const pack = topByVal.slice(0, size);
      const userPids = [...userGivesPids, ...pack.map((c) => c.player.pid)];
      if (!accepts(userPids, partnerGivesPids)) continue;
      const names = pack.map((c) => c.player.ign).join(' + ');
      offers.push({
        label: `Add ${names}`,
        userGivesPids: userPids,
        partnerGivesPids: [...partnerGivesPids],
        reason: `A blockbuster package of ${names} meets ${partner.abbrev}'s price.`,
      });
      break;
    }
  }

  return offers;
}

/**
 * Anti-Waste Star Ambition System:
 * Updates player happiness & triggers trade requests when stars (OVR >= 63) are trapped
 * on struggling bottom-tier teams so generational talent doesn't waste their prime!
 */
export function evaluateStarAmbition(state: LeagueState): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const teamMap = new Map(state.teams.map((t) => [t.tid, t]));

  for (const p of state.players) {
    if (p.tid < 0) {
      p.tradeRequested = false;
      p.happiness = 65;
      delete p.moodLift;
      continue;
    }

    const team = teamMap.get(p.tid);
    if (!team) continue;
    const gp = team.wins + team.losses;
    const winPct = gp > 0 ? team.wins / gp : 0.5;
    const isStarter = p.rosterSlot < 5;

    let happy = 60 + (winPct - 0.5) * 65 + (isStarter ? 10 : -14);
    if (p.ratings.ovr >= 63 && winPct < 0.42) {
      // Stars hate missing playoffs on bad rosters
      happy -= 18;
    }
    if (p.archetype === 'mercenary' && winPct < 0.5) {
      happy -= 12;
    }

    // A narrow award miss still stings the season after
    if (p.snubbedSeason !== undefined && state.season - p.snubbedSeason <= 1) happy -= 12;

    happy += moodFromMemories(p) + fadingLift(p);

    p.happiness = Math.max(5, Math.min(100, Math.round(happy)));

    const prevRequested = Boolean(p.tradeRequested);
    const shouldRequest =
      gp >= 10 &&
      p.ratings.ovr >= 63 &&
      winPct <= 0.36 &&
      p.happiness <= 35;

    if (shouldRequest && !prevRequested) {
      p.tradeRequested = true;
      const ev: TimelineEvent = {
        id: `trq-${state.season}-${state.day}-${p.pid}`,
        season: state.season,
        day: state.day,
        type: 'trade',
        text: `TRADE REQUEST: Star ${p.role} ${p.ign} (${p.ratings.ovr} OVR) is frustrated with ${team.name}'s ${team.wins}-${team.losses} record and wants a move to a contender!`,
        pids: [p.pid],
        tids: [team.tid],
      };
      p.storyline.push(ev);
      events.push(ev);
    } else if (winPct >= 0.55 || p.happiness >= 65) {
      p.tradeRequested = false;
    }
  }

  return events;
}
