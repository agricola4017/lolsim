import { describe, expect, it } from 'vitest';
import { evaluateStarAmbition } from '../aiStrategy';
import { createNewLeague, getStandings, simNextDay } from '../league';
import { cheerUp } from '../memories';
import { whyLines } from '../why';
import { getTeamStarters } from '../ratings';
import { withSeed } from '../../utils/seededRandom';
import { LeagueState } from '../../types';

const league = () => withSeed(4, () => createNewLeague());
describe('Choices do what they say', () => {
  it('lets cheer from an evening wear off instead of vanishing', () => {
    const s = league();
    const [cheered, other] = s.players.filter((p) => p.tid === s.userTid && p.rosterSlot < 5);
    for (const p of [cheered, other]) {
      delete p.memories;
      p.archetype = 'balanced' as never;
    }
    cheerUp(cheered, 4);
    const gaps = Array.from({ length: 8 }, () => {
      evaluateStarAmbition(s);
      return cheered.happiness! - other.happiness!;
    });
    expect(gaps[0]).toBe(4);
    expect(gaps[1]).toBe(3);
    expect(gaps[7]).toBe(0);
  });
});

describe('Why a match went the way it did', () => {
  const sides = (s: LeagueState, foeTid: number) => ({
    foeTid,
    foe: 'FOE',
    ours: getTeamStarters(s.players, s.userTid),
    theirs: getTeamStarters(s.players, foeTid),
    playoffs: false,
  });

  it('is kept for your matches only, three lines at most, largest first', () => {
    const s = withSeed(4, () => simNextDay(simNextDay(league())));
    for (const g of s.games) {
      const mine = [g.blue.tid, g.red.tid].includes(s.userTid);
      expect(Boolean(g.why)).toBe(mine);
      if (!mine) continue;
      const sizes = g.why!.map((l) => Math.abs(l.points));
      expect(sizes.length).toBeLessThanOrEqual(3);
      expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
      expect(g.moved).toBeUndefined();
    }
  });

  it('says how the match day moved you in the table', () => {
    let s = league();
    withSeed(4, () => {
      for (let i = 0; i < 4; i++) s = simNextDay(s);
    });
    const last = s.games.filter((g) => g.why).at(-1)!;
    expect(last.moved?.[1]).toBe(getStandings(s).findIndex((t) => t.tid === s.userTid) + 1);
  });

  it('counts what helped you as good and what helped them as bad', () => {
    const s = league();
    s.meta = undefined;
    const foeTid = s.userTid === 0 ? 1 : 0;
    const match = sides(s, foeTid);
    for (const p of [...match.ours, ...match.theirs]) {
      p.ratings.ovr = 60;
      p.yearsWithTeam = 0;
      delete p.synergyRamp;
    }
    delete s.teams[s.userTid].choices;
    delete s.teams[foeTid].choices;
    match.ours[0].streak = { hot: false, left: 2 };
    match.theirs[0].streak = { hot: false, left: 2 };
    s.seasonEvents = {
      ...(s.seasonEvents as object),
      season: s.season,
      edges: [{ tid: foeTid, vs: s.userTid, value: 1, event: 'mediaDay' }],
    } as never;
    const by = Object.fromEntries(whyLines(s, match).map((l) => [l.text, l.points]));
    expect(by[`${match.ours[0].ign} was on a cold streak`]).toBeLessThan(0);
    expect(by[`${match.theirs[0].ign} (FOE) was on a cold streak`]).toBeGreaterThan(0);
    expect(by['You talked big at Media Day, and it fired them up']).toBe(-1);
  });
});
