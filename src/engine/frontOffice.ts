import { LeagueState, Player, Role, StarPromise, Team } from '../types';
import { aggregateSeasonStats } from './awards';
import { remember } from './memories';

/** Sponsorship and prize money, paid once a season. */
export function paySeasonIncome(state: LeagueState): void {
  for (const team of state.teams) {
    const finish = team.history.find((h) => h.season === state.season)?.playoffResult;
    const prize = finish === 'Champion' ? 300 : finish === 'Finals' ? 200 : finish?.startsWith('Missed') ? 0 : 100;
    team.cash += Math.round(150 + team.hype * 200 + prize);
  }
}

/** Players this good ask for something in return for signing. */
export const STAR_OVR = 63;
export const DEFAULT_FA_TRUST = 75;
const PENALTY_SHARE = 0.25;
const REFUSE_CHANCE = 0.5;
const KEPT_TRUST_BONUS = 6;
const BROKEN_TRUST_PENALTY = -18;
const CLEAN_YEAR_RECOVERY = 3;

export const getFaTrust = (team: Team | undefined): number => team?.faTrust ?? DEFAULT_FA_TRUST;

export function adjustFaTrust(team: Team, delta: number): number {
  const next = Math.max(0, Math.min(100, Math.round(getFaTrust(team) + delta)));
  team.faTrust = next;
  return next;
}

export interface ContractRequest {
  kind: StarPromise['kind'];
  partnerPid?: number;
  partnerIgn?: string;
  text: string;
}

const COMPLEMENTARY_ROLE: Record<Role, Role> = {
  ADC: 'SUP',
  SUP: 'ADC',
  MID: 'JGL',
  JGL: 'MID',
  TOP: 'JGL',
};

/** What a star will ask for, the same however often it is looked up in one season. */
export function getStarPromise(state: LeagueState, player: Player): StarPromise['kind'] | undefined {
  if (player.wantsHelpSeason !== undefined && state.season - player.wantsHelpSeason <= 1) return 'playoffs';
  if (player.ratings.ovr < STAR_OVR) return undefined;
  return (player.pid + state.season) % 2 === 0 ? 'starter' : 'playoffs';
}

function lastActiveTid(state: LeagueState, player: Player): number | undefined {
  const target = state.phase === 'FREE_AGENCY' || state.phase === 'RESIGNING' ? state.season : state.season - 1;
  const line = player.stats
    .filter((s) => !s.playoffs && s.tid >= 0 && s.season === target && s.gp > 0)
    .sort((a, b) => b.gp - a.gp)[0];
  return line?.tid;
}

/** Deterministic combo partner among available non-draft free agents. */
export function findComboPartner(state: LeagueState, player: Player): Player | undefined {
  const draftOpen = Boolean(state.draft && state.draft.next < state.draft.picks.length);
  const draftPool = draftOpen ? new Set(state.draft!.pool) : undefined;
  const myTid = lastActiveTid(state, player);
  let best: { p: Player; score: number } | undefined;

  for (const cand of state.players) {
    if (cand.tid !== -1 || cand.pid === player.pid || cand.role === player.role) continue;
    if (cand.ratings.ovr < 50 || draftPool?.has(cand.pid)) continue;
    let score = cand.ratings.ovr * 0.3;
    const candTid = lastActiveTid(state, cand);
    if (myTid !== undefined && candTid === myTid) score += 40;
    if (COMPLEMENTARY_ROLE[player.role] === cand.role) score += 25;
    if (cand.region === player.region) score += 15;
    if (score < 40) continue;
    if (!best || score > best.score || (score === best.score && cand.pid < best.p.pid)) {
      best = { p: cand, score };
    }
  }
  return best?.p;
}

export const PROMISE_TEXT: Record<StarPromise['kind'], string> = {
  starter: 'a starting spot',
  playoffs: 'a playoff run',
  growth_team: 'committing to a Build season or Staff Growth focus',
  combo_sign: 'signing a combo partner',
};

/** Full contract request shown before signing, including combo and growth-team conditions. */
export function getContractRequest(state: LeagueState, player: Player): ContractRequest | undefined {
  if (player.wantsHelpSeason !== undefined && state.season - player.wantsHelpSeason <= 1) {
    return { kind: 'playoffs', text: PROMISE_TEXT.playoffs };
  }
  if (
    state.phase === 'FREE_AGENCY' &&
    player.tid === -1 &&
    player.ratings.ovr >= 58 &&
    (player.pid + state.season) % 4 === 0
  ) {
    const partner = findComboPartner(state, player);
    if (partner) {
      return {
        kind: 'combo_sign',
        partnerPid: partner.pid,
        partnerIgn: partner.ign,
        text: `signing ${partner.ign} (${partner.role}) as a combo`,
      };
    }
  }
  if (
    (player.age <= 21 &&
      player.ratings.ovr >= 56 &&
      player.ratings.pot >= 68 &&
      player.ratings.pot - player.ratings.ovr >= 8 &&
      (player.pid + state.season) % 3 === 0) ||
    (player.ratings.ovr >= STAR_OVR &&
      player.age <= 22 &&
      player.ratings.pot - player.ratings.ovr >= 6 &&
      (player.pid + state.season) % 3 === 2)
  ) {
    return { kind: 'growth_team', text: PROMISE_TEXT.growth_team };
  }
  const kind = getStarPromise(state, player);
  if (!kind) return undefined;
  return { kind, text: PROMISE_TEXT[kind] };
}

