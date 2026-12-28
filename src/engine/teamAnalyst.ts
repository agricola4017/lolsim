import { LeagueState, OwnerGoal, Player, ROLES, Role, SeasonAim } from '../types';
import { aggregateStats, formatKda, formatMoney, formatSigned } from '../utils/format';
import { academyLevel, getAcademy } from './academy';
import { canAfford, hasBudget, spendable } from './budget';
import { choicesOf, growable, TOKEN_MAX_AGE } from './decisions';
import { isDraftOpen } from './draft';
import {
  AdvisorOutlook,
  buildAdvisorOutlook,
  hasScoutAdvisor,
  SCOUT_ADVISOR_COST,
} from './freeAgency';
import { summarizeImpact } from './impact';
import { getStandings, getTeamPayroll } from './league';
import { aimProblem, AIMS, canChooseAim, describeGoal, goalMet } from './owner';
import { getRoleFitMultiplier, getTeamStarters } from './ratings';
import { potEstimate } from './scouting';
import { askingPrice } from './storyline';
import { getPlayerLastNStats } from './trends';

export type AnalystCardKind = 'replace' | 'performing' | 'action' | 'owner';

export interface TeamAnalystCard {
  id: string;
  kind: AnalystCardKind;
  priority: 'high' | 'medium' | 'positive';
  title: string;
  detail: string;
  why: string;
  pid?: number;
  actionLabel?: string;
  actionRoute?: string;
}

export interface OwnerGoalTrack {
  slot: 'Must' | 'Team' | 'Player';
  text: string;
  status: 'met' | 'on_track' | 'at_risk';
  note: string;
}

export interface SeasonAimAdvice {
  aim: SeasonAim;
  label: string;
  reason: string;
  aligned: boolean;
}

export interface TeamAnalystReport {
  active: boolean;
  cost: number;
  canAfford: boolean;
  freeReason?: string;
  planAdvice?: SeasonAimAdvice;
  ownerGoals: OwnerGoalTrack[];
  outlook: AdvisorOutlook;
  cards: TeamAnalystCard[];
}

function seasonPlayerLine(p: Player, season: number) {
  const reg = p.stats.filter((s) => s.season === season && !s.playoffs);
  const lines = reg.length > 0 ? reg : p.stats.filter((s) => s.season === season);
  const agg = aggregateStats(lines);
  const imp = summarizeImpact(lines);
  return {
    gp: agg.gp,
    kdaVal: (agg.kills + agg.assists) / Math.max(1, agg.deaths),
    kdaText: formatKda(agg.kills, agg.deaths, agg.assists),
    gd15: agg.gp > 0 ? Math.round(agg.goldDiff15 / agg.gp) : 0,
    dpm: Math.round(agg.dpm),
    impact: imp?.impact,
  };
}

/** Recommend the best Season Aim for the owner meeting based on roster curve, cash, and owner personality. */
export function recommendSeasonAim(state: LeagueState): SeasonAimAdvice {
  const outlook = buildAdvisorOutlook(state);
  const owner = state.owner;
  const meeting = owner?.meeting;
  const currentAim = meeting?.season === state.season ? meeting.aim : undefined;
  const { expectedRank, avgStarterAge, youngCoreCount, teamOvr } = outlook.rosterNeeds;
  const canAllIn = !aimProblem(state, 'all_in');

  let aim: SeasonAim = 'compete';
  let reason = `Projected #${expectedRank} (OVR ${teamOvr}) sits in the playoff fight — Compete rewards making playoffs with $200K without locking into debt.`;

  if (
    expectedRank <= 3 &&
    canAllIn &&
    avgStarterAge >= 23.5 &&
    (owner?.type === 'win_now' || expectedRank <= 2)
  ) {
    aim = 'all_in';
    reason = `Projected #${expectedRank} with an experienced core (avg age ${avgStarterAge}) puts you in a title window — extra All-in cash lets you push for the final.`;
  } else if (
    expectedRank >= 8 ||
    (owner?.type === 'youth' && expectedRank >= 5) ||
    (youngCoreCount >= 3 && expectedRank >= 6)
  ) {
    aim = 'build';
    reason =
      expectedRank >= 8
        ? `Projected #${expectedRank} (OVR ${teamOvr}) makes chasing results tough — Build boosts u22 growth (+15%) and shifts owner grading away from wins.`
        : `${youngCoreCount} high-POT u22 pieces and owner priorities favor developing youth with Build's +15% u22 growth boost.`;
  }

  return {
    aim,
    label: AIMS[aim].name,
    reason,
    aligned: !currentAim || currentAim === aim,
  };
}

