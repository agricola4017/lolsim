import {
  FreeAgencyState,
  LeagueState,
  Player,
  ROLES,
  Role,
  Team,
} from '../types';
import { academyLevel } from './academy';
import { canAfford, hasBudget, spendable } from './budget';
import { cloneState } from './cloneState';
import { bonusTerms } from './contracts';
import { isDraftOpen } from './draft';
import {
  adjustFaTrust,
  DEFAULT_FA_TRUST,
  findComboPartner,
  getContractRequest,
  getFaTrust,
} from './frontOffice';
import {
  importCap,
  importsUnlimited,
  isResident,
  starterImportCount,
} from './imports';
import {
  autoSortTeamRosterInPlace,
  getTeamPayroll,
  NEW_ARRIVAL_SLOT,
} from './league';
import { remember } from './memories';
import { calcTeamOvr } from './ratings';
import { rivalInterest } from './rivalClubs';
import { potEstimate } from './scouting';
import { askingPrice } from './storyline';

export const FA_WINDOW_DAYS = 5;
export const MAX_FA_PROMISES = 3;
export const SCOUT_ADVISOR_COST = 150;
export const PROMISE_REVOKE_TRUST = -10;
export const PROMISE_ABANDON_TRUST = -15;
export const PROMISE_ABANDON_CAP = -30;
export const PROMISE_KEPT_TRUST = 4;

const MAX_DAILY_LOG = 14;

export interface ClubAppeal {
  contenderRank: number;
  teamOvr: number;
  prestigeBase: number;
  devBase: number;
  prestigeLabel: string;
  devLabel: string;
}

export interface SigningChanceInfo {
  chance: number;
  trust: number;
  prestigeBonus: number;
  devBonus: number;
  reasons: string[];
}

export interface RosterProjection {
  currentTeamOvr: number;
  projectedTeamOvr: number;
  ovrDelta: number;
  currentRank: number;
  projectedRank: number;
  rankDelta: number;
  totalCost: number;
  projectedPayroll: number;
  projectedCapSpace: number;
  projectedSpendable: number;
  projectedRosterSize: number;
  currentStarterImports: number;
  projectedStarterImports: number;
  fitsCap: boolean;
  fitsBudget: boolean;
  fitsImports: boolean;
  remainingHoles: Role[];
  duplicateRoles: Role[];
  projectedStarters: Player[];
}

export interface PrevSeasonMetrics {
  season: number;
  gp: number;
  wins: number;
  losses: number;
  kda: number;
  dpm: number;
  csm: number;
  impact?: number;
}

export interface AdvisorIdea {
  id: string;
  tag: string;
  title: string;
  detail: string;
  pids: number[];
  actionLabel?: string;
}

function pushFaLog(fa: FreeAgencyState, text: string): void {
  fa.dailyLog = [text, ...(fa.dailyLog ?? [])].slice(0, MAX_DAILY_LOG);
}

/** Open the 5-day Free Agency window at the start of FREE_AGENCY. Mutates state. */
export function openFreeAgencyWindow(state: LeagueState): void {
  state.freeAgency = {
    season: state.season,
    day: 1,
    totalDays: FA_WINDOW_DAYS,
    signedToday: false,
    promises: [],
    declinedToday: [],
    dailyLog: [],
  };
}

export const isMultiDayFaActive = (state: LeagueState): boolean =>
  state.phase === 'FREE_AGENCY' &&
  state.freeAgency?.season === state.season &&
  !state.settings.spectatorMode;

export function canSignFreeAgentToday(
  state: LeagueState
): { ok: boolean; reason?: string } {
  if (!isMultiDayFaActive(state)) return { ok: true };
  const fa = state.freeAgency!;
  if (!fa.signedToday) return { ok: true };
  const rosterCount = state.players.filter((p) => p.tid === state.userTid).length;
  if (fa.day >= fa.totalDays && rosterCount < 5) return { ok: true };
  return {
    ok: false,
    reason:
      fa.day < fa.totalDays
        ? `You already used today’s signing (FA Day ${fa.day}/${fa.totalDays}). Advance to Day ${fa.day + 1} to sign another player.`
        : `You already signed a player on the final day of Free Agency (FA Day ${fa.day}/${fa.totalDays}).`,
  };
}