export const promisePenalty = (salary: number) => Math.round(salary * PENALTY_SHARE);

/** Record what the user agreed to when signing a player. The season it is judged in is the next one played. */
export function recordPromise(state: LeagueState, player: Player, tid: number): void {
  const req = getContractRequest(state, player);
  const kind = req?.kind ?? getStarPromise(state, player);
  if (!kind) return;
  const offseason =
    state.phase === 'WORLDS_PREP' || state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY';
  state.promises = [
    ...(state.promises ?? []).filter((p) => p.pid !== player.pid),
    {
      pid: player.pid,
      tid,
      kind,
      season: state.season + (offseason ? 1 : 0),
      salary: player.contract.amount,
      ...(req?.partnerPid !== undefined && { partnerPid: req.partnerPid }),
      ...(req?.partnerIgn !== undefined && { partnerIgn: req.partnerIgn }),
    },
  ];
}

function promiseLabel(promise: StarPromise): string {
  if (promise.kind === 'combo_sign' && promise.partnerIgn) {
    return `signing ${promise.partnerIgn} as a combo`;
  }
  return PROMISE_TEXT[promise.kind];
}

/** Judge this season's promises. Call once the playoffs are over. */
export function judgePromises(state: LeagueState): void {
  const due = (state.promises ?? []).filter((p) => p.season === state.season);
  const brokenByTid = new Set<number>();

  for (const promise of due) {
    const team = state.teams.find((t) => t.tid === promise.tid);
    const player = state.players.find((p) => p.pid === promise.pid);
    if (!team || !player || player.tid !== team.tid) continue;
    let kept: boolean;
    if (promise.kind === 'playoffs') {
      const finish = team.history.find((h) => h.season === state.season)?.playoffResult;
      kept = Boolean(finish) && !finish!.startsWith('Missed');
    } else if (promise.kind === 'growth_team') {
      const aimBuild = team.tid === state.userTid && state.owner?.meeting?.aim === 'build';
      const staffGrow =
        team.choices?.season === state.season &&
        team.choices.staff === 'grow' &&
        (team.choices.growPids?.includes(player.pid) || (team.choices.growPids?.length ?? 0) > 0);
      kept = aimBuild || staffGrow;
    } else if (promise.kind === 'combo_sign') {
      const partner = state.players.find((x) => x.pid === promise.partnerPid);
      const onTeam = Boolean(partner && partner.tid === team.tid);
      const playedForTeam = Boolean(
        partner && (aggregateSeasonStats(partner.stats, state.season, false, team.tid)?.gp ?? 0) >= 1
      );
      kept = onTeam || playedForTeam;
    } else {
      const played = aggregateSeasonStats(player.stats, state.season, false, team.tid)?.gp ?? 0;
      kept = played >= (team.wins + team.losses) * 0.6;
    }

    if (kept) {
      adjustFaTrust(team, KEPT_TRUST_BONUS);
      if (team.tid === state.userTid && !state.settings.spectatorMode) {
        remember(state, player, {
          id: `promise-kept-${state.season}-${player.pid}`,
          good: true,
          weight: 2,
          text: `You kept your word on ${promiseLabel(promise)} (${state.season}).`,
        });
      }
      continue;
    }

    brokenByTid.add(team.tid);
    const cost = promisePenalty(promise.salary);
    team.cash = Math.max(0, team.cash - cost);
    adjustFaTrust(team, BROKEN_TRUST_PENALTY);
    const refuses = Math.random() < REFUSE_CHANCE;
    if (refuses) player.refusesTid = team.tid;
    const event = {
      id: `promise-${state.season}-${player.pid}`,
      season: state.season,
      day: state.day,
      type: 'league' as const,
      text: `${team.name} broke its promise of ${promiseLabel(promise)} to ${player.ign} and paid $${cost}K.${refuses ? ` ${player.ign} will not re-sign.` : ''}`,
      pids: [player.pid],
      tids: [team.tid],
    };
    player.storyline.push(event);
    state.events.push(event);
  }

  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  if (userTeam && !brokenByTid.has(userTeam.tid) && getFaTrust(userTeam) < DEFAULT_FA_TRUST) {
    adjustFaTrust(userTeam, Math.min(CLEAN_YEAR_RECOVERY, DEFAULT_FA_TRUST - getFaTrust(userTeam)));
  }

  state.promises = (state.promises ?? []).filter((p) => p.season > state.season);
}
