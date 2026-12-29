import { describe, expect, it } from 'vitest';
import { ORIGIN_CARDS } from '../../data/originDeck';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { createNewLeague } from '../league';
import { originSheet } from '../origin';
import { answerDiary, DIARY_DAYS, dueDiary, friendRecord, originShape } from '../originLife';

const league = (seed = 1) => withSeed(seed, () => createNewLeague());

/** A run with the given cards answered, without playing through an offseason. */
function run(s: LeagueState, seed: number, cards: string[], picks: (0 | 1)[]) {
  s.originRun = { season: s.season, seed, cards, picks };
  return s;
}

describe('Origin run extras', () => {
  it('a gamble lands one of two ways, the same way every time for a run', () => {
    const risky = ORIGIN_CARDS.find((c) => c.id === 'risk0')!;
    const outcomes = new Set<string>();
    for (let seed = 1; seed < 40; seed++) {
      const s = run(league(), seed, ['risk0'], [0]);
      const sheet = originSheet(s)!;
      expect(originSheet(s)).toEqual(sheet);
      outcomes.add(sheet.traits.join());
      expect(sheet.story[0]).toMatch(/\((it paid off|it didn’t pay off)\)$/);
    }
    expect([...outcomes].sort()).toEqual([risky.choices[0].lean.slice(2), risky.choices[0].or!.slice(2)].sort());
  });

  it('the shape moves with each answer', () => {
    const s = run(league(), 3, [ORIGIN_CARDS[0].id, ORIGIN_CARDS[1].id], [0]);
    const first = originShape(s)!.values;
    s.originRun!.picks.push(0);
    expect(originShape(s)!.values).not.toEqual(first);
  });

  it('the diary comes in the first season, a page at a time', () => {
    let s = league(4);
    const kid = s.players.find((p) => p.tid === s.userTid)!;
    kid.origin = { season: s.season - 1, hometown: 'Busan', champion: '', wish: 'title', story: [] };
    s.day = DIARY_DAYS[0] - 1;
    expect(dueDiary(s)).toBeUndefined();
    s.day = DIARY_DAYS[0];
    const before = kid.happiness ?? 65;
    s = answerDiary(s, 0);
    const after = s.players.find((p) => p.pid === kid.pid)!;
    expect(after.origin!.diary).toHaveLength(1);
    expect(after.happiness).toBeGreaterThanOrEqual(Math.min(100, before));
    expect(dueDiary(s)).toBeUndefined();
  });

  it('childhood friends are tracked from either side', () => {
    const s = league(5);
    const [a, b] = s.players.filter((p) => p.tid >= 0);
    a.origin = { season: 1, hometown: 'Busan', champion: '', wish: 'title', story: [], friendPid: b.pid };
    expect(friendRecord(s, a)!.friend.pid).toBe(b.pid);
    expect(friendRecord(s, b)!.friend.pid).toBe(a.pid);
  });
});
