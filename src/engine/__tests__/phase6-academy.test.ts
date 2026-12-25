import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { ACADEMY_SIZE, ACADEMY_TID, callUp, getAcademy, joinAcademy } from '../academy';
import { freshness, seriesLineup } from '../benchCalls';
import { advancePhase, createNewLeague, getTeamPayroll, simToPhaseEnd } from '../league';
import { getTeamStarters } from '../ratings';

const fresh = withSeed(95, () => createNewLeague());
const prospect = () => {
  const s = structuredClone(fresh);
  const player = s.players.find((p) => p.tid === -1)!;
  player.age = 18;
  return { s, pid: player.pid };
};

describe('Academy', () => {
  it('holds young players off the roster and payroll until called up', () => {
    const { s, pid } = prospect();
    const joined = joinAcademy(s, s.userTid, pid);
    expect(joined.players.find((p) => p.pid === pid)!.tid).toBe(ACADEMY_TID);
    expect(getAcademy(joined, s.userTid).map((p) => p.pid)).toEqual([pid]);
    expect(getTeamPayroll(joined, s.userTid)).toBe(getTeamPayroll(s, s.userTid));
    const up = callUp(joined, pid);
    expect(up.players.find((p) => p.pid === pid)!.tid).toBe(s.userTid);
    expect(getAcademy(up, s.userTid)).toEqual([]);
  });

  it('stays within its size, and AI rosters stay whole over several seasons', () => {
    const later = withSeed(96, () => {
      let s: LeagueState = structuredClone(fresh);
      s.settings.spectatorMode = true;
      while (s.season < fresh.season + 3) {
        s = s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' ? simToPhaseEnd(s) : advancePhase(s);
      }
      return advancePhase(s);
    });
    expect(later.players.some((p) => p.tid === ACADEMY_TID)).toBe(true);
    for (const t of later.teams) {
      expect(getAcademy(later, t.tid).length).toBeLessThanOrEqual(ACADEMY_SIZE);
      expect(later.players.filter((p) => p.tid === t.tid).length).toBeGreaterThanOrEqual(5);
      for (const p of getAcademy(later, t.tid)) expect(p.age).toBeLessThan(23);
    }
  }, 30000);
});

describe('Hard salary cap', () => {
  it('blocks a call-up it cannot fit', () => {
    const { s, pid } = prospect();
    s.settings.capType = 'hard';
    const joined = joinAcademy(s, s.userTid, pid);
    joined.settings.salaryCap = getTeamPayroll(joined, joined.userTid);
    expect(callUp(joined, pid).players.find((p) => p.pid === pid)!.tid).toBe(ACADEMY_TID);
  });
});

describe('Bench calls', () => {
  it('tire players from the third match, less with more stamina', () => {
    const p = fresh.players[0];
    const with_ = (stamina: number) => ({ ...p, ratings: { ...p.ratings, stamina } });
    expect(freshness(with_(20), 1)).toBe(1);
    expect(freshness(with_(20), 3)).toBeLessThan(freshness(with_(80), 3));
  });

  it('bring on a better rested substitute unless the user has taken over', () => {
    const s = structuredClone(fresh);
    const tid = s.userTid;
    const starters = getTeamStarters(s.players, tid);
    const sub = s.players.find((p) => p.tid === -1)!;
    sub.tid = tid;
    sub.rosterSlot = 5;
    sub.role = 'TOP';
    sub.ratings.ovr = 90;
    const series = { gids: [] as number[] } as LeagueState['playoffs'][number];
    expect(seriesLineup(s, tid, series, starters)[0].pid).toBe(sub.pid);
    s.teams.find((t) => t.tid === tid)!.manualBench = true;
    expect(seriesLineup(s, tid, series, starters)[0].pid).toBe(starters[0].pid);
  });
});
