import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorldsBracket } from '../../components/WorldsBracket';
import { LeagueState } from '../../types';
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

describe('Worlds in saves and history', () => {
  it('still finishes and shows a single-elimination Worlds from an older save', () => {
    const old = structuredClone(atWorlds);
    delete old.worlds!.format;
    delete old.worlds!.qualifier;
    const participants = (old.worlds!.participants = old.worlds!.participants.slice(0, 8));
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

  it('keeps the matches of the last three Worlds and the final of older ones', () => {
    const past = [1, 2, 3, 4].map((season) => ({ ...structuredClone(finished), season }));
    const history = withSeed(33, () =>
      simRemainingWorlds({ ...atWorlds, worldsHistory: past })
    ).worldsHistory!;
    expect(history).toHaveLength(5);
    history.forEach((w, i) => {
      const final = getWorldsFinal(w)!.gids.length;
      if (i < 2) expect(w.games).toHaveLength(final);
      else expect(w.games.length).toBeGreaterThan(final);
    });
  });
});

describe('Places at Worlds before the qualifier', () => {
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
        // A club can sign its star just before Worlds, with no matches behind them yet
        const late = atWorlds.events.some(
          (e) => e.season === atWorlds.season && e.pids?.includes(star.pid) && e.text.includes('roster window before Worlds')
        );
        expect(star.line).toMatch(late ? /DPM$|^No matches this season$/ : /DPM$/);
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
