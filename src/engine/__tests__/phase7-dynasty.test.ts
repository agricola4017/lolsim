import { describe, expect, it } from 'vitest';
import { answerChapter, chapterOf, openChapter, tierFor } from '../dynasty';
import { createNewLeague } from '../league';

describe('Dynasty tiers', () => {
  it('runs from champion to reign', () => {
    expect(tierFor([2026], 2026)).toBe('champion');
    expect(tierFor([2026, 2027], 2027)).toBe('repeat');
    expect(tierFor([2026, 2028, 2030], 2030)).toBe('dynasty');
    expect(tierFor([2026, 2027, 2028, 2030, 2032], 2032)).toBe('reign');
    expect(tierFor([2026], 2027)).toBeUndefined();
  });
});

describe('Career chapters', () => {
  it('asks once when a top player enters a new chapter', () => {
    const s = createNewLeague();
    const star = s.players.filter((p) => p.tid === s.userTid).sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    star.age = 24;
    star.awards = [];
    star.ratings.ovr = 60;
    star.chapter = 'prospect';
    expect(chapterOf(s, star)).toBe('breakout');
    openChapter(s);
    expect(s.chapterQuestion).toEqual({ pid: star.pid, chapter: 'breakout' });
    const signed = answerChapter(s, 0);
    expect(signed.chapterQuestion).toBeUndefined();
    expect(signed.players.find((p) => p.pid === star.pid)!.contract.exp).toBeGreaterThanOrEqual(s.season + 2);
    openChapter(s);
    expect(s.chapterQuestion).toBeUndefined();
  });
});