function trackGoal(
  state: LeagueState,
  slot: OwnerGoalTrack['slot'],
  goal: OwnerGoal
): OwnerGoalTrack {
  const meeting = state.owner!.meeting!;
  const met = goalMet(state, meeting, goal);
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const standings = getStandings(state);
  const rank = standings.findIndex((t) => t.tid === team.tid) + 1;
  const early = state.phase === 'PRESEASON' || state.day <= 4;

  let status: OwnerGoalTrack['status'] = met ? 'met' : early ? 'on_track' : 'at_risk';
  let note = met ? 'Currently met' : early ? 'In progress' : 'Needs attention';

  switch (goal.kind) {
    case 'playoffs':
      note = met ? `In playoff spot (#${rank})` : `Currently #${rank} (need top 6)`;
      break;
    case 'beat_rank':
      note = met ? `Currently #${rank}` : `Currently #${rank} (target better than #${goal.value})`;
      break;
    case 'budget': {
      const capLeft = state.settings.salaryCap - getTeamPayroll(state, team.tid);
      note = met ? 'Within budget' : `Over by ${formatMoney(Math.abs(capLeft))}`;
      if (!met) status = 'at_risk';
      break;
    }
    case 'keep_star': {
      const star = state.players.find((p) => p.pid === goal.pid);
      note = !star
        ? 'No longer active'
        : star.tid === team.tid
          ? star.contract.exp <= state.season
            ? `${star.ign} on roster (expiring!)`
            : `${star.ign} locked through S${star.contract.exp}`
          : `${star.ign} left the club`;
      if (star && star.tid !== team.tid) status = 'at_risk';
      break;
    }
    case 'hype':
      note = `${Math.round(team.hype * 100)}% / ${Math.round((goal.value ?? 0) * 100)}% hype`;
      break;
    case 'bot_lane':
      note = met ? 'Bot lane above target' : 'Bot lane Impact below target';
      break;
    case 'rookie_impact':
      note = met ? 'Rookie delivering' : 'Needs rookie with 8+ GP & 100+ Impact';
      break;
    case 'grow':
      note = state.phase === 'PRESEASON' ? 'Judged after offseason growth' : 'Watch u22 growth at season end';
      status = met ? 'met' : 'on_track';
      break;
    case 'beat_rival': {
      const rival = state.teams.find((t) => t.tid === goal.tid);
      note = met ? `Ahead vs ${rival?.abbrev ?? 'rival'}` : `Series vs ${rival?.abbrev ?? 'rival'}`;
      break;
    }
    case 'two_allstars':
      note = met ? '2+ All-Stars on roster' : 'Judged at All-Star voting';
      break;
  }

  return {
    slot,
    text: describeGoal(state, goal),
    status,
    note,
  };
}

/**
 * Full paid Team Analyst report combining owner plan advice, goal tracking, starter replacement
 * calls, standout performers, and actionable coaching / front-office moves.
 * Reuses hasScoutAdvisor / SCOUT_ADVISOR_COST (zero save schema changes).
 */
