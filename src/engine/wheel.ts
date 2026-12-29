import { LeagueState, Player, Role } from '../types';
import { aggregateStats } from '../utils/format';
import { summarizeImpact } from './impact';
import { ORIGIN_AREAS } from './origin';

/**
 * The six-part wheel that sums a player up at a glance. With matches this season each part is a
 * percentile against everyone who played the same role; without, it is the player's own ratings.
 */
export interface Wheel {
  axes: readonly string[];
  values: number[];
  mode: 'season' | 'ratings';
}

export const SEASON_AXES = ['Lane', 'Fight', 'Damage', 'Farm', 'Vision', 'Survive'] as const;
export const RATING_AXES = Object.values(ORIGIN_AREAS).map((a) => a.label);

function seasonNumbers(state: LeagueState, p: Player): number[] | undefined {
  const all = p.stats.filter((s) => s.season === state.season);
  const regular = all.filter((s) => !s.playoffs);
  const lines = regular.length > 0 ? regular : all;
  const sum = aggregateStats(lines);
  if (sum.gp === 0) return undefined;
  const impact = summarizeImpact(lines);
  return [
    impact?.laning ?? sum.goldDiff15 / sum.gp,
    impact?.fighting ?? sum.kda,
    sum.dpm,
    sum.csm,
    impact?.vision ?? sum.vspm,
    -sum.deaths / sum.gp,
  ];
}

// One pass over the league per state, since a screen draws many wheels at once
const pools = new WeakMap<LeagueState, Map<Role, number[][]>>();

function pool(state: LeagueState, role: Role): number[][] {
  let byRole = pools.get(state);
  if (!byRole) pools.set(state, (byRole = new Map()));
  let found = byRole.get(role);
  if (!found) {
    found = state.players
      .filter((p) => p.role === role)
      .flatMap((p) => {
        const numbers = seasonNumbers(state, p);
        return numbers ? [numbers] : [];
      });
    byRole.set(role, found);
  }
  return found;
}

/** Share of the pool this number beats, counting half of those level with it. */
function percentile(values: number[], mine: number): number {
  if (values.length <= 1) return 50;
  let below = 0;
  let level = 0;
  for (const v of values) {
    if (v < mine) below++;
    else if (v === mine) level++;
  }
  return Math.round(Math.max(0, Math.min(100, ((below + Math.max(0, level - 1) / 2) / (values.length - 1)) * 100)));
}

export function ratingsWheel(p: Player): Wheel {
  return {
    axes: RATING_AXES,
    values: Object.values(ORIGIN_AREAS).map((area) =>
      Math.round(Math.min(100, area.keys.reduce((n, key) => n + p.ratings[key], 0) / area.keys.length))
    ),
    mode: 'ratings',
  };
}

export function playerWheel(state: LeagueState | null | undefined, p: Player): Wheel {
  const mine = state ? seasonNumbers(state, p) : undefined;
  if (!state || !mine) return ratingsWheel(p);
  const peers = pool(state, p.role);
  return {
    axes: SEASON_AXES,
    values: mine.map((v, i) => percentile(peers.map((o) => o[i]), v)),
    mode: 'season',
  };
}
