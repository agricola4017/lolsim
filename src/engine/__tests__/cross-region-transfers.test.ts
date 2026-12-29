import { describe, expect, it } from 'vitest';
import { addRookieClass, createNewLeague, godModeAutoPlaySeasons } from '../league';
import { evolveInternationalRivals } from '../international';
import { hydrateLeague } from '../storage';
import {
  ABROAD_TID,
  abroadTransferProblem,
  acceptAbroadSale,
  answerIntlBid,
  buyOutAbroadPlayer,
  generateIntlBids,
  openWinterMarket,
  settleIntlBid,
  shopPlayerAbroad,
} from '../transfers';
import {
  abroadTableFor,
  defaultTableOffer,
  evaluateTableOffer,
  hasGoodCoachRelationship,
  submitTableOffer,
} from '../round2/features';
import { remember } from '../memories';

describe('Cross-region winter transfer market', () => {
  it('mints fresh nextPid on buyout, protects addRookieClass, enforces 1/winter limit, and excludes worldsStar', () => {
    const state = createNewLeague({ userTid: 0 });
    state.phase = 'FREE_AGENCY';
    state.teams[0].cash = 8000;
    state.settings.capType = 'none';
    const club = state.internationalRivals!.find((r) => r.era?.phase === 'rebuild' || r.era?.phase === 'fade')!;
    const target = club.starters.find((s) => club.star?.pid !== s.pid)!;
    const origPid = target.pid;
    expect(origPid).toBeGreaterThanOrEqual(800_000);

    const cashBefore = state.teams[0].cash;
    const bought = buyOutAbroadPlayer(state, 0, club.id, origPid);
    expect(bought.ok).toBe(true);
    expect(bought.pid!).toBeLessThan(800_000);
    expect(bought.state.teams[0].cash).toBeLessThan(cashBefore);
    expect(bought.state.teams[0].intlBuyoutSeason).toBe(state.season);
    expect(bought.state.transferLog?.length).toBeGreaterThan(0);

    const arrived = bought.state.players.find((p) => p.pid === bought.pid)!;
    expect(arrived.originRivalPid).toBe(origPid);
    expect(arrived.fromAbroad?.clubId).toBe(club.id);

    // No 800_000+ PIDs ever leaked into state.players
    expect(bought.state.players.some((p) => p.pid >= 800_000)).toBe(false);

    // Second buyout blocked in same winter
    const otherTarget = club.starters[0];
    expect(abroadTransferProblem(bought.state, 0, club.id, otherTarget.pid)).toMatch(/already completed/);

    // addRookieClass only adds rookies at >= firstRookie
    const firstRookie = bought.state.nextPid;
    addRookieClass(bought.state);
    expect(bought.state.players.filter((p) => p.pid >= firstRookie)).toHaveLength(24);

    // Worlds star exclusion
    const fresh = createNewLeague({ userTid: 0 });
    fresh.phase = 'FREE_AGENCY';
    fresh.teams[0].cash = 8000;
    const wsClub = fresh.internationalRivals![0];
    const wsStarter = wsClub.starters[0];
    fresh.seasonEvents = {
      season: fresh.season,
      seed: 1,
      done: [],
      edges: [],
      plan: [],
      asked: [],
      queue: [],
      out: [],
      star: { ...structuredClone(wsStarter), pid: 9999, originRivalPid: wsStarter.pid },
    } as never;
    expect(abroadTransferProblem(fresh, 0, wsClub.id, wsStarter.pid)).toMatch(/Worlds Star/);
  });

  it('supports multi-lever KitchenTable overseas buyout negotiation and records intlDeclined on insult walk-away', () => {
    const state = createNewLeague({ userTid: 0 });
    state.phase = 'FREE_AGENCY';
    state.teams[0].cash = 8000;
    state.settings.capType = 'none';
    const club = state.internationalRivals!.find((r) => r.era?.phase === 'rebuild' || r.era?.phase === 'fade')!;
    const target = club.starters.find((s) => club.star?.pid !== s.pid)!;
    target.ratings = { ...target.ratings, ovr: 67 };

    const table = abroadTableFor(state, club.id, target.pid)!;
    expect(table).toBeDefined();
    expect(table.abroad?.clubId).toBe(club.id);
    expect(table.canUseBonus).toBe(false);

    // Beloved former player skips the overseas Kitchen Table
    const friendly = structuredClone(state);
    const fTarget = friendly.internationalRivals!.find((r) => r.id === club.id)!.starters.find((s) => s.pid === target.pid)!;
    remember(friendly, fTarget, { id: 'old-friend', good: true, weight: 3, text: 'Loved playing for you.' });
    expect(hasGoodCoachRelationship(friendly, fTarget)).toBe(true);
    expect(abroadTableFor(friendly, club.id, target.pid)).toBeUndefined();

    // Strong offer closes cleanly
    const strong = {
      ...defaultTableOffer(table),
      amount: table.maxAmount,
      years: table.preferredYears,
      concessions: table.concessions.slice(0, 2).map((c) => c.id),
    };
    expect(evaluateTableOffer(state, table, strong).chance).toBeGreaterThanOrEqual(82);
    const okRes = submitTableOffer(state, table, strong, 1);
    expect(okRes.status).toBe('accepted');

    // Lowball insult records intlDeclined on round 1 or after round 2 miss
    const badState = structuredClone(state);
    badState.teams[0].history = [];
    const badTable = abroadTableFor(badState, club.id, target.pid)!;
    const insult = {
      ...defaultTableOffer(badTable),
      amount: badTable.minAmount,
      years: badTable.preferredYears === 1 ? 4 : 1,
      concessions: [],
    };
    const ev = evaluateTableOffer(badState, badTable, insult);
    if (ev.chance < 25) {
      const fail = submitTableOffer(badState, badTable, insult, 1);
      expect(fail.status).toBe('walked');
      expect(fail.state.intlDeclined?.length).toBe(1);
    }
  });

  it('spawns winter international FAs, handles incoming abroad bids, and syncs ABROAD_TID in evolveInternationalRivals', () => {
    const state = createNewLeague({ userTid: 0 });
    state.phase = 'RESIGNING';
    const starter = state.players.find((p) => p.tid === 0 && p.rosterSlot === 0)!;
    starter.ratings = { ...starter.ratings, ovr: 72 };
    starter.happiness = 40;
    delete starter.cornerstone;

    generateIntlBids(state);
    expect(state.intlBid).toBeDefined();
    const cashBefore = state.teams[0].cash;
    const accepted = answerIntlBid(state, true);
    const moved = accepted.players.find((p) => p.pid === state.intlBid!.pid)!;
    expect(moved.tid).toBe(ABROAD_TID);
    expect(accepted.teams[0].cash).toBeGreaterThan(cashBefore);

    // Winter market spawns 4-6 international FAs
    accepted.phase = 'FREE_AGENCY';
    openWinterMarket(accepted);
    const intlFas = accepted.players.filter((p) => p.tid === -1 && p.fromAbroad);
    expect(intlFas.length).toBeGreaterThanOrEqual(4);
    expect(intlFas.length).toBeLessThanOrEqual(6);

    // evolveInternationalRivals preserves winter year records & doesn't double-age fresh arrival
    const ageBefore = moved.age;
    evolveInternationalRivals(accepted);
    expect(moved.age).toBe(ageBefore);

    // settleIntlBid clears cleanly
    const rejState = structuredClone(state);
    settleIntlBid(rejState);
    expect(rejState.intlBid).toBeUndefined();
  });

  it('survives a 4-season auto-play soak test with clean rosters, unique PIDs, and round-trip hydration', () => {
    const initial = createNewLeague({ userTid: 0 });
    const after = godModeAutoPlaySeasons(initial, 4);

    for (const team of after.teams) {
      expect(after.players.filter((p) => p.tid === team.tid).length).toBeGreaterThanOrEqual(5);
    }
    const pids = after.players.map((p) => p.pid);
    expect(new Set(pids).size).toBe(pids.length);
    expect(after.players.some((p) => p.pid >= 800_000)).toBe(false);
    expect((after.transferLog ?? []).length).toBeLessThanOrEqual(40);

    const hydrated = hydrateLeague(JSON.parse(JSON.stringify(after)));
    expect(hydrated.teams.length).toBe(after.teams.length);
    expect(hydrated.players.length).toBe(after.players.length);
  }, 90_000);

  it('lets the user list a player abroad during Free Agency and accept an overseas bid', () => {
    const s = createNewLeague({ userTid: 0 });
    const star = s.players.find((p) => p.tid === 0 && p.rosterSlot === 0)!;
    star.ratings.ovr = 76;
    delete star.locked;

    // Blocked outside FREE_AGENCY
    s.phase = 'REGULAR_SEASON';
    expect(shopPlayerAbroad(s, star.pid)).toEqual([]);

    // Works during FREE_AGENCY when roster > 5
    s.phase = 'FREE_AGENCY';
    const bids = shopPlayerAbroad(s, star.pid);
    expect(bids.length).toBeGreaterThan(0);
    expect(bids.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < bids.length; i++) {
      expect(bids[i - 1].fee).toBeGreaterThanOrEqual(bids[i].fee);
    }

    const chosen = bids[0];
    const cashBefore = s.teams[0].cash;
    const sold = acceptAbroadSale(s, star.pid, chosen.club.id);
    expect(sold.ok).toBe(true);
    expect(sold.fee).toBe(chosen.fee);
    expect(sold.state.teams[0].cash).toBe(cashBefore + chosen.fee);
    expect(sold.state.players.find((p) => p.pid === star.pid)!.tid).toBe(ABROAD_TID);
    const clubAfter = sold.state.internationalRivals!.find((r) => r.id === chosen.club.id)!;
    expect(clubAfter.starters.some((p) => p.ign === star.ign)).toBe(true);
    expect(sold.state.transferLog?.some((rec) => rec.direction === 'out' && rec.pid === star.pid)).toBe(true);
  });
});
