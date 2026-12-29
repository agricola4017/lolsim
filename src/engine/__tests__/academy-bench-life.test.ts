import { describe, expect, it } from 'vitest';
import { LeagueState, Player } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { ACADEMY_TID } from '../academy';
import {
  academyAfterDay,
  debutLineup,
  growSiblings,
  houseScrim,
  nameHeir,
  setDebut,
  setSibling,
  settleHeirs,
} from '../academyLife';
import { benchAfterDay, benchEdge, SCOUT_EDGE, seriesOptions, setBenchCall, setBenchJob, spendBenchCall } from '../benchLife';
import { createNewLeague, simNextDay, simToPhaseEnd, simPlayoffGame } from '../league';

const league = (seed = 1) => withSeed(seed, () => createNewLeague());
const five = (s: LeagueState) =>
  s.players.filter((p) => p.tid === s.userTid && p.rosterSlot < 5).sort((a, b) => a.rosterSlot - b.rosterSlot);

/** A 17 year old in the user's academy, playing the given role. */
function withKid(s: LeagueState, role = 'MID'): Player {
  const kid = structuredClone(five(s)[0]);
  Object.assign(kid, { pid: s.nextPid++, ign: 'Sprout', role, age: 17, tid: ACADEMY_TID, academyTid: s.userTid, storyline: [], stats: [] });
  delete kid.number;
  s.players.push(kid);
  return kid;
}

/** A spare player on the user's bench for the given role. */
function withSub(s: LeagueState, role = 'MID'): Player {
  const sub = withKid(s, role);
  Object.assign(sub, { ign: 'Spare', tid: s.userTid, academyTid: undefined, rosterSlot: 8, age: 22 });
  return sub;
}

const game = (s: LeagueState, day: number) =>
  s.games.find((g) => g.season === s.season && g.day === day && (g.blue.tid === s.userTid || g.red.tid === s.userTid))!;

describe('Academy and the first team', () => {
  it('a one-match debut plays the kid once and then clears', () => {
    let s = league(2);
    const kid = withKid(s);
    s = setDebut(s, kid.pid);
    expect(debutLineup(s, s.userTid, five(s)).map((p) => p.pid)).toContain(kid.pid);
    s = withSeed(3, () => simNextDay(s));
    const box = game(s, s.day);
    expect([...box.blue.players, ...box.red.players].some((p) => p.pid === kid.pid)).toBe(true);
    expect(s.teams[s.userTid].debut).toBeUndefined();
    expect(s.players.find((p) => p.pid === kid.pid)!.tid).toBe(ACADEMY_TID);
    expect(setDebut(s, kid.pid)).toBe(s);
  });

  it('a big sibling leans the kid toward their strengths without passing their potential', () => {
    let s = league(4);
    const kid = withKid(s);
    kid.ratings.pot = 90;
    s = setSibling(s, kid.pid, five(s)[1].pid);
    const total = (x: LeagueState) =>
      Object.values(x.players.find((p) => p.pid === kid.pid)!.ratings).reduce((a, b) => a + b, 0);
    const before = total(s);
    growSiblings(s);
    expect(total(s)).toBeGreaterThan(before);
    expect(s.players.find((p) => p.pid === kid.pid)!.ratings.ovr).toBeLessThanOrEqual(90);
  });

  it('an heir takes the number when the veteran leaves', () => {
    let s = league(5);
    const veteran = five(s)[0];
    veteran.age = 30;
    veteran.number = 7;
    for (const p of s.players) if (p.tid === s.userTid && p.pid !== veteran.pid && p.number === 7) p.number = 8;
    const kid = withKid(s);
    s = nameHeir(s, veteran.pid, kid.pid);
    s.players.find((p) => p.pid === veteran.pid)!.tid = -1;
    settleHeirs(s);
    const heir = s.players.find((p) => p.pid === kid.pid)!;
    expect(heir.number).toBe(7);
    expect(heir.storyline.at(-1)!.text).toContain('torch');
    expect(s.teams[s.userTid].heirs).toEqual([]);
  });

  it('the house scrim records a result without touching anybody’s season', () => {
    const s = league(6);
    withKid(s);
    const stats = JSON.stringify(s.players.map((p) => p.stats));
    houseScrim(s);
    expect(s.teams[s.userTid].scrims).toHaveLength(1);
    expect(JSON.stringify(s.players.map((p) => p.stats))).toBe(stats);
    academyAfterDay(s, 3);
    expect(s.teams[s.userTid].scrims).toHaveLength(1);
  });
});

describe('Bench jobs and calls', () => {
  it('a job has one holder, and the scout brings a small edge', () => {
    let s = league(7);
    const a = withSub(s);
    const b = withSub(s, 'TOP');
    s = setBenchJob(s, a.pid, 'scout');
    s = setBenchJob(s, b.pid, 'scout');
    expect(s.players.filter((p) => p.benchJob === 'scout').map((p) => p.pid)).toEqual([b.pid]);
    expect(benchEdge(s, s.userTid)).toBe(SCOUT_EDGE);
    expect(benchEdge(s, (s.userTid + 1) % s.teams.length)).toBe(0);
  });

  it('a scrim partner sharpens the starter in their role', () => {
    let s = league(8);
    const sub = withSub(s);
    s = setBenchJob(s, sub.pid, 'scrim');
    const mastery = (x: LeagueState) => Object.values(five(x)[2].champMastery).reduce((a, b) => a + b, 0);
    const before = mastery(s);
    benchAfterDay(s);
    expect(mastery(s)).toBe(before + 1);
  });

  it('a pocket pick starts the sub on that champion, once a series', () => {
    let s = league(9);
    s = withSeed(10, () => simToPhaseEnd(s));
    const series = s.playoffs.find((x) => x.winnerTid === undefined && x.highSeedTid >= 0 && x.lowSeedTid >= 0)!;
    s.userTid = series.highSeedTid;
    const sub = withSub(s);
    const options = seriesOptions(s)!;
    const pick = options.pockets.find((x) => x.sub.pid === sub.pid)!;
    s = setBenchCall(s, 'pocket', sub.pid);
    const { nextState, game: played } = withSeed(11, () => simPlayoffGame(s, series.id));
    const line = [...played!.blue.players, ...played!.red.players].find((p) => p.pid === sub.pid)!;
    expect(line.champId).toBe(pick.champId);
    expect(nextState.benchCall).toBeUndefined();
    expect(seriesOptions(nextState)!.pockets).toEqual([]);
    expect(spendBenchCall(nextState, series.id, 2)).toEqual({ edge: 0 });
  });
});
