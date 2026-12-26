import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { getNewGames, getSimNotices, isUserGame } from '../../utils/notices';
import { withSeed } from '../../utils/seededRandom';
import { simRemainingWorlds, simWorldsGame } from '../international';
import { createNewLeague, simDays, simNextDay, simPlayoffGame, simToPhaseEnd } from '../league';

const start = withSeed(21, () => simNextDay(createNewLeague())); // starts the regular season

function toPhase(phase: LeagueState['phase']): LeagueState {
  let s = start;
  while (s.phase !== phase) s = simToPhaseEnd(s);
  return s;
}

describe('Notifications', () => {
  it('announce one match with its result and link', () => {
    const next = withSeed(1, () => simNextDay(start));
    const mine = getNewGames(start, next).find((g) => isUserGame(next, g))!;
    const [notice] = getSimNotices(start, next);
    const won = mine.winnerTid === next.userTid;
    expect(notice.gid).toBe(mine.gid);
    expect(notice.kind).toBe(won ? 'win' : 'loss');
    expect(notice.title).toMatch(won ? /^WIN, \d+–\d+ kills$/ : /^LOSS, \d+–\d+ kills$/);
  });

  it('skip a result that is already on screen', () => {
    const next = withSeed(1, () => simNextDay(start));
    const mine = getNewGames(start, next).find((g) => isUserGame(next, g))!;
    const shown = getSimNotices(start, next, mine.gid);
    expect(shown.some((n) => n.id.startsWith('result-'))).toBe(false);
  });

  it('sum up several days in one card', () => {
    const next = withSeed(1, () => simDays(start, 6));
    const mine = getNewGames(start, next).filter((g) => isUserGame(next, g));
    const wins = mine.filter((g) => g.winnerTid === next.userTid).length;
    const results = getSimNotices(start, next).filter((n) => n.id.startsWith('result-'));
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe(`${wins}–${mine.length - wins} this week`);
  });

  it('announce every playoff and Worlds match, even without the user', () => {
    withSeed(5, () => {
      let s = toPhase('PLAYOFFS');
      while (s.phase !== 'WORLDS') {
        if (s.phase === 'WORLDS_PREP') {
          s = simNextDay(s);
          continue;
        }
        const series = (s.phase === 'PLAYOFFS' ? s.playoffs : s.qualifier!.series).find(
          (x) => x.winnerTid === undefined && x.highSeedTid >= 0 && x.lowSeedTid >= 0
        )!;
        const next = simPlayoffGame(s, series.id).nextState;
        expect(getSimNotices(s, next)[0].id).toMatch(/^result-/);
        s = next;
      }
      const worlds = s.worlds!.series.find((x) => x.blueId && x.redId)!;
      const next = simWorldsGame(s, worlds.id).nextState;
      expect(getSimNotices(s, next)[0].id).toMatch(/^result-/);
      expect(getSimNotices(s, simRemainingWorlds(s))[0].id).toMatch(/^result-/);
    });
  });

  it('announce a finished quest once, with its reward', () => {
    const before = structuredClone(start);
    before.quests = [
      { ...structuredClone(start.quests![0]), id: 'q-test', completed: false, claimed: false },
    ];
    const after = structuredClone(before);
    Object.assign(after.quests![0], { completed: true, claimed: true });
    const [notice] = getSimNotices(before, after);
    expect(notice.kind).toBe('quest');
    expect(notice.subtitle).toContain(after.quests![0].title);
    expect(getSimNotices(after, after)).toEqual([]);
  });

  it('never show more than three cards', () => {
    const next = withSeed(2, () => simToPhaseEnd(start));
    expect(getSimNotices(start, next).length).toBeLessThanOrEqual(3);
  });
});