export function makeFaPromise(
  state: LeagueState,
  pid: number
): { ok: boolean; error?: string; state: LeagueState } {
  if (!isMultiDayFaActive(state)) {
    return { ok: false, error: 'Verbal promises are only available during Free Agency.', state };
  }
  const fa = state.freeAgency!;
  const player = state.players.find((p) => p.pid === pid);
  if (!player || player.tid !== -1) {
    return { ok: false, error: 'Player is not an available free agent.', state };
  }
  if (isDraftOpen(state) && state.draft!.pool.includes(pid)) {
    return { ok: false, error: `${player.ign} is in the rookie draft.`, state };
  }
  if (player.refusesTid === state.userTid) {
    return { ok: false, error: `${player.ign} won’t take your call after a broken promise.`, state };
  }
  if (fa.promises.some((pr) => pr.pid === pid)) {
    return { ok: false, error: `You already made a verbal promise to ${player.ign}.`, state };
  }
  if (fa.promises.length >= MAX_FA_PROMISES) {
    return { ok: false, error: `You can hold at most ${MAX_FA_PROMISES} verbal promises at once.`, state };
  }

  const next = cloneState(state);
  const nextFa = next.freeAgency!;
  nextFa.promises.push({ pid, dayMade: nextFa.day });
  pushFaLog(
    nextFa,
    `Day ${nextFa.day}: Promised ${player.ign} a contract offer (not guaranteed against rival bids).`
  );
  return { ok: true, state: next };
}

export function breakFaPromise(
  state: LeagueState,
  pid: number
): { ok: boolean; error?: string; state: LeagueState } {
  if (!isMultiDayFaActive(state)) {
    return { ok: false, error: 'No active Free Agency window.', state };
  }
  if (!state.freeAgency!.promises.some((pr) => pr.pid === pid)) {
    return { ok: false, error: 'No active promise for this player.', state };
  }
  const next = cloneState(state);
  const nextFa = next.freeAgency!;
  const player = next.players.find((p) => p.pid === pid);
  const userTeam = next.teams.find((t) => t.tid === next.userTid)!;
  nextFa.promises = nextFa.promises.filter((pr) => pr.pid !== pid);
  const trust = adjustFaTrust(userTeam, PROMISE_REVOKE_TRUST);
  if (player) {
    remember(next, player, {
      id: `fa-revoke-${next.season}-${pid}`,
      good: false,
      weight: 2,
      text: `You pulled back your Free Agency promise to me (${next.season}).`,
    });
    const text = `${userTeam.name} withdrew its verbal promise to ${player.ign} (FA Trust ${trust}/100).`;
    pushFaLog(nextFa, `Day ${nextFa.day}: ${text}`);
    next.events.push({
      id: `fa-revoke-${next.season}-${nextFa.day}-${pid}`,
      season: next.season,
      day: next.day,
      type: 'league',
      text,
      pids: [pid],
      tids: [userTeam.tid],
    });
  }
  return { ok: true, state: next };
}

/** Clear an active verbal promise without trust penalty when an AI rival poaches the FA. */
export function clearPoachedPromise(state: LeagueState, pid: number, rivalName: string): void {
  const fa = state.freeAgency;
  if (!fa || fa.season !== state.season) return;
  if (!fa.promises.some((pr) => pr.pid === pid)) return;
  const player = state.players.find((p) => p.pid === pid);
  fa.promises = fa.promises.filter((pr) => pr.pid !== pid);
  pushFaLog(
    fa,
    `Day ${fa.day}: ${rivalName} swooped in and signed ${player?.ign ?? 'your target'} despite your verbal promise!`
  );
}

/** Resolve fulfilled FA promise upon signing during multi-day FA. Mutates state. */
export function honorFaPromiseOnSign(state: LeagueState, team: Team, player: Player): void {
  const fa = state.freeAgency;
  if (!fa || fa.season !== state.season) return;
  if (!fa.promises.some((pr) => pr.pid === player.pid)) return;
  fa.promises = fa.promises.filter((pr) => pr.pid !== player.pid);
  const trust = adjustFaTrust(team, PROMISE_KEPT_TRUST);
  pushFaLog(fa, `Day ${fa.day}: Kept your verbal promise and signed ${player.ign} (FA Trust ${trust}/100).`);
}

