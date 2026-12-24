import { describe, expect, it } from 'vitest';
import { LeagueState, PlayerStatsLine, PlayoffSeries } from '../../types';
import { computeLiveAwardRaces } from '../awards';
import {
  createNewLeague,
  godModeBulkAddFreeAgents,
  simNextDay,
  simToPhaseEnd,
} from '../league';
import { computePowerRankings } from '../powerRankings';
import { puzzleRewardKey, recordPuzzleReward } from '../puzzles';
import { refreshFranchiseQuests } from '../quests';
import { coolRivalriesForOffseason } from '../rivalries';
import { findLeagueFileProblem } from '../storage';

function statLine(patch: Partial<PlayerStatsLine>): PlayerStatsLine {
  return {
    season: 2026, tid: 0, playoffs: false, gp: 10, wins: 5, losses: 5, minutes: 300,
    kills: 30, deaths: 20, assists: 50, cs: 2500, csAt15: 1200, csDiff15: 50, gold: 120000,
    goldDiff15: 3000, damage: 150000, damageShareSum: 2, kpSum: 6, visionScore: 200,
    wardsPlaced: 80, wardsCleared: 20, firstBloods: 1, soloKills: 2, towers: 5, dragons: 5,
    heralds: 2, barons: 2, mvpScoreSum: 500, champsPlayed: {}, ...patch,
  };
}

describe('Title odds', () => {
  const odds = (s: LeagueState) => new Map(computePowerRankings(s).map((r) => [r.tid, r]));
  const loserOf = (s: PlayoffSeries) =>
    s.winnerTid === s.highSeedTid ? s.lowSeedTid : s.highSeedTid;

  it('follows the real bracket and settles once the Finals are played', () => {
    let state = simToPhaseEnd(createNewLeague());
    expect(state.phase).toBe('PLAYOFFS');
    const seeds = new Set(state.playoffs.flatMap((s) => [s.highSeedTid, s.lowSeedTid]));
    seeds.delete(-1);
    for (const [tid, row] of odds(state)) {
      expect(row.playoffPct).toBe(seeds.has(tid) ? 100 : 0);
      if (!seeds.has(tid)) expect(row.titlePct).toBe(0);
    }

    while (state.phase === 'PLAYOFFS') {
      state = simNextDay(state);
      const rows = odds(state);
      for (const s of state.playoffs) {
        if (s.winnerTid !== undefined) expect(rows.get(loserOf(s))!.titlePct).toBe(0);
      }
      const total = [...rows.values()].reduce((sum, r) => sum + r.titlePct, 0);
      expect(total).toBeCloseTo(100, 0);
    }
    const final = state.playoffs.find((s) => s.round === 2)!;
    expect(odds(state).get(final.winnerTid!)!.titlePct).toBe(100);
  }, 60_000);
});

describe('Most Improved', () => {
  it('compares with the rating and team the player had last season', () => {
    const state = createNewLeague();
    state.season = 2027;
    const p = state.players.find((x) => x.tid === 0 && x.rosterSlot === 0)!;
    p.ratings = { ...p.ratings, season: 2027, ovr: 60 };
    // Generated at 40, then grew to 55 before the first season they played
    p.ratingsHistory = [
      { ...p.ratings, season: 2026, ovr: 40 },
      { ...p.ratings, season: 2026, ovr: 55 },
      { ...p.ratings },
    ];
    const race = (oldTeamWins: number, newTeamWins: number) => {
      p.stats = [
        statLine({ season: 2026, tid: 1, gp: 18, wins: 9, losses: 9 }),
        statLine({ season: 2027, tid: 0, gp: 18, wins: 9, losses: 9, kills: 90 }),
      ];
      const record = (wins: number) =>
        [{ season: 2026, wins, losses: 18 - wins }] as unknown as (typeof state.teams)[0]['history'];
      state.teams[0].history = record(newTeamWins);
      state.teams[1].history = record(oldTeamWins);
      return computeLiveAwardRaces(state).mipRace.find((r) => r.pid === p.pid)!;
    };

    expect(race(9, 9).summary).toContain('+5 OVR (55->60)');
    // The new team's old record must not matter, and the old team's must
    expect(race(9, 18).score).toBe(race(9, 0).score);
    expect(race(2, 9).score).toBeGreaterThan(race(16, 9).score);
  });
});

