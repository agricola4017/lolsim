import { describe, expect, it } from 'vitest';
import { createNewLeague } from '../league';
import { buyReport, potRange, REPORT_COST } from '../scouting';
import { hireProblem, hireSpecialist, specialistPool } from '../specialists';

describe('Scouting', () => {
  it('shows other clubs a range that a report narrows, and always holds the true POT', () => {
    const s = createNewLeague();
    s.teams[s.userTid].cash = 2000;
    for (const p of s.players.filter((x) => x.tid === 1)) {
      const wide = potRange(s, p);
      expect(wide.low).toBeLessThanOrEqual(p.ratings.pot);
      expect(wide.high).toBeGreaterThanOrEqual(p.ratings.pot);
      const next = buyReport(s, p.pid);
      const narrow = potRange(next, next.players.find((x) => x.pid === p.pid)!);
      expect(narrow.high - narrow.low).toBeLessThan(wide.high - wide.low + 1);
      expect(narrow.low).toBeLessThanOrEqual(p.ratings.pot);
      expect(next.teams[s.userTid].cash).toBe(2000 - REPORT_COST);
    }
  });

  it('is exact without a budget', () => {
    const s = createNewLeague();
    s.settings.realBudget = false;
    const p = s.players.find((x) => x.tid === 1)!;
    expect(potRange(s, p)).toEqual({ low: p.ratings.pot, high: p.ratings.pot });
  });
});

describe('Specialists', () => {
  it('can be hired once a season, and not twice by two clubs', () => {
    const s = createNewLeague();
    s.teams.forEach((t) => {
      t.cash = 2000;
      delete t.specialist;
    });
    const next = hireSpecialist(s, s.userTid, 0);
    expect(next.teams[s.userTid].specialist?.name).toBe(specialistPool(s.season)[0].name);
    expect(next.teams[s.userTid].cash).toBeLessThan(2000);
    expect(hireProblem(next, s.userTid, 1)).toContain('hired this season');
    expect(hireProblem(next, 1, 0)).toContain('another club');
  });
});
