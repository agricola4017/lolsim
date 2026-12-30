import { describe, expect, it } from 'vitest';
import { announceWear, coreWear, CYCLE, momentum, rookieEra, titleRaise } from '../cycles';
import { addRookieClass, createNewLeague } from '../league';
import { askingPrice } from '../storyline';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';

const league = () => withSeed(11, () => createNewLeague());

/** Give a club past seasons, oldest first. */
function past(state: LeagueState, tid: number, results: string[], wins: number[] = []) {
  const team = state.teams.find((t) => t.tid === tid)!;
  team.history = results.map((playoffResult, i) => ({
    season: state.season - results.length + 1 + i,
    wins: wins[i] ?? 15,
    losses: 30 - (wins[i] ?? 15),
    playoffResult,
    teamOvr: 60,
  })) as typeof team.history;
  return team;
}
const M = 'Missed Playoffs';
const C = 'Champion';

describe('Rise and fall', () => {
  it('lets a club have its peak before winning wears it down', () => {
    const s = league();
    expect(coreWear(past(s, 1, Array(CYCLE.freeTitles).fill(C)))).toBe(0);
    expect(coreWear(past(s, 1, Array(CYCLE.freeTitles + 1).fill(C)))).toBeGreaterThan(0);
    const p = s.players.find((x) => x.tid === 1)!;
    expect(momentum(s, p)).toBeLessThan(0);
    // A fresh champion grows more than another playoff club, so it can become a dynasty
    past(s, 1, ['Quarterfinals']);
    const playoffs = momentum(s, p);
    expect(playoffs).toBeGreaterThan(0);
    past(s, 1, [C]);
    expect(momentum(s, p)).toBeGreaterThan(playoffs);
  });

  it('recovers once the titles are behind it', () => {
    const s = league();
    expect(coreWear(past(s, 1, [C, C, C, M, M, M, M]))).toBe(0);
  });

  it('gives the young players of a club that keeps missing the playoffs a lift', () => {
    const s = league();
    past(s, 2, [M, M], [12, 9]);
    const [young, old] = s.players.filter((x) => x.tid === 2);
    young.age = 20;
    old.age = 28;
    expect(momentum(s, young)).toBeCloseTo(CYCLE.comeback);
    expect(momentum(s, old)).toBe(0);
  });

  it('does nothing before a season has been played or for free agents', () => {
    const s = league();
    expect(s.players.every((p) => momentum(s, p) === 0)).toBe(true);
  });

  it('makes a champion’s players dearer to keep, for the user too', () => {
    const s = league();
    s.phase = 'RESIGNING';
    const p = s.players.filter((x) => x.tid === s.userTid).sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    past(s, s.userTid, [M]);
    const plain = askingPrice(s, p).amount;
    past(s, s.userTid, [C]);
    expect(titleRaise(s, p)).toBe(CYCLE.titleRaise);
    expect(askingPrice(s, p).amount).toBeGreaterThanOrEqual(plain);
    // A title from an earlier season doesn't count
    s.season += 1;
    expect(titleRaise(s, p)).toBe(0);
  });

  it('runs strong and weak rookie generations in turn, starting from a normal one', () => {
    expect(rookieEra(2026)).toBe(0);
    const swing = Array.from({ length: CYCLE.eraYears }, (_, i) => rookieEra(2026 + i));
    expect(Math.max(...swing)).toBe(CYCLE.era);
    expect(Math.min(...swing)).toBe(-CYCLE.era);
    const pot = (season: number) =>
      withSeed(5, () => {
        const s = createNewLeague();
        s.season = season;
        s.players = [];
        addRookieClass(s);
        return s.players.reduce((sum, p) => sum + p.ratings.pot, 0) / s.players.length;
      });
    const quarter = CYCLE.eraYears / 4;
    expect(pot(2026 + quarter)).toBeGreaterThan(pot(2026) + 3);
    expect(pot(2026 + 3 * quarter)).toBeLessThan(pot(2026) - 3);
  });

  it('reports a worn core once', () => {
    const s = league();
    past(s, 1, Array(CYCLE.freeTitles + 1).fill(C));
    announceWear(s);
    past(s, 1, Array(CYCLE.freeTitles + 2).fill(C));
    announceWear(s);
    expect(s.events.filter((e) => e.id.startsWith('wear-1-'))).toHaveLength(1);
  });
});
