import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ScoutReportBody } from '../../components/ScoutReport';
import { FreeAgentsView } from '../../views/FreeAgentsView';
import { LeagueState } from '../../types';
import { advancePhase, createNewLeague } from '../league';
import { buyListed, domesticBids, domesticListings, listFee, openListings, sellToClub } from '../listings';
import { buyoutEntries, marketEntries } from '../market';
import { habitsSettled, scoutReport } from '../scoutReport';
import { sendScouts, TRIP_COST, tripProblem, tripsLeft, tripsThisWindow } from '../scoutTrips';
import { buyReport, potRange, REPORT_COST } from '../scouting';
import { isTraitKnown } from '../traits';
import { abroadTargets, buyOutAbroadPlayer } from '../transfers';

/** A league at the start of free agency, with a budget and money to spend. */
function freeAgency(): LeagueState {
  let s = createNewLeague();
  s.settings.realBudget = true;
  for (const t of s.teams) t.cash = 6000;
  s.phase = 'RESIGNING';
  s = advancePhase(s);
  // Skip the rookie draft, which holds up signings until it is finished
  if (s.draft) s.draft.next = s.draft.picks.length;
  for (const t of s.teams) t.cash = 6000;
  // One rival is sure to have someone up for buyout
  s.players.find((p) => p.tid === 1)!.listedSeason = s.season;
  return s;
}

describe('Scout reports', () => {
  it('shows every hidden habit of a player, and narrows their POT', () => {
    const s = createNewLeague();
    s.settings.realBudget = true;
    s.teams[s.userTid].cash = 3000;
    const target = s.players.find((p) => p.tid === 1 && p.age < 26)!;
    target.traits = [
      { id: 'gamer', seen: 0 },
      { id: 'stage_fright', seen: 0 },
    ];
    expect(habitsSettled(s, target)).toBe(false);
    expect(scoutReport(s, target).habits).toEqual([]);

    const next = buyReport(s, target.pid);
    const seen = next.players.find((p) => p.pid === target.pid)!;
    const report = scoutReport(next, seen);
    expect(report.settled).toBe(true);
    expect(report.habits.map((h) => [h.trait.id, h.playsLike])).toEqual([
      ['gamer', seen.ratings.ovr + 5],
      ['stage_fright', seen.ratings.ovr - 5],
    ]);
    expect(next.teams[s.userTid].cash).toBe(3000 - REPORT_COST);
  });

  it('can be bought on a starter abroad and stays with them when they arrive', () => {
    const s = freeAgency();
    const t = abroadTargets(s).find((x) => x.available)!;
    t.player.traits = [{ id: 'clutch', seen: 0 }];
    t.player.age = 25;
    const wide = potRange(s, t.player);
    const scouted = buyReport(s, t.player.pid);
    const starter = scouted.internationalRivals!.find((r) => r.id === t.club.id)!.starters.find((p) => p.pid === t.player.pid)!;
    expect(isTraitKnown(starter, starter.traits![0])).toBe(true);
    const narrow = potRange(scouted, starter);
    expect(narrow.high - narrow.low).toBeLessThanOrEqual(wide.high - wide.low);

    // The strongest one on offer can cost a lot
    scouted.teams[scouted.userTid].cash = 100_000;
    scouted.settings.capType = 'none';
    const bought = buyOutAbroadPlayer(scouted, scouted.userTid, t.club.id, t.player.pid, { skipRivalAnswer: true });
    expect(bought.error).toBeUndefined();
    const mine = bought.state.players.find((p) => p.pid === bought.pid)!;
    expect(bought.state.scouted).toContain(mine.pid);
    expect(isTraitKnown(mine, mine.traits![0])).toBe(true);
  });

  it('hides how many habits an unscouted youngster has', () => {
    const s = createNewLeague();
    const kid = s.players.find((p) => p.tid === 1 && p.age < 26)!;
    kid.traits = [];
    kid.rumor = undefined;
    const none = renderToStaticMarkup(React.createElement(ScoutReportBody, { state: s, player: kid, onScout: () => {} }));
    kid.traits = [{ id: 'gamer', seen: 0 }];
    const one = renderToStaticMarkup(React.createElement(ScoutReportBody, { state: s, player: kid, onScout: () => {} }));
    expect(one).toBe(none);
    expect(one).toContain('Habits unknown');
  });
});

