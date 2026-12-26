import { LeagueState, PerkId, Player, StarPromise, Team } from '../types';
import type { YearKind, YearOdds } from './archetypes';
import { cloneState } from './cloneState';
import { aggregateSeasonStats } from './awards';
import { hasBudget, spendable } from './budget';

export const PERKS: { id: PerkId; name: string; cost: number; effect: string }[] = [
  { id: 'bootcamp', name: 'Bootcamp', cost: 400, effect: 'A quiet offseason is a little more likely to become a good one.' },
  { id: 'psychologist', name: 'Sports psychologist', cost: 300, effect: 'Players are a little less likely to decline this offseason.' },
  { id: 'fan_event', name: 'Fan event', cost: 200, effect: 'Raises your club’s hype.' },
];
export const MAX_PERKS = 2;

const BOOTCAMP_SHIFT = 0.12; // share of stalls that become growth
const PSYCH_SHIFT = 0.2; // share of declines that become stalls

export function hasPerk(state: LeagueState, team: Team | undefined, id: PerkId): boolean {
  // A bootcamp taken as a road trip only brings the growth boost if it went to Seoul
  const trip = state.r2?.trip;
  if (id === 'bootcamp' && team?.tid === state.userTid && trip?.season === state.season && trip.notes.length > 0 && !trip.seoul) return false;
  return team?.perks?.season === state.season && team.perks.ids.includes(id);
}

/** Why a purchase isn't possible, or undefined if it is. */
export function perkProblem(state: LeagueState, team: Team, id: PerkId): string | undefined {
  const perk = PERKS.find((p) => p.id === id)!;
  if (team.perks?.season === state.season && team.perks.ids.includes(id)) return 'Already bought this season.';
  if (team.perks?.season === state.season && team.perks.ids.length >= MAX_PERKS) {
    return `Only ${MAX_PERKS} a season.`;
  }
  const free = hasBudget(state) ? spendable(state, team.tid) : team.cash;
  if (free < perk.cost) return 'Not enough cash.';
  return undefined;
}

function buy(state: LeagueState, team: Team, id: PerkId): void {
  if (perkProblem(state, team, id)) return;
  team.cash -= PERKS.find((p) => p.id === id)!.cost;
  const ids = team.perks?.season === state.season ? team.perks.ids : [];
  team.perks = { season: state.season, ids: [...ids, id] };
  if (id === 'fan_event') team.hype = Math.min(1, team.hype + 0.08);
}

export function buyPerk(state: LeagueState, tid: number, id: PerkId): LeagueState {
  const next = cloneState(state);
  const team = next.teams.find((t) => t.tid === tid);
  if (team) buy(next, team, id);
  return next;
}

/** Each AI team spends on the one thing its plan needs most. */
export function buyAiPerks(state: LeagueState): void {
  for (const team of state.teams) {
    if (team.tid === state.userTid && !state.settings.spectatorMode) continue;
    buy(state, team, team.strategy === 'win_now' && !hasBudget(state) ? 'psychologist' : team.strategy === 'rebuild_5y' ? 'bootcamp' : 'fan_event');
  }
}

/** Sponsorship and prize money, paid once a season. */
export function paySeasonIncome(state: LeagueState): void {
  for (const team of state.teams) {
    const finish = team.history.find((h) => h.season === state.season)?.playoffResult;
    const prize = finish === 'Champion' ? 300 : finish === 'Finals' ? 200 : finish?.startsWith('Missed') ? 0 : 100;
    team.cash += Math.round(150 + team.hype * 200 + prize);
  }
}

export function perkOdds(state: LeagueState, team: Team | undefined, odds: YearOdds): YearOdds {
  // Stalling is whatever is left over, so only gain and decline are moved
  const next = { ...odds };
  if (hasPerk(state, team, 'bootcamp')) next.gain += (1 - odds.gain - odds.lose) * BOOTCAMP_SHIFT;
  if (hasPerk(state, team, 'psychologist')) next.lose -= odds.lose * PSYCH_SHIFT;
  return next;
}

export function perkKind(state: LeagueState, team: Team | undefined, kind: YearKind): YearKind {
  if (kind === 'stall' && hasPerk(state, team, 'bootcamp') && Math.random() < BOOTCAMP_SHIFT) return 'growth';
  if (kind === 'regress' && hasPerk(state, team, 'psychologist') && Math.random() < PSYCH_SHIFT) return 'stall';
  return kind;
}

/** Players this good ask for something in return for signing. */
export const STAR_OVR = 63;
const PENALTY_SHARE = 0.25;
const REFUSE_CHANCE = 0.5;

/** What a star will ask for, the same however often it is looked up in one season. */
export function getStarPromise(state: LeagueState, player: Player): StarPromise['kind'] | undefined {
  if (player.wantsHelpSeason !== undefined && state.season - player.wantsHelpSeason <= 1) return 'playoffs';
  if (player.ratings.ovr < STAR_OVR) return undefined;
  return (player.pid + state.season) % 2 === 0 ? 'starter' : 'playoffs';
}

export const PROMISE_TEXT: Record<StarPromise['kind'], string> = {
  starter: 'a starting spot',
  playoffs: 'a playoff run',
};

export const promisePenalty = (salary: number) => Math.round(salary * PENALTY_SHARE);

/** Record what the user agreed to when signing a star. The season it is judged in is the next one played. */
export function recordPromise(state: LeagueState, player: Player, tid: number): void {
  const kind = getStarPromise(state, player);
  if (!kind) return;
  const offseason = state.phase === 'WORLDS_PREP' || state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY';
  state.promises = [
    ...(state.promises ?? []).filter((p) => p.pid !== player.pid),
    { pid: player.pid, tid, kind, season: state.season + (offseason ? 1 : 0), salary: player.contract.amount },
  ];
}

/** Judge this season's promises. Call once the playoffs are over. */
export function judgePromises(state: LeagueState): void {
  const due = (state.promises ?? []).filter((p) => p.season === state.season);
  for (const promise of due) {
    const team = state.teams.find((t) => t.tid === promise.tid);
    const player = state.players.find((p) => p.pid === promise.pid);
    if (!team || !player || player.tid !== team.tid) continue;
    let kept: boolean;
    if (promise.kind === 'playoffs') {
      const finish = team.history.find((h) => h.season === state.season)?.playoffResult;
      kept = Boolean(finish) && !finish!.startsWith('Missed');
    } else {
      const played = aggregateSeasonStats(player.stats, state.season, false, team.tid)?.gp ?? 0;
      kept = played >= (team.wins + team.losses) * 0.6;
    }
    if (kept) continue;
    const cost = promisePenalty(promise.salary);
    team.cash = Math.max(0, team.cash - cost);
    const refuses = Math.random() < REFUSE_CHANCE;
    if (refuses) player.refusesTid = team.tid;
    const event = {
      id: `promise-${state.season}-${player.pid}`,
      season: state.season,
      day: state.day,
      type: 'league' as const,
      text: `${team.name} broke its promise of ${PROMISE_TEXT[promise.kind]} to ${player.ign} and paid $${cost}K.${refuses ? ` ${player.ign} will not re-sign.` : ''}`,
      pids: [player.pid],
      tids: [team.tid],
    };
    player.storyline.push(event);
    state.events.push(event);
  }
  state.promises = (state.promises ?? []).filter((p) => p.season > state.season);
}
