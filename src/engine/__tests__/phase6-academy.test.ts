import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { PLAY_THROUGH_LINE } from '../restPlan';
import { withSeed } from '../../utils/seededRandom';
import {
  ACADEMY_SIZE,
  ACADEMY_TID,
  academyProblem,
  academySalary,
  callUp,
  getAcademy,
  getProspects,
  joinAcademy,
  proPay,
  refreshProspects,
  releaseFromAcademy,
} from '../academy';
import {
  applyRegularFatigue,
  freshness,
  recoverLeagueFatigue,
  regularLineup,
  seriesLineup,
  subRoleFit,
  toggleRestNextGame,
} from '../benchCalls';
import { advancePhase, createNewLeague, getTeamPayroll, simToPhaseEnd } from '../league';
import { getTeamStarters } from '../ratings';

// A new league has dealt its first kids out, so this one gets another class
const fresh = withSeed(95, () => {
  const s = createNewLeague();
  refreshProspects(s, s.season);
  return s;
});
const prospect = () => {
  const s = structuredClone(fresh);
  return { s, pid: getProspects(s)[0].pid };
};
const find = (s: LeagueState, pid: number) => s.players.find((p) => p.pid === pid)!;

describe('Academy', () => {
  it('offers weak 15 and 16 year olds for a small salary', () => {
    for (const p of getProspects(fresh)) {
      expect(p.age).toBeGreaterThanOrEqual(15);
      expect(p.age).toBeLessThanOrEqual(16);
      expect(p.ratings.ovr).toBeLessThanOrEqual(32);
    }
    const { s, pid } = prospect();
    const joined = joinAcademy(s, s.userTid, pid);
    expect(find(joined, pid).tid).toBe(ACADEMY_TID);
    expect(getAcademy(joined, s.userTid).map((p) => p.pid)).toContain(pid);
    expect(getTeamPayroll(joined, s.userTid)).toBe(getTeamPayroll(s, s.userTid) + academySalary(s));
  });

  it('does not take free agents, or call anyone up before 17', () => {
    const { s, pid } = prospect();
    const agent = s.players.find((p) => p.tid === -1)!;
    agent.age = 17;
    expect(academyProblem(s, s.userTid, agent)).toBeDefined();
    const joined = joinAcademy(s, s.userTid, pid);
    find(joined, pid).age = 16;
    expect(find(callUp(joined, pid), pid).tid).toBe(ACADEMY_TID);
    find(joined, pid).age = 17;
    const up = callUp(joined, pid);
    expect(find(up, pid).tid).toBe(s.userTid);
    expect(find(up, pid).contract.amount).toBe(proPay(s));
  });

  it('takes a young bench player back, keeping their salary', () => {
    const s = structuredClone(fresh);
    const sub = s.players.find((p) => p.tid === -1)!;
    Object.assign(sub, { tid: s.userTid, rosterSlot: 5, age: 19, contract: { amount: 120, exp: s.season } });
    const down = joinAcademy(s, s.userTid, sub.pid);
    expect(find(down, sub.pid).tid).toBe(ACADEMY_TID);
    expect(find(down, sub.pid).contract.amount).toBe(120);
    expect(find(releaseFromAcademy(down, sub.pid), sub.pid).tid).toBe(-1);
  });

  it('has three places, and AI rosters stay whole over several seasons', () => {
    const later = withSeed(96, () => {
      let s: LeagueState = structuredClone(fresh);
      s.settings.spectatorMode = true;
      while (s.season < fresh.season + 3) {
        s = s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' ? simToPhaseEnd(s) : advancePhase(s);
      }
      return advancePhase(s);
    });
    expect(later.players.some((p) => p.academyTid !== undefined)).toBe(true);
    expect(getProspects(later).length).toBeLessThanOrEqual(16);
    for (const t of later.teams) {
      expect(getAcademy(later, t.tid).length).toBeLessThanOrEqual(ACADEMY_SIZE);
      expect(later.players.filter((p) => p.tid === t.tid).length).toBeGreaterThanOrEqual(5);
      for (const p of getAcademy(later, t.tid)) expect(p.age).toBeLessThan(21);
    }
  }, 90000);
});

describe('Hard salary cap', () => {
  it('blocks a signing it cannot fit', () => {
    const { s, pid } = prospect();
    s.settings.capType = 'hard';
    s.settings.salaryCap = getTeamPayroll(s, s.userTid);
    expect(find(joinAcademy(s, s.userTid, pid), pid).academyTid).toBeUndefined();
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

  it('rests tired starters in regular season with secondary/fill subs, honors restNextGame and importLimit', () => {
    const s = structuredClone(fresh);
    const tid = s.userTid;
    const team = s.teams.find((t) => t.tid === tid)!;
    // Clear existing bench so our test sub is deterministic
    for (const p of s.players.filter((x) => x.tid === tid && x.rosterSlot >= 5)) p.tid = -1;
    const starters = getTeamStarters(s.players, tid);
    starters.forEach((p) => {
      p.fatigue = 0;
      p.region = team.region;
    });
    starters[0].fatigue = PLAY_THROUGH_LINE; // TOP too tired to play through any match

    const secSub = s.players.find((p) => p.tid === -1)!;
    secSub.tid = tid;
    secSub.rosterSlot = 5;
    secSub.role = 'MID';
    secSub.secondaryRole = 'TOP';
    secSub.region = team.region;
    secSub.fatigue = 0;
    secSub.ratings.ovr = 60;

    expect(subRoleFit(secSub, 'TOP')).toBe(0.93);
    expect(subRoleFit(secSub, 'ADC')).toBe(0.84);
    expect(regularLineup(s, tid, starters, 2)[0].pid).toBe(secSub.pid);

    // Import cap prevents swapping a resident starter for an import sub
    const foreign = team.region === 'KR' ? 'EU' : 'KR';
    starters[1].region = foreign;
    starters[2].region = foreign;
    secSub.region = foreign;
    expect(regularLineup(s, tid, starters, 2)[0].pid).toBe(starters[0].pid);

    // Manual restNextGame is honored even when manualBench is true
    secSub.region = team.region;
    team.manualBench = true;
    starters[0].fatigue = 10;
    const flagged = toggleRestNextGame(s, starters[0].pid);
    expect(flagged.players.find((p) => p.pid === starters[0].pid)!.restNextGame).toBe(true);
    expect(regularLineup(flagged, tid, getTeamStarters(flagged.players, tid), 2)[0].pid).toBe(secSub.pid);
    expect(toggleRestNextGame(flagged, starters[0].pid).players.find((p) => p.pid === starters[0].pid)!.restNextGame).toBeUndefined();

    // applyRegularFatigue tires played players and recovers benched players
    const playedSet = new Set([secSub.pid, starters[1].pid, starters[2].pid, starters[3].pid, starters[4].pid]);
    starters[0].fatigue = 50;
    applyRegularFatigue(flagged, tid, playedSet);
    expect(flagged.players.find((p) => p.pid === secSub.pid)!.fatigue).toBeGreaterThan(0);
    expect(flagged.players.find((p) => p.pid === starters[0].pid)!.fatigue).toBeLessThan(50);
    expect(flagged.players.find((p) => p.pid === starters[0].pid)!.restNextGame).toBeUndefined();

    // recoverLeagueFatigue reduces fatigue league-wide
    const beforeRec = flagged.players.find((p) => p.pid === secSub.pid)!.fatigue!;
    recoverLeagueFatigue(flagged, 100);
    expect(flagged.players.find((p) => p.pid === secSub.pid)!.fatigue).toBe(0);
    expect(beforeRec).toBeGreaterThan(0);
  });
});
