import {
  FreeAgencyState,
  LeagueState,
  Player,
  ROLES,
  Role,
  TEAM_STRATEGY_LABELS,
  Team,
} from '../types';
import { academyLevel, getAcademy } from './academy';
import { canAfford, hasBudget, spendable } from './budget';
import { cloneState } from './cloneState';
import { bonusTerms } from './contracts';
import { isCornerstone } from './decisions';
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
import { describeGoal, expectedRank, OWNER_NAMES } from './owner';
import { calcTeamOvr, getRoleFitMultiplier, getTeamStarters } from './ratings';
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
  reason?: string;
  pids: number[];
  actionLabel?: string;
}

export interface SalaryReliefOption {
  player: Player;
  salary: number;
  surplus: number;
  note: string;
}

export interface SalaryReliefPlan {
  need: number;
  capShortfall: number;
  cashShortfall: number;
  reason: 'cap' | 'cash' | 'both' | 'none';
  singles: SalaryReliefOption[];
  pair?: {
    players: [Player, Player];
    combinedSalary: number;
    surplus: number;
  };
}

export interface AdvisorOutlook {
  timeline: 'win_now' | 'retool' | 'rebuild' | 'balanced';
  timelineLabel: string;
  ownerSummary: string;
  ownerGoals: string[];
  activeQuestHooks: string[];
  rosterNeeds: {
    teamOvr: number;
    expectedRank: number;
    avgStarterAge: number;
    weakestRole: Role;
    weakestEff: number;
    outOfRole: Role[];
    missingSlots: number;
    expiringSoon: number;
    agingStarters: number;
    youngCoreCount: number;
    academyProspects: { role: Role; ign: string; pot: number }[];
    importsUsed: number;
    importLimit: number;
    unlimitedImports: boolean;
  };
  horizons: {
    year1: string;
    year3: string;
    year5: string;
  };
}

/**
 * Compute exact dollar shortfall to afford `cost` (matching signFreeAgent rules)
 * and suggest tradeable roster contracts (single or 2-player package) to free up the money.
 */
export function suggestSalaryRelief(
  state: LeagueState,
  cost: number,
  opts?: { replaceRoles?: Role[]; excludePids?: number[]; isResignPid?: number }
): SalaryReliefPlan {
  const tid = state.userTid;
  const resignCur = opts?.isResignPid
    ? (state.players.find((p) => p.pid === opts.isResignPid && p.tid === tid)?.contract.amount ?? 0)
    : 0;
  const payroll = getTeamPayroll(state, tid) - resignCur;
  const capShortfall =
    state.settings.capType === 'hard'
      ? Math.max(0, payroll + cost - state.settings.salaryCap)
      : 0;
  const rosterCount = state.players.filter((p) => p.tid === tid).length;
  const shortRosterBypass = rosterCount < 5 && cost <= state.settings.minContract * 2;
  const curFree = hasBudget(state) ? Math.max(0, spendable(state, tid)) : Infinity;
  const cashShortfall =
    hasBudget(state) && !shortRosterBypass ? Math.max(0, cost - curFree) : 0;
  const need = Math.max(capShortfall, cashShortfall);

  if (need <= 0) {
    return { need: 0, capShortfall: 0, cashShortfall: 0, reason: 'none', singles: [] };
  }
  const reason: SalaryReliefPlan['reason'] =
    capShortfall > 0 && cashShortfall > 0 ? 'both' : capShortfall > 0 ? 'cap' : 'cash';

  const excluded = new Set(opts?.excludePids ?? []);
  if (opts?.isResignPid !== undefined) excluded.add(opts.isResignPid);
  const keepStarPid =
    state.owner?.meeting?.season === state.season &&
    state.owner.meeting.imperative.kind === 'keep_star'
      ? state.owner.meeting.imperative.pid
      : undefined;
  const replaceRoles = new Set(opts?.replaceRoles ?? []);

  const candidates = state.players
    .filter((p) => p.tid === tid)
    .filter((p) => !excluded.has(p.pid))
    .filter((p) => !p.locked && !isCornerstone(state, p) && p.pid !== keepStarPid)
    .filter((p) => p.contract.amount > 0)
    .map((p) => {
      let score = 0;
      let note = 'Tradeable contract';
      if (replaceRoles.has(p.role)) {
        score += 40;
        note = `Replaced at ${p.role}`;
      } else if (p.rosterSlot >= 5) {
        score += 32;
        note = 'Bench salary';
      } else if (p.contract.exp <= state.season) {
        score += 20;
        note = `Expiring S${p.contract.exp}`;
      } else if (p.contract.amount >= 450 && p.ratings.ovr < 58) {
        score += 18;
        note = 'High salary vs OVR';
      }
      const valueRatio = p.contract.amount / Math.max(1, p.ratings.ovr);
      score += Math.min(20, valueRatio * 2);
      if (p.age >= 27) score += 6;
      return { p, score, note };
    })
    .sort((a, b) => b.score - a.score || a.p.ratings.ovr - b.p.ratings.ovr);

  const singles: SalaryReliefOption[] = candidates
    .filter((c) => c.p.contract.amount >= need)
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.p.contract.amount - need - (b.p.contract.amount - need)
    )
    .slice(0, 3)
    .map((c) => ({
      player: c.p,
      salary: c.p.contract.amount,
      surplus: c.p.contract.amount - need,
      note: c.note,
    }));

  let pair: SalaryReliefPlan['pair'];
  if (singles.length === 0 && candidates.length >= 2) {
    let bestScore = -Infinity;
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        const a = candidates[i];
        const b = candidates[j];
        const combined = a.p.contract.amount + b.p.contract.amount;
        if (combined < need) continue;
        const pairScore = a.score + b.score - (a.p.ratings.ovr + b.p.ratings.ovr) * 0.4;
        if (pairScore > bestScore) {
          bestScore = pairScore;
          pair = {
            players: [a.p, b.p],
            combinedSalary: combined,
            surplus: combined - need,
          };
        }
      }
    }
  }

  return { need, capShortfall, cashShortfall, reason, singles, pair };
}

