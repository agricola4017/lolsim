import { describe, expect, it } from 'vitest';
import { createNewLeague } from '../league';
import { runOffseasonProgression } from '../progression';
import { calcOvr, calcSkills, getRoleFitMultiplier } from '../ratings';
import {
  getRoleAdaptStatus,
  processOffseasonRoleAdaptation,
  recordOffRoleGames,
  ROLE_ADAPT_DECAY_GP,
  ROLE_SWAP_MIN_GAMES,
  ROLE_SWAP_SEASONS,
  roleAdaptHint,
} from '../roleAdaptation';
import { GameRecord, LeagueState, Player, Role } from '../../types';

function makeDummyGame(state: LeagueState, p: Player, playedRole: Role, gid = 1): GameRecord {
  const mkBox = (tid: number, players: GameRecord['blue']['players']) => ({
    tid,
    won: true,
    kills: 10,
    deaths: 5,
    assists: 20,
    gold: 50000,
    damage: 70000,
    towers: 8,
    inhibitors: 1,
    dragons: 2,
    heralds: 1,
    barons: 1,
    bans: [],
    picks: [],
    players,
  });
  return {
    gid,
    season: state.season,
    day: 1,
    playoffs: false,
    durationMin: 30,
    blue: mkBox(p.tid, [
      {
        pid: p.pid,
        ign: p.ign,
        role: playedRole,
        champId: 'c1',
        champName: 'Champ',
        ovr: p.ratings.ovr,
        kills: 2,
        deaths: 1,
        assists: 4,
        cs: 200,
        csAt15: 120,
        csDiff15: 0,
        gold: 11000,
        goldDiff15: 0,
        damage: 15000,
        dpm: 500,
        damageShare: 0.2,
        kp: 0.6,
        visionScore: 20,
        wardsPlaced: 8,
        wardsCleared: 3,
        firstBlood: false,
        soloKills: 0,
        mvpScore: 8,
      },
    ]),
    red: mkBox(p.tid === 0 ? 1 : 0, []),
    winnerTid: p.tid,
    mvpPid: p.pid,
    playByPlay: [],
    goldTimeline: [],
  };
}

