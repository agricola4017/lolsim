import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SeriesCallsCard } from '../../components/SeriesCallsCard';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { ANALYSTS, countSeriesPicks } from '../analysts';
import { createNewLeague, simNextDay } from '../league';

/** Play one season up to the end of Worlds, keeping the state the playoffs opened with. */
const season = withSeed(7, () => {
  let s: LeagueState = createNewLeague();
  let opening: LeagueState | undefined;
  const played: LeagueState['games'] = [];
  for (let i = 0; i < 300 && s.phase !== 'RESIGNING'; i++) {
    s = simNextDay(s);
    if (s.phase === 'PLAYOFFS' && !opening) opening = s;
    if (s.phase === 'REGULAR_SEASON') played.splice(0, played.length, ...s.games);
  }
  return { opening: opening!, done: s, played };
});

describe('Analysts disagreeing', () => {
  it('do not all back the same side most of the time', () => {
    const split = season.played.filter((g) => new Set(g.analystOdds!.map((o) => o >= 50)).size > 1);
    expect(split.length / season.played.length).toBeGreaterThan(0.3);
  });

  it('pick a winner and a score for every series before it starts', () => {
    const open = season.opening.seriesCalls!;
    expect(open).toHaveLength(2);
    for (const call of open) {
      expect(call.result).toBeUndefined();
      expect(call.picks).toHaveLength(ANALYSTS.length);
      for (const pick of call.picks) {
        expect(pick.lost).toBeLessThan(Math.ceil(call.bestOf / 2));
        expect(pick.why).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it('cover the playoffs, the qualifier and Worlds, and are graded without changing', () => {
    const calls = season.done.seriesCalls!;
    expect(new Set(calls.map((c) => c.stage))).toEqual(new Set(['playoffs', 'qualifier', 'worlds']));
    expect(calls.filter((c) => c.stage === 'playoffs')).toHaveLength(5);
    expect(calls.every((c) => c.result)).toBe(true);
    for (const before of season.opening.seriesCalls!) {
      expect(calls.find((c) => c.id === before.id)!.picks).toEqual(before.picks);
    }
    expect(countSeriesPicks(season.done)[0].total).toBe(calls.length);
    expect(renderToStaticMarkup(createElement(SeriesCallsCard, { state: season.done }))).toContain('won 3–');
  });
});