describe('Franchise quests', () => {
  it('closes a youth quest when the prospect leaves and starts a new one', () => {
    const state = createNewLeague();
    const youth = () => state.quests!.filter((q) => q.type === 'youth_breakthrough' && !q.completed);
    const first = youth()[0];
    expect(first).toBeDefined();
    state.players.find((p) => p.pid === first.targetPid)!.tid = -1;
    const other = state.players.find((p) => p.tid === state.userTid)!;
    other.age = 18;
    other.ratings.ovr = 45;

    refreshFranchiseQuests(state);
    expect(youth()).toHaveLength(1);
    expect(youth()[0].targetPid).not.toBe(first.targetPid);
  });
});

describe('Puzzle rewards', () => {
  it('pays each puzzle type once per season', () => {
    let state = createNewLeague();
    state.awards = Array.from({ length: 5 }, () => ({}) as (typeof state.awards)[number]);
    for (let i = 0; i < 50; i++) state = recordPuzzleReward(state, `grid-s2026-${i}`, 30, 150, 1);
    expect(state.devTokenPieces).toBe(1);
    state = recordPuzzleReward(state, 'mystery-s2026-4', 25, 120, 1);
    state = recordPuzzleReward(state, 'grid-s2027-0', 30, 150, 1);
    expect(state.devTokenPieces).toBe(3);

    expect(puzzleRewardKey('triv-vorp-2026-3')).toBe(puzzleRewardKey('triv-vorp-2026-9'));
    // Questions about different past seasons stay separate
    expect(puzzleRewardKey('triv-champ-2026')).not.toBe(puzzleRewardKey('triv-champ-2027'));
  });
});

describe('Rivalries', () => {
  it('cool over the offseason, but mentor and student keep a floor', () => {
    const state = createNewLeague();
    const team = {
      key: '0-1', tidA: 0, tidB: 1, heat: 100, tier: 'dynasty_clash' as const, title: 'x',
      winsA: 5, winsB: 5, playoffSeriesA: 1, playoffSeriesB: 0,
    };
    const lane = {
      key: '1-2', pidA: 1, pidB: 2, role: 'TOP' as const, heat: 32, games: 4, winsA: 2, winsB: 2,
      avgGd15A: 0, soloKillsA: 0, soloKillsB: 0,
    };
    state.rivalryTracker!.teamRivalries = { '0-1': team };
    state.rivalryTracker!.playerRivalries = {
      '1-2': lane,
      '3-4': { ...lane, key: '3-4', isMasterApprentice: true },
    };
    coolRivalriesForOffseason(state);
    expect(team.heat).toBeLessThan(100);
    expect(team.tier).not.toBe('dynasty_clash');
    expect(team.winsA).toBe(5);
    expect(lane.heat).toBeLessThan(32);
    expect(state.rivalryTracker!.playerRivalries['3-4'].heat).toBe(30);
  });
});

describe('Free agent generator', () => {
  it.each([[90, 95], [30, 35], [100, 100], [120, 150]])('stays inside %i-%i OVR', (minOvr, maxOvr) => {
    const state = createNewLeague();
    const next = godModeBulkAddFreeAgents(state, {
      count: 100, role: 'ANY', minAge: 17, maxAge: 25, minOvr, maxOvr, minPot: minOvr,
      maxPot: maxOvr, region: 'ANY', archetype: 'ANY',
    });
    const ovrs = next.players.slice(state.players.length).map((p) => p.ratings.ovr);
    expect(ovrs).toHaveLength(100);
    expect(Math.min(...ovrs)).toBeGreaterThanOrEqual(minOvr);
    expect(Math.max(...ovrs)).toBeLessThanOrEqual(maxOvr);
  });
});

describe('League import', () => {
  it('accepts a full league and names what an incomplete file lacks', () => {
    const file = JSON.parse(JSON.stringify(createNewLeague()));
    expect(findLeagueFileProblem(file)).toBeNull();
    for (const key of ['games', 'playoffs', 'schedule', 'settings']) {
      const partial = { ...file };
      delete partial[key];
      expect(findLeagueFileProblem(partial)).toContain(key);
    }
    expect(findLeagueFileProblem([])).not.toBeNull();
    expect(findLeagueFileProblem({ hello: 1 })).not.toBeNull();
    expect(findLeagueFileProblem({ ...file, userTid: 99 })).not.toBeNull();
  });
});