const TIMELINE_LABELS: Record<AdvisorOutlook['timeline'], string> = {
  win_now: 'Win Now',
  retool: '2–3yr Retool',
  rebuild: '5yr Rebuild',
  balanced: 'Balanced',
};

const AIM_LABELS: Record<string, string> = {
  all_in: 'All-In',
  compete: 'Compete',
  build: 'Build',
};

const FA_QUEST_TYPES = new Set([
  'sign_rookie',
  'sign_veteran',
  'bench_depth',
  'youth_breakthrough',
  'pass_torch',
  'prove_wrong',
  'giant_slayer',
]);

/** Synthesize team goals, roster gaps, academy pipeline, and 1/3/5-year outlook for Scout Advisor. */
export function buildAdvisorOutlook(state: LeagueState): AdvisorOutlook {
  const userTeam = state.teams.find((t) => t.tid === state.userTid)!;
  const roster = state.players.filter((p) => p.tid === userTeam.tid);
  const starters = getTeamStarters(state.players, userTeam.tid);
  const teamOvr = calcTeamOvr(state.players, userTeam.tid);
  const expRank = expectedRank(state, userTeam.tid);
  const avgStarterAge =
    starters.length > 0
      ? Number((starters.reduce((sum, p) => sum + p.age, 0) / starters.length).toFixed(1))
      : 21;

  const meeting = state.owner?.meeting;
  const aim = meeting?.aim;
  const ownerType = state.owner?.type;
  const strategy = userTeam.strategy ?? 'balanced';

  let timeline: AdvisorOutlook['timeline'] = 'balanced';
  if (aim === 'all_in' || strategy === 'win_now' || (ownerType === 'win_now' && expRank <= 6)) {
    timeline = 'win_now';
  } else if (aim === 'build' || strategy === 'rebuild_5y' || (ownerType === 'youth' && avgStarterAge <= 22)) {
    timeline = 'rebuild';
  } else if (strategy === 'retool_2_3y' || (expRank >= 5 && expRank <= 9 && avgStarterAge <= 24)) {
    timeline = 'retool';
  }

  const ownerSummary = ownerType
    ? `${OWNER_NAMES[ownerType]}${aim ? ` · ${AIM_LABELS[aim] ?? aim} aim` : ''}`
    : `${TEAM_STRATEGY_LABELS[strategy].short} plan`;

  const ownerGoals: string[] = meeting
    ? [
        describeGoal(state, meeting.imperative),
        describeGoal(state, meeting.teamGoal),
        describeGoal(state, meeting.playerGoal),
      ]
    : [];

  const activeQuestHooks = (state.quests ?? [])
    .filter((q) => !q.completed && FA_QUEST_TYPES.has(q.type))
    .slice(0, 3)
    .map((q) => q.title);

  const outOfRole: Role[] = [];
  let missingSlots = 0;
  let weakestRole: Role = ROLES[0];
  let weakestEff = Infinity;
  for (let slot = 0; slot < 5; slot++) {
    const role = ROLES[slot];
    const p = starters[slot];
    if (!p) {
      missingSlots += 1;
      weakestRole = role;
      weakestEff = 0;
      continue;
    }
    if (p.role !== role) outOfRole.push(role);
    const eff = Math.round(p.ratings.ovr * getRoleFitMultiplier(p, role));
    if (eff < weakestEff) {
      weakestEff = eff;
      weakestRole = role;
    }
  }
  if (!Number.isFinite(weakestEff)) weakestEff = 0;

  const expiringSoon = starters.filter((p) => p.contract.exp <= state.season + 1).length;
  const agingStarters = starters.filter((p) => p.age >= 28).length;
  const academy = getAcademy(state, userTeam.tid);
  const academyProspects = academy
    .map((p) => ({ role: p.role, ign: p.ign, pot: potEstimate(state, p) }))
    .filter((x) => x.pot >= 68)
    .sort((a, b) => b.pot - a.pot);
  const youngCoreCount =
    roster.filter((p) => p.age <= 22 && potEstimate(state, p) >= 68).length +
    academyProspects.length;

  const importsUsed = importsUnlimited(state) ? 0 : starterImportCount(state.players, userTeam);
  const importLimit = importCap(state);
  const unlimitedImports = importsUnlimited(state);
  const curCash = hasBudget(state) ? Math.max(0, spendable(state, userTeam.tid)) : userTeam.cash;

  const holeNote =
    missingSlots > 0
      ? `${missingSlots} empty starter slot${missingSlots > 1 ? 's' : ''} (fill ${weakestRole} first)`
      : outOfRole.length > 0
        ? `out-of-role starter${outOfRole.length > 1 ? 's' : ''} at ${outOfRole.join('/')}`
        : `weakest spot is ${weakestRole} (${weakestEff} eff.)`;
  const capNote =
    state.settings.capType === 'none'
      ? 'open cap'
      : `$${Math.max(0, state.settings.salaryCap - getTeamPayroll(state, userTeam.tid))}K cap / $${curCash}K cash`;
  const goalTie = ownerGoals[0] ? ` Owner priority: ${ownerGoals[0]}.` : '';
  const year1 = `Team OVR ${teamOvr} (proj. #${expRank}); fix ${holeNote} with ${capNote}.${goalTie}`;

  const academyNote =
    academyProspects.length > 0
      ? ` Academy has ${academyProspects.slice(0, 2).map((a) => `${a.ign} (${a.role}, ${a.pot} POT)`).join(', ')} coming up — avoid blocking with long deals.`
      : ' Academy has no 68+ POT call-ups ready yet.';
  const year3 = `Avg starter age ${avgStarterAge} (${agingStarters} aged 28+, ${expiringSoon} deal${expiringSoon === 1 ? '' : 's'} ending within 2 yrs).${academyNote}`;

  const stratLabel = TEAM_STRATEGY_LABELS[strategy].label;
  const year5 =
    youngCoreCount >= 3
      ? `${youngCoreCount} players aged ≤22 with 68+ POT give a strong 5-year foundation (${stratLabel}).`
      : `Only ${youngCoreCount} u22 68+ POT core piece${youngCoreCount === 1 ? '' : 's'} under ${stratLabel} — target high-ceiling youth or draft capital to avoid a cliff.`;

  return {
    timeline,
    timelineLabel: TIMELINE_LABELS[timeline],
    ownerSummary,
    ownerGoals,
    activeQuestHooks,
    rosterNeeds: {
      teamOvr,
      expectedRank: expRank,
      avgStarterAge,
      weakestRole,
      weakestEff,
      outOfRole,
      missingSlots,
      expiringSoon,
      agingStarters,
      youngCoreCount,
      academyProspects,
      importsUsed,
      importLimit,
      unlimitedImports,
    },
    horizons: { year1, year3, year5 },
  };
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

/** Deterministic, goal/roster/outlook-aware scouting recommendations for Free Agency. */
export function buildAdvisorBrief(
  state: LeagueState,
  cartPids: number[] = []
): AdvisorIdea[] {
  const ideas: AdvisorIdea[] = [];
  const draftOpen = isDraftOpen(state);
  const draftPool = draftOpen ? new Set(state.draft!.pool) : undefined;
  const userTeam = state.teams.find((t) => t.tid === state.userTid)!;
  const outlook = buildAdvisorOutlook(state);
  const pool = state.players
    .filter((p) => p.tid === -1 && !draftPool?.has(p.pid) && p.refusesTid !== state.userTid)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr || a.pid - b.pid);

  if (pool.length === 0) return ideas;

  const starters = getTeamStarters(state.players, userTeam.tid);
  const owner = state.owner;
  const meeting = owner?.meeting;
  const needsBot = meeting?.playerGoal.kind === 'bot_lane';
  const wantsRookie =
    meeting?.playerGoal.kind === 'rookie_impact' ||
    (state.quests ?? []).some((q) => !q.completed && q.type === 'sign_rookie');
  const wantsVet = (state.quests ?? []).some((q) => !q.completed && q.type === 'sign_veteran');
  const academyTopByRole = new Map<Role, { ign: string; pot: number }>();
  for (const ap of outlook.rosterNeeds.academyProspects) {
    if (!academyTopByRole.has(ap.role) || ap.pot > academyTopByRole.get(ap.role)!.pot) {
      academyTopByRole.set(ap.role, { ign: ap.ign, pot: ap.pot });
    }
  }
  const holeRoles = new Set<Role>([
    ...outlook.rosterNeeds.outOfRole,
    outlook.rosterNeeds.weakestRole,
  ]);
  const isRookie = (p: Player) => p.age <= 21 && p.stats.every((s) => s.season >= state.season);

  const evalPool = pool.slice(0, 40).map((p) => {
    const proj = projectRosterWithTargets(state, [p.pid]);
    const ask = askingPrice(state, p).amount;
    const pot = potEstimate(state, p);
    const metrics = getPrevSeasonMetrics(state, p);
    const req = getContractRequest(state, p);
    const acBlock = academyTopByRole.get(p.role);

    // Goal & 1/3/5-year timeline weighted suitability score
    let fitScore = proj.ovrDelta * 4 + proj.rankDelta * 2.5;
    if (holeRoles.has(p.role)) fitScore += 5;
    if (outlook.rosterNeeds.outOfRole.includes(p.role)) fitScore += 4;
    if (needsBot && (p.role === 'ADC' || p.role === 'SUP')) fitScore += 6;
    if (wantsRookie && isRookie(p)) fitScore += 6;
    if (wantsVet && p.age >= 26) fitScore += 5;
    if (outlook.timeline === 'rebuild') {
      fitScore += p.age <= 22 ? (pot - p.ratings.ovr) * 0.9 + 10 : p.age >= 27 ? -10 : -2;
    } else if (outlook.timeline === 'win_now') {
      fitScore += proj.ovrDelta * 3 + ((metrics?.impact ?? 100) >= 104 ? 4 : 0);
    } else if (outlook.timeline === 'retool') {
      fitScore += p.age <= 24 ? 5 + (pot - p.ratings.ovr) * 0.35 : p.age >= 28 ? -4 : 1;
    }
    if (owner?.type === 'accountant' || state.settings.capType === 'hard') {
      fitScore += (p.ratings.ovr / Math.max(100, ask)) * 18;
    }
    if (acBlock && acBlock.pot >= 72 && outlook.timeline !== 'win_now' && p.age >= 23) {
      fitScore -= 5;
    }
    return { p, proj, ask, pot, metrics, req, fitScore, acBlock };
  });

  const affordable = evalPool.filter(
    (x) => x.proj.fitsCap && x.proj.fitsBudget && x.proj.fitsImports
  );

  const buildReason = (x: (typeof evalPool)[number]): string => {
    const bits: string[] = [];
    const roleIdx = ROLES.indexOf(x.p.role);
    const curStarter = roleIdx >= 0 ? starters[roleIdx] : undefined;
    if (!curStarter) {
      bits.push(`Fills an empty ${x.p.role} starter slot`);
    } else if (curStarter.role !== x.p.role) {
      bits.push(`Replaces out-of-role ${curStarter.ign} (${curStarter.role}) at ${x.p.role}`);
    } else if (x.p.role === outlook.rosterNeeds.weakestRole && x.proj.ovrDelta > 0) {
      bits.push(`Upgrades your weakest spot (${x.p.role}, ${curStarter.ign})`);
    } else if (x.proj.ovrDelta > 0) {
      bits.push(`Clear ${x.p.role} lift over ${curStarter.ign} (${curStarter.ratings.ovr} OVR)`);
    } else {
      bits.push(`Adds ${x.p.role} depth behind ${curStarter.ign}`);
    }

    if (needsBot && (x.p.role === 'ADC' || x.p.role === 'SUP')) {
      bits.push('directly targets your owner’s bot-lane Impact goal');
    } else if (wantsRookie && isRookie(x.p)) {
      bits.push('advances your rookie goal');
    } else if (wantsVet && x.p.age >= 26) {
      bits.push('checks off your veteran signing quest');
    } else if (owner?.type === 'accountant') {
      bits.push(`fits an Accountant owner budget at $${x.ask}K/yr`);
    }

    if (outlook.timeline === 'rebuild' && x.p.age <= 22) {
      bits.push(`matches your 5yr Rebuild curve (Age ${x.p.age}, ${x.pot} POT est.)`);
    } else if (outlook.timeline === 'win_now') {
      bits.push(`supports your Win-Now window (proj. #${x.proj.projectedRank})`);
    } else if (outlook.timeline === 'retool') {
      bits.push(`fits a 2–3yr Retool window (Age ${x.p.age})`);
    }

    if (x.acBlock && x.acBlock.pot >= 72 && outlook.timeline !== 'win_now') {
      bits.push(`note: academy prospect ${x.acBlock.ign} (${x.acBlock.pot} POT) also plays ${x.p.role}`);
    }
    return `${bits.join('; ')}.`;
  };

  // 1. Top goal- and timeline-matched primary target
  const topUpgrade = [...affordable].sort(
    (a, b) => b.fitScore - a.fitScore || b.proj.ovrDelta - a.proj.ovrDelta || a.ask - b.ask
  )[0];
  if (topUpgrade) {
    const { p, proj, ask } = topUpgrade;
    const rankStr =
      proj.rankDelta > 0
        ? ` · Rank #${proj.currentRank} → #${proj.projectedRank}`
        : ` · Rank #${proj.projectedRank}`;
    ideas.push({
      id: `upgrade-${p.pid}`,
      tag: outlook.timeline === 'rebuild' ? 'Core Fit' : 'Top Fit',
      title: `Target ${p.ign} (${p.role}, ${p.ratings.ovr} OVR)`,
      detail: `$${ask}K/yr · Team OVR ${proj.currentTeamOvr} → ${proj.projectedTeamOvr} (${proj.ovrDelta >= 0 ? '+' : ''}${proj.ovrDelta})${rankStr}.`,
      reason: buildReason(topUpgrade),
      pids: [p.pid],
      actionLabel: 'Add to cart',
    });
  }

  // 2. Best value / timeline development target
  const valuePick = [...affordable]
    .filter(
      (x) =>
        x.p.pid !== topUpgrade?.p.pid &&
        ((x.p.age <= 22 && x.pot >= 62) || (x.metrics?.impact ?? 0) >= 105)
    )
    .sort((a, b) => {
      const bonusA = outlook.timeline === 'rebuild' ? (a.p.age <= 21 ? 10 : 0) : 0;
      const bonusB = outlook.timeline === 'rebuild' ? (b.p.age <= 21 ? 10 : 0) : 0;
      const scoreA = bonusA + (a.pot - a.p.ratings.ovr) * 1.4 + ((a.metrics?.impact ?? 100) - 95) - a.ask * 0.015;
      const scoreB = bonusB + (b.pot - b.p.ratings.ovr) * 1.4 + ((b.metrics?.impact ?? 100) - 95) - b.ask * 0.015;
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
      reason: buildReason(valuePick),
      pids: [p.pid],
      actionLabel: 'Add to cart',
    });
  }

  // 3. Best 2-player package / combo deal
  let comboPair: { p1: Player; p2: Player; label: string; proj: RosterProjection; why: string } | undefined;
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
          why: `Satisfies ${x.p.ign}'s combo request while keeping you compliant with cap, budget, and imports under your ${outlook.timelineLabel} plan.`,
        };
        break;
      }
    }
  }
  if (!comboPair && affordable.length >= 2) {
    const topCands = affordable.slice(0, 10);
    let best: { p1: Player; p2: Player; proj: RosterProjection; score: number } | undefined;
    for (let i = 0; i < topCands.length; i++) {
      for (let j = i + 1; j < topCands.length; j++) {
        const a = topCands[i];
        const b = topCands[j];
        if (a.p.role === b.p.role) continue;
        const proj = projectRosterWithTargets(state, [a.p.pid, b.p.pid]);
        if (!proj.fitsCap || !proj.fitsBudget || !proj.fitsImports) continue;
        const score = a.fitScore + b.fitScore + proj.ovrDelta * 2;
        if (!best || score > best.score) {
          best = { p1: a.p, p2: b.p, proj, score };
        }
      }
    }
    if (best && best.proj.ovrDelta > (topUpgrade?.proj.ovrDelta ?? 0)) {
      comboPair = {
        p1: best.p1,
        p2: best.p2,
        proj: best.proj,
        label: '2-Player Plan',
        why: `Addresses ${best.p1.role} and ${best.p2.role} together within your ${outlook.timelineLabel} cap/import envelope, boosting projected rank to #${best.proj.projectedRank}.`,
      };
    }
  }
  if (comboPair) {
    const { p1, p2, label, proj, why } = comboPair;
    ideas.push({
      id: `pkg-${p1.pid}-${p2.pid}`,
      tag: label,
      title: `Pair ${p1.ign} (${p1.role}) + ${p2.ign} (${p2.role})`,
      detail: `Combined $${proj.totalCost}K/yr · Team OVR ${proj.currentTeamOvr} → ${proj.projectedTeamOvr} (${proj.ovrDelta >= 0 ? '+' : ''}${proj.ovrDelta}) · Rank #${proj.currentRank} → #${proj.projectedRank}.`,
      reason: why,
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
      reason: `With a 1-signing-per-day window, locking ${threatened.ign} in protects your ${outlook.timelineLabel} plan if you sign another priority first.`,
      pids: [threatened.pid],
    });
  } else if (comboPromise && comboPromise.partnerIgn && comboPromise.partnerPid !== undefined) {
    ideas.push({
      id: `warn-combo-${comboPromise.pid}`,
      tag: 'Promise Due',
      title: `Still need ${comboPromise.partnerIgn} for combo promise`,
      detail: `Signing ${comboPromise.partnerIgn} keeps your promise intact and avoids a fine and FA Trust hit.`,
      reason: 'Breaking a contract combo promise hurts cash and FA Trust heading into future windows.',
      pids: [comboPromise.partnerPid],
      actionLabel: 'Add to cart',
    });
  } else if (growthPromise) {
    ideas.push({
      id: `warn-growth-${growthPromise.pid}`,
      tag: 'Promise Due',
      title: 'Plan a Build or Growth season next year',
      detail: `You promised a growth commitment. Pick Build aim or Staff Growth focus before opening day to raise FA Trust (+6) instead of paying a fine.`,
      reason: 'Aligning your club aim and staff focus turns this contract obligation into free reputation upside.',
      pids: [],
    });
  } else if (trust < 70) {
    const appeal = computeClubAppeal(state, state.userTid);
    ideas.push({
      id: 'warn-trust',
      tag: 'Reputation',
      title: `Rebuild FA Trust (${trust}/100)`,
      detail: `Target contenders’ veterans (${appeal.prestigeLabel}) or academy youth (${appeal.devLabel}), and avoid breaking verbal promises to recover trust.`,
      reason: 'Low FA Trust reduces signing odds across future markets unless offset by prestige or development appeal.',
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
        reason: buildReason(resident),
        pids: [resident.p.pid],
        actionLabel: 'Add to cart',
      });
    }
  } else if (affordable.length === 0 && evalPool[0]) {
    const relief = suggestSalaryRelief(state, evalPool[0].ask, { replaceRoles: [evalPool[0].p.role] });
    ideas.push({
      id: 'warn-budget',
      tag: 'Cap Relief',
      title: `Short $${relief.need}K for top target ${evalPool[0].p.ign}`,
      detail:
        relief.singles.length > 0
          ? `Consider trading ${relief.singles[0].player.ign} ($${relief.singles[0].salary}K) to open space.`
          : 'You may need to move multiple contracts or target lower-salary FAs.',
      reason: `Opening $${relief.need}K lets you pursue higher-tier upgrades for your ${outlook.timelineLabel} roster.`,
      pids: [],
    });
  } else if (trust >= DEFAULT_FA_TRUST) {
    ideas.push({
      id: 'status-ok',
      tag: 'Market Read',
      title: `Strong reputation (${trust}/100 FA Trust)`,
      detail: `All free agents will accept offers at face value — use verbal promises only for players you plan to sign before Day ${state.freeAgency?.totalDays ?? FA_WINDOW_DAYS} closes.`,
      reason: `Good trust gives you flexibility to execute your ${outlook.timelineLabel} plan cleanly without overpaying.`,
      pids: [],
    });
  }

  return ideas;
}
