import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HeadToHead } from '../../components/HeadToHead';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { SeasonReportView } from '../../views/SeasonReportView';
import { WorldsReportView } from '../../views/WorldsReportView';
import { getGameVerdict } from '../gameTags';
import { advancePhase, createNewLeague, simToPhaseEnd } from '../league';
import { simRemainingWorlds } from '../international';
import { buildSeasonReport } from '../seasonReport';
import { getWorldsReport, listWorldsSeasons } from '../worldsReport';

const play = (s: LeagueState) =>
  s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS'
    ? simToPhaseEnd(s)
    : s.phase === 'WORLDS'
      ? simRemainingWorlds(s)
      : advancePhase(s);

const { first, ended, later } = withSeed(51, () => {
  let s: LeagueState = createNewLeague();
  const first = s.season;
  while (s.phase !== 'RESIGNING') s = play(s);
  const ended = s;
  while (s.season < first + 1 || s.phase !== 'REGULAR_SEASON') s = play(s);
  return { first, ended, later: s };
});

const noop = () => {};
const props = { onSelectPlayer: noop, onSelectGame: noop, onNavigate: noop };

describe('Season and Worlds reviews', () => {
  it('tells the season from the club’s side', () => {
    const report = buildSeasonReport(ended, first);
    expect(report.form).toHaveLength(report.record.wins + report.record.losses);
    expect(report.players.length).toBeGreaterThanOrEqual(5);
    expect(report.moments.length).toBeGreaterThan(2);
    expect(report.opponents.length).toBe(11);
    expect(report.story.length).toBeGreaterThan(2);
    expect(JSON.stringify(report)).not.toMatch(/NaN|Infinity|\?\?\?/);
  });

  it('keeps the whole Worlds story once the season rolls over', () => {
    const now = getWorldsReport(ended, first)!;
    expect(now.field.length).toBeGreaterThanOrEqual(8);
    expect(now.final!.games.length).toBeGreaterThanOrEqual(3);
    expect(now.partial).toBe(false);
    expect(JSON.stringify(now)).not.toMatch(/NaN|Infinity|\?\?\?/);
    expect(listWorldsSeasons(later)).toContain(first);
    const kept = getWorldsReport(later, first)!;
    expect(kept.champion).toBe(now.champion);
    expect(kept.series).toEqual(now.series);
    expect(kept.partial).toBe(false);
  });

  it('shows what visitors changed over the winter once there has been one', () => {
    let s = later;
    withSeed(52, () => {
      while (s.phase !== 'RESIGNING') s = play(s);
    });
    const report = getWorldsReport(s, s.season)!;
    expect(report.winter!.length).toBeGreaterThan(0);
    expect(JSON.stringify(report)).not.toMatch(/NaN|undefined|\?\?\?/);
  });

  it('renders both pages', () => {
    expect(renderToStaticMarkup(createElement(SeasonReportView, { state: ended, ...props }))).toContain(`Season ${first} review`);
    expect(renderToStaticMarkup(createElement(WorldsReportView, { state: ended, ...props }))).toContain(`Worlds ${first} review`);
    const fresh = createNewLeague();
    expect(renderToStaticMarkup(createElement(WorldsReportView, { state: fresh, ...props }))).toContain('once a World Championship');
  });

  it('puts both sides of a match head to head, and says what kind of game it was', () => {
    const game = ended.games[0];
    const page = renderToStaticMarkup(createElement(HeadToHead, { game, userTid: ended.userTid, renderName: (p) => p.ign }));
    for (const p of [...game.blue.players, ...game.red.players]) expect(page).toContain(p.ign);
    const kinds = new Set(ended.games.map((g) => getGameVerdict(g).id));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
  });
});
