import { describe, expect, it } from 'vitest';
import { INTERNATIONAL_PRESETS } from '../../data/rivals';
import { LeagueState, Player, PlayerStatsLine } from '../../types';
import { aggregateStats } from '../../utils/format';
import { MAX_AI_ROSTER } from '../aiStrategy';
import { computeLiveAwardRaces, evaluateHallOfFame } from '../awards';
import { simulateGame } from '../gameSim';
import {
  buildWorldsTournament,
  ensureInternationalRivals,
  evolveInternationalRivals,
  simRemainingWorlds,
} from '../international';
import {
  advancePhase,
  createNewLeague,
  evaluateTrade,
  executeTrade,
  getTeamPayroll,
  releasePlayer,
  signFreeAgent,
  swapRosterSlots,
  updateGodModeSettings,
} from '../league';
import { runOffseasonProgression } from '../progression';

const roster = (state: LeagueState, tid: number): Player[] =>
  state.players.filter((p) => p.tid === tid).sort((a, b) => a.rosterSlot - b.rosterSlot);

const slots = (state: LeagueState, tid: number) => roster(state, tid).map((p) => p.rosterSlot);

function statLine(patch: Partial<PlayerStatsLine>): PlayerStatsLine {
  return {
    season: 2026, tid: 0, playoffs: false, gp: 10, wins: 5, losses: 5, minutes: 300,
    kills: 30, deaths: 20, assists: 50, cs: 2500, csAt15: 1200, csDiff15: 50, gold: 120000,
    goldDiff15: 3000, damage: 150000, damageShareSum: 2, kpSum: 6, visionScore: 200,
    wardsPlaced: 80, wardsCleared: 20, firstBloods: 1, soloKills: 2, towers: 5, dragons: 5,
    heralds: 2, barons: 2, mvpScoreSum: 500, champsPlayed: {}, ...patch,
  };
}

describe('Worlds', () => {
  it('finishes even when a team arrives with fewer than 5 players', () => {
    const state = createNewLeague({ userTid: 0 });
    state.worlds = buildWorldsTournament(state, 0, 1, 2);
    state.phase = 'WORLDS';
    // What an older save looks like when it got stuck
    const mine = state.worlds.participants.find((p) => p.tid === 0)!;
    mine.starters = mine.starters.slice(0, 3);
    roster(state, 0).slice(3).forEach((p) => (p.tid = -1));

    const done = simRemainingWorlds(state);
    expect(done.phase).toBe('RESIGNING');
    expect(done.worlds?.completed).toBe(true);
  });

  it('keeps rivals ageing, turning over and level with the best teams in the league', () => {
    const state = createNewLeague();
    const before = ensureInternationalRivals(state).flatMap((r) => r.starters.map((p) => p.pid));
    for (let i = 0; i < 6; i++) {
      evolveInternationalRivals(state);
      state.season += 1;
    }
    const rivals = state.internationalRivals!;
    const after = rivals.flatMap((r) => r.starters);
    expect(after).toHaveLength(INTERNATIONAL_PRESETS.length * 5);
    expect(new Set(after.map((p) => p.pid)).size).toBe(after.length);
    expect(after.some((p) => !before.includes(p.pid))).toBe(true);
    expect(Math.max(...after.map((p) => p.age))).toBeLessThan(33);

    const mean = (ps: Player[]) => ps.reduce((s, p) => s + p.ratings.ovr, 0) / ps.length;
    const leagueBest = Math.max(...state.teams.map((t) => mean(roster(state, t.tid).slice(0, 5))));
    const rivalBest = Math.max(...rivals.map((r) => mean(r.starters)));
    expect(rivalBest).toBeGreaterThan(leagueBest - 6);
  });
});

describe('Lineup slots', () => {
  it('keeps other starters in their roles after a release, and swaps still work', () => {
    let state = createNewLeague({ userTid: 0 });
    const before = roster(state, 0);
    const released = before[1];
    state = releasePlayer(state, released.pid);

    const n = roster(state, 0).length;
    expect(slots(state, 0)).toEqual(Array.from({ length: n }, (_, i) => i));
    for (const slot of [0, 2, 3, 4]) {
      expect(roster(state, 0)[slot].pid).toBe(before[slot].pid);
    }

    const [a, b] = roster(state, 0);
    const swapped = swapRosterSlots(state, 0, a.pid, b.pid);
    expect(roster(swapped, 0)[0].pid).toBe(b.pid);
    expect(roster(swapped, 0)[1].pid).toBe(a.pid);
  });

  it('repairs a swap between players who share a slot', () => {
    const state = createNewLeague({ userTid: 0 });
    const [a, b] = roster(state, 0);
    b.rosterSlot = a.rosterSlot;
    const swapped = swapRosterSlots(state, 0, a.pid, b.pid);
    expect(new Set(slots(swapped, 0)).size).toBe(roster(swapped, 0).length);
  });
});

