import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { YEAR_PAGES, YearInReview } from '../../components/YearInReview';
import { withSeed } from '../../utils/seededRandom';
import { createNewLeague, godModeAutoPlaySeasons } from '../league';

describe('Year in review', () => {
  it('shows the season, Worlds, best players and everyone who retired', () => {
    withSeed(4, () => {
      const s = godModeAutoPlaySeasons(createNewLeague(), 1);
      const season = s.season - 1;
      const pages = YEAR_PAGES.map((_, initialPage) =>
        renderToStaticMarkup(
          React.createElement(YearInReview, { state: s, season, initialPage, onClose: () => {}, onSelectPlayer: () => {} })
        )
      );
      expect(pages[0]).toContain('won the league');
      expect(pages[1]).toContain('world champions');
      expect(pages[2]).toContain('MVP');
      const retired = s.players.filter((p) => p.tid === -2 && p.retiredYear === season);
      for (const p of retired) expect(pages[3]).toContain(p.ign);
    });
  }, 120_000);
});
