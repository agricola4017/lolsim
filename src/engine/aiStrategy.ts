import {
  LeagueState,
  Player,
  TeamStrategy,
  TimelineEvent,
} from '../types';
import { calcPlayerValue, calcTeamOvr, effectiveRating, getTeamStarters } from './ratings';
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
  if (strategy === 'win_now') return ovr >= 50 || (age <= 21 && pot >= 62);
  if (strategy === 'rebuild_5y') {
    return (age <= 23 && (ovr >= 46 || pot >= 58)) || (age <= 26 && ovr >= 52);
  }
  if (strategy === 'retool_2_3y') return (age <= 27 && ovr >= 49) || (age <= 22 && pot >= 58);
  return ovr >= 49 || (age <= 21 && pot >= 60);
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

/**
 * BBGM-style "What Would Make This Work?" counter-offer generator!
 * Given a user's proposed trade (typically declined), finds up to 3 rational adjustments
 * that the AI partner (based on its franchise strategy) WOULD accept right now.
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
  const strategy = partner.strategy ?? computeTeamStrategy(state, partnerTid);

  const competitive = Boolean(state.settings.toughRivals);
  const ratio = tradeAcceptRatio(state);

  const userRoster = state.players.filter((p) => p.tid === userTid);
  const partnerRoster = state.players.filter((p) => p.tid === partnerTid);

  const partnerOut = partnerRoster.filter((p) => partnerGivesPids.includes(p.pid));
  const userOut = userRoster.filter((p) => userGivesPids.includes(p.pid));

  const outVal = partnerOut.reduce((s, p) => s + calcTradeValue(p, strategy, true, competitive), 0);
  const inVal = userOut.reduce((s, p) => s + calcTradeValue(p, strategy, false, competitive), 0);

  const targetNeeded = outVal * (ratio + 0.01);
  const gap = targetNeeded - inVal;

  // Never suggest a deal the league would then refuse
  const isLegal = (userPids: number[], partnerPids: number[]) =>
    isTradeCapOk(state, userTid, partnerTid, userPids, partnerPids) &&
    isTradeRosterOk(state, partnerTid, userPids.length, partnerPids.length);

  const availableUserPlayers = userRoster
    .filter((p) => !userGivesPids.includes(p.pid))
    .map((p) => ({
      player: p,
      val: calcTradeValue(p, strategy, false, competitive),
    }))
    .sort((a, b) => Math.abs(a.val - gap) - Math.abs(b.val - gap));

  const offers: TradeCounterOffer[] = [];

  // Option 1 & 2: Add a single user player that bridges the value gap cleanly
  for (const cand of availableUserPlayers) {
    if (offers.length >= 2) break;
    if (
      inVal + cand.val >= targetNeeded &&
      cand.val <= gap * 2.2 + 25 &&
      isLegal([...userGivesPids, cand.player.pid], partnerGivesPids)
    ) {
      offers.push({
        label: `Add ${cand.player.ign} (${cand.player.role}, ${cand.player.ratings.ovr} OVR)`,
        userGivesPids: [...userGivesPids, cand.player.pid],
        partnerGivesPids: [...partnerGivesPids],
        reason: `${partner.abbrev} (${strategy.replace(/_/g, ' ')}) likes adding ${cand.player.ign} (+${cand.val} value).`,
      });
    }
  }

  // Option 3: If user is asking for multiple players from partner, suggest dropping the smallest piece
  if (partnerGivesPids.length >= 2) {
    const sortedPartnerOut = [...partnerOut].sort(
      (a, b) => calcTradeValue(a, strategy, true, competitive) - calcTradeValue(b, strategy, true, competitive)
    );
    const dropped = sortedPartnerOut[0];
    const reducedOut = outVal - calcTradeValue(dropped, strategy, true, competitive);
    const reducedPids = partnerGivesPids.filter((id) => id !== dropped.pid);
    if (
      inVal >= reducedOut * (ratio + 0.01) &&
      isLegal(userGivesPids, reducedPids)
    ) {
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
      if (inVal + pack.reduce((s, c) => s + c.val, 0) < targetNeeded) continue;
      if (!isLegal(userPids, partnerGivesPids)) continue;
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
