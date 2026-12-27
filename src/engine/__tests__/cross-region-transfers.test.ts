import { describe, expect, it } from 'vitest';
import { addRookieClass, createNewLeague, godModeAutoPlaySeasons } from '../league';
import { evolveInternationalRivals } from '../international';
import { hydrateLeague } from '../storage';
import {
  ABROAD_TID,
  abroadTransferProblem,
  answerIntlBid,
  buyOutAbroadPlayer,
  generateIntlBids,
  openWinterMarket,
  settleIntlBid,
} from '../transfers';
import { abroadTableFor, answerAbroadTable } from '../round2/features';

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
    expect(bought.state.players.filter((p) => p.pid >= firstRookie)).toHaveLength(18);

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

  it('supports KitchenTable overseas buyout negotiation and records intlDeclined on 2 poor answers', () => {
    const state = createNewLeague({ userTid: 0 });
    state.phase = 'FREE_AGENCY';
    state.teams[0].cash = 8000;
    state.settings.capType = 'none';
    const club = state.internationalRivals!.find((r) => r.era?.phase === 'rebuild' || r.era?.phase === 'fade')!;
    const target = club.starters.find((s) => club.star?.pid !== s.pid)!;
    target.ratings = { ...target.ratings, ovr: 67 };

    const table = abroadTableFor(state, club.id, target.pid);
    expect(table).toBeDefined();
    expect(table!.worries[0]).toBe('abroad');

    // Pick 2 answers that fit worries if available (fallback to failing check below)
    const good0 = table!.answers.find((a) => ['compatriot', 'money', 'title'].includes(a.id))!;
    const good1 = table!.answers.find((a) => a.id !== good0.id)!;
    const okRes = answerAbroadTable(state, club.id, target.pid, [good0.id, good1.id]);
    expect(okRes.ok).toBe(true);

    // Force 2 poor answers by picking answers outside best list
    const badState = structuredClone(state);
    badState.teams[0].history = [];
    const badTable = abroadTableFor(badState, club.id, target.pid)!;
    const poor = badTable.answers.filter(
      (a) => !['compatriot', 'money', 'title', 'spot', 'promise', 'heirloom'].includes(a.id)
    );
    if (poor.length >= 2) {
      const fail = answerAbroadTable(badState, club.id, target.pid, [poor[0].id, poor[1].id]);
      expect(fail.ok).toBe(false);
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
});
