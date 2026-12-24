import { describe, it, expect } from 'vitest';
import {
  createNewLeague,
  godModeBulkAddFreeAgents,
  godModeEditPlayer,
  rebalanceExistingLeagueRatings,
} from '../league';
import { calcPlayingTimeDelta } from '../progression';
import { computeAdvancedMetrics } from '../analytics';
import {
  computeGoatRankings,
  computeBestSingleSeasons,
  getBestTeamsOfAllTime,
  simulateDreamMatchup,
} from '../history';
import {
  payQuestReward,
  spendDevMomentumToken,
  refreshFranchiseQuests,
} from '../quests';
import { simulateGame } from '../gameSim';
import { RATING_KEYS } from '../ratings';

describe('LoLSim Phase 3 Engine & Analytics Suite', () => {
  it('1. Rebalanced BBGM OVR Scale, Diverse Stat Shapes & Unique IGNs', () => {
    const league = createNewLeague();

    // Check league average starter OVR sits in [46, 59]
    const starters = league.players.filter((p) => p.tid >= 0 && p.rosterSlot < 5);
    const avgOvr =
      starters.reduce((sum, p) => sum + p.ratings.ovr, 0) / starters.length;
    expect(avgOvr).toBeGreaterThanOrEqual(46);
    expect(avgOvr).toBeLessThanOrEqual(59);

    // Bulk add 60 free agents to test uniqueness & robust generation
    const expanded = godModeBulkAddFreeAgents(league, {
      count: 60,
      role: 'ANY',
      minAge: 18,
      maxAge: 25,
      minOvr: 42,
      maxOvr: 68,
      minPot: 60,
      maxPot: 85,
      region: 'ANY',
      archetype: 'ANY',
    });

    // Verify 100% unique IGNs (zero duplicates) across all players
    const ignSet = new Set<string>();
    for (const p of expanded.players) {
      const lower = p.ign.toLowerCase();
      expect(ignSet.has(lower)).toBe(false);
      ignSet.add(lower);
    }
    expect(expanded.players.length).toBe(league.players.length + 60);

    // Verify stat-shape spread (average max-min attribute range across starters >= 15 points, not flat 50-everything!)
    let totalRange = 0;
    for (const p of starters) {
      const vals = RATING_KEYS.map((k) => p.ratings[k]);
      const max = Math.max(...vals);
      const min = Math.min(...vals);
      totalRange += max - min;
    }
    const avgRange = totalRange / starters.length;
    expect(avgRange).toBeGreaterThanOrEqual(15);
  });

  it('2. Diminishing-Returns Playing Time Curve (calcPlayingTimeDelta)', () => {
    const d0 = calcPlayingTimeDelta(0);
    const d5 = calcPlayingTimeDelta(5);
    const d10 = calcPlayingTimeDelta(10);
    const d18 = calcPlayingTimeDelta(18);
    const d30 = calcPlayingTimeDelta(30);

    // Strictly increasing: 0 < 5 < 10 < 18 < 30
    expect(d0).toBeLessThan(d5);
    expect(d5).toBeLessThan(d10);
    expect(d10).toBeLessThan(d18);
    expect(d18).toBeLessThan(d30);

    // Diminishing marginal gains: delta(18) - delta(10) < delta(10) - delta(2)
    const d2 = calcPlayingTimeDelta(2);
    const gainEarly = d10 - d2;
    const gainLate = d18 - d10;
    expect(gainLate).toBeLessThan(gainEarly);

    // Total value bounded within [-0.7, 2.3]
    for (const gp of [0, 1, 5, 10, 18, 30, 50, 100]) {
      const val = calcPlayingTimeDelta(gp);
      expect(val).toBeGreaterThanOrEqual(-0.7);
      expect(val).toBeLessThanOrEqual(2.3);
    }
  });

  it('3. BBGM Advanced Analytics (computeAdvancedMetrics)', () => {
    const league = createNewLeague();
    const testPlayer = league.players[0];

    // Test 0-GP player returns finite default metrics
    const zeroMetrics = computeAdvancedMetrics(testPlayer, [], testPlayer.stats);
    expect(Number.isFinite(zeroMetrics.vorp)).toBe(true);
    expect(Number.isFinite(zeroMetrics.winShares)).toBe(true);
    expect(zeroMetrics.laneRating).toBe(50);
    expect(zeroMetrics.teamfightRating).toBe(50);
    expect(zeroMetrics.macroRating).toBe(50);

    // Simulate 5 days of games so players get actual stat lines
    let cur = league;
    for (let day = 1; day <= 5; day++) {
      cur.day = day;
      const todaysGames = cur.schedule.filter((s) => s.day === day && !s.played);
      for (const sg of todaysGames) {
        const blueTeam = cur.teams.find((t) => t.tid === sg.blueTid)!;
        const redTeam = cur.teams.find((t) => t.tid === sg.redTid)!;
        const game = simulateGame({
          gid: cur.nextGid++,
          season: cur.season,
          day,
          blueTeam,
          redTeam,
          blueStarters: cur.players.filter((p) => p.tid === blueTeam.tid && p.rosterSlot < 5),
          redStarters: cur.players.filter((p) => p.tid === redTeam.tid && p.rosterSlot < 5),
          champions: cur.champions,
        });
        sg.played = true;
        cur.games.push(game);
      }
    }

    // Verify metrics after active games
    const activeMetrics = computeAdvancedMetrics(
      testPlayer,
      testPlayer.stats,
      testPlayer.stats
    );
    expect(Number.isFinite(activeMetrics.vorp)).toBe(true);
    expect(Number.isFinite(activeMetrics.winShares)).toBe(true);
    expect(Number.isFinite(activeMetrics.laneRating)).toBe(true);
    expect(Number.isFinite(activeMetrics.teamfightRating)).toBe(true);
    expect(Number.isFinite(activeMetrics.macroRating)).toBe(true);
    expect(Number.isFinite(activeMetrics.dmgPerGold)).toBe(true);
    expect(Number.isFinite(activeMetrics.clutchRating)).toBe(true);
  });

  it('4. All-Time Lore & Dream Matchups', () => {
    const league = createNewLeague();

    // Verify GOAT & single-season rankings return valid arrays without crashing
    const goat = computeGoatRankings(league);
    expect(Array.isArray(goat)).toBe(true);

    const bestSeasons = computeBestSingleSeasons(league);
    expect(Array.isArray(bestSeasons)).toBe(true);

    const snapshots = getBestTeamsOfAllTime(league, true);
    expect(snapshots.length).toBeGreaterThanOrEqual(2);

    // Simulate a Bo5 Dream Matchup between team 0 and team 1 snapshots
    const blueSnap = snapshots[0];
    const redSnap = snapshots[1];
    const matchup = simulateDreamMatchup(league, blueSnap, redSnap, 5);

    // Validates 3-5 valid games, winner, MVP
    expect(matchup.games.length).toBeGreaterThanOrEqual(3);
    expect(matchup.games.length).toBeLessThanOrEqual(5);
    expect(['blue', 'red']).toContain(matchup.winnerSide);
    expect(typeof matchup.mvpIgn).toBe('string');
    expect(matchup.mvpIgn.length).toBeGreaterThan(0);

    // Verify it did NOT mutate state.games.length or state.teams W-L!
    expect(league.games.length).toBe(0);
    for (const t of league.teams) {
      expect(t.wins).toBe(0);
      expect(t.losses).toBe(0);
    }
  });

  it('5. Dynamic Rivalry Quests, Momentum Tokens & God Mode Rebalancing', () => {
    const league = createNewLeague();
    refreshFranchiseQuests(league);

    expect(league.quests).toBeDefined();
    expect(league.quests!.length).toBeGreaterThan(0);

    // A quest pays its token pieces once
    const sampleQuest = league.quests![0];
    sampleQuest.reward = { cashK: 250, hype: 0.1, pieces: 6, badge: 'Test Badge' };
    payQuestReward(league, sampleQuest);
    payQuestReward(league, sampleQuest);
    const claimedState = league;
    expect(claimedState.devTokenPieces).toBe(6);

    // Test spending Dev Momentum Token via spendDevMomentumToken
    const userStarter = claimedState.players.find(
      (p) => p.tid === claimedState.userTid && p.rosterSlot < 5
    )!;
    const tokenSpent = spendDevMomentumToken(claimedState, userStarter.pid);
    expect(tokenSpent.devTokenPieces).toBe(2);
    expect(tokenSpent.boostedPids).toContain(userStarter.pid);
    // Two pieces are not a whole token
    expect(spendDevMomentumToken(tokenSpent, tokenSpent.players[1].pid)).toBe(tokenSpent);

    // Test rebalanceExistingLeagueRatings safely shifts ratings while leaving >100 God Mode players untouched
    const gmPlayer = tokenSpent.players.find((p) => p.tid === tokenSpent.userTid && p.rosterSlot === 4)!;
    const edited = godModeEditPlayer(tokenSpent, gmPlayer.pid, {
      ratings: { laning: 110, teamFighting: 105 },
    });
    expect(edited.players.find((p) => p.pid === gmPlayer.pid)?.ratings.laning).toBe(110);

    const rebalanced = rebalanceExistingLeagueRatings(edited);
    const gmAfter = rebalanced.players.find((p) => p.pid === gmPlayer.pid)!;
    // God mode edited / >100 ratings must remain untouched
    expect(gmAfter.ratings.laning).toBe(110);
  });
});