/** Settle any still-unsigned verbal promises as Free Agency closes. Mutates state. */
export function settleFreeAgencyPromises(state: LeagueState): void {
  const fa = state.freeAgency;
  if (!fa) return;
  if (fa.season === state.season && !state.settings.spectatorMode) {
    const userTeam = state.teams.find((t) => t.tid === state.userTid);
    if (userTeam) {
      let totalPenalty = 0;
      for (const pr of fa.promises) {
        const player = state.players.find((p) => p.pid === pr.pid);
        if (!player || player.tid !== -1) continue;
        const step = Math.max(PROMISE_ABANDON_CAP - totalPenalty, PROMISE_ABANDON_TRUST);
        if (step < 0) {
          adjustFaTrust(userTeam, step);
          totalPenalty += step;
        }
        remember(state, player, {
          id: `fa-abandon-${state.season}-${player.pid}`,
          good: false,
          weight: 3,
          text: `You promised to sign me in Free Agency and left me hanging (${state.season}).`,
        });
        state.events.push({
          id: `fa-abandon-${state.season}-${player.pid}`,
          season: state.season,
          day: state.day,
          type: 'league',
          text: `${userTeam.name} left its verbal promise to ${player.ign} unsigned as Free Agency closed.`,
          pids: [player.pid],
          tids: [userTeam.tid],
        });
      }
    }
  }
  delete state.freeAgency;
}

export function computeClubAppeal(state: LeagueState, tid: number): ClubAppeal {
  const team = state.teams.find((t) => t.tid === tid)!;
  const ovrs = state.teams.map((t) => ({ tid: t.tid, ovr: calcTeamOvr(state.players, t.tid) }));
  const mine = ovrs.find((x) => x.tid === tid)?.ovr ?? 0;
  const contenderRank = 1 + ovrs.filter((x) => x.ovr > mine).length;
  const lastResult = team.history[team.history.length - 1]?.playoffResult ?? '';
  const isFinalist = lastResult === 'Champion' || lastResult === 'Finals';

  let prestigeBase =
    contenderRank <= 2 ? 18 : contenderRank <= 4 ? 12 : contenderRank <= 6 ? 6 : 0;
  if (isFinalist) prestigeBase += 7;

  const acadLv = academyLevel(state, tid);
  const devFocus =
    (tid === state.userTid && state.owner?.meeting?.aim === 'build') ||
    team.strategy === 'rebuild_5y' ||
    (team.choices?.season === state.season && team.choices.staff === 'grow');
  const hasMentor = state.players.some(
    (p) => p.tid === tid && p.age >= 25 && p.ratings.ovr >= 58
  );
  let devBase = acadLv >= 3 ? 12 : acadLv >= 2 ? 6 : 0;
  if (devFocus) devBase += 8;
  if (hasMentor) devBase += 5;

  const prestigeLabel =
    contenderRank <= 2
      ? 'Title contender'
      : contenderRank <= 4
        ? 'Top-4 club'
        : contenderRank <= 6
          ? 'Playoff hopeful'
          : 'Rebuilding club';
  const devLabel =
    devBase >= 20
      ? 'Elite development'
      : devBase >= 12
        ? 'Strong development'
        : devBase >= 6
          ? 'Solid academy'
          : 'Basic development';

  return {
    contenderRank,
    teamOvr: mine,
    prestigeBase,
    devBase,
    prestigeLabel,
    devLabel,
  };
}

/**
 * Odds (15..100%) that a free agent will accept the user's offer.
 * At FA Trust >= 70 there is zero penalty (100%, no RNG consumed).
 */
export function faSigningChance(state: LeagueState, player: Player): SigningChanceInfo {
  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const trust = getFaTrust(userTeam);
  const appeal = computeClubAppeal(state, state.userTid);
  const reasons: string[] = [];

  if (trust >= 70) {
    return { chance: 100, trust, prestigeBonus: 0, devBonus: 0, reasons };
  }

  const trustDrop = Math.round((70 - trust) * (player.ratings.ovr >= 63 ? 0.9 : 0.7));
  const prestigeBonus = Math.round(appeal.prestigeBase * (player.age >= 22 ? 1.2 : 0.6));
  const devBonus = Math.round(
    appeal.devBase * (player.age <= 22 || player.ratings.pot - player.ratings.ovr >= 8 ? 1.25 : 0.5)
  );
  const chance = Math.max(15, Math.min(100, 100 - trustDrop + prestigeBonus + devBonus));

  reasons.push(`Low FA Trust (${trust}/100): -${trustDrop}%`);
  if (prestigeBonus > 0) reasons.push(`${appeal.prestigeLabel} (#${appeal.contenderRank}): +${prestigeBonus}%`);
  if (devBonus > 0) reasons.push(`${appeal.devLabel}: +${devBonus}%`);
  return { chance, trust, prestigeBonus, devBonus, reasons };
}

