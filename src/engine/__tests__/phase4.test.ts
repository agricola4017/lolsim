import { describe, it, expect } from 'vitest';
import { createNewLeague, autoSortTeamRosterInPlace } from '../league';
import { simulateGame } from '../gameSim';
import {
  updateDeepRivalriesAfterGame,
  getTopTeamRivalries,
  evaluateMatchStakes,
} from '../rivalries';
import { computePowerRankings } from '../powerRankings';
import {
  generateImmaculateGrid,
  pickMysteryPlayer,
  evaluateMysteryGuess,
  generateSaveTrivia,
  recordPuzzleReward,
} from '../puzzles';
import { simulateDreamMatchup } from '../history';
import { getTeamStarters } from '../ratings';

const ROLES = ['TOP', 'JGL', 'MID', 'ADC', 'SUP'] as const;

describe('Phase 4 Comprehensive Engine Tests', () => {
  it('1. Auto-Sort Roster (autoSortTeamRoster)', () => {
    const league = createNewLeague();
    const teamTid = 0;

    const teamPlayers = league.players.filter((p) => p.tid === teamTid);
    teamPlayers.forEach((p, idx) => {
      p.rosterSlot = (idx + 2) % teamPlayers.length;
    });

    autoSortTeamRosterInPlace(league.players, teamTid);

    const startersAfter = getTeamStarters(league.players, teamTid);
    expect(startersAfter.length).toBe(5);
    startersAfter.forEach((p, idx) => {
      expect(p.role).toBe(ROLES[idx]);
    });
  });

  it('2. Realistic DPM & Single First-Tower Fix (simulateGame)', () => {
    const league = createNewLeague();
    const gameSched = league.schedule[0];
    const blueTeam = league.teams.find((t) => t.tid === gameSched.blueTid)!;
    const redTeam = league.teams.find((t) => t.tid === gameSched.redTid)!;
    const blueStarters = getTeamStarters(league.players, blueTeam.tid);
    const redStarters = getTeamStarters(league.players, redTeam.tid);

    for (let i = 0; i < 5; i++) {
      const result = simulateGame({
        gid: i + 1,
        season: league.season,
        day: 1,
        blueTeam,
        redTeam,
        blueStarters,
        redStarters,
        champions: league.champions,
      });
      
      const allPlayerBoxes = [...result.blue.players, ...result.red.players];
      const avgDpm =
        allPlayerBoxes.reduce((sum, pb) => sum + pb.damage / result.durationMin, 0) /
        allPlayerBoxes.length;
      expect(avgDpm).toBeLessThan(800);
      for (const pb of allPlayerBoxes) {
        const dpm = pb.damage / result.durationMin;
        expect(dpm).toBeLessThan(1450);
      }

      const firstTowerEvents = result.playByPlay.filter((ev) => ev.text && ev.text.toLowerCase().includes('first tower'));
      expect(firstTowerEvents.length).toBeLessThanOrEqual(1);
    }
  });

  it('3. Deep Rivalries & Match Stakes', () => {
    const league = createNewLeague();
    const blueTeam = league.teams[0];
    const redTeam = league.teams[1];
    const blueStarters = getTeamStarters(league.players, blueTeam.tid);
    const redStarters = getTeamStarters(league.players, redTeam.tid);

    const res = simulateGame({
      gid: 100,
      season: league.season,
      day: 1,
      blueTeam,
      redTeam,
      blueStarters,
      redStarters,
      champions: league.champions,
    });
    league.games.push(res);
    updateDeepRivalriesAfterGame(league, res);

    const topRivalries = getTopTeamRivalries(league, 5);
    expect(topRivalries.length).toBeGreaterThanOrEqual(0);

    const targetPlayer = league.players.find((p) => p.tid === blueTeam.tid);
    if (targetPlayer) {
      targetPlayer.tid = -1;
      const stakes = evaluateMatchStakes(league, blueTeam.tid, redTeam.tid, blueStarters, redStarters);
      expect(stakes).toBeDefined();
    }
  });

  it('4. Power Rankings & Monte Carlo Odds (computePowerRankings)', () => {
    const league = createNewLeague();
    const rankings = computePowerRankings(league);
    expect(rankings.length).toBe(12);
    for (const r of rankings) {
      expect(r.playoffPct).toBeGreaterThanOrEqual(0);
      expect(r.playoffPct).toBeLessThanOrEqual(100);
      expect(r.titlePct).toBeGreaterThanOrEqual(0);
      expect(r.titlePct).toBeLessThanOrEqual(100);
      expect(r.blurb.length).toBeGreaterThan(0);
    }
  });

  it('5. League History Puzzles', () => {
    const league = createNewLeague();
    const grid = generateImmaculateGrid(league);
    expect(grid.rows.length).toBe(3);
    expect(grid.cols.length).toBe(3);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const pids = grid.validPidsByCell[r][c];
        expect(pids.length).toBeGreaterThan(0);
      }
    }

    const mystery = pickMysteryPlayer(league);
    expect(mystery).toBeDefined();
    if (mystery) {
      const evalRes = evaluateMysteryGuess(mystery, mystery);
      expect(evalRes.correct).toBe(true);
    }

    const trivia = generateSaveTrivia(league);
    expect(trivia).toBeDefined();

    // Puzzles stay locked until five seasons are finished
    expect(recordPuzzleReward(league, 'puzzle-test-1', 100, 50, 2)).toBe(league);
    league.awards = Array.from({ length: 5 }, () => ({}) as (typeof league.awards)[number]);
    const updatedLeague = recordPuzzleReward(league, 'puzzle-test-1', 100, 50, 2);
    expect(updatedLeague.devTokenPieces).toBe(2);
    const doubleUpdated = recordPuzzleReward(updatedLeague, 'puzzle-test-1', 100, 50, 2);
    expect(doubleUpdated.devTokenPieces).toBe(2);
  });

  it('6. Mirror-Era Dream Matchup Fix', () => {
    const league = createNewLeague();
    const team = league.teams[0];
    const starters = getTeamStarters(league.players, team.tid);
    const snap = {
      season: league.season,
      tid: team.tid,
      teamName: team.name,
      abbrev: team.abbrev,
      color: team.color,
      secondaryColor: team.secondaryColor,
      wins: team.wins,
      losses: team.losses,
      playoffResult: 'Active Season',
      teamOvr: 55,
      dominanceScore: 60,
      starters: starters.map((p) => ({ ...p })),
    };
    const snap2 = { ...snap, season: league.season + 1 };
    const matchup = simulateDreamMatchup(league, snap, snap2, 1);
    const game = matchup.games[0];
    const bluePids = new Set(game.blue.players.map((p) => p.pid));
    const redPids = new Set(game.red.players.map((p) => p.pid));
    for (const pid of bluePids) {
      expect(redPids.has(pid)).toBe(false);
    }
  });
});
