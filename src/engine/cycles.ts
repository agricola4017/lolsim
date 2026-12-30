/**
 * Rise and fall: what keeps a league from settling. A club on the way up grows faster and a fresh
 * champion faster still, a core that keeps winning wears down, champions' players ask for more when
 * they re-sign, and rookie classes run strong and weak in turns.
 */
import { LeagueState, Player, Team, TimelineEvent } from '../types';

export const CYCLE = {
  /** Titles in the last four seasons a core can win before they start to wear it down. */
  freeTitles: 2,
  /** Semifinal-or-better seasons in a row before the run itself starts to wear. */
  freeDeep: 4,
  /** Drop in growth odds for each title or deep season past those. */
  wear: 0.2,
  /** Lift in growth odds for a club that is rising and not yet worn. */
  climb: 0.16,
  /** Extra lift for a champion whose core is not worn, so a winner can become a dynasty first. */
  crown: 0.15,
  /** Extra lift for players to 24 at a club that missed the playoffs twice running. */
  comeback: 0.18,
  /** Raise a champion's player asks on re-signing. Finalists ask two thirds of it, semifinalists a third. */
  titleRaise: 0.25,
  /** How far a rookie class's potential swings, and how many seasons one full swing takes. */
  era: 8,
  eraYears: 12,
};

const DEEP = ['Champion', 'Finals', 'Semifinals'];
const COMEBACK_MAX_AGE = 24;

const missedTwice = (team: Team) =>
  team.history.length >= 2 && team.history.slice(-2).every((h) => h.playoffResult.startsWith('Missed'));

/** How far a club's winning has gone past what its core can carry. 0 while it is still fresh. */
export function coreWear(team: Pick<Team, 'history'>): number {
  const h = team.history;
  const titles = h.slice(-4).filter((x) => x.playoffResult === 'Champion').length;
  let deep = 0;
  while (deep < h.length && DEEP.includes(h[h.length - 1 - deep].playoffResult)) deep++;
  return Math.max(0, titles - CYCLE.freeTitles) + Math.max(0, deep - CYCLE.freeDeep);
}

/** The change a club's recent run makes to a player's odds of a growth year. */
export function momentum(state: LeagueState, p: Player): number {
  if (p.tid < 0) return 0;
  const team = state.teams.find((t) => t.tid === p.tid);
  if (!team || team.history.length === 0) return 0;
  const h = team.history;
  const last = h[h.length - 1];
  const wear = coreWear(team);
  const rising = !last.playoffResult.startsWith('Missed') || (h.length > 1 && last.wins - h[h.length - 2].wins >= 3);
  let shift = wear > 0 ? -CYCLE.wear * wear : (rising ? CYCLE.climb : 0) + (last.playoffResult === 'Champion' ? CYCLE.crown : 0);
  if (p.age <= COMEBACK_MAX_AGE && missedTwice(team)) shift += CYCLE.comeback;
  return Math.max(-0.3, Math.min(0.35, shift));
}

/** What a player adds to their price for the season their club just had. Only set while re-signing. */
export function titleRaise(state: LeagueState, p: Player): number {
  if (p.tid < 0) return 0;
  const result = state.teams.find((t) => t.tid === p.tid)?.history.find((h) => h.season === state.season)?.playoffResult;
  const share = result === 'Champion' ? 1 : result === 'Finals' ? 2 / 3 : result === 'Semifinals' ? 1 / 3 : 0;
  return CYCLE.titleRaise * share;
}

/** The season a new league starts, where rookie classes are neither strong nor weak. */
const ERA_START = 2026;

/** How much stronger or weaker than usual this season's rookie potential runs. */
export const rookieEra = (season: number): number =>
  Math.round(CYCLE.era * Math.sin((2 * Math.PI * (season - ERA_START)) / CYCLE.eraYears)) || 0;

const news = (state: LeagueState, id: string, text: string, tids?: number[]): TimelineEvent => ({
  id: `${id}-${state.season}`,
  season: state.season,
  day: state.day,
  type: 'league',
  text,
  tids,
});

/** Say so when a rookie class is close to the top or bottom of its swing. Mutates the state. */
export function announceRookieEra(state: LeagueState): void {
  const era = rookieEra(state.season);
  if (state.world === 'fixed' || Math.abs(era) < CYCLE.era * 0.75) return;
  state.events.push(
    news(state, 'rookie-era', era > 0 ? 'Scouts rate this rookie class well above a normal year.' : 'Scouts rate this rookie class well below a normal year.')
  );
}

/** Say so when a winning club's core has started to wear, which slows its growth. Mutates the state. */
export function announceWear(state: LeagueState): void {
  if (state.world === 'fixed') return;
  for (const team of state.teams) {
    if (coreWear(team) === 0 || coreWear({ history: team.history.slice(0, -1) }) > 0) continue;
    state.events.push(
      news(state, `wear-${team.tid}`, `${team.name} have been at the top for so long that their players now grow less and fade sooner.`, [team.tid])
    );
  }
}