describe('Scouting trips', () => {
  it('brings back three reports, finds a hidden gem over a higher OVR, and runs out', () => {
    const s = freeAgency();
    const mids = marketEntries(s).filter((e) => e.player.role === 'MID').map((e) => e.player);
    for (const p of mids) {
      p.ratings = { ...p.ratings, ovr: 50 };
      p.traits = [];
      p.age = 24;
    }
    const free = mids.filter((p) => p.tid === -1);
    const paperStar = free[0];
    paperStar.ratings = { ...paperStar.ratings, ovr: 66 };
    paperStar.traits = [{ id: 'practice_hero', seen: 0 }];
    const gem = free[1];
    gem.ratings = { ...paperStar.ratings, ovr: 63 };
    gem.traits = [{ id: 'gamer', seen: 0 }];
    for (const key of Object.keys(gem.ratings) as (keyof typeof gem.ratings)[]) {
      if (key !== 'ovr' && key !== 'pot' && key !== 'season') gem.ratings[key] = 66;
      if (key !== 'ovr' && key !== 'pot' && key !== 'season') paperStar.ratings[key] = 66;
    }
    const cash = s.teams[s.userTid].cash;
    const next = sendScouts(s, 'MID', 'ready');
    const trip = tripsThisWindow(next)[0];
    expect(trip.pids).toHaveLength(3);
    expect(trip.pids.indexOf(gem.pid)).toBeGreaterThanOrEqual(0);
    expect(trip.pids.indexOf(gem.pid)).toBeLessThan(
      trip.pids.includes(paperStar.pid) ? trip.pids.indexOf(paperStar.pid) : 3
    );
    expect(next.teams[s.userTid].cash).toBe(cash - TRIP_COST);
    for (const pid of trip.pids) expect(next.scouted).toContain(pid);

    const again = sendScouts(next, 'MID', 'ready');
    expect(tripsThisWindow(again)[1].pids.some((pid) => trip.pids.includes(pid))).toBe(false);
    expect(tripsLeft(again)).toBe(0);
    expect(tripProblem(again, 'MID', 'ready')).toBeTruthy();
    expect(sendScouts(again, 'MID', 'ready')).toBe(again);
  });
});

describe('Buyouts in free agency', () => {
  it('puts overseas starters and listed domestic players in the same list as free agents', () => {
    const s = freeAgency();
    const kinds = new Set(marketEntries(s).map((e) => e.kind));
    expect(kinds).toEqual(new Set(['free', 'listed', 'abroad']));
    for (const e of buyoutEntries(s)) expect(e.fee).toBeGreaterThan(0);
    const html = renderToStaticMarkup(
      React.createElement(FreeAgentsView, {
        state: s,
        onSignPlayer: () => ({ ok: false }),
        onSelectPlayer: () => {},
        onComparePlayer: () => {},
        onBuyoutAbroad: () => {},
        onBuyListed: () => {},
        onSellHome: () => {},
        onScout: () => {},
        onScoutUpdate: () => {},
      })
    );
    expect(html).toContain('BUYOUT · ');
    expect(html).toContain('Send your scouts');
    expect(html).toContain('List your players for buyout');
  });

  it('sells a listed player for the fee, keeping their contract, once per offseason', () => {
    const s = freeAgency();
    const player = domesticListings(s)[0];
    expect(player).toBeTruthy();
    const seller = player.tid;
    const fee = listFee(s, player);
    const contract = { ...player.contract };
    const before = s.teams.find((t) => t.tid === seller)!.cash;
    const res = buyListed(s, s.userTid, player.pid);
    expect(res.error).toBeUndefined();
    const mine = res.state.players.find((p) => p.pid === player.pid)!;
    expect(mine.tid).toBe(s.userTid);
    expect(mine.contract).toEqual(contract);
    expect(res.state.teams.find((t) => t.tid === seller)!.cash).toBe(before + fee);
    expect(res.state.teams.find((t) => t.tid === s.userTid)!.cash).toBe(6000 - fee);
    const other = domesticListings(res.state)[0];
    if (other) expect(buyListed(res.state, s.userTid, other.pid).error).toMatch(/already bought/);
  });

  it('lets domestic clubs bid for a player the user puts up', () => {
    const s = freeAgency();
    const spare = s.players.find((p) => p.tid === -1)!;
    Object.assign(spare, { tid: s.userTid, rosterSlot: 5 });
    while (s.players.filter((p) => p.tid === s.userTid).length <= 5) {
      const more = s.players.find((p) => p.tid === -1)!;
      Object.assign(more, { tid: s.userTid, rosterSlot: 6 });
    }
    spare.ratings = { ...spare.ratings, ovr: 90 };
    spare.contract = { amount: 300, exp: s.season + 2 };
    spare.locked = false;
    const bids = domesticBids(s, spare.pid);
    expect(bids.length).toBeGreaterThan(0);
    const res = sellToClub(s, spare.pid, bids[0].team.tid);
    expect(res.ok).toBe(true);
    expect(res.state.players.find((p) => p.pid === spare.pid)!.tid).toBe(bids[0].team.tid);
    expect(res.state.teams.find((t) => t.tid === s.userTid)!.cash).toBe(6000 + bids[0].fee);
  });

  it('has AI clubs list a player who wants out, never one of yours', () => {
    const s = createNewLeague();
    const unhappy = s.players.find((p) => p.tid === 1)!;
    const mine = s.players.find((p) => p.tid === s.userTid)!;
    for (const p of [unhappy, mine]) {
      Object.assign(p, { tradeRequested: true, locked: false, stats: [{ season: s.season, gp: 10 }] });
      p.ratings = { ...p.ratings, ovr: 90 };
      p.contract = { amount: 200, exp: s.season + 2 };
    }
    s.phase = 'FREE_AGENCY';
    openListings(s);
    expect(unhappy.listedSeason).toBe(s.season);
    expect(mine.listedSeason).toBeUndefined();
  });

  it('takes players off the list when free agency closes', () => {
    const s = freeAgency();
    const next = advancePhase(s);
    expect(next.players.some((p) => p.listedSeason !== undefined)).toBe(false);
  });
});
