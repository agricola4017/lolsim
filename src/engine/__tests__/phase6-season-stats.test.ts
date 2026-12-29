import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { SeasonStatsView } from '../../views/SeasonStatsView';
import { advancePhase, createNewLeague, simToPhaseEnd } from '../league';
import { buildSeasonSummary, getSeasonSummary, listSummarySeasons } from '../seasonSummary';

const play = (s: LeagueState) =>
  s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' ? simToPhaseEnd(s) : advancePhase(s);

const { first, ended, later } = withSeed(51, () => {
  let s: LeagueState = createNewLeague();
  const first = s.season;
  while (s.phase !== 'RESIGNING') s = play(s);
  const ended = s;
  while (s.season < first + 2 || s.phase !== 'REGULAR_SEASON') s = play(s);
  return { first, ended, later: s };
});

describe('Season summary', () => {
  const summary = buildSeasonSummary(ended, first);

  it('covers every team, stage and leader', () => {
    expect(summary.teams).toHaveLength(16);
    expect(summary.teams.reduce((n, t) => n + t.wins, 0)).toBe(240);
    expect(summary.players.regular.length).toBeGreaterThanOrEqual(80);
    expect(summary.players.playoffs.length).toBeGreaterThanOrEqual(30);
    expect(summary.players.worlds.length).toBeGreaterThanOrEqual(30);
    expect(summary.records).toHaveLength(5);
    expect(summary.records.some((r) => r.label === 'Highest OP score')).toBe(true);
    expect(summary.records.some((r) => r.label === 'Best MVP score')).toBe(false);
    expect(summary.champion).toBeTruthy();
    expect(summary.worldsChampion).toBeTruthy();
    expect(summary.picks).toHaveLength(5);
    expect(summary.upsets.every((u) => u.chance < 50)).toBe(true);
    expect(JSON.stringify(summary)).not.toMatch(/NaN|null|\?\?\?/);
  });

  it('keeps Worlds matches out of league totals', () => {
    const mine = summary.players.regular.reduce((n, p) => n + p.gp, 0);
    expect(mine).toBe(240 * 10);
  });

  it('is saved when the season rolls over and stays the same', () => {
    expect(later.seasonSummaries!.map((s) => s.season)).toEqual([first, first + 1]);
    expect(getSeasonSummary(later, first)).toEqual(summary);
    expect(listSummarySeasons(later).slice(-2)).toEqual([first + 1, first]);
  });

  it('opens without the season’s match logs', () => {
    const trimmed = { ...later, games: later.games.filter((g) => g.season !== first) };
    expect(getSeasonSummary(trimmed, first)).toEqual(summary);
  });

  it('renders', () => {
    const page = renderToStaticMarkup(
      createElement(SeasonStatsView, {
        state: ended,
        onSelectPlayer: () => {},
        onSelectTeam: () => {},
        onSelectGame: () => {},
      })
    );
    expect(page).toContain(`Season ${first} Stats`);
    expect(page).toContain('Analyst picks graded');
  });
});