/** Probability [0.20..0.80] that a verbally promised FA turns down a rival club to wait on you. */
export function promiseHoldChance(
  state: LeagueState,
  _player: Player,
  rivalGain: number
): number {
  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const trust = getFaTrust(userTeam);
  const appeal = computeClubAppeal(state, state.userTid);
  const appealBoost = Math.min(0.2, (appeal.prestigeBase + appeal.devBase) * 0.005);
  const rivalPull = Math.min(0.2, Math.max(0, (rivalGain - 5) * 0.02));
  return Math.max(0.2, Math.min(0.8, 0.25 + (trust / 100) * 0.4 + appealBoost - rivalPull));
}

/** Project team OVR, analyst rank, cap, cash, imports, and role holes after signing target FAs. */
export function projectRosterWithTargets(
  state: LeagueState,
  addPids: number[],
  opts: { bonusDeals?: boolean } = {}
): RosterProjection {
  const tid = state.userTid;
  const userTeam = state.teams.find((t) => t.tid === tid)!;
  const uniquePids = [...new Set(addPids)];
  const targets = uniquePids
    .map((pid) => state.players.find((p) => p.pid === pid && p.tid === -1))
    .filter((p): p is Player => Boolean(p));

  const currentTeamOvr = calcTeamOvr(state.players, tid);
  const currentOvrs = state.teams.map((t) => ({
    tid: t.tid,
    ovr: calcTeamOvr(state.players, t.tid),
  }));
  const currentRank = 1 + currentOvrs.filter((x) => x.ovr > currentTeamOvr).length;
  const currentStarterImports = importsUnlimited(state)
    ? 0
    : starterImportCount(state.players, userTeam);

  const curPayroll = getTeamPayroll(state, tid);
  const totalCost = targets.reduce((sum, p) => {
    const ask = askingPrice(state, p).amount;
    if (opts.bonusDeals && hasBudget(state)) {
      return sum + bonusTerms(ask, state.settings.minContract).amount;
    }
    return sum + ask;
  }, 0);

  const simRoster: Player[] = [
    ...state.players.filter((p) => p.tid === tid).map((p) => ({ ...p })),
    ...targets.map((p) => ({
      ...p,
      tid,
      rosterSlot: NEW_ARRIVAL_SLOT,
    })),
  ];
  autoSortTeamRosterInPlace(simRoster, tid, {
    team: userTeam,
    importLimit: importCap(state),
  });
  const projectedStarters = simRoster
    .filter((p) => p.rosterSlot < 5)
    .sort((a, b) => a.rosterSlot - b.rosterSlot);
  const projectedTeamOvr = calcTeamOvr(simRoster, tid);
  const projectedRank = 1 + currentOvrs.filter((x) => x.tid !== tid && x.ovr > projectedTeamOvr).length;
  const projectedStarterImports = importsUnlimited(state)
    ? 0
    : starterImportCount(simRoster, userTeam);

  const { salaryCap, capType } = state.settings;
  const projectedPayroll = curPayroll + totalCost;
  const projectedCapSpace = salaryCap - projectedPayroll;
  const curSpendable = spendable(state, tid);
  const projectedSpendable = hasBudget(state) ? curSpendable - totalCost : Infinity;
  const fitsCap = capType !== 'hard' || projectedPayroll <= salaryCap;
  const fitsBudget =
    !hasBudget(state) ||
    projectedSpendable >= 0 ||
    (simRoster.length <= 5 && totalCost <= state.settings.minContract * 2 * targets.length);
  const fitsImports = importsUnlimited(state) || projectedStarterImports <= importCap(state);

  const remainingHoles = ROLES.filter(
    (role) => !simRoster.some((p) => p.role === role || p.secondaryRole === role)
  );
  const roleCounts = new Map<Role, number>();
  for (const p of targets) {
    roleCounts.set(p.role, (roleCounts.get(p.role) ?? 0) + 1);
  }
  const duplicateRoles = [...roleCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([role]) => role);

  return {
    currentTeamOvr,
    projectedTeamOvr,
    ovrDelta: projectedTeamOvr - currentTeamOvr,
    currentRank,
    projectedRank,
    rankDelta: currentRank - projectedRank,
    totalCost,
    projectedPayroll,
    projectedCapSpace,
    projectedSpendable,
    projectedRosterSize: simRoster.length,
    currentStarterImports,
    projectedStarterImports,
    fitsCap,
    fitsBudget,
    fitsImports,
    remainingHoles,
    duplicateRoles,
    projectedStarters,
  };
}