describe('Trades', () => {
  it('refuses a pile of weak players for a star', () => {
    const state = createNewLeague({ userTid: 0 });
    const star = roster(state, 1)[0];
    star.ratings = { ...star.ratings, ovr: 80, pot: 84 };
    star.age = 22;
    const scrubs = roster(state, 0).slice(0, 5);
    for (const p of scrubs) {
      p.ratings = { ...p.ratings, ovr: 47, pot: 48 };
      p.age = 24;
    }
    const result = evaluateTrade(state, 0, 1, scrubs.map((p) => p.pid), [star.pid]);
    expect(result.accepted).toBe(false);
  });

  it('never leaves an AI team over the roster limit or short of a lineup', () => {
    const state = createNewLeague({ userTid: 0 });
    state.players.filter((p) => p.tid === -1).slice(0, 8).forEach((p) => (p.tid = 0));
    const all = roster(state, 0).map((p) => p.pid);
    expect(roster(state, 1).length + all.length).toBeGreaterThan(MAX_AI_ROSTER);
    expect(evaluateTrade(state, 0, 1, all, []).accepted).toBe(false);

    const theirs = roster(state, 1).map((p) => p.pid);
    expect(evaluateTrade(state, 0, 1, all.slice(0, 1), theirs).accepted).toBe(false);
  });

  it('lets a team over the hard cap shed salary, but not add it', () => {
    const state = updateGodModeSettings(createNewLeague({ userTid: 0, competitive: false }), {
      capType: 'hard',
      salaryCap: 1000,
    });
    const mine = roster(state, 0)[0];
    const theirs = roster(state, 1)[0];
    roster(state, 0).forEach((p) => (p.contract.amount = 300));
    roster(state, 1).forEach((p) => (p.contract.amount = 50));
    state.teams[1].cash = 2000;
    // Same quality both ways, so only the cap can decide
    theirs.ratings = { ...mine.ratings };
    theirs.age = mine.age;
    theirs.archetype = mine.archetype;
    expect(getTeamPayroll(state, 0)).toBeGreaterThan(1000);

    expect(evaluateTrade(state, 0, 1, [mine.pid], [theirs.pid]).capOk).toBe(true);
    const traded = executeTrade(state, 0, 1, [mine.pid], [theirs.pid]);
    expect(traded.ok).toBe(true);

    theirs.contract.amount = 400;
    expect(evaluateTrade(state, 0, 1, [mine.pid], [theirs.pid]).capOk).toBe(false);
  });
});

describe('Contracts', () => {
  it('starts offseason deals next season and in-season deals this season', () => {
    const state = createNewLeague({ userTid: 0 });
    state.teams[0].cash = 10_000; // this is about dates, not money
    const fa = state.players.find((p) => p.tid === -1)!;
    const expiry = (phase: LeagueState['phase']) => {
      const res = signFreeAgent({ ...state, phase }, 0, fa.pid, 50, 2);
      expect(res.ok).toBe(true);
      return res.state.players.find((p) => p.pid === fa.pid)!.contract.exp;
    };
    expect(expiry('REGULAR_SEASON')).toBe(state.season + 1);
    expect(expiry('FREE_AGENCY')).toBe(state.season + 2);
  });

  it('hard cap teams still start the season with every role filled', () => {
    let state = updateGodModeSettings(createNewLeague({ userTid: 0 }), {
      capType: 'hard',
      spectatorMode: true,
    });
    state.phase = 'RESIGNING';
    while (state.phase !== 'REGULAR_SEASON') state = advancePhase(state);
    for (const t of state.teams) {
      expect(roster(state, t.tid).length).toBeGreaterThanOrEqual(5);
      expect(slots(state, t.tid).slice(0, 5)).toEqual([0, 1, 2, 3, 4]);
    }
  });
});

