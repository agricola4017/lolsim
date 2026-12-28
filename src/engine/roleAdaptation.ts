import { Champion, GameRecord, LeagueState, Player, RatingKey, Role } from '../types';

export const ROLE_SWAP_MIN_GAMES = 12;
export const ROLE_SWAP_SEASONS = 2;
export const ROLE_ADAPT_DECAY_GP = 6;

export const ROLE_ADAPT_KEYS: Record<Role, RatingKey[]> = {
  TOP: ['laning', 'lastHitting', 'riskTaking', 'leadership'],
  JGL: ['awareness', 'summonerSpells', 'teamPlayer', 'leadership'],
  MID: ['laning', 'skillShots', 'lastHitting', 'teamFighting'],
  ADC: ['positioning', 'lastHitting', 'teamFighting', 'laning'],
  SUP: ['awareness', 'leadership', 'teamPlayer', 'teamFighting'],
};

export interface RoleAdaptOutcome {
  /** Role the player spent a qualifying season learning (biases offseason attribute growth). */
  adaptRole?: Role;
  /** Set when a Year 1 off-role unlocks a new secondaryRole. */
  learnedSecondary?: Role;
  /** Set when a Year 1 off-role was already secondaryRole and logged 1/2 seasons. */
  progressedRole?: Role;
  /** Set when a Year 2 off-role completes a full primary role switch. */
  swapped?: { from: Role; to: Role };
}

export interface RoleAdaptStatus {
  role: Role;
  seasons: number;
  seasonGames: number;
  neededGames: number;
  neededSeasons: number;
}

/** Track per-season off-role games played (regular season, playoffs, and Worlds). Zero RNG. */
export function recordOffRoleGames(
  state: LeagueState,
  game: GameRecord,
  playerMap: Map<number, Player>
): void {
  if (state.world === 'fixed') return;
  for (const pb of [...game.blue.players, ...game.red.players]) {
    const player = playerMap.get(pb.pid);
    if (!player || player.tid < 0 || player.legend || player.locked) continue;
    if (pb.role === player.role) continue;

    if (!player.roleAdapt) {
      player.roleAdapt = { season: game.season, games: {} };
    } else if (player.roleAdapt.season !== game.season) {
      player.roleAdapt.season = game.season;
      player.roleAdapt.games = {};
    }
    player.roleAdapt.games[pb.role] = (player.roleAdapt.games[pb.role] ?? 0) + 1;
  }
}

/** Deterministically raise champion mastery for a newly learned role. Zero Math.random(). */
function seedRoleMastery(
  player: Player,
  role: Role,
  champions: Champion[],
  level: 'secondary' | 'primary'
): void {
  for (const c of champions) {
    if (c.primaryRole !== role && !c.roles.includes(role)) continue;
    const offset =
      ((player.pid * 31 + c.id.length * 17 + c.name.charCodeAt(0) * 13) % 15) - 7;
    const target =
      level === 'secondary'
        ? Math.max(35, Math.min(90, Math.round(Math.min(88, player.ratings.ovr) - 6 + offset)))
        : Math.max(40, Math.min(96, Math.round(Math.min(95, player.ratings.ovr) + 2 + offset)));
    if ((player.champMastery[c.id] ?? 0) < target) {
      player.champMastery[c.id] = target;
    }
  }
}

/**
 * Evaluate offseason role adaptation for a player after a season ends.
 * - Year 1 (12+ GP in an off-role): unlocks secondaryRole (-10% instead of -28%) and records 1/2 yr.
 * - Year 2 (12+ GP in that same off-role): swaps primary role to it, keeping old primary as secondary.
 * - Playing >= 6 GP outside a tracked off-role without hitting 12 GP resets unfinished progress.
 * - Sitting on the bench (< 6 GP) preserves unfinished progress.
 */