/** Regular-season performance metrics from the player's most recent completed season. */
export function getPrevSeasonMetrics(
  state: LeagueState,
  player: Player
): PrevSeasonMetrics | undefined {
  const targetSeason =
    state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY'
      ? state.season
      : state.season - 1;
  const lines = player.stats.filter(
    (s) => !s.playoffs && s.season === targetSeason && s.gp > 0
  );
  if (lines.length === 0) return undefined;

  let gp = 0;
  let wins = 0;
  let losses = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let cs = 0;
  let damage = 0;
  let minutes = 0;
  let impactGp = 0;
  let impactSum = 0;
  for (const s of lines) {
    gp += s.gp;
    wins += s.wins;
    losses += s.losses;
    kills += s.kills;
    deaths += s.deaths;
    assists += s.assists;
    cs += s.cs;
    damage += s.damage;
    minutes += s.minutes;
    if (s.impactGp && s.impactSum !== undefined) {
      impactGp += s.impactGp;
      impactSum += s.impactSum;
    }
  }
  if (gp === 0) return undefined;
  const safeMin = Math.max(1, minutes);
  return {
    season: targetSeason,
    gp,
    wins,
    losses,
    kda: Math.round(((kills + assists) / Math.max(1, deaths)) * 10) / 10,
    dpm: Math.round(damage / safeMin),
    csm: Math.round((cs / safeMin) * 10) / 10,
    impact: impactGp > 0 ? Math.round(impactSum / impactGp) : undefined,
  };
}

/** Paid Scout Advisor is included for free without a budget or at Academy Level 3. */
export function hasScoutAdvisor(state: LeagueState): boolean {
  if (!hasBudget(state)) return true;
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team) return false;
  return (
    team.scoutAdvisorSeason === state.season ||
    academyLevel(state, state.userTid) >= 3
  );
}

export function hireScoutAdvisor(
  state: LeagueState
): { ok: boolean; error?: string; state: LeagueState } {
  if (hasScoutAdvisor(state)) {
    return { ok: false, error: 'Scout Advisor is already active for this season.', state };
  }
  if (!canAfford(state, state.userTid, SCOUT_ADVISOR_COST)) {
    return { ok: false, error: `Not enough cash ($${SCOUT_ADVISOR_COST}K needed).`, state };
  }
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === next.userTid)!;
  team.cash -= SCOUT_ADVISOR_COST;
  team.scoutAdvisorSeason = next.season;
  return { ok: true, state: next };
}

