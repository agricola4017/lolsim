import { CallKind, GamePlan, LeagueState, Player } from '../types';
import { cloneState } from './cloneState';
import { playerStyle, STYLES, styleOf } from './meta';

/**
 * One call before each elimination series: deny their star's signature champion, protect yours, or
 * prepare for their style. Opponents sometimes play off-style, so the read can be wrong.
 */

const DENY_POINTS = 3.5;
/** After this many games the opponent has adapted to the ban. */
const DENY_GAMES = 2;
const COMFORT_POINTS = 2;
const COUNTER_RIGHT = 5;
const COUNTER_WRONG = -2;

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

/** The user's unfinished playoff or Worlds series, if both sides are known. */
export function userSeries(state: LeagueState): EliminationSeries | undefined {
  if (state.settings.spectatorMode) return undefined;
  const tid = state.userTid;
  if (state.phase === 'PLAYOFFS') {
    const s = state.playoffs.find(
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

/** How often this opponent turns up with something else: 20 to 50%, fixed for the season. */
export function offStyleChance(state: LeagueState, them: Side): number {
  return 0.2 + (hash(`${state.season}-${them.abbrev}`) % 4) * 0.1;
}

/** The style they will play this series. Decided by the series, so the call can't change it. */
export function seriesStyle(state: LeagueState, series: EliminationSeries): GamePlan {
  const usual = usualStyle(series.them);
  const roll = hash(`${state.season}-${series.id}-${series.them.abbrev}`);
  if ((roll % 100) / 100 >= offStyleChance(state, series.them)) return usual;
  return STYLES.filter((s) => s !== usual)[roll % 2];
}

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
    `${series.them.abbrev} play ${names[usual]} in ${Math.round((1 - offStyleChance(state, series.them)) * 100)}% of series.`,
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

export function makeCall(state: LeagueState, kind: CallKind, style?: GamePlan): LeagueState {
  const series = userSeries(state);
  if (!series || series.started) return state;
  const target = kind === 'deny' ? starPick(state, series.them) : kind === 'comfort' ? starPick(state, series.us) : undefined;
  if (kind === 'counter' ? !style : !target) return state;
  const next = cloneState(state);
  next.call = { season: next.season, seriesId: series.id, kind, style, champ: target?.champ };
  return next;
}

export interface CallEffects {
  /** Added to each side's edge, blue then red. */
  edge: [number, number];
  plans: [GamePlan | undefined, GamePlan | undefined];
  banned: string[];
  kept: string[];
}

/** What the series and the call do to one match. Undefined for matches without the user. */
export function callEffects(
  state: LeagueState,
  seriesId: string,
  blueTid: number,
  gameNumber: number
): CallEffects | undefined {
  const series = userSeries(state);
  if (!series || series.id !== seriesId) return undefined;
  const call = state.call?.season === state.season && state.call.seriesId === seriesId ? state.call : undefined;
  const theirs = seriesStyle(state, series);
  let points = 0;
  if (call?.kind === 'deny' && gameNumber <= DENY_GAMES) points = DENY_POINTS;
  if (call?.kind === 'comfort') points = COMFORT_POINTS;
  if (call?.kind === 'counter') points = call.style === theirs ? COUNTER_RIGHT : COUNTER_WRONG;
  const weBlue = blueTid === series.us.tid;
  return {
    edge: weBlue ? [points, 0] : [0, points],
    plans: weBlue ? [undefined, theirs] : [theirs, undefined],
    banned: call?.kind === 'deny' && call.champ ? [call.champ] : [],
    kept: call?.kind === 'comfort' && call.champ ? [call.champ] : [],
  };
}