describe('Off-role adaptation & role swap', () => {
  it('unlocks secondary role after Year 1 and switches primary role after Year 2', () => {
    const state = createNewLeague({ userTid: 0 });
    const p = state.players.find((x) => x.tid === 0 && x.role === 'TOP')!;
    const newRole: Role = 'MID';
    p.secondaryRole = undefined;
    p.legend = undefined;
    p.locked = undefined;
    p.age = 21;
    p.ratings.pot = Math.max(p.ratings.pot, p.ratings.ovr + 10);

    expect(getRoleFitMultiplier(p, newRole)).toBe(0.72);
    expect(roleAdaptHint(state, p, newRole)).toContain(`Play ${ROLE_SWAP_MIN_GAMES}+ GP at ${newRole}`);

    const map = new Map([[p.pid, p]]);
    for (let i = 0; i < ROLE_SWAP_MIN_GAMES; i++) {
      recordOffRoleGames(state, makeDummyGame(state, p, newRole, 100 + i), map);
    }
    expect(getRoleAdaptStatus(state, p, newRole)?.seasonGames).toBe(ROLE_SWAP_MIN_GAMES);

    // Year 1 offseason via full runOffseasonProgression
    const yr1 = runOffseasonProgression(state);
    expect(p.role).toBe('TOP');
    expect(p.secondaryRole).toBe(newRole);
    expect(getRoleFitMultiplier(p, newRole)).toBe(0.9);
    expect(p.roleAdapt?.seasonsByRole?.[newRole]).toBe(1);
    const yr1Report = yr1.report.find((r) => r.pid === p.pid);
    expect(yr1Report?.note).toContain(`Learned ${newRole} as secondary role`);
    expect(p.storyline.some((e) => e.id === `roleflex-${state.season + 1}-${p.pid}`)).toBe(true);
    expect(
      state.champions
        .filter((c) => c.primaryRole === newRole || c.roles.includes(newRole))
        .every((c) => (p.champMastery[c.id] ?? 0) >= 35)
    ).toBe(true);

    // Advance season & play Year 2 off-role
    state.season += 1;
    expect(roleAdaptHint(state, p, newRole)).toContain(`1/${ROLE_SWAP_SEASONS} yr`);
    for (let i = 0; i < ROLE_SWAP_MIN_GAMES; i++) {
      recordOffRoleGames(state, makeDummyGame(state, p, newRole, 200 + i), map);
    }

    const yr2 = runOffseasonProgression(state);
    expect(p.role).toBe(newRole);
    expect(p.secondaryRole).toBe('TOP');
    expect(getRoleFitMultiplier(p, newRole)).toBe(1.0);
    expect(getRoleFitMultiplier(p, 'TOP')).toBe(0.9);
    expect(p.roleAdapt).toBeUndefined();
    expect(p.ratings.ovr).toBe(calcOvr(p.ratings, newRole));
    expect(p.skills).toEqual(
      expect.arrayContaining(calcSkills(p.ratings, newRole))
    );
    const yr2Report = yr2.report.find((r) => r.pid === p.pid);
    expect(yr2Report?.note).toContain(`Switched role: TOP → ${newRole}`);
    expect(yr2.events.some((e) => e.id === `roleswap-${state.season + 1}-${p.pid}`)).toBe(true);
    expect(p.storyline.some((e) => e.id === `roleswap-${state.season + 1}-${p.pid}`)).toBe(true);
  });

  it('requires 12 GP, preserves progress on bench (<6 GP), and resets after >=6 GP back on main role', () => {
    const state = createNewLeague({ userTid: 0 });
    const p = state.players.find((x) => x.tid === 0 && x.role === 'ADC')!;
    p.secondaryRole = undefined;
    const map = new Map([[p.pid, p]]);

    // 11 GP is not enough
    for (let i = 0; i < ROLE_SWAP_MIN_GAMES - 1; i++) {
      recordOffRoleGames(state, makeDummyGame(state, p, 'SUP', 10 + i), map);
    }
    const shortRes = processOffseasonRoleAdaptation(state, p, state.season + 1, ROLE_SWAP_MIN_GAMES - 1);
    expect(shortRes).toEqual({});
    expect(p.secondaryRole).toBeUndefined();
    expect(p.roleAdapt).toBeUndefined();

    // Earn 1 qualifying season
    state.season += 1;
    for (let i = 0; i < ROLE_SWAP_MIN_GAMES; i++) {
      recordOffRoleGames(state, makeDummyGame(state, p, 'SUP', 50 + i), map);
    }
    const y1 = processOffseasonRoleAdaptation(state, p, state.season + 1, ROLE_SWAP_MIN_GAMES);
    expect(y1.learnedSecondary).toBe('SUP');
    expect(p.roleAdapt?.seasonsByRole?.SUP).toBe(1);

    // Bench year (total GP < 6) preserves progress
    state.season += 1;
    const benchRes = processOffseasonRoleAdaptation(state, p, state.season + 1, ROLE_ADAPT_DECAY_GP - 1);
    expect(benchRes).toEqual({});
    expect(p.roleAdapt?.seasonsByRole?.SUP).toBe(1);

    // Returning to ADC for >= 6 GP resets unfinished role-swap progress
    state.season += 1;
    const decayRes = processOffseasonRoleAdaptation(state, p, state.season + 1, ROLE_ADAPT_DECAY_GP);
    expect(decayRes).toEqual({});
    expect(p.roleAdapt).toBeUndefined();
  });

  it('ignores legend, locked, and on-role games', () => {
    const state = createNewLeague({ userTid: 0 });
    const p = state.players.find((x) => x.tid === 0 && x.role === 'MID')!;
    const map = new Map([[p.pid, p]]);

    recordOffRoleGames(state, makeDummyGame(state, p, 'MID', 1), map);
    expect(p.roleAdapt).toBeUndefined();

    p.legend = 'test' as never;
    recordOffRoleGames(state, makeDummyGame(state, p, 'TOP', 2), map);
    expect(p.roleAdapt).toBeUndefined();

    p.legend = undefined;
    p.locked = true;
    recordOffRoleGames(state, makeDummyGame(state, p, 'TOP', 3), map);
    expect(p.roleAdapt).toBeUndefined();
  });
});
