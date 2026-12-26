import { GamePlayerBox, InternationalTeam, LeagueState, Role, ROLES, WorldsAward, WorldsAwards, WorldsTournament } from '../types';
import { SWISS_ROUNDS, isSwiss } from './worldsFormat';

/** Awards for the whole of Worlds, given as the final ends and before its matches are trimmed. */

const FEWEST_GAMES = 5;
const BREAKOUT_AGE = 21;
/** What going further is worth, per knockout series won, against an average match score. */
const DEPTH = 0.04;

interface Line {
  award: WorldsAward;
  role: Role;
  age: number;
  score: number;
}

/** Everyone who played enough at Worlds, best first. */
function playerLines(worlds: WorldsTournament): Line[] {
  const clubs = new Map<number, { club: InternationalTeam; boxes: GamePlayerBox[] }>();
  const gameClub = new Map(worlds.series.flatMap((s) => s.gids.map((gid) => [gid, s] as const)));
  const byId = new Map(worlds.participants.map((p) => [p.id, p]));
  for (const g of worlds.games) {
    const series = gameClub.get(g.gid);
    if (!series) continue;
    for (const [box, id] of [[g.blue, series.blueId], [g.red, series.redId]] as const) {
      const club = byId.get(id);
      if (!club) continue;
      for (const pb of box.players) {
        const entry = clubs.get(pb.pid) ?? { club, boxes: [] };
        entry.boxes.push(pb);
        clubs.set(pb.pid, entry);
      }
    }
  }
  const depth = (id: string) => worlds.series.filter((s) => s.round >= SWISS_ROUNDS && s.winnerId === id).length;
  return [...clubs.entries()]
    .filter(([, { boxes }]) => boxes.length >= FEWEST_GAMES)
    .map(([pid, { club, boxes }]) => {
      const mean = (of: (b: GamePlayerBox) => number) => boxes.reduce((sum, b) => sum + of(b), 0) / boxes.length;
      const role = boxes[boxes.length - 1].role;
      return {
        award: {
          pid,
          ign: boxes[0].ign,
          role,
          clubId: club.id,
          abbrev: club.abbrev,
          line: `${mean((b) => b.kills).toFixed(1)} / ${mean((b) => b.deaths).toFixed(1)} / ${mean((b) => b.assists).toFixed(1)} in ${boxes.length} games`,
        },
        role,
        age: club.starters.find((p) => p.pid === pid)?.age ?? 99,
        score: mean((b) => b.mvpScore) * (1 + DEPTH * depth(club.id)),
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function computeWorldsAwards(worlds: WorldsTournament): WorldsAwards | undefined {
  if (!isSwiss(worlds)) return undefined;
  const lines = playerLines(worlds);
  if (lines.length === 0) return undefined;
  const five = ROLES.flatMap((role) => lines.find((l) => l.role === role)?.award ?? []);
  const mvp = lines[0].award;
  const breakout = lines.find((l) => l.age <= BREAKOUT_AGE && l.award !== mvp)?.award;
  return { mvp, five, ...(breakout && { breakout }) };
}

/** Put the awards on the league's own players. Mutates the state. */
export function giveWorldsAwards(state: LeagueState, worlds: WorldsTournament): void {
  worlds.awards = computeWorldsAwards(worlds);
  if (!worlds.awards) return;
  const { mvp, five, breakout } = worlds.awards;
  const give = (award: WorldsAward | undefined, type: string) => {
    const tid = worlds.participants.find((p) => p.id === award?.clubId)?.tid;
    if (!award || tid === undefined) return;
    state.players.find((p) => p.pid === award.pid)?.awards.push({ season: worlds.season, type, tid });
  };
  give(mvp, 'Worlds MVP');
  for (const award of five) give(award, 'All-Worlds');
  give(breakout, 'Worlds Breakout Player');
}

/** Players who shone at Worlds ask for more until the next season starts. */
export function worldsPremium(state: LeagueState, pid: number): number {
  const awards = state.worlds?.season === state.season && state.worlds.completed ? state.worlds.awards : undefined;
  if (!awards) return 1;
  if (awards.mvp.pid === pid) return 1.15;
  return awards.breakout?.pid === pid || awards.five.some((a) => a.pid === pid) ? 1.1 : 1;
}
