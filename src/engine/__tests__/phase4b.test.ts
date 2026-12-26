import { describe, expect, it } from 'vitest';
import {
  calcStrategyAdjustedValue,
  computeTeamStrategy,
  evaluateStarAmbition,
  findTradeCounterOffers,
} from '../aiStrategy';
import {
  buildWorldsTournament,
  simRemainingWorlds,
  simWorldsGame,
  simWorldsSeries,
} from '../international';
import { createNewLeague, evaluateTrade, godModeEditPlayer } from '../league';
import { RATING_KEYS } from '../ratings';

describe('Phase 4B — Strategic AI, Star Ambition & International Worlds', () => {
  it('1. Strategy-adjusted trade valuation differentiates Win Now vs 5yr Rebuild', () => {
    const state = createNewLeague();
    const strat = computeTeamStrategy(state, 0);
    expect(['win_now', 'retool_2_3y', 'rebuild_5y', 'balanced']).toContain(strat);

    const youngProspect = {
      ...state.players[0],
      age: 19,
      ratings: { ...state.players[0].ratings, ovr: 47, pot: 70 },
    };
    const agingVet = {
      ...state.players[1],
      age: 27,
      ratings: { ...state.players[1].ratings, ovr: 62, pot: 62 },
    };

    expect(calcStrategyAdjustedValue(youngProspect, 'rebuild_5y')).toBeGreaterThan(
      calcStrategyAdjustedValue(youngProspect, 'win_now')
    );
    expect(calcStrategyAdjustedValue(agingVet, 'win_now')).toBeGreaterThan(
      calcStrategyAdjustedValue(agingVet, 'rebuild_5y')
    );
  });

  it('2. BBGM-style What Would Make This Work generates rational accepted counter-offers', () => {
    const state = createNewLeague();
    // A solid partner starter, and one better player on the user's team who could pay for them
    const byOvr = (tid: number) =>
      state.players.filter((p) => p.tid === tid).sort((a, b) => b.ratings.ovr - a.ratings.ovr);
    const partnerStar = byOvr(1)[0];
    partnerStar.ratings = { ...partnerStar.ratings, ovr: 60, pot: 62 };
    partnerStar.age = 23;
    // A mercenary costs more, so one here could price the payer out of the deal
    partnerStar.archetype = 'lane_bully';
    const payer = byOvr(0)[0];
    payer.ratings = { ...payer.ratings, ovr: 62, pot: 64 };
    payer.age = 23;
    payer.archetype = 'lane_bully';

    // Proposing nothing for partner's best player should be declined
    const initial = evaluateTrade(state, 0, 1, [], [partnerStar.pid]);
    expect(initial.accepted).toBe(false);

    const counters = findTradeCounterOffers(state, 0, 1, [], [partnerStar.pid]);
    expect(counters.length).toBeGreaterThanOrEqual(1);

    // Every generated counter-offer should be accepted by evaluateTrade!
    for (const c of counters) {
      expect(evaluateTrade(state, 0, 1, c.userGivesPids, c.partnerGivesPids).accepted).toBe(true);
    }
  });

  it('3. Anti-Waste Star Ambition triggers trade request when a 65+ OVR star suffers on a 2-12 team', () => {
    let state = createNewLeague();
    const star = state.players.find((p) => p.tid === 1)!;
    const starRatings: Record<string, number> = {};
    for (const k of RATING_KEYS) starRatings[k] = 68;
    state = godModeEditPlayer(state, star.pid, { ratings: starRatings, pot: 72 });

    // Set team 1 to struggling 2-12 record
    state.teams[1].wins = 2;
    state.teams[1].losses = 12;

    const events = evaluateStarAmbition(state);
    const updatedStar = state.players.find((p) => p.pid === star.pid)!;
    expect(updatedStar.happiness).toBeLessThanOrEqual(35);
    expect(updatedStar.tradeRequested).toBe(true);
    expect(events.some((e) => e.pids?.includes(star.pid))).toBe(true);
  });

  it('4. 16-Team Worlds Tournament simulates cleanly through Finals, crowns Champion, and transitions to Re-Signing', () => {
    let state = createNewLeague();
    state.worlds = buildWorldsTournament(state, 0, 1, 2);
    state.phase = 'WORLDS';

    expect(state.worlds.participants).toHaveLength(16);
    expect(state.worlds.series).toHaveLength(8); // The opening Swiss round

    // Sim 1 individual game of the first match
    const firstId = state.worlds.series[0].id;
    const single = simWorldsGame(state, firstId);
    expect(single.game).toBeDefined();
    state = single.nextState;

    // Sim rest of that match
    state = simWorldsSeries(state, firstId);
    expect(state.worlds!.series[0].winnerId).toBeDefined();

    // Sim remaining Swiss rounds and the knockout
    state = simRemainingWorlds(state);
    expect(state.phase).toBe('RESIGNING');
    expect(state.worlds?.completed).toBe(true);
    expect(state.worlds?.championName).toBeTruthy();
    expect(state.worlds?.finalsMvpIgn).toBeTruthy();
    expect(state.worldsHistory?.length).toBe(1);
  });
});
