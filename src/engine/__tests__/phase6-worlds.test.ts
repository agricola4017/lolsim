import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorldsBracket } from '../../components/WorldsBracket';
import { LeagueState, WorldsTournament } from '../../types';
import { getSimNotices } from '../../utils/notices';
import { withSeed } from '../../utils/seededRandom';
import { getWorldsFinal, simRemainingWorlds, simWorldsGame } from '../international';
import { createNewLeague, getWorldsPlaces, simToPhaseEnd } from '../league';

function toPhase(state: LeagueState, phase: LeagueState['phase']): LeagueState {
  let s = state;
  while (s.phase !== phase) s = simToPhaseEnd(s);
  return s;
}

const atWorlds = withSeed(31, () => toPhase(createNewLeague(), 'WORLDS'));
const finished = withSeed(32, () => simRemainingWorlds(atWorlds)).worlds!;

/** Series lost by each team. */
function countLosses(w: WorldsTournament): Map<string, number> {
  const losses = new Map(w.participants.map((p) => [p.id, 0]));
  for (const s of w.series) {
    const loser = s.winnerId === s.blueId ? s.redId : s.blueId;
    losses.set(loser, losses.get(loser)! + 1);
  }
  return losses;
}

describe("Worlds losers' bracket", () => {
  it('has 14 best-of-five series, all played', () => {
    expect(finished.series).toHaveLength(14);
    for (const s of finished.series) {
      expect(s.bestOf).toBe(5);
      expect(Math.max(s.blueWins, s.redWins)).toBe(3);
      expect(s.blueId).not.toBe(s.redId);
      expect(s.winnerId).toBeDefined();
    }
  });

  it('knocks teams out on their second loss, except in the single grand final', () => {
    const losses = countLosses(finished);
    const final = getWorldsFinal(finished)!;
    const runnerUp = final.winnerId === final.blueId ? final.redId : final.blueId;
    expect(final.winnerId).toBe(finished.championId);
    expect(losses.get(finished.championId!)).toBeLessThanOrEqual(1);
    for (const [id, count] of losses) {
      if (id !== finished.championId && id !== runnerUp) expect(count).toBe(2);
    }
    expect(losses.get(runnerUp)).toBeGreaterThanOrEqual(1);
  });

  it('gives every team at least two series', () => {
    for (const p of finished.participants) {
      const played = finished.series.filter((s) => s.blueId === p.id || s.redId === p.id);
      expect(played.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('still finishes and shows a single-elimination Worlds from an older save', () => {
    const old = structuredClone(atWorlds);
    const { participants } = old.worlds!;
    const entry = (key: string, round: number, next?: [string, 'blue' | 'red']) => ({
      id: `w-1-${key}`,
      round,
      roundName: ['Worlds Quarterfinals', 'Worlds Semifinals', 'Worlds Grand Finals'][round],
      bestOf: 5,
      blueId: '',
      redId: '',
      blueWins: 0,
      redWins: 0,
      gids: [],
      ...(next ? { nextSeriesId: `w-1-${next[0]}`, nextSlot: next[1] } : {}),
    });
    old.worlds!.series = [
      entry('qf1', 0, ['sf1', 'blue']),
      entry('qf2', 0, ['sf1', 'red']),
      entry('qf3', 0, ['sf2', 'blue']),
      entry('qf4', 0, ['sf2', 'red']),
      entry('sf1', 1, ['fin', 'blue']),
      entry('sf2', 1, ['fin', 'red']),
      entry('fin', 2),
    ];
    old.worlds!.series.slice(0, 4).forEach((s, i) => {
      s.blueId = participants[i * 2].id;
      s.redId = participants[i * 2 + 1].id;
    });
    const done = simRemainingWorlds(old).worlds!;
    expect(done.completed).toBe(true);
    expect(getWorldsFinal(done)!.id).toBe('w-1-fin');

    const page = renderToStaticMarkup(
      createElement(WorldsBracket, {
        worlds: done,
        userTid: 0,
        canPlay: false,
        onSimGame: () => {},
        onSimSeries: () => {},
        onSelectGame: () => {},
        onSelectTeam: () => {},
      })
    );
    expect(page).toContain('Knockout bracket');
    expect(page).not.toContain('Lower bracket');
    for (const name of ['Quarterfinal 4', 'Semifinal 2', 'Grand Finals']) expect(page).toContain(name);
    expect(page.match(/worlds-slot/g)).toHaveLength(7);
  });

  it('keeps every match of the last three Worlds and the final of older ones', () => {
    const past = [1, 2, 3, 4].map((season) => ({ ...structuredClone(finished), season }));
    const history = withSeed(33, () =>
      simRemainingWorlds({ ...atWorlds, worldsHistory: past })
    ).worldsHistory!;
    expect(history).toHaveLength(5);
    history.forEach((w, i) => {
      const played = w.series.flatMap((s) => s.gids).length;
      const final = getWorldsFinal(w)!.gids.length;
      expect(w.games).toHaveLength(i < 2 ? final : played);
    });
  });
});

describe('Places at Worlds', () => {
  it('are the finalists and the semifinal loser with the better season', () => {
    const { finalists, semifinalLosers, third } = getWorldsPlaces(atWorlds);
    const team = (tid: number) => atWorlds.teams.find((t) => t.tid === tid)!;
    const other = semifinalLosers.find((tid) => tid !== third)!;
    expect(finalists).toHaveLength(2);
    expect(team(third!).wins).toBeGreaterThanOrEqual(team(other).wins);
    const qualified = atWorlds.worlds!.participants.flatMap((p) => p.tid ?? []);
    expect(new Set(qualified)).toEqual(new Set([...finalists, third]));
  });

  it('are open until both semifinals are decided', () => {
    const start = withSeed(34, () => toPhase(createNewLeague(), 'PLAYOFFS'));
    expect(getWorldsPlaces(start)).toEqual({ finalists: [], semifinalLosers: [], third: undefined });
  });
});

describe('Worlds introductions', () => {
  it('give every team a record, two stars and a playstyle', () => {
    for (const { blurb, starters } of atWorlds.worlds!.participants) {
      expect(blurb!.record).toMatch(/^\d+–\d+$/);
      expect(blurb!.stars).toHaveLength(2);
      const pids = starters.map((p) => p.pid);
      for (const star of blurb!.stars) {
        expect(pids).toContain(star.pid);
        expect(star.line).toMatch(/DPM$/);
      }
      expect(blurb!.journey + blurb!.playstyle).not.toMatch(/undefined|NaN|-1/);
    }
  });

  it('match the league team and stay the same through Worlds', () => {
    const p = atWorlds.worlds!.participants.find((x) => x.tid !== undefined)!;
    const team = atWorlds.teams.find((t) => t.tid === p.tid)!;
    expect(p.blurb!.record).toBe(`${team.wins}–${team.losses}`);
    expect(finished.participants.map((x) => x.blurb)).toEqual(
      atWorlds.worlds!.participants.map((x) => x.blurb)
    );
  });
});

describe('Worlds matches', () => {
  it('announce the champion once Worlds is over', () => {
    const watcher = { ...atWorlds, userTid: -5 };
    const done = withSeed(35, () => simRemainingWorlds(watcher));
    const [notice] = getSimNotices(watcher, done);
    expect(notice.title).toBe(`${done.worlds!.championName} won Worlds`);
  });

  it('can be played one at a time', () => {
    const first = atWorlds.worlds!.series[0];
    const { nextState, game } = simWorldsGame(atWorlds, first.id);
    expect(game?.seriesId).toBe(first.id);
    expect(nextState.worlds!.series[0].gids).toEqual([game!.gid]);
  });
});
