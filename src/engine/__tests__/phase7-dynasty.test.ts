import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChapterCard } from '../../components/CareerCards';
import { formatMoney } from '../../utils/format';
import { answerChapter, chapterOf, openChapter, previewChapterChoice, tierFor } from '../dynasty';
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

  it('previews and applies the rebalanced star extension with exact terms and memories', () => {
    const s = createNewLeague();
    const star = s.players.filter((p) => p.tid === s.userTid).sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    star.age = 23;
    star.awards = [];
    star.ratings.ovr = 70;
    star.happiness = 65;
    star.contract = { amount: 400, exp: s.season + 1 };
    star.chapter = 'breakout';

    expect(chapterOf(s, star)).toBe('star');
    openChapter(s);
    expect(s.chapterQuestion).toEqual({ pid: star.pid, chapter: 'star' });

    const yesPreview = previewChapterChoice(s, star, 'star', 0);
    const noPreview = previewChapterChoice(s, star, 'star', 1);
    expect(yesPreview.givesExtension).toBe(true);
    expect(yesPreview.newExp).toBeGreaterThan(star.contract.exp);
    expect(yesPreview.newAmount).toBeGreaterThan(star.contract.amount);
    expect(yesPreview.moodDelta).toBe(14);
    expect(yesPreview.memoryWeight).toBe(3);
    expect(noPreview.givesExtension).toBe(false);
    expect(noPreview.moodDelta).toBe(-14);
    expect(noPreview.memoryWeight).toBe(3);

    const cardHtml = renderToStaticMarkup(
      createElement(ChapterCard, { state: s, onAnswer: () => {}, onSelectPlayer: () => {} })
    );
    expect(cardHtml).toContain(`Current deal: ${formatMoney(star.contract.amount)}`);
    expect(cardHtml).toContain(formatMoney(yesPreview.newAmount));
    expect(cardHtml).toContain(`through S${yesPreview.newExp}`);
    expect(cardHtml).toContain('+14 mood');
    expect(cardHtml).toContain('-14 mood');

    const accepted = answerChapter(s, 0);
    const updatedYes = accepted.players.find((p) => p.pid === star.pid)!;
    expect(updatedYes.contract.amount).toBe(yesPreview.newAmount);
    expect(updatedYes.contract.exp).toBe(yesPreview.newExp);
    expect(updatedYes.happiness).toBe(79);
    expect(updatedYes.memories?.[0]?.good).toBe(true);
    expect(updatedYes.memories?.[0]?.weight).toBe(3);

    const declined = answerChapter(s, 1);
    const updatedNo = declined.players.find((p) => p.pid === star.pid)!;
    expect(updatedNo.contract).toEqual(star.contract);
    expect(updatedNo.happiness).toBe(51);
    expect(updatedNo.memories?.[0]?.good).toBe(false);
    expect(updatedNo.memories?.[0]?.weight).toBe(3);
  });
});
