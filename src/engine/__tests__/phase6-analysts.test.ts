import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SeasonPreviewPanel } from '../../components/SeasonPreviewPanel';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { ANALYSTS, combineOdds, countRightPicks, getOddsFor, isUpset } from '../analysts';
import { createNewLeague, getStandings, simNextDay, simToPhaseEnd } from '../league';
import { computePowerRankings } from '../powerRankings';

const fresh = withSeed(41, () => createNewLeague());
const played = withSeed(42, () => simNextDay(fresh));
const finished = withSeed(43, () => {
  let s: LeagueState = fresh;
  while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
  return s;
});

describe('Season preview', () => {
  const preview = fresh.seasonPreviews![0];

  it('exists for a new league on day 0', () => {
    expect(fresh.day).toBe(0);
    expect(preview.analysts.map((a) => a.id)).toEqual(ANALYSTS.map((a) => a.id));
    expect(preview.teams).toHaveLength(12);
    expect(preview.allStars).toHaveLength(10);
    expect(preview.mvpFavourites).toHaveLength(5);
    expect(preview.watch.length).toBeGreaterThan(0);
    expect(preview.user.rank).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(preview)).not.toMatch(/undefined|NaN|null/);
  });

  it('keeps title chances consistent and the dark horse outside the top four', () => {
    const total = preview.teams.reduce((sum, t) => sum + t.title, 0);
    expect(Math.abs(total - 100)).toBeLessThanOrEqual(6);
    const top4 = [...preview.teams].sort((a, b) => b.title - a.title).slice(0, 4);
    expect(top4.map((t) => t.tid)).not.toContain(preview.darkHorse.tid);
  });

  it('hides exact POT behind a range', () => {
    for (const r of preview.rookies) expect(r.high).toBeGreaterThan(r.low);
  });

  it('never changes during the season and is graded at its end', () => {
    const after = finished.seasonPreviews![0];
    expect({ ...after, record: undefined }).toEqual({ ...preview, record: undefined });
    expect(after.record!.total).toBeGreaterThan(100);
    const page = renderToStaticMarkup(
      createElement(SeasonPreviewPanel, {
        state: finished,
        onSelectTeam: () => {},
        onSelectPlayer: () => {},
      })
    );
    expect(page).toContain('MVP.');
    expect(page).toMatch(/Right|Wrong/);
  });
});

describe('Match odds', () => {
  it('are saved with every league match and stay with it', () => {
    for (const g of played.games) {
      expect(g.analystOdds).toHaveLength(5);
      const blue = combineOdds(g.analystOdds!);
      expect(getOddsFor(g, g.blue.tid)).toBe(blue);
      expect(getOddsFor(g, g.red.tid)).toBe(100 - blue);
      expect(isUpset(g)).toBe(getOddsFor(g, g.winnerTid)! <= 35);
    }
    expect(countRightPicks(played.games).total).toBe(played.games.length);
  });

  it('give the same playoff odds on every look', () => {
    const odds = () => computePowerRankings(played).map((r) => [r.tid, r.playoffPct, r.titlePct]);
    expect(odds()).toEqual(odds());
  });
});

describe('Prove the Analysts Wrong', () => {
  const quest = fresh.quests!.find((q) => q.type === 'prove_wrong')!;

  it('asks for a place above the preseason ranking and pays one token', () => {
    const { rank } = fresh.seasonPreviews![0].user;
    expect(quest.targetPlace).toBe(Math.max(1, rank - 2));
    expect(quest.reward.pieces).toBe(4);
  });

  it('is settled once the regular season ends', () => {
    const place = getStandings(finished).findIndex((t) => t.tid === finished.userTid) + 1;
    const after = finished.quests!.find((q) => q.id === quest.id)!;
    expect(after.completed).toBe(place <= quest.targetPlace!);
  });
});
