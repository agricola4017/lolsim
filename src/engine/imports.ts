import { GameRecord, LeagueState, Player, Region, Team, TimelineEvent } from '../types';

export const DEFAULT_IMPORT_LIMIT = 2;
export const UNLIMITED_IMPORTS = 5;
export const RESIDENCY_YEARS = 3;
export const MAX_RAMP_PENALTY = 3.5;

export type ResidencyBloc = 'AMERICAS' | 'EMEA' | 'KOREA' | 'APAC_EAST';

export interface ImportSortOpts {
  team: Team;
  importLimit: number;
}

const BLOC_MEMBERS: Record<ResidencyBloc, Region[]> = {
  AMERICAS: ['NA', 'BR', 'LATAM', 'OCE'],
  EMEA: ['EU', 'TR'],
  KOREA: ['KR'],
  APAC_EAST: ['CN', 'TW', 'VN', 'JP'],
};

export function residencyBloc(region: Region): ResidencyBloc {
  if (region === 'NA' || region === 'BR' || region === 'LATAM' || region === 'OCE') return 'AMERICAS';
  if (region === 'EU' || region === 'TR') return 'EMEA';
  if (region === 'KR') return 'KOREA';
  return 'APAC_EAST';
}

export function blocRegions(bloc: ResidencyBloc): Region[] {
  return BLOC_MEMBERS[bloc];
}

/** Pick the team's own region 75% of the time, or another region in its residency bloc 25% of the time. */
export function pickBlocRegion(teamRegion: Region): Region {
  const members = blocRegions(residencyBloc(teamRegion));
  if (members.length <= 1 || Math.random() < 0.75) return teamRegion;
  const others = members.filter((r) => r !== teamRegion);
  return others[Math.floor(Math.random() * others.length)] ?? teamRegion;
}

export function importCap(state: LeagueState): number {
  return state.settings.importLimit ?? DEFAULT_IMPORT_LIMIT;
}

export function importsUnlimited(state: LeagueState): boolean {
  return importCap(state) >= UNLIMITED_IMPORTS;
}

export function isResident(player: Player, team: Team): boolean {
  const teamBloc = residencyBloc(team.region);
  if (residencyBloc(player.region) === teamBloc) return true;
  if (player.homegrownTid === team.tid) return true;
  if (player.tid === team.tid && player.yearsWithTeam >= RESIDENCY_YEARS) return true;
  if (player.residentRegions?.some((r) => residencyBloc(r) === teamBloc)) return true;
  return false;
}

export function residencyTag(player: Player, team: Team): 'HG' | 'RES' | 'IMP' {
  if (player.homegrownTid === team.tid) return 'HG';
  return isResident(player, team) ? 'RES' : 'IMP';
}

export function starterImportCount(players: Player[], team: Team): number {
  return players.filter(
    (p) => p.tid === team.tid && p.rosterSlot >= 0 && p.rosterSlot < 5 && !isResident(p, team)
  ).length;
}

export function swapImportProblem(
  state: LeagueState,
  tid: number,
  pidA: number,
  pidB: number
): string | undefined {
  if (state.settings.enabled || importsUnlimited(state)) return undefined;
  const team = state.teams.find((t) => t.tid === tid);
  if (!team) return undefined;
  const roster = state.players
    .filter((p) => p.tid === tid)
    .sort((x, y) => x.rosterSlot - y.rosterSlot);
  const idxA = roster.findIndex((p) => p.pid === pidA);
  const idxB = roster.findIndex((p) => p.pid === pidB);
  if (idxA < 0 || idxB < 0 || idxA === idxB) return undefined;

  // The first player in each of slots 0-4 starts, as an open slot can sit anywhere among them
  const slots = new Set<number>();
  const starting = new Set<number>();
  for (const p of roster) {
    if (p.rosterSlot < 0 || p.rosterSlot > 4 || slots.has(p.rosterSlot)) continue;
    slots.add(p.rosterSlot);
    starting.add(p.pid);
  }
  const a = roster[idxA];
  const b = roster[idxB];
  if (starting.has(a.pid) === starting.has(b.pid)) return undefined;
  const [out, incoming] = starting.has(a.pid) ? [a, b] : [b, a];

  const limit = importCap(state);
  const before = roster.filter((p) => starting.has(p.pid) && !isResident(p, team)).length;
  const after = before - Number(!isResident(out, team)) + Number(!isResident(incoming, team));

  if (after > limit && after > before) {
    return `Import limit reached (${limit} max in starting 5). Bench an import first.`;
  }
  return undefined;
}

/** Why a bench player can't take an open starter slot, or undefined if they can. */
export function openSlotImportProblem(state: LeagueState, tid: number, pid: number): string | undefined {
  if (state.settings.enabled || importsUnlimited(state)) return undefined;
  const team = state.teams.find((t) => t.tid === tid);
  const player = state.players.find((p) => p.pid === pid && p.tid === tid);
  if (!team || !player || player.rosterSlot < 5 || isResident(player, team)) return undefined;
  const limit = importCap(state);
  return starterImportCount(state.players, team) >= limit
    ? `Import limit reached (${limit} max in starting 5). Bench an import first.`
    : undefined;
}

export function canAiSignImport(
  state: LeagueState,
  team: Team,
  incoming: Player,
  replacedStarter?: Player
): boolean {
  if (importsUnlimited(state) || isResident(incoming, team)) return true;
  const limit = importCap(state);
  if (starterImportCount(state.players, team) < limit) return true;
  return Boolean(replacedStarter && !isResident(replacedStarter, team));
}

