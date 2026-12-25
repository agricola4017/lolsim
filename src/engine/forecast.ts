import { LeagueState, PlayoffSeries } from '../types';
import { withSeed } from '../utils/seededRandom';
import { estimateWinChance } from './odds';

export interface TeamForecast {
  playoffs: number; // chance, 0 to 1
  title: number;
  /** Chance of each regular-season place, first place first. */
  finish: number[];
}

/**
 * Play the rest of the season many times from the given team strengths (in OVR points). Once the
 * bracket is set, it follows the real series. The same league on the same day always gets the same
 * answer, so odds don't change when a page reloads.
 */
export function forecastSeason(
  state: LeagueState,
  strengths: Map<number, number>,
  trials: number
): Map<number, TeamForecast> {
  const seed = state.season * 1000 + state.games.length + state.day * 7;
  return withSeed(seed, () => runTrials(state, strengths, trials));
}

function runTrials(
  state: LeagueState,
  strengths: Map<number, number>,
  trials: number
): Map<number, TeamForecast> {
  const tids = state.teams.map((t) => t.tid);
  const strengthOf = (tid: number) => strengths.get(tid) ?? 50;
  const counts = new Map(
    tids.map((tid) => [tid, { playoffs: 0, title: 0, finish: tids.map(() => 0) }])
  );
  const winChance = (a: number, b: number) => estimateWinChance(strengthOf(a) - strengthOf(b));

  const playSeries = (a: number, b: number, aWins = 0, bWins = 0): number => {
    const p = winChance(a, b);
    while (aWins < 3 && bWins < 3) {
      if (Math.random() < p) aWins++;
      else bWins++;
    }
    return aWins >= 3 ? a : b;
  };

  const bracket = [...state.playoffs].sort((a, b) => a.round - b.round);
  const inBracket = new Set(
    bracket.flatMap((s) => [s.highSeedTid, s.lowSeedTid]).filter((tid) => tid >= 0)
  );
  const playBracket = (): number => {
    const advanced = new Map<string, number>();
    const entrant = (s: PlayoffSeries, slot: 'high' | 'low'): number => {
      const tid = slot === 'high' ? s.highSeedTid : s.lowSeedTid;
      return tid >= 0 ? tid : (advanced.get(`${s.id}:${slot}`) ?? -1);
    };
    let champion = -1;
    for (const s of bracket) {
      const winner =
        s.winnerTid ?? playSeries(entrant(s, 'high'), entrant(s, 'low'), s.highWins, s.lowWins);
      if (s.nextSeriesId) advanced.set(`${s.nextSeriesId}:${s.nextSlot}`, winner);
      else champion = winner;
    }
    return champion;
  };

  const remaining = state.schedule
    .filter((g) => !g.played && !g.playoffs)
    .map((g) => ({ ...g, p: winChance(g.blueTid, g.redTid) }));

  for (let i = 0; i < trials; i++) {
    if (bracket.length > 0) {
      for (const tid of inBracket) counts.get(tid)!.playoffs++;
      const champion = counts.get(playBracket());
      if (champion) champion.title++;
      continue;
    }

    const wins = new Map(state.teams.map((t) => [t.tid, t.wins + Math.random() * 0.5]));
    for (const g of remaining) {
      const winner = Math.random() < g.p ? g.blueTid : g.redTid;
      wins.set(winner, (wins.get(winner) ?? 0) + 1);
    }
    const order = [...tids].sort((a, b) => wins.get(b)! - wins.get(a)!);
    order.forEach((tid, place) => counts.get(tid)!.finish[place]++);
    order.slice(0, 6).forEach((tid) => counts.get(tid)!.playoffs++);

    const semi1 = playSeries(order[0], playSeries(order[3], order[4]));
    const semi2 = playSeries(order[1], playSeries(order[2], order[5]));
    counts.get(playSeries(semi1, semi2))!.title++;
  }

  return new Map(
    [...counts].map(([tid, c]) => [
      tid,
      {
        playoffs: c.playoffs / trials,
        title: c.title / trials,
        finish: c.finish.map((n) => n / trials),
      },
    ])
  );
}
