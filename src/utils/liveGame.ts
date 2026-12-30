import { GamePlayerBox, GameRecord } from '../types';

export interface LivePlayer {
  /** Missing for matches saved before kills were recorded play by play. */
  kda?: [number, number, number];
  cs: number;
  gold: number;
}

export interface LiveTeam {
  kills: number;
  gold: number;
  towers: number;
  dragons: number;
  heralds: number;
  barons: number;
  players: LivePlayer[];
}

export interface LiveGame {
  minute: number;
  goldDiff: number;
  /** Blue's chance of winning, 0 to 100. Missing for older matches. */
  win?: number;
  blue: LiveTeam;
  red: LiveTeam;
}

function csAt(p: GamePlayerBox, minute: number, duration: number): number {
  if (minute <= 15) return (p.csAt15 * minute) / Math.min(15, duration);
  return p.csAt15 + ((p.cs - p.csAt15) * (minute - 15)) / Math.max(1, duration - 15);
}

/** The state of a match right after one of its events, from what has happened so far. */
export function getLiveGame(game: GameRecord, eventIdx: number): LiveGame {
  const seen = game.playByPlay.slice(0, Math.max(0, eventIdx) + 1);
  const last = seen[seen.length - 1];
  const minute = last?.minute ?? 0;
  const goldDiff = last?.goldDiff ?? 0;
  const hasKills = game.playByPlay.some((e) => e.score);

  // Blue players are 0-4 and red players are 5-9, as [kills, deaths, assists]
  const kda = Array.from({ length: 10 }, (): [number, number, number] => [0, 0, 0]);
  for (const [killer, victim, ...helpers] of seen.flatMap((e) => e.kills ?? [])) {
    kda[killer][0] += 1;
    kda[victim][1] += 1;
    for (const h of helpers) kda[h][2] += 1;
  }

  const buildTeam = (side: 'blue' | 'red'): LiveTeam => {
    const box = game[side];
    const count = (type: string) => seen.filter((e) => e.type === type && e.tid === box.tid).length;
    const players = box.players.map((p, i): LivePlayer => {
      const line = kda[side === 'blue' ? i : i + 5];
      const cs = Math.round(csAt(p, minute, game.durationMin));
      const income = 500 + minute * (p.role === 'SUP' ? 220 : 135) + cs * 20.5;
      return { kda: hasKills ? line : undefined, cs, gold: income + line[0] * 300 + line[2] * 80 };
    });
    return {
      kills: last?.score?.[side === 'blue' ? 0 : 1] ?? count('kill') + count('first_blood'),
      gold: 0,
      towers: count('tower'),
      dragons: count('dragon'),
      heralds: count('herald'),
      barons: count('baron'),
      players,
    };
  };

  const blue = buildTeam('blue');
  const red = buildTeam('red');
  // Player gold is estimated, so shift both teams to match the recorded gold difference
  const sum = (t: LiveTeam) => t.players.reduce((s, p) => s + p.gold, 0);
  const shift = (goldDiff - (sum(blue) - sum(red))) / 10;
  for (const p of blue.players) p.gold = Math.max(0, Math.round(p.gold + shift));
  for (const p of red.players) p.gold = Math.max(0, Math.round(p.gold - shift));
  blue.gold = sum(blue);
  red.gold = sum(red);
  return { minute, goldDiff, win: last?.win, blue, red };
}

export interface OtherScore {
  gid: number;
  blue: { tid: number; kills: number };
  red: { tid: number; kills: number };
  /** Blue minus red. */
  goldDiff: number;
  final: boolean;
  /** Only set once the match is over. */
  winnerTid?: number;
}

/** A match played alongside the watched one, as it stood at this minute. */
export function scoreAt(game: GameRecord, minute: number): OtherScore {
  const final = minute >= game.durationMin;
  const last = [...game.playByPlay].reverse().find((e) => e.minute <= minute);
  const score = final ? [game.blue.kills, game.red.kills] : (last?.score ?? [0, 0]);
  return {
    gid: game.gid,
    blue: { tid: game.blue.tid, kills: score[0] },
    red: { tid: game.red.tid, kills: score[1] },
    goldDiff: last?.goldDiff ?? 0,
    final,
    winnerTid: final ? game.winnerTid : undefined,
  };
}