/** Deterministic, zero-RNG scouting recommendations for Free Agency. */
export function buildAdvisorBrief(
  state: LeagueState,
  cartPids: number[] = []
): AdvisorIdea[] {
  const ideas: AdvisorIdea[] = [];
  const draftOpen = isDraftOpen(state);
  const draftPool = draftOpen ? new Set(state.draft!.pool) : undefined;
  const userTeam = state.teams.find((t) => t.tid === state.userTid)!;
  const pool = state.players
    .filter((p) => p.tid === -1 && !draftPool?.has(p.pid) && p.refusesTid !== state.userTid)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr || a.pid - b.pid);

  if (pool.length === 0) return ideas;

  const evalPool = pool.slice(0, 35).map((p) => {
    const proj = projectRosterWithTargets(state, [p.pid]);
    const ask = askingPrice(state, p).amount;
    const pot = potEstimate(state, p);
    const metrics = getPrevSeasonMetrics(state, p);
    const req = getContractRequest(state, p);
    return { p, proj, ask, pot, metrics, req };
  });

  const affordable = evalPool.filter(
    (x) => x.proj.fitsCap && x.proj.fitsBudget && x.proj.fitsImports
  );

  // 1. Top immediate upgrade / hole fix
  const topUpgrade = [...affordable].sort(
    (a, b) =>
      b.proj.ovrDelta - a.proj.ovrDelta ||
      b.proj.rankDelta - a.proj.rankDelta ||
      a.ask - b.ask
  )[0];
  if (topUpgrade && (topUpgrade.proj.ovrDelta > 0 || topUpgrade.proj.remainingHoles.length === 0)) {
    const { p, proj, ask } = topUpgrade;
    const rankStr =
      proj.rankDelta > 0
        ? ` · Rank #${proj.currentRank} → #${proj.projectedRank}`
        : ` · Rank #${proj.projectedRank}`;
    ideas.push({
      id: `upgrade-${p.pid}`,
      tag: 'Top Upgrade',
      title: `Target ${p.ign} (${p.role}, ${p.ratings.ovr} OVR)`,
      detail: `$${ask}K/yr · Team OVR ${proj.currentTeamOvr} → ${proj.projectedTeamOvr} (${proj.ovrDelta >= 0 ? '+' : ''}${proj.ovrDelta})${rankStr}.`,
      pids: [p.pid],
      actionLabel: 'Add to cart',
    });
  }

  // 2. Best value / development target
  const valuePick = [...affordable]
    .filter(
      (x) =>
        x.p.pid !== topUpgrade?.p.pid &&
        ((x.p.age <= 22 && x.pot >= 62) || (x.metrics?.impact ?? 0) >= 105)
    )
    .sort((a, b) => {
      const scoreA = (a.pot - a.p.ratings.ovr) * 1.4 + ((a.metrics?.impact ?? 100) - 95) - a.ask * 0.015;
      const scoreB = (b.pot - b.p.ratings.ovr) * 1.4 + ((b.metrics?.impact ?? 100) - 95) - b.ask * 0.015;
      return scoreB - scoreA;
    })[0];
  if (valuePick) {
    const { p, pot, ask, metrics } = valuePick;
    const why =
      metrics?.impact && metrics.impact >= 105
        ? `Last yr ${metrics.impact} Impact (${metrics.kda} KDA)`
        : `Age ${p.age}, ${pot} POT est.`;
    ideas.push({
      id: `value-${p.pid}`,
      tag: 'Value & Growth',
      title: `Buy low on ${p.ign} (${p.role}, ${p.ratings.ovr} OVR)`,
      detail: `${why} for $${ask}K/yr.`,
      pids: [p.pid],
      actionLabel: 'Add to cart',
    });
  }

  // 3. Best 2-player package / combo deal
  let comboPair: { p1: Player; p2: Player; label: string; proj: RosterProjection } | undefined;
  for (const x of affordable) {
    if (x.req?.kind === 'combo_sign' && x.req.partnerPid) {
      const partner = findComboPartner(state, x.p);
      if (!partner) continue;
      const proj = projectRosterWithTargets(state, [x.p.pid, partner.pid]);
      if (proj.fitsCap && proj.fitsBudget && proj.fitsImports) {
        comboPair = {
          p1: x.p,
          p2: partner,
          label: 'Combo Package',
          proj,
        };
        break;
      }
    }
  }
  if (!comboPair && affordable.length >= 2) {
    const topCands = affordable.slice(0, 10);
    let best: { p1: Player; p2: Player; proj: RosterProjection } | undefined;
    for (let i = 0; i < topCands.length; i++) {
      for (let j = i + 1; j < topCands.length; j++) {
        const a = topCands[i].p;
        const b = topCands[j].p;
        if (a.role === b.role) continue;
        const proj = projectRosterWithTargets(state, [a.pid, b.pid]);
        if (!proj.fitsCap || !proj.fitsBudget || !proj.fitsImports) continue;
        if (
          !best ||
          proj.ovrDelta > best.proj.ovrDelta ||
          (proj.ovrDelta === best.proj.ovrDelta && proj.totalCost < best.proj.totalCost)
        ) {
          best = { p1: a, p2: b, proj };
        }
      }
    }
    if (best && best.proj.ovrDelta > (topUpgrade?.proj.ovrDelta ?? 0)) {
      comboPair = { ...best, label: '2-Player Plan' };
    }
  }
  if (comboPair) {
    const { p1, p2, label, proj } = comboPair;
    ideas.push({
      id: `pkg-${p1.pid}-${p2.pid}`,
      tag: label,
      title: `Pair ${p1.ign} (${p1.role}) + ${p2.ign} (${p2.role})`,
      detail: `Combined $${proj.totalCost}K/yr · Team OVR ${proj.currentTeamOvr} → ${proj.projectedTeamOvr} (${proj.ovrDelta >= 0 ? '+' : ''}${proj.ovrDelta}) · Rank #${proj.currentRank} → #${proj.projectedRank}.`,
      pids: [p1.pid, p2.pid],
      actionLabel: 'Load package to cart',
    });
  }

  // 4. Context-aware tactical next step
  const interest = rivalInterest(state);
  const promised = new Set(state.freeAgency?.promises.map((pr) => pr.pid) ?? []);
  const threatened = cartPids
    .map((pid) => state.players.find((p) => p.pid === pid && p.tid === -1))
    .find((p): p is Player => Boolean(p && !promised.has(p.pid) && (interest.get(p.pid) ?? 0) > 0));
  const trust = getFaTrust(userTeam);
  const growthPromise = (state.promises ?? []).find(
    (pr) => pr.tid === state.userTid && pr.season >= state.season && pr.kind === 'growth_team'
  );
  const comboPromise = (state.promises ?? []).find(
    (pr) =>
      pr.tid === state.userTid &&
      pr.season >= state.season &&
      pr.kind === 'combo_sign' &&
      pr.partnerPid !== undefined &&
      state.players.find((x) => x.pid === pr.partnerPid)?.tid !== state.userTid
  );

  if (threatened && (state.freeAgency?.promises.length ?? 0) < MAX_FA_PROMISES) {
    const n = interest.get(threatened.pid) ?? 1;
    ideas.push({
      id: `warn-promise-${threatened.pid}`,
      tag: 'Next Move',
      title: `Protect ${threatened.ign} with a verbal promise`,
      detail: `${n} rival ${n === 1 ? 'club wants' : 'clubs want'} them. A verbal promise improves odds they wait while you sign your other targets (not guaranteed).`,
      pids: [threatened.pid],
    });
  } else if (comboPromise && comboPromise.partnerIgn && comboPromise.partnerPid !== undefined) {
    ideas.push({
      id: `warn-combo-${comboPromise.pid}`,
      tag: 'Promise Due',
      title: `Still need ${comboPromise.partnerIgn} for combo promise`,
      detail: `Signing ${comboPromise.partnerIgn} keeps your promise intact and avoids a fine and FA Trust hit.`,
      pids: [comboPromise.partnerPid],
      actionLabel: 'Add to cart',
    });
  } else if (growthPromise) {
    ideas.push({
      id: `warn-growth-${growthPromise.pid}`,
      tag: 'Promise Due',
      title: 'Plan a Build or Growth season next year',
      detail: `You promised a growth commitment. Pick Build aim or Staff Growth focus before opening day to raise FA Trust (+6) instead of paying a fine.`,
      pids: [],
    });
  } else if (trust < 70) {
    const appeal = computeClubAppeal(state, state.userTid);
    ideas.push({
      id: 'warn-trust',
      tag: 'Reputation',
      title: `Rebuild FA Trust (${trust}/100)`,
      detail: `Target contenders’ veterans (${appeal.prestigeLabel}) or academy youth (${appeal.devLabel}), and avoid breaking verbal promises to recover trust.`,
      pids: [],
    });
  } else if (!importsUnlimited(state) && starterImportCount(state.players, userTeam) >= importCap(state)) {
    const resident = affordable.find((x) => isResident(x.p, userTeam) && x.proj.ovrDelta >= 0);
    if (resident) {
      ideas.push({
        id: `warn-imp-${resident.p.pid}`,
        tag: 'Import Cap',
        title: `Import slots full — check resident ${resident.p.ign}`,
        detail: `${userTeam.abbrev} is at ${importCap(state)}/${importCap(state)} starter imports. ${resident.p.ign} (${resident.p.region}, $${resident.ask}K) keeps you compliant.`,
        pids: [resident.p.pid],
        actionLabel: 'Add to cart',
      });
    }
  } else if (trust >= DEFAULT_FA_TRUST) {
    ideas.push({
      id: 'status-ok',
      tag: 'Market Read',
      title: `Strong reputation (${trust}/100 FA Trust)`,
      detail: `All free agents will accept offers at face value — use verbal promises only for players you plan to sign before Day ${state.freeAgency?.totalDays ?? FA_WINDOW_DAYS} closes.`,
      pids: [],
    });
  }

  return ideas;
}
