import {
  LeagueState,
  Player,
  TeamStrategy,
  TimelineEvent,
} from '../types';
import { calcPlayerValue, calcTeamOvr, effectiveRating, getTeamStarters } from './ratings';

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

export function refreshAllTeamStrategies(state: LeagueState): void {
  for (const t of state.teams) {
    t.strategy = computeTeamStrategy(state, t.tid);
  }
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
  isOutgoingForOwner = false
): number {
  const base = calcPlayerValue(player);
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

  const userRoster = state.players.filter((p) => p.tid === userTid);
  const partnerRoster = state.players.filter((p) => p.tid === partnerTid);

  const partnerOut = partnerRoster.filter((p) => partnerGivesPids.includes(p.pid));
  const userOut = userRoster.filter((p) => userGivesPids.includes(p.pid));

  const outVal = partnerOut.reduce((s, p) => s + calcStrategyAdjustedValue(p, strategy, true), 0);
  const inVal = userOut.reduce((s, p) => s + calcStrategyAdjustedValue(p, strategy, false), 0);

  const targetNeeded = outVal * 0.94;
  const gap = targetNeeded - inVal;
  if (gap <= 0) return [];

  const availableUserPlayers = userRoster
    .filter((p) => !userGivesPids.includes(p.pid))
    .map((p) => ({
      player: p,
      val: calcStrategyAdjustedValue(p, strategy, false),
    }))
    .sort((a, b) => Math.abs(a.val - gap) - Math.abs(b.val - gap));

  const offers: TradeCounterOffer[] = [];

  // Option 1 & 2: Add a single user player that bridges the value gap cleanly
  for (const cand of availableUserPlayers) {
    if (offers.length >= 2) break;
    if (inVal + cand.val >= targetNeeded && cand.val <= gap * 2.2 + 25) {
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
      (a, b) => calcStrategyAdjustedValue(a, strategy, true) - calcStrategyAdjustedValue(b, strategy, true)
    );
    const dropped = sortedPartnerOut[0];
    const reducedOut = outVal - calcStrategyAdjustedValue(dropped, strategy, true);
    if (inVal >= reducedOut * 0.94) {
      offers.push({
        label: `Remove ${dropped.ign} from ${partner.abbrev}'s side`,
        userGivesPids: [...userGivesPids],
        partnerGivesPids: partnerGivesPids.filter((id) => id !== dropped.pid),
        reason: `Keeping ${dropped.ign} brings the value close enough for ${partner.abbrev} to accept.`,
      });
    }
  }

  // Fallback Option: Add user's top 2 available assets if gap is huge (e.g. trading for an 80-OVR superstar)
  if (offers.length === 0 && availableUserPlayers.length >= 2) {
    const topByVal = [...availableUserPlayers].sort((a, b) => b.val - a.val);
    const a = topByVal[0];
    const b = topByVal[1];
    if (inVal + a.val + b.val >= targetNeeded) {
      offers.push({
        label: `Add ${a.player.ign} + ${b.player.ign}`,
        userGivesPids: [...userGivesPids, a.player.pid, b.player.pid],
        partnerGivesPids: [...partnerGivesPids],
        reason: `A blockbuster package featuring ${a.player.ign} and ${b.player.ign} meets ${partner.abbrev}'s price.`,
      });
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
