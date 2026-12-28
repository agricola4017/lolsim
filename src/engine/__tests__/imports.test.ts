import { describe, expect, it } from 'vitest';
import {
  applyImportRamp,
  ensureImportMigration,
  estimateRampGames,
  grantResidencyIfReady,
  importRampPenalty,
  isResident,
  residencyBloc,
  starterImportCount,
  swapImportProblem,
  tickImportRamp,
} from '../imports';
import { autoSortTeamRosterInPlace, createNewLeague, swapRosterSlots } from '../league';
import { hydrateLeague } from '../storage';
import { recordBonds } from '../duos';
import { whyLines } from '../why';
import { simulateGame } from '../gameSim';
import { calcTeamOvr, getTeamStarters } from '../ratings';

describe('Import rules & residency', () => {
  it('groups regions into the four residency blocs and honors homegrown residency', () => {
    expect(residencyBloc('NA')).toBe('AMERICAS');
    expect(residencyBloc('BR')).toBe('AMERICAS');
    expect(residencyBloc('LATAM')).toBe('AMERICAS');
    expect(residencyBloc('OCE')).toBe('AMERICAS');
    expect(residencyBloc('EU')).toBe('EMEA');
    expect(residencyBloc('TR')).toBe('EMEA');
    expect(residencyBloc('KR')).toBe('KOREA');
    expect(residencyBloc('CN')).toBe('APAC_EAST');
    expect(residencyBloc('TW')).toBe('APAC_EAST');
    expect(residencyBloc('VN')).toBe('APAC_EAST');
    expect(residencyBloc('JP')).toBe('APAC_EAST');

    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    const p = state.players.find((x) => x.tid === 0)!;
    p.region = team.region === 'KR' ? 'NA' : 'KR';
    p.yearsWithTeam = 0;
    delete p.residentRegions;
    p.homegrownTid = team.tid;
    expect(isResident(p, team)).toBe(true);
  });

  it('starts every team in a new league within the starting import limit', () => {
    const state = createNewLeague({ userTid: 0 });
    for (const team of state.teams) {
      expect(starterImportCount(state.players, team)).toBeLessThanOrEqual(2);
    }
  });

  it('grants residency after 3 seasons with the same club', () => {
    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    const p = state.players.find((x) => x.tid === 0)!;
    p.region = team.region === 'KR' ? 'NA' : 'KR';
    p.yearsWithTeam = 3;
    delete p.homegrownTid;
    delete p.residentRegions;
    const ev = grantResidencyIfReady(state, p, team);
    expect(ev).toBeDefined();
    expect(p.residentRegions).toContain(team.region);
    expect(grantResidencyIfReady(state, p, team)).toBeUndefined();
  });

  it('blocks adding a 3rd starting import, allows benching/swapping import-for-import, and allows God Mode bypass', () => {
    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    const roster = state.players
      .filter((x) => x.tid === 0)
      .sort((a, b) => a.rosterSlot - b.rosterSlot);
    const foreign = team.region === 'KR' ? 'EU' : 'KR';
    // Make slots 0,1 imports; 2,3,4 residents; 5 bench import; 6 bench resident
    roster.forEach((p, idx) => {
      delete p.homegrownTid;
      delete p.residentRegions;
      p.yearsWithTeam = 0;
      p.region = idx === 0 || idx === 1 || idx === 5 ? foreign : team.region;
    });
    // Promoting bench import over resident starter -> blocked
    expect(swapImportProblem(state, 0, roster[5].pid, roster[2].pid)).toBeTruthy();
    const blocked = swapRosterSlots(state, 0, roster[5].pid, roster[2].pid);
    expect(blocked).toBe(state);
    // Import-for-import swap -> allowed
    expect(swapImportProblem(state, 0, roster[5].pid, roster[0].pid)).toBeUndefined();
    // God Mode enabled -> bypassed
    state.settings.enabled = true;
    expect(swapImportProblem(state, 0, roster[5].pid, roster[2].pid)).toBeUndefined();
    // Unlimited importLimit = 5 -> bypassed
    state.settings.enabled = false;
    state.settings.importLimit = 5;
    expect(swapImportProblem(state, 0, roster[5].pid, roster[2].pid)).toBeUndefined();
  });

  it('autoSortTeamRosterInPlace respects importLimit and falls back if impossible', () => {
    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    const roster = state.players.filter((x) => x.tid === 0);
    const foreign = team.region === 'KR' ? 'EU' : 'KR';
    roster.forEach((p, idx) => {
      delete p.homegrownTid;
      delete p.residentRegions;
      p.yearsWithTeam = 0;
      if (idx < 3) {
        p.region = foreign;
        p.ratings = { ...p.ratings, ovr: 80 };
      } else {
        p.region = team.region;
        p.ratings = { ...p.ratings, ovr: 45 };
      }
    });
    autoSortTeamRosterInPlace(state.players, 0, { team, importLimit: 2 });
    expect(starterImportCount(state.players, team)).toBeLessThanOrEqual(2);

    // Impossible case: all players are imports -> still picks 5 valid starters
    roster.forEach((p) => {
      p.region = foreign;
    });
    autoSortTeamRosterInPlace(state.players, 0, { team, importLimit: 2 });
    expect(roster.filter((p) => p.rosterSlot < 5)).toHaveLength(5);
  });

  it('autoSortTeamRosterInPlace never drops natural role specialists behind higher-OVR off-role/flex players', () => {
    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    team.region = 'NA';
    const base = state.players.find((p) => p.tid === 0)!;
    const makePlayer = (
      pid: number,
      ign: string,
      role: 'TOP' | 'JGL' | 'MID' | 'ADC' | 'SUP',
      region: 'NA' | 'BR' | 'KR' | 'JP' | 'EU',
      ovr: number,
      secondaryRole?: 'TOP' | 'JGL' | 'MID' | 'ADC' | 'SUP'
    ) => ({
      ...structuredClone(base),
      pid,
      ign,
      tid: 0,
      role,
      secondaryRole,
      region,
      homegrownTid: undefined,
      residentRegions: undefined,
      yearsWithTeam: 0,
      rosterSlot: pid - 9000,
      ratings: { ...base.ratings, ovr },
    });

    const testRoster = [
      makePlayer(9000, 'Loot', 'TOP', 'BR', 43),
      makePlayer(9001, 'Warp', 'MID', 'BR', 40, 'JGL'),
      makePlayer(9002, 'Tian', 'MID', 'NA', 38),
      makePlayer(9003, 'WildTurtle', 'ADC', 'KR', 57),
      makePlayer(9004, 'Mikyx', 'SUP', 'NA', 46, 'JGL'),
      makePlayer(9005, 'Arcov', 'MID', 'BR', 38),
      makePlayer(9006, 'Slash', 'JGL', 'JP', 37),
      makePlayer(9007, 'BrokenBlade', 'JGL', 'EU', 32, 'SUP'),
    ];
    state.players = [...state.players.filter((p) => p.tid !== 0), ...testRoster];

    autoSortTeamRosterInPlace(state.players, 0, { team, importLimit: 2 });
    const starters = getTeamStarters(state.players, 0);
    expect(starters.map((p) => p.ign)).toEqual(['Loot', 'Slash', 'Warp', 'WildTurtle', 'Mikyx']);
    expect(starters.every((p, idx) => p.role === (['TOP', 'JGL', 'MID', 'ADC', 'SUP'] as const)[idx])).toBe(true);
    expect(starterImportCount(state.players, team)).toBe(2);
    expect(calcTeamOvr(state.players, 0)).toBe(45);
  });

  it('autoSortTeamRosterInPlace matches brute-force global optimum on a 15-player capped roster', () => {
    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    team.region = 'NA';
    const roles = ['TOP', 'JGL', 'MID', 'ADC', 'SUP'] as const;
    const base = state.players.find((p) => p.tid === 0)!;
    const specs: Array<[string, (typeof roles)[number], 'NA' | 'KR' | 'EU', number, (typeof roles)[number]?]> = [
      ['StarAdc', 'ADC', 'KR', 82],
      ['StrongMid', 'MID', 'EU', 76],
      ['StrongTop', 'TOP', 'NA', 70, 'JGL'],
      ['FlexSup', 'SUP', 'NA', 69, 'JGL'],
      ['ResMid', 'MID', 'NA', 68],
      ['ResTop', 'TOP', 'NA', 66],
      ['ResAdc', 'ADC', 'NA', 65],
      ['LowOvrJglImp', 'JGL', 'KR', 58], // outside top 6 OVR, behind off-role StarAdc (59.04) and FlexSup (62.1)
      ['SubSup', 'SUP', 'NA', 57],
      ['SubMid', 'MID', 'NA', 56],
      ['SubTop', 'TOP', 'EU', 55],
      ['SubAdc', 'ADC', 'NA', 54],
      ['SubJglRes', 'JGL', 'NA', 49],
      ['SubSupImp', 'SUP', 'KR', 48],
      ['SubMidImp', 'MID', 'EU', 47],
    ];
    const testRoster = specs.map(([ign, role, region, ovr, secondaryRole], i) => ({
      ...structuredClone(base),
      pid: 9500 + i,
      ign,
      tid: 0,
      role,
      secondaryRole,
      region,
      homegrownTid: undefined,
      residentRegions: undefined,
      yearsWithTeam: 0,
      rosterSlot: i,
      ratings: { ...base.ratings, ovr },
    }));
    state.players = [...state.players.filter((p) => p.tid !== 0), ...testRoster];

    const scoreOf = (
      p: { role: (typeof roles)[number]; secondaryRole?: (typeof roles)[number]; ratings: { ovr: number } },
      role: (typeof roles)[number]
    ) => {
      const fit = p.role === role ? 1 : p.secondaryRole === role ? 0.9 : 0.72;
      return p.ratings.ovr * fit + (p.role === role ? 1.5 : 0);
    };
    const isImp = (p: (typeof testRoster)[number]) => !isResident(p, team);

    // Brute-force reference over all 15*14*13*12*11 valid assignments with <= 2 imports
    let bruteBest = -Infinity;
    for (let a = 0; a < testRoster.length; a++) {
      const ia = isImp(testRoster[a]) ? 1 : 0;
      const sa = scoreOf(testRoster[a], roles[0]);
      for (let b = 0; b < testRoster.length; b++) {
        if (b === a) continue;
        const ib = ia + (isImp(testRoster[b]) ? 1 : 0);
        if (ib > 2) continue;
        const sb = sa + scoreOf(testRoster[b], roles[1]);
        for (let c = 0; c < testRoster.length; c++) {
          if (c === a || c === b) continue;
          const ic = ib + (isImp(testRoster[c]) ? 1 : 0);
          if (ic > 2) continue;
          const sc = sb + scoreOf(testRoster[c], roles[2]);
          for (let d = 0; d < testRoster.length; d++) {
            if (d === a || d === b || d === c) continue;
            const id = ic + (isImp(testRoster[d]) ? 1 : 0);
            if (id > 2) continue;
            const sd = sc + scoreOf(testRoster[d], roles[3]);
            for (let e = 0; e < testRoster.length; e++) {
              if (e === a || e === b || e === c || e === d) continue;
              const ie = id + (isImp(testRoster[e]) ? 1 : 0);
              if (ie > 2) continue;
              const total = sd + scoreOf(testRoster[e], roles[4]);
              if (total > bruteBest) bruteBest = total;
            }
          }
        }
      }
    }

    autoSortTeamRosterInPlace(state.players, 0, { team, importLimit: 2 });
    const starters = getTeamStarters(state.players, 0);
    const actualScore = starters.reduce((sum, p, idx) => sum + scoreOf(p, roles[idx]), 0);
    expect(starterImportCount(state.players, team)).toBeLessThanOrEqual(2);
    expect(actualScore).toBeCloseTo(bruteBest, 6);
  });

  it('hydrateLeague grandfathers over-cap legacy saves without retroactive synergyRamp', () => {
    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    const foreign = team.region === 'KR' ? 'EU' : 'KR';
    delete state.settings.importLimit;
    delete state.settings.languageRamp;
    state.players
      .filter((p) => p.tid === 0 && p.rosterSlot < 5)
      .forEach((p) => {
        delete p.homegrownTid;
        delete p.residentRegions;
        delete p.synergyRamp;
        p.yearsWithTeam = 0;
        p.region = foreign;
      });
    const hydrated = hydrateLeague(structuredClone(state));
    expect(hydrated.settings.importLimit).toBe(2);
    expect(hydrated.settings.languageRamp).toBe(true);
    expect(starterImportCount(hydrated.players, hydrated.teams[0])).toBeLessThanOrEqual(2);
    expect(hydrated.players.some((p) => p.synergyRamp !== undefined)).toBe(false);
    // Idempotent second call
    ensureImportMigration(hydrated);
    expect(starterImportCount(hydrated.players, hydrated.teams[0])).toBeLessThanOrEqual(2);
  });

  it('scales comms ramp with adaptability + compatriot bonus, affects match/why/bonds, and clears', () => {
    const state = createNewLeague({ userTid: 0 });
    const team = state.teams[0];
    const teamStarters = getTeamStarters(state.players, 0);
    const otherStarters = getTeamStarters(state.players, 1);
    const foreign = team.region === 'KR' ? 'EU' : 'KR';

    state.players
      .filter((p) => p.tid === 0)
      .forEach((p) => {
        p.region = team.region;
        delete p.synergyRamp;
        delete p.residentRegions;
        delete p.lastLoan;
      });
    const imp = teamStarters[0];
    imp.region = foreign;
    imp.ratings = { ...imp.ratings, adaptability: 40 };
    const noCompat = estimateRampGames(state, imp, team);
    expect(noCompat).toBe(12);

    imp.ratings = { ...imp.ratings, adaptability: 90 };
    const highAdapt = estimateRampGames(state, imp, team);
    expect(highAdapt).toBeLessThan(noCompat);

    teamStarters[1].region = foreign;
    const withCompat = estimateRampGames(state, imp, team);
    expect(withCompat).toBeLessThan(highAdapt);

    applyImportRamp(state, imp, team);
    expect(imp.synergyRamp).toBeDefined();
    expect(importRampPenalty(imp)).toBeLessThan(0);

    // Appears in whyLines (single fresh import already exceeds WORTH_SAYING)
    const neutralPlayer = (p: (typeof teamStarters)[number]) => ({
      ...p,
      yearsWithTeam: 0,
      streak: undefined,
      ratings: { ...p.ratings, ovr: 70 },
    });
    const lines = whyLines(
      { ...state, meta: undefined },
      {
        foeTid: 1,
        foe: state.teams[1].abbrev,
        ours: teamStarters.map(neutralPlayer),
        theirs: otherStarters.map(neutralPlayer),
        playoffs: false,
      }
    );
    expect(lines.some((l) => l.text.includes('team comms'))).toBe(true);

    // Halves bond gain while active
    const game = simulateGame({
      gid: 999,
      season: state.season,
      day: 1,
      blueTeam: team,
      redTeam: state.teams[1],
      blueStarters: teamStarters,
      redStarters: otherStarters,
      champions: state.champions,
    });
    const pMap = new Map(state.players.map((p) => [p.pid, p]));
    team.bonds = {};
    recordBonds(state, game, pMap);
    const key = `${Math.min(imp.pid, teamStarters[2].pid)}-${Math.max(imp.pid, teamStarters[2].pid)}`;
    expect(team.bonds[key]).toBeLessThan(1);

    // Clears after need matches
    const need = imp.synergyRamp!.need;
    for (let i = 0; i < need; i++) tickImportRamp(state, game, pMap);
    expect(imp.synergyRamp).toBeUndefined();
  });
});
