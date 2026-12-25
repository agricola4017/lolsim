import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { getSimNotices } from '../../utils/notices';
import { createNewLeague, simNextDay } from '../league';
import { acceptTradeOffer, declineTradeOffer } from '../tradeOffers';

/** Leagues stopped on a day the user has an offer, with the state the day before. */
const windows = Array.from({ length: 4 }, (_, i) =>
  withSeed(81 + i, () => {
    let s: LeagueState = createNewLeague();
    let before = s;
    while (s.day < 11) {
      before = s;
      s = simNextDay(s);
    }
    return { before, s };
  })
);
const found = windows.find((w) => (w.s.tradeOffers?.length ?? 0) > 0)!;

describe('AI trade offers', () => {
  it('arrive on a trade day, two at most, and are announced', () => {
    expect(found).toBeDefined();
    expect(found.s.tradeOffers!.length).toBeLessThanOrEqual(2);
    expect(getSimNotices(found.before, found.s).some((n) => n.kind === 'trade')).toBe(true);
  });

  it('swap players in the same role, leaving both sides a lineup', () => {
    const offer = found.s.tradeOffers![0];
    const role = (pid: number) => found.s.players.find((p) => p.pid === pid)!.role;
    expect(role(offer.gives[0])).toBe(role(offer.wants[0]));
    const done = acceptTradeOffer(found.s, offer.id);
    expect(done.ok).toBe(true);
    expect(done.state.players.find((p) => p.pid === offer.gives[0])!.tid).toBe(found.s.userTid);
    expect(done.state.players.find((p) => p.pid === offer.wants[0])!.tid).toBe(offer.fromTid);
    expect(done.state.tradeOffers!.some((o) => o.id === offer.id)).toBe(false);
  });

  it('can be declined, and lapse at the next match day', () => {
    const offer = found.s.tradeOffers![0];
    expect(declineTradeOffer(found.s, offer.id).tradeOffers!.some((o) => o.id === offer.id)).toBe(false);
    expect(withSeed(90, () => simNextDay(found.s)).tradeOffers).toEqual([]);
  });
});
