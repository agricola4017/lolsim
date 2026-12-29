import { describe, expect, it } from 'vitest';
import { advancePhase, createNewLeague, releasePlayer, signFreeAgent, swapRosterSlots, moveToOpenSlot, autoSortTeamRoster, simNextDay } from '../league';
import { getTeamStarters, lineupSlots, fillLineup, calcTeamOvr } from '../ratings';
import { ROLES, LeagueState } from '../../types';

const mine = (s: LeagueState) => s.players.filter((p) => p.tid === s.userTid);
const shape = (s: LeagueState) => lineupSlots(mine(s)).map((p) => p?.pid ?? null);
const best = (s: LeagueState, pid: number) => s.players.find((p) => p.pid === pid)!;

/** A new league opens in the regular season, with no import limit here so only strength decides. */
const offseason = () => {
  const s = createNewLeague();
  s.phase = 'PRESEASON';
  s.settings.importLimit = 5;
  return s;
};

describe('open slots', () => {
  it('stay open in the preseason, then fill at season start without moving starters', () => {
    let s = offseason();
    const before = shape(s);
    s = releasePlayer(s, before[2]!);
    expect(shape(s)).toEqual([before[0], before[1], null, before[3], before[4]]);
    const preview = fillLineup(mine(s))[2]!;
    expect(getTeamStarters(s.players, s.userTid)).toHaveLength(5);
    expect(calcTeamOvr(s.players, s.userTid)).toBeGreaterThan(0);
    const bench = mine(s).filter((p) => !before.includes(p.pid));
    const top = Math.max(...bench.map((p) => p.ratings.ovr * (p.role === 'MID' ? 1 : p.secondaryRole === 'MID' ? 0.9 : 0.72)));
    s = advancePhase(s);
    expect(s.phase).toBe('REGULAR_SEASON');
    const after = shape(s);
    expect([after[0], after[1], after[3], after[4]]).toEqual([before[0], before[1], before[3], before[4]]);
    expect(after[2]).toBe(preview.pid);
    const p = best(s, after[2]!);
    expect(p.ratings.ovr * (p.role === 'MID' ? 1 : p.secondaryRole === 'MID' ? 0.9 : 0.72)).toBeCloseTo(top, 5);
  });

  it('secondary role beats a slightly higher off-role player', () => {
    const s = createNewLeague();
    const [a, b] = [mine(s)[0], mine(s)[1]];
    Object.assign(a, { role: 'TOP', secondaryRole: 'MID', rosterSlot: 5 });
    a.ratings.ovr = 60;
    Object.assign(b, { role: 'ADC', secondaryRole: undefined, rosterSlot: 6 });
    b.ratings.ovr = 70;
    const others = ROLES.filter((r) => r !== 'MID').map((r) => {
      const p = mine(s)[ROLES.indexOf(r)];
      return { ...p, pid: 9000 + ROLES.indexOf(r), rosterSlot: ROLES.indexOf(r) };
    });
    expect(fillLineup([...others, a, b])[2]!.pid).toBe(a.pid);
  });

  it('fills right away once the season is on', () => {
    let s = createNewLeague();
    const before = shape(s);
    s = releasePlayer(s, before[0]!);
    expect(shape(s)[0]).not.toBeNull();
    expect(shape(s).slice(1)).toEqual(before.slice(1));
  });

  it('a signing takes the open slot in their own role only', () => {
    let s = offseason();
    s.settings.enabled = true;
    const before = shape(s);
    s = releasePlayer(s, before[1]!);
    const fa = (role: string) => s.players.filter((p) => p.tid === -1 && p.role === role);
    const sign = (pid: number) => {
      for (let i = 0; i < 200; i++) {
        const r = signFreeAgent(s, s.userTid, pid, 1);
        if (r.ok) return r.state;
      }
      throw new Error('could not sign');
    };
    const sup = fa('SUP')[0];
    s = sign(sup.pid);
    expect(shape(s)[1]).toBeNull();
    const jgl = fa('JGL')[0];
    s = sign(jgl.pid);
    expect(shape(s)[1]).toBe(jgl.pid);
  });

  it('swapping and moving keep the other open slot open', () => {
    let s = offseason();
    const before = shape(s);
    s = releasePlayer(releasePlayer(s, before[0]!), before[2]!);
    const benchPid = mine(s).find((p) => p.rosterSlot >= 5)!.pid;
    s = swapRosterSlots(s, s.userTid, benchPid, before[1]!);
    expect(shape(s)).toEqual([null, benchPid, null, before[3], before[4]]);
    s = moveToOpenSlot(s, s.userTid, before[3]!, 0);
    expect(shape(s)).toEqual([before[3], benchPid, null, null, before[4]]);
  });

  it('auto-sort with four players leaves the right role open', () => {
    let s = offseason();
    const before = shape(s);
    for (const p of mine(s).filter((x) => x.rosterSlot >= 5)) s = releasePlayer(s, p.pid);
    s = releasePlayer(s, before[2]!);
    s = autoSortTeamRoster(s, s.userTid);
    expect(shape(s)).toEqual([before[0], before[1], null, before[3], before[4]]);
    s = advancePhase(s);
    expect(shape(s).every((x) => x !== null)).toBe(true);
    for (let i = 0; i < 3; i++) s = simNextDay(s);
  });

  it('full off-season: expiring starters leave holes through free agency', () => {
    let s = createNewLeague();
    let guard = 0;
    while (s.phase !== 'RESIGNING' && guard++ < 400) s = simNextDay(s);
    expect(s.phase).toBe('RESIGNING');
    const five = shape(s);
    for (const pid of [five[0]!, five[3]!]) best(s, pid).contract.exp = s.season;
    for (const p of mine(s)) if (![five[0], five[3]].includes(p.pid)) p.contract.exp = s.season + 2;
    s = advancePhase(s);
    expect(s.phase).toBe('FREE_AGENCY');
    const open = () => ROLES.filter((_, i) => !lineupSlots(mine(s))[i]);
    expect(open()).toEqual(expect.arrayContaining(['TOP', 'ADC']));
    s = advancePhase(s);
    expect(s.phase).toBe('PRESEASON');
    expect(open().length).toBeGreaterThan(0);
    s = advancePhase(s);
    expect(open()).toEqual([]);
  });
});