export function langGroup(region: Region): string {
  if (region === 'NA' || region === 'EU' || region === 'OCE') return 'EN';
  if (region === 'KR') return 'KR';
  if (region === 'CN' || region === 'TW') return 'ZH';
  if (region === 'BR' || region === 'LATAM') return 'ES_PT';
  return region;
}

export function estimateRampGames(state: LeagueState, player: Player, team: Team): number {
  if (state.settings.languageRamp === false) return 0;
  if (isResident(player, team)) return 0;
  const pLang = langGroup(player.region);
  if (pLang === langGroup(team.region)) return 0;
  if (player.lastLoan && langGroup(player.lastLoan.region) === langGroup(team.region)) return 0;

  let need = Math.max(4, Math.min(12, Math.round(12 - (player.ratings.adaptability - 40) / 10)));
  const hasCompatriot = state.players.some(
    (x) => x.tid === team.tid && x.pid !== player.pid && langGroup(x.region) === pLang
  );
  if (hasCompatriot) {
    need = Math.max(4, Math.round(need * 0.65));
  }
  return need;
}

export function applyImportRamp(state: LeagueState, player: Player, team: Team): void {
  const need = estimateRampGames(state, player, team);
  if (need > 0) {
    player.synergyRamp = { region: team.region, games: 0, need };
  } else {
    delete player.synergyRamp;
  }
}

export function importRampPenalty(player: Player): number {
  const ramp = player.synergyRamp;
  if (!ramp || ramp.need <= 0 || ramp.games >= ramp.need) return 0;
  return -MAX_RAMP_PENALTY * (1 - ramp.games / ramp.need);
}

export function averageRampPenalty(starters: Player[]): number {
  if (starters.length === 0) return 0;
  return starters.reduce((sum, p) => sum + importRampPenalty(p), 0) / starters.length;
}

export function tickImportRamp(
  state: LeagueState,
  game: GameRecord,
  playerMap: Map<number, Player>
): void {
  for (const pb of [...game.blue.players, ...game.red.players]) {
    const p = playerMap.get(pb.pid);
    if (!p?.synergyRamp) continue;
    p.synergyRamp.games += 1;
    if (p.synergyRamp.games >= p.synergyRamp.need) {
      delete p.synergyRamp;
      const ev: TimelineEvent = {
        id: `comms-${state.season}-${state.day}-${p.pid}`,
        season: state.season,
        day: state.day,
        type: 'feat',
        text: `${p.ign} has fully adjusted to team communications.`,
        pids: [p.pid],
        tids: p.tid >= 0 ? [p.tid] : undefined,
      };
      p.storyline.push(ev);
      if (p.tid === state.userTid) state.events.push(ev);
    }
  }
}

export function grantResidencyIfReady(
  state: LeagueState,
  player: Player,
  team: Team
): TimelineEvent | undefined {
  if (player.yearsWithTeam < RESIDENCY_YEARS) return undefined;
  const teamBloc = residencyBloc(team.region);
  if (residencyBloc(player.region) === teamBloc) return undefined;
  if (player.homegrownTid === team.tid) return undefined;
  if (player.residentRegions?.some((r) => residencyBloc(r) === teamBloc)) return undefined;

  player.residentRegions = [...(player.residentRegions ?? []), team.region];
  const ev: TimelineEvent = {
    id: `res-${state.season + 1}-${player.pid}-${team.tid}`,
    season: state.season + 1,
    day: 0,
    type: 'league',
    text: `${player.ign} earned ${team.region} residency after ${RESIDENCY_YEARS} seasons with ${team.name}.`,
    pids: [player.pid],
    tids: [team.tid],
  };
  player.storyline.push(ev);
  return ev;
}

/** Idempotent save migration: sets default import rules and grandfathers over-cap legacy starters. */
export function ensureImportMigration(state: LeagueState): void {
  if (state.settings.importLimit === undefined) {
    state.settings.importLimit = DEFAULT_IMPORT_LIMIT;
  }
  if (state.settings.languageRamp === undefined) {
    state.settings.languageRamp = true;
  }
  const teamById = new Map(state.teams.map((t) => [t.tid, t]));
  for (const p of state.players) {
    if (p.tid < 0 || p.yearsWithTeam < RESIDENCY_YEARS) continue;
    const team = teamById.get(p.tid);
    if (!team) continue;
    const teamBloc = residencyBloc(team.region);
    if (residencyBloc(p.region) === teamBloc || p.homegrownTid === team.tid) continue;
    if (!p.residentRegions?.some((r) => residencyBloc(r) === teamBloc)) {
      p.residentRegions = [...(p.residentRegions ?? []), team.region];
    }
  }
  if (importsUnlimited(state)) return;
  const limit = importCap(state);
  for (const team of state.teams) {
    const teamBloc = residencyBloc(team.region);
    const nonResStarters = state.players
      .filter((p) => p.tid === team.tid && p.rosterSlot >= 0 && p.rosterSlot < 5 && !isResident(p, team))
      .sort((a, b) => b.yearsWithTeam - a.yearsWithTeam || b.ratings.ovr - a.ratings.ovr);
    let excess = nonResStarters.length - limit;
    for (let i = 0; i < nonResStarters.length && excess > 0; i++) {
      const p = nonResStarters[i];
      if (!p.residentRegions?.some((r) => residencyBloc(r) === teamBloc)) {
        p.residentRegions = [...(p.residentRegions ?? []), team.region];
      }
      excess -= 1;
    }
  }
}
