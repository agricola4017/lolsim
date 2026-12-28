import { describe, expect, it } from 'vitest';
import { createNewLeague } from '../league';
import { buyReport, potEstimate, potMid, potRange, potText, REPORT_COST } from '../scouting';

describe('Scouting', () => {
  it('shows other clubs a range that a report narrows, and always holds the true POT', () => {
    const s = createNewLeague();
    s.teams[s.userTid].cash = 2000;
    for (const p of s.players.filter((x) => x.tid === 1)) {
      const wide = potRange(s, p);
      expect(wide.low).toBeLessThanOrEqual(p.ratings.pot);
      expect(wide.high).toBeGreaterThanOrEqual(p.ratings.pot);
      expect(potText(s, p)).toMatch(/^\d+$/);
      expect(potText(s, p)).not.toContain('–');
      expect(potText(s, p)).toBe(`${potEstimate(s, p)}`);
      expect(potEstimate(s, p)).toBe(Math.round(potMid(s, p)));
      const next = buyReport(s, p.pid);
      const narrow = potRange(next, next.players.find((x) => x.pid === p.pid)!);
      expect(narrow.high - narrow.low).toBeLessThan(wide.high - wide.low + 1);
      expect(narrow.low).toBeLessThanOrEqual(p.ratings.pot);
      expect(next.teams[s.userTid].cash).toBe(2000 - REPORT_COST);
    }
  });

  it('is exact without a budget or in God Mode', () => {
    const s = createNewLeague();
    s.settings.realBudget = false;
    const p = s.players.find((x) => x.tid === 1)!;
    expect(potRange(s, p)).toEqual({ low: p.ratings.pot, high: p.ratings.pot });
    expect(potText(s, p)).toBe(`${p.ratings.pot}`);

    s.settings.realBudget = true;
    s.settings.enabled = true;
    expect(potRange(s, p)).toEqual({ low: p.ratings.pot, high: p.ratings.pot });
    expect(potText(s, p)).toBe(`${p.ratings.pot}`);
  });
});
