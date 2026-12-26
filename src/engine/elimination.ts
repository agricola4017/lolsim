import { GamePlan, LeagueState, Player } from '../types';
import { playerStyle, STYLES, styleOf } from './meta';

/** Who the user faces in an elimination series, and what scouting knows about them. */

interface Side {
  tid: number;
  abbrev: string;
  starters: Player[];
  /** A league club's chosen style; visitors play to their ratings. */
  style?: GamePlan;
}

export interface EliminationSeries {
  id: string;
  name: string;
  started: boolean;
  us: Side;
  them: Side;
}

const leagueSide = (state: LeagueState, tid: number): Side => {
  const team = state.teams.find((t) => t.tid === tid)!;
  return {
    tid,
    abbrev: team.abbrev,
    starters: state.players.filter((p) => p.tid === tid && p.rosterSlot < 5),
    style: styleOf(team),
  };
};

/** The user's unfinished playoff, qualifier or Worlds series, if both sides are known. */
export function userSeries(state: LeagueState): EliminationSeries | undefined {
  if (state.settings.spectatorMode) return undefined;
  const tid = state.userTid;
  if (state.phase === 'PLAYOFFS' || state.phase === 'WORLDS_QUALIFIER') {
    const open = state.phase === 'PLAYOFFS' ? state.playoffs : state.qualifier!.series;
    const s = open.find(
      (x) => x.winnerTid === undefined && x.highSeedTid >= 0 && x.lowSeedTid >= 0 && [x.highSeedTid, x.lowSeedTid].includes(tid)
    );
    if (!s) return undefined;
    const other = s.highSeedTid === tid ? s.lowSeedTid : s.highSeedTid;
    return { id: s.id, name: s.roundName, started: s.gids.length > 0, us: leagueSide(state, tid), them: leagueSide(state, other) };
  }
  if (state.phase !== 'WORLDS' || !state.worlds) return undefined;
  const byId = new Map(state.worlds.participants.map((p) => [p.id, p]));
  const s = state.worlds.series.find(
    (x) => !x.winnerId && x.blueId && x.redId && [byId.get(x.blueId)?.tid, byId.get(x.redId)?.tid].includes(tid)
  );
  if (!s) return undefined;
  const [blue, red] = [byId.get(s.blueId)!, byId.get(s.redId)!];
  const them = blue.tid === tid ? red : blue;
  return {
    id: s.id,
    name: s.roundName,
    started: s.gids.length > 0,
    us: leagueSide(state, tid),
    them:
      them.tid !== undefined
        ? leagueSide(state, them.tid)
        : { tid: -1, abbrev: them.abbrev, starters: them.starters.slice(0, 5) },
  };
}

export function usualStyle(side: Side): GamePlan {
  if (side.style) return side.style;
  const count = (s: GamePlan) => side.starters.filter((p) => playerStyle(p) === s).length;
  return [...STYLES].sort((a, b) => count(b) - count(a))[0];
}

const hash = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 100003, 7);

/** How often a club sticks to its usual style: 40 to 55%, fixed for the season, so it is never a giveaway. */
export const chanceOfUsual = (state: LeagueState, abbrev: string): number =>
  (40 + (hash(`${state.season}-${abbrev}`) % 4) * 5) / 100;

/** How often this opponent turns up with something else. */
export const offStyleChance = (state: LeagueState, them: Side): number => 1 - chanceOfUsual(state, them.abbrev);

const best = (players: Player[]) => [...players].sort((a, b) => b.ratings.ovr - a.ratings.ovr);

/** Their star's signature champion, or failing that the one their best player knows best. */
export function starPick(state: LeagueState, side: Side): { player: Player; champ: string } | undefined {
  const player = best(side.starters).find((p) => p.signature) ?? best(side.starters)[0];
  if (!player) return undefined;
  if (player.signature) return { player, champ: player.signature.champ };
  const [id] = Object.entries(player.champMastery).sort((a, b) => b[1] - a[1])[0] ?? [];
  const champ = state.champions.find((c) => c.id === id);
  return champ ? { player, champ: champ.name } : undefined;
}

/** Real numbers to judge the call by. */
export function scoutingLines(state: LeagueState, series: EliminationSeries): string[] {
  const usual = usualStyle(series.them);
  const names = { lane: 'Lane', fight: 'Teamfight', objectives: 'Objectives' };
  const lines = [
    `${series.them.abbrev} play ${names[usual]} in ${Math.round(chanceOfUsual(state, series.them.abbrev) * 100)}% of series.`,
  ];
  const target = starPick(state, series.them);
  if (target) {
    let wins = 0;
    let games = 0;
    for (const g of [...state.games, ...(state.worlds?.games ?? [])]) {
      if (g.season !== state.season) continue;
      for (const box of [g.blue, g.red]) {
        for (const pb of box.players) {
          if (pb.pid !== target.player.pid || pb.champName !== target.champ) continue;
          games += 1;
          wins += box.won ? 1 : 0;
        }
      }
    }
    lines.push(
      games > 0
        ? `Their ${target.player.role}, ${target.player.ign}, is ${wins}–${games - wins} on ${target.champ}.`
        : `Their ${target.player.role}, ${target.player.ign}, favours ${target.champ}.`
    );
  }
  return lines;
}