describe('Awards and stats', () => {
  it('counts the award names the game really gives out toward the Hall of Fame', () => {
    const player = createNewLeague().players[0];
    player.awards = [];
    const base = evaluateHallOfFame(player).score;
    for (const type of [
      'Regular Season MVP',
      '1st Team All-League',
      '2nd Team All-League',
      '3rd Team All-League',
      'Rookie of the Year',
      'Most Improved Player',
      'Worlds Champion',
      'Worlds Finals MVP',
    ]) {
      player.awards = [{ season: 2026, type }];
      expect(evaluateHallOfFame(player).score, type).toBeGreaterThan(base);
    }
  });

  it('only considers teenagers for Rookie of the Year in the first season', () => {
    const state = createNewLeague();
    for (const p of state.players.filter((x) => x.tid >= 0)) {
      p.stats = [statLine({ season: state.season, tid: p.tid })];
    }
    const ages = new Map(state.players.map((p) => [p.pid, p.age]));
    for (const r of computeLiveAwardRaces(state).royRace) {
      expect(ages.get(r.pid)!).toBeLessThanOrEqual(19);
    }
  });

  it('adds up gold and CS leads without dividing them early', () => {
    const total = aggregateStats([statLine({}), statLine({ season: 2027, goldDiff15: 1000 })]);
    expect(total.gp).toBe(20);
    expect(total.goldDiff15 / total.gp).toBe(200);
    expect(total.csDiff15 / total.gp).toBe(5);
    expect(total.csAt15 / total.gp).toBe(120);
  });

  it('gives supports more assists than top laners', () => {
    const state = createNewLeague();
    const assists = { TOP: 0, SUP: 0 };
    for (let gid = 0; gid < 60; gid++) {
      const game = simulateGame({
        gid,
        season: state.season,
        day: 1,
        blueTeam: state.teams[gid % 10],
        redTeam: state.teams[(gid + 1) % 10],
        blueStarters: roster(state, gid % 10).slice(0, 5),
        redStarters: roster(state, (gid + 1) % 10).slice(0, 5),
        champions: state.champions,
      });
      for (const side of [game.blue, game.red]) {
        assists.TOP += side.players[0].assists;
        assists.SUP += side.players[4].assists;
      }
    }
    expect(assists.SUP).toBeGreaterThan(assists.TOP * 1.2);
  });
});

describe('Rating growth', () => {
  it('holds the scale over 12 offseasons instead of inflating', () => {
    const averages: number[] = [];
    for (let league = 0; league < 3; league++) {
      // No season is played here, so no income would arrive to pay a real budget's salaries
      let state = updateGodModeSettings(createNewLeague(), { spectatorMode: true, realBudget: false });
      for (let year = 0; year < 12; year++) {
        for (const t of state.teams) {
          for (const p of roster(state, t.tid).slice(0, 5)) {
            p.stats = [statLine({ season: state.season, tid: t.tid, gp: 18, wins: 9, losses: 9 })];
          }
        }
        state.phase = 'RESIGNING';
        while (state.phase !== 'REGULAR_SEASON') state = advancePhase(state);
      }
      const starters = state.teams.flatMap((t) => roster(state, t.tid).slice(0, 5));
      averages.push(starters.reduce((s, p) => s + p.ratings.ovr, 0) / starters.length);
    }
    const mean = averages.reduce((s, v) => s + v, 0) / averages.length;
    expect(mean).toBeGreaterThan(50);
    expect(mean).toBeLessThan(64);
  }, 60_000);

  it('still lets young prospects improve on average', () => {
    let total = 0;
    let count = 0;
    for (let i = 0; i < 8; i++) {
      const state = createNewLeague();
      const teens = state.players.filter((p) => p.tid >= 0 && p.age <= 19);
      const before = new Map(teens.map((p) => [p.pid, p.ratings.ovr]));
      for (const p of teens) p.stats = [statLine({ season: state.season, tid: p.tid, gp: 18 })];
      runOffseasonProgression(state);
      for (const p of teens) {
        total += p.ratings.ovr - before.get(p.pid)!;
        count++;
      }
    }
    expect(total / count).toBeGreaterThan(0.5);
  });

  it('keeps most decline for players over 26', () => {
    const losses = { young: 0, prime: 0, old: 0 };
    const totals = { young: 0, prime: 0, old: 0 };
    for (let i = 0; i < 12; i++) {
      const state = createNewLeague();
      const players = state.players.filter((p) => p.tid >= 0);
      const before = new Map(players.map((p) => [p.pid, p.ratings.ovr]));
      for (const p of players) {
        p.stats = [statLine({ season: state.season, tid: p.tid, gp: 18, wins: 9, losses: 9 })];
      }
      runOffseasonProgression(state);
      for (const p of players) {
        const band = p.age <= 20 ? 'young' : p.age <= 25 ? 'prime' : p.age >= 27 ? 'old' : null;
        if (!band) continue;
        totals[band]++;
        if (p.ratings.ovr <= before.get(p.pid)! - 2) losses[band]++;
      }
    }
    expect(losses.young / totals.young).toBeLessThan(0.35);
    expect(losses.prime / totals.prime).toBeLessThan(0.35);
    expect(losses.old / totals.old).toBeGreaterThan(losses.prime / totals.prime);
  });
});