export function processOffseasonRoleAdaptation(
  state: LeagueState,
  player: Player,
  nextSeason: number,
  seasonGp: number
): RoleAdaptOutcome {
  if (!player.roleAdapt || player.legend || player.locked || state.world === 'fixed') {
    return {};
  }
  const seasonGames =
    player.roleAdapt.season === state.season ? player.roleAdapt.games : {};

  let bestRole: Role | undefined;
  let bestGp = 0;
  for (const [role, gp] of Object.entries(seasonGames) as [Role, number | undefined][]) {
    if (role === player.role || !gp) continue;
    if (gp > bestGp) {
      bestRole = role;
      bestGp = gp;
    }
  }

  const seasonsByRole: Partial<Record<Role, number>> = {
    ...(player.roleAdapt.seasonsByRole ?? {}),
  };
  delete seasonsByRole[player.role];

  if (bestRole && bestGp >= ROLE_SWAP_MIN_GAMES) {
    const nextCount = (seasonsByRole[bestRole] ?? 0) + 1;
    if (nextCount >= ROLE_SWAP_SEASONS) {
      const oldRole = player.role;
      player.role = bestRole;
      player.secondaryRole = oldRole;
      delete player.roleAdapt;
      seedRoleMastery(player, bestRole, state.champions, 'primary');
      return { adaptRole: bestRole, swapped: { from: oldRole, to: bestRole } };
    }
    player.roleAdapt = {
      season: nextSeason,
      games: {},
      seasonsByRole: { [bestRole]: nextCount },
    };
    if (player.secondaryRole !== bestRole) {
      player.secondaryRole = bestRole;
      seedRoleMastery(player, bestRole, state.champions, 'secondary');
      return { adaptRole: bestRole, learnedSecondary: bestRole };
    }
    return { adaptRole: bestRole, progressedRole: bestRole };
  }

  for (const [role, count] of Object.entries(seasonsByRole) as [Role, number | undefined][]) {
    const rGp = seasonGames[role] ?? 0;
    const otherGp = Math.max(0, seasonGp - rGp);
    if (!count || otherGp >= ROLE_ADAPT_DECAY_GP) {
      delete seasonsByRole[role];
    }
  }

  if (Object.keys(seasonsByRole).length === 0) {
    delete player.roleAdapt;
  } else {
    player.roleAdapt = {
      season: nextSeason,
      games: {},
      seasonsByRole,
    };
  }
  return {};
}

export function getRoleAdaptStatus(
  state: LeagueState,
  player: Player,
  targetRole?: Role
): RoleAdaptStatus | undefined {
  const adapt = player.roleAdapt;
  if (targetRole) {
    if (targetRole === player.role) return undefined;
    const seasons = adapt?.seasonsByRole?.[targetRole] ?? 0;
    const seasonGames =
      adapt?.season === state.season ? adapt.games[targetRole] ?? 0 : 0;
    return {
      role: targetRole,
      seasons,
      seasonGames,
      neededGames: ROLE_SWAP_MIN_GAMES,
      neededSeasons: ROLE_SWAP_SEASONS,
    };
  }

  if (!adapt) return undefined;
  const roles = new Set<Role>([
    ...(Object.keys(adapt.seasonsByRole ?? {}) as Role[]),
    ...(adapt.season === state.season ? (Object.keys(adapt.games) as Role[]) : []),
  ]);
  let best: RoleAdaptStatus | undefined;
  let bestScore = 0;
  for (const role of roles) {
    if (role === player.role) continue;
    const seasons = adapt.seasonsByRole?.[role] ?? 0;
    const seasonGames = adapt.season === state.season ? adapt.games[role] ?? 0 : 0;
    const score = seasons * 100 + seasonGames;
    if (score > bestScore) {
      bestScore = score;
      best = {
        role,
        seasons,
        seasonGames,
        neededGames: ROLE_SWAP_MIN_GAMES,
        neededSeasons: ROLE_SWAP_SEASONS,
      };
    }
  }
  if (!best || (best.seasons === 0 && best.seasonGames < 3)) return undefined;
  return best;
}

export function roleAdaptHint(
  state: LeagueState,
  player: Player,
  slotRole: Role
): string | undefined {
  if (slotRole === player.role) return undefined;
  const st = getRoleAdaptStatus(state, player, slotRole);
  const seasons = st?.seasons ?? 0;
  const seasonGames = st?.seasonGames ?? 0;
  if (seasons >= 1) {
    return `Adapting to ${slotRole}: ${seasons}/${ROLE_SWAP_SEASONS} yr (${seasonGames}/${ROLE_SWAP_MIN_GAMES} GP this season — full role swap after ${ROLE_SWAP_SEASONS} yrs)`;
  }
  if (seasonGames > 0) {
    return `Adapting to ${slotRole}: ${seasonGames}/${ROLE_SWAP_MIN_GAMES} GP this season (${
      player.secondaryRole === slotRole ? 'full swap' : 'Flex -10% after 1 yr, full swap'
    } after ${ROLE_SWAP_SEASONS} yrs)`;
  }
  return `Play ${ROLE_SWAP_MIN_GAMES}+ GP at ${slotRole} to ${
    player.secondaryRole === slotRole
      ? `work toward a full role swap (${ROLE_SWAP_SEASONS} yrs)`
      : `unlock Flex (-10%) in 1 yr and switch roles in ${ROLE_SWAP_SEASONS} yrs`
  }.`;
}
