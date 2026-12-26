import { LeagueState, Player, StarPromise } from '../types';
import { aggregateSeasonStats } from './awards';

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