export function buildTeamAnalystReport(state: LeagueState): TeamAnalystReport {
  const active = hasScoutAdvisor(state);
  const canAffordNow = canAfford(state, state.userTid, SCOUT_ADVISOR_COST);
  const freeReason = !hasBudget(state)
    ? 'Included (no budget cap)'
    : academyLevel(state, state.userTid) >= 3
      ? 'Included (Academy Lv 3)'
      : undefined;
  const outlook = buildAdvisorOutlook(state);

  const meeting = state.owner?.meeting?.season === state.season ? state.owner.meeting : undefined;
  const ownerGoals: OwnerGoalTrack[] = meeting
    ? [
        trackGoal(state, 'Must', meeting.imperative),
        trackGoal(state, 'Team', meeting.teamGoal),
        trackGoal(state, 'Player', meeting.playerGoal),
      ]
    : [];
  const planAdvice = state.owner ? recommendSeasonAim(state) : undefined;

  if (!active) {
    return {
      active: false,
      cost: SCOUT_ADVISOR_COST,
      canAfford: canAffordNow,
      freeReason,
      planAdvice,
      ownerGoals,
      outlook,
      cards: [],
    };
  }

  const cards: TeamAnalystCard[] = [];
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const roster = state.players.filter((p) => p.tid === team.tid);
  const starters = getTeamStarters(state.players, team.tid);
  const bench = roster.filter((p) => p.rosterSlot >= 5);
  const academy = getAcademy(state, team.tid);
  const aim = meeting?.aim;
  const staffChoices = choicesOf(state, team);

  // 1. Owner Plan / Strategy Alignment card
  const atRiskGoal = ownerGoals.find((g) => g.slot === 'Must' && g.status === 'at_risk')
    ?? ownerGoals.find((g) => g.status === 'at_risk');

  if (canChooseAim(state) && planAdvice) {
    cards.push({
      id: 'owner-aim',
      kind: 'owner',
      priority: 'high',
      title: `Pick "${planAdvice.label}" for this season's plan`,
      detail: planAdvice.reason,
      why: `Owner: ${outlook.ownerSummary} · ${outlook.horizons.year1}`,
      actionLabel: 'Set Season Aim',
      actionRoute: 'club/office',
    });
  } else if (atRiskGoal) {
    const isBudget = atRiskGoal.text.toLowerCase().includes('budget') || atRiskGoal.text.toLowerCase().includes('cap');
    const isKeep = meeting?.imperative.kind === 'keep_star' && atRiskGoal.slot === 'Must';
    cards.push({
      id: 'owner-risk',
      kind: 'owner',
      priority: 'high',
      title: `${atRiskGoal.slot} goal at risk: ${atRiskGoal.note}`,
      detail: atRiskGoal.text,
      why: isBudget
        ? 'Missing the budget goal caps your owner report card grade at D.'
        : isKeep
          ? 'Do not trade or release your franchise star this season.'
          : `${outlook.ownerSummary} — adjust lineup or market moves before the deadline.`,
      actionLabel: isBudget ? 'Open Trade' : isKeep ? 'Open Roster' : 'Front Office',
      actionRoute: isBudget ? 'trade' : isKeep ? 'roster' : 'club/office',
    });
  } else if (planAdvice && !planAdvice.aligned && meeting?.aim) {
    cards.push({
      id: 'owner-outlook',
      kind: 'owner',
      priority: 'medium',
      title: `Active aim: ${AIMS[meeting.aim].name} (analyst leaned ${planAdvice.label})`,
      detail: outlook.horizons.year1,
      why: planAdvice.reason,
      actionLabel: 'Owner Goals',
      actionRoute: 'club/office',
    });
  } else {
    cards.push({
      id: 'owner-outlook',
      kind: 'owner',
      priority: 'positive',
      title: `Plan on track: ${outlook.timelineLabel}`,
      detail: outlook.horizons.year1,
      why: outlook.horizons.year3,
      actionLabel: 'Club Office',
      actionRoute: 'club/office',
    });
  }

  // 2. Replace / Upgrade starter call
  const draftOpen = isDraftOpen(state);
  const draftPool = draftOpen ? new Set(state.draft!.pool) : undefined;
  const freeAgents = state.players.filter(
    (p) => p.tid === -1 && !draftPool?.has(p.pid) && p.refusesTid !== state.userTid
  );
  const capLeft = state.settings.capType === 'none' ? Infinity : state.settings.salaryCap - getTeamPayroll(state, team.tid);
  const cashLeft = hasBudget(state) ? spendable(state, team.tid) : Infinity;

  let worstSlot: {
    role: Role;
    starter: Player;
    eff: number;
    severity: number;
    line: ReturnType<typeof seasonPlayerLine>;
    outOfRole: boolean;
  } | undefined;

  for (let i = 0; i < 5; i++) {
    const role = ROLES[i];
    const starter = starters[i];
    if (!starter) continue;
    const fit = getRoleFitMultiplier(starter, role);
    const eff = Math.round(starter.ratings.ovr * fit);
    const outOfRole = starter.role !== role;
    const line = seasonPlayerLine(starter, state.season);
    const perfPenalty =
      line.gp >= 3 && line.impact !== undefined
        ? Math.max(0, 96 - line.impact) * 0.45
        : line.gp >= 3
          ? Math.max(0, 2.5 - line.kdaVal) * 4
          : 0;
    const agePenalty = aim === 'build' && starter.age >= 27 ? 6 : 0;
    const severity = (70 - eff) + (outOfRole ? 10 : 0) + perfPenalty + agePenalty;
    if (!worstSlot || severity > worstSlot.severity) {
      worstSlot = { role, starter, eff, severity, line, outOfRole };
    }
  }

  if (worstSlot) {
    const { role, starter, eff, line, outOfRole } = worstSlot;
    const benchUp = bench
      .map((b) => ({ p: b, eff: Math.round(b.ratings.ovr * getRoleFitMultiplier(b, role)) }))
      .filter((x) => x.eff >= eff + (outOfRole ? 0 : 2))
      .sort((a, b) => b.eff - a.eff)[0];
    const acadUp = academy
      .filter((a) => a.role === role && potEstimate(state, a) >= 66)
      .sort((a, b) => potEstimate(state, b) - potEstimate(state, a))[0];
    const faUp =
      ['FREE_AGENCY', 'PRESEASON', 'RESIGNING'].includes(state.phase)
        ? freeAgents
            .filter((f) => f.role === role && f.ratings.ovr >= eff + 2)
            .filter((f) => {
              const ask = askingPrice(state, f).amount;
              return ask <= capLeft && ask <= cashLeft;
            })
            .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0]
        : undefined;

    const whyParts: string[] = [];
    if (outOfRole) whyParts.push(`playing off-role (${starter.role} at ${role}, eff. ${eff})`);
    else whyParts.push(`lowest effective slot (${eff} eff.)`);
    if (line.gp >= 3) {
      whyParts.push(`${line.kdaText} KDA${line.impact !== undefined ? `, ${Math.round(line.impact)} Impact` : ''}, ${formatSigned(line.gd15)} GD@15`);
    }
    if (aim === 'build' && starter.age >= 27) {
      whyParts.push(`age ${starter.age} sits outside your Build window`);
    }

    if (benchUp) {
      cards.push({
        id: `replace-${starter.pid}`,
        kind: 'replace',
        priority: 'high',
        title: `Start ${benchUp.p.ign} over ${starter.ign} at ${role}`,
        detail: `${benchUp.p.ign} gives ${benchUp.eff} effective OVR at ${role} vs ${eff} for ${starter.ign}.`,
        why: `${starter.ign} is ${whyParts.join(', ')}.`,
        pid: starter.pid,
        actionLabel: 'Open Roster',
        actionRoute: 'roster',
      });
    } else if (faUp) {
      const ask = askingPrice(state, faUp).amount;
      cards.push({
        id: `replace-${starter.pid}`,
        kind: 'replace',
        priority: 'high',
        title: `Upgrade ${starter.ign} with FA ${faUp.ign} (${role})`,
        detail: `${faUp.ign} (${faUp.ratings.ovr} OVR, ${formatMoney(ask)}/yr) fits your current budget and cap.`,
        why: `${starter.ign} is ${whyParts.join(', ')}.`,
        pid: faUp.pid,
        actionLabel: 'Free Agents',
        actionRoute: 'free_agents',
      });
    } else if (acadUp && (aim === 'build' || acadUp.ratings.ovr >= eff - 4)) {
      cards.push({
        id: `replace-${starter.pid}`,
        kind: 'replace',
        priority: 'medium',
        title: `Plan to promote ${acadUp.ign} at ${role}`,
        detail: `Academy prospect ${acadUp.ign} (${acadUp.ratings.ovr}/${potEstimate(state, acadUp)} POT) can succeed ${starter.ign}.`,
        why: `${starter.ign} is ${whyParts.join(', ')}.`,
        pid: acadUp.pid,
        actionLabel: 'Academy',
        actionRoute: 'roster/academy',
      });
    } else {
      cards.push({
        id: `replace-${starter.pid}`,
        kind: 'replace',
        priority: outOfRole ? 'high' : 'medium',
        title: `Target a ${role} upgrade for ${starter.ign}`,
        detail: outOfRole
          ? `Slot ${role} currently uses out-of-role ${starter.ign} (${starter.role}).`
          : `${role} (${starter.ign}) is your clearest upgrade spot heading forward.`,
        why: `${starter.ign} is ${whyParts.join(', ')}.`,
        pid: starter.pid,
        actionLabel: 'Shop Trade',
        actionRoute: 'trade',
      });
    }
  }

  // 3. Performing Well standout card
  const ratedPlayers = roster
    .map((p) => ({ p, line: seasonPlayerLine(p, state.season), l5: getPlayerLastNStats(state, p.pid, 5) }))
    .filter((x) => x.line.gp >= 2);

  const standout =
    ratedPlayers.length > 0
      ? [...ratedPlayers].sort((a, b) => {
          const sa = (a.line.impact ?? 95 + a.line.kdaVal * 2) + (a.l5.trend === 'hot' ? 4 : 0);
          const sb = (b.line.impact ?? 95 + b.line.kdaVal * 2) + (b.l5.trend === 'hot' ? 4 : 0);
          return sb - sa;
        })[0]
      : undefined;

  if (standout && standout.p.pid !== worstSlot?.starter.pid) {
    const { p, line, l5 } = standout;
    const isExpiring = p.contract.exp <= state.season;
    const formNote = l5.gp >= 3 && l5.trend === 'hot' ? ` Hot L5 (${l5.wins}-${l5.losses}, ${l5.kda.toFixed(1)} KDA).` : '';
    const moveHint = isExpiring
      ? `Contract expires S${p.contract.exp} — prioritize re-signing.`
      : aim === 'build' && p.age <= 22
        ? 'Core piece to protect and build around.'
        : 'Keep feeding resources and match focus here.';
    cards.push({
      id: `performing-${p.pid}`,
      kind: 'performing',
      priority: 'positive',
      title: `${p.ign} is leading the team (${p.role})`,
      detail: `${line.kdaText} KDA · ${line.dpm} DPM · ${formatSigned(line.gd15)} GD@15${line.impact !== undefined ? ` · ${Math.round(line.impact)} Impact` : ''}.${formNote}`,
      why: moveHint,
      pid: p.pid,
      actionLabel: 'View Player',
      actionRoute: `player/${p.pid}`,
    });
  } else {
    const topYoung = [...roster]
      .filter((p) => p.age <= 23)
      .sort((a, b) => potEstimate(state, b) - potEstimate(state, a))[0];
    if (topYoung) {
      cards.push({
        id: `performing-proj-${topYoung.pid}`,
        kind: 'performing',
        priority: 'positive',
        title: `Key cornerstone to watch: ${topYoung.ign}`,
        detail: `Age ${topYoung.age} ${topYoung.role} · ${topYoung.ratings.ovr} OVR / ${potEstimate(state, topYoung)} POT est.`,
        why: 'No live sample yet — early matches will confirm who should carry your offense.',
        pid: topYoung.pid,
        actionLabel: 'View Player',
        actionRoute: `player/${topYoung.pid}`,
      });
    }
  }

  // 4. Up to 2 Actionable Front-Office / Coaching calls
  const actionCards: TeamAnalystCard[] = [];

  if ((state.growthTokens ?? 0) > 0 && (state.phase === 'PRESEASON' || state.day === 0)) {
    const target = growable(state, team.tid).find((p) => p.age <= TOKEN_MAX_AGE);
    if (target) {
      actionCards.push({
        id: 'action-token',
        kind: 'action',
        priority: 'high',
        title: `Use your Growth Token on ${target.ign}`,
        detail: `You have ${state.growthTokens} unused token${state.growthTokens === 1 ? '' : 's'} for a guaranteed breakout.`,
        why: `${target.ign} (${target.role}, age ${target.age}, ${target.ratings.ovr}/${potEstimate(state, target)} POT) offers the strongest upside.`,
        pid: target.pid,
        actionLabel: 'Club Office',
        actionRoute: 'club/office',
      });
    }
  }

  if (aim === 'build' && staffChoices?.staff === 'now' && (state.phase === 'PRESEASON' || state.day === 0)) {
    actionCards.push({
      id: 'action-staff-align',
      kind: 'action',
      priority: 'medium',
      title: 'Switch Coaching Staff to Grow focus',
      detail: 'Your season aim is Build, yet staff is set to Win Now.',
      why: 'Aligning coaching focus with Build maximizes u22 offseason leaps for the owner report.',
      actionLabel: 'Adjust Staff',
      actionRoute: 'club/office',
    });
  } else if (aim === 'all_in' && staffChoices?.staff === 'grow' && (state.phase === 'PRESEASON' || state.day === 0)) {
    actionCards.push({
      id: 'action-staff-align',
      kind: 'action',
      priority: 'medium',
      title: 'Switch Coaching Staff to Win Now',
      detail: 'Your season aim is All-in, yet staff is focused on long-term growth.',
      why: 'Win Now adds +5 match edge immediately when missing the final costs All-in debt.',
      actionLabel: 'Adjust Staff',
      actionRoute: 'club/office',
    });
  }

  const expiringCore = starters
    .filter((p) => p.contract.exp <= state.season && p.ratings.ovr >= 56)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
  if (expiringCore && actionCards.length < 2) {
    actionCards.push({
      id: `action-exp-${expiringCore.pid}`,
      kind: 'action',
      priority: 'medium',
      title: `Plan for ${expiringCore.ign}'s expiring deal`,
      detail: `${formatMoney(expiringCore.contract.amount)} expires after S${expiringCore.contract.exp}.`,
      why: 'Extend or trade early so you don’t lose a key starter for nothing in Free Agency.',
      pid: expiringCore.pid,
      actionLabel: 'Open Roster',
      actionRoute: 'roster',
    });
  }

  const overCap = state.settings.capType !== 'none' ? getTeamPayroll(state, team.tid) - state.settings.salaryCap : 0;
  if (overCap > 0 && actionCards.length < 2) {
    actionCards.push({
      id: 'action-cap',
      kind: 'action',
      priority: 'high',
      title: `Clear ${formatMoney(overCap)} to get under the cap`,
      detail: `Payroll is ${formatMoney(getTeamPayroll(state, team.tid))} against a ${formatMoney(state.settings.salaryCap)} ${state.settings.capType} cap.`,
      why: 'Clearing salary opens Free Agency moves and protects your owner budget grade.',
      actionLabel: 'Trade Block',
      actionRoute: 'trade',
    });
  }

  if (actionCards.length < 2 && state.phase === 'REGULAR_SEASON') {
    const teamL5 = ratedPlayers.length > 0 ? Math.max(...ratedPlayers.map((x) => x.l5.wins)) : undefined;
    const sampleL5 = ratedPlayers[0]?.l5;
    if (sampleL5 && sampleL5.gp >= 4 && (teamL5 ?? 0) <= 1) {
      actionCards.push({
        id: 'action-slump',
        kind: 'action',
        priority: 'medium',
        title: 'Break the slump with a Game Plan change',
        detail: `The roster has dropped ${sampleL5.losses} of the last ${sampleL5.gp} games.`,
        why: 'Switch your pre-game plan or spend a Playbook card on Home to stabilize win odds.',
        actionLabel: 'Go to Home',
        actionRoute: 'dashboard',
      });
    }
  }

  cards.push(...actionCards.slice(0, 2));

  return {
    active: true,
    cost: SCOUT_ADVISOR_COST,
    canAfford: canAffordNow,
    freeReason,
    planAdvice,
    ownerGoals,
    outlook,
    cards,
  };
}
