import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { answerBudgetOffer, committedSalaries, sponsorOffers, chooseSponsor, spendable, STARTING_CASH } from '../budget';
import { advancePhase, createNewLeague, godModeAutoPlaySeasons, signFreeAgent } from '../league';
import { hydrateLeague } from '../storage';

const me = (s: LeagueState) => s.teams.find((t) => t.tid === s.userTid)!;

describe('Real budget', () => {
  it('pays salaries from cash when the season starts', () => {
    const s = createNewLeague();
    expect(me(s).paidSeason).toBe(s.season);
    expect(committedSalaries(s, s.userTid)).toBe(0);
    expect(me(s).cash).toBeLessThan(STARTING_CASH);
    s.season += 1;
    s.phase = 'PRESEASON';
    const owed = committedSalaries(s, s.userTid);
    expect(owed).toBeGreaterThan(0);
    const played = advancePhase(s);
    expect(me(played).paidSeason).toBe(played.season);
  });

  it('refuses a signing the club cannot pay for', () => {
    const s = createNewLeague();
    me(s).cash = 40;
    expect(spendable(s, s.userTid)).toBe(40);
    const agent = s.players.find((p) => p.tid === -1)!;
    const result = signFreeAgent(s, s.userTid, agent.pid, 500, 1);
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Not enough cash');
  });

  it('offers one safe sponsor and two with goals, chosen in the preseason', () => {
    const s = createNewLeague();
    const offers = sponsorOffers(s, s.userTid);
    expect(offers.map((o) => Boolean(o.goal))).toEqual([false, true, true]);
    expect(me(chooseSponsor(s, s.userTid, 'goal_b')).sponsor).toEqual({ season: s.season, id: 'goal_b' });
  });

  it('is only offered to an older league, and keeps its salaries covered when accepted', () => {
    const old = createNewLeague();
    delete old.settings.realBudget;
    old.teams.forEach((t) => (t.cash = 100));
    const loaded = hydrateLeague(old);
    expect(loaded.budgetOffer).toBe(true);
    expect(loaded.settings.realBudget).toBeUndefined();
    const on = answerBudgetOffer(loaded, true);
    expect(spendable(on, on.userTid)).toBeGreaterThanOrEqual(500);
    expect(answerBudgetOffer(loaded, false).budgetOffer).toBe(false);
  });

  it('keeps every club solvent and able to field a team over many seasons', () => {
    withSeed(9, () => {
      const s = godModeAutoPlaySeasons(createNewLeague(), 10);
      for (const t of s.teams) {
        expect(t.cash).toBeGreaterThan(-500);
        expect(s.players.filter((p) => p.tid === t.tid).length).toBeGreaterThanOrEqual(5);
      }
      const cash = s.teams.map((t) => t.cash);
      console.log('cash after 10 seasons', cash.join(' '), 'payrolls', s.teams.map((t) => s.players.filter((p) => p.tid === t.tid).reduce((n, p) => n + p.contract.amount, 0)).join(' '));
    });
  }, 120_000);
});
