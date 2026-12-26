import { describe, expect, it } from 'vitest';
import { evaluateStarAmbition } from '../aiStrategy';
import { recordForm } from '../form';
import { createNewLeague, getStandings, simNextDay } from '../league';
import { cheerUp } from '../memories';
import { reportSpecialist } from '../specialists';
import { whyLines } from '../why';
import { getTeamStarters } from '../ratings';
import { withSeed } from '../../utils/seededRandom';
import { LeagueState, SpecialistKind } from '../../types';

const league = () => withSeed(4, () => createNewLeague());
const hire = (s: LeagueState, kind: SpecialistKind, season = s.season) => {
  s.teams[s.userTid].specialist = { season, kind, name: 'Theo Grant' };
};

/** Total cold and hot matches started over many matches of the same game. */
function streaks(setUp: (s: LeagueState) => void) {
  const s = withSeed(4, () => simNextDay(league()));
  setUp(s);
  const game = s.games.find((g) => [g.blue.tid, g.red.tid].includes(s.userTid))!;
  const players = new Map(s.players.map((p) => [p.pid, p]));
  const mine = s.players.filter((p) => p.tid === s.userTid && p.rosterSlot < 5);
  const total = { hot: 0, cold: 0 };
  withSeed(9, () => {
    for (let i = 0; i < 3000; i++) {
      for (const p of mine) delete p.streak;
      recordForm(s, game, players, new Set());
      for (const p of mine) if (p.streak) total[p.streak.hot ? 'hot' : 'cold'] += p.streak.left;
    }
  });
  return { ...total, saved: s.teams[s.userTid].specialist?.saved ?? 0 };
}

describe('Choices do what they say', () => {
  it('has the Drill sergeant shorten cold spells, and hot streaks by less', () => {
    const plain = streaks(() => {});
    const drilled = streaks((s) => hire(s, 'drill_sergeant'));
    expect(drilled.cold).toBeLessThan(plain.cold * 0.65);
    expect(drilled.hot).toBeLessThan(plain.hot);
    expect(plain.cold - drilled.cold).toBeGreaterThan(plain.hot - drilled.hot);
    expect(drilled.saved).toBe(plain.cold - drilled.cold);
  });

  it('stops paying off once the season of the hire is over', () => {
    const plain = streaks(() => {});
    const old = streaks((s) => hire(s, 'drill_sergeant', s.season - 1));
    expect(old.cold).toBe(plain.cold);
  });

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

  it('reports each specialist on what they were hired for', () => {
    const report = (kind: SpecialistKind) => {
      const s = league();
      hire(s, kind);
      reportSpecialist(s);
      return s.events.at(-1)!.text;
    };
    expect(report('drill_sergeant')).toContain('Cold spells');
    expect(report('meta_analyst')).toContain('style');
    expect(report('mentor_coach')).toContain('mentor');
    expect(report('closer')).toContain('ahead');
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
    for (const p of [...match.ours, ...match.theirs]) p.ratings.ovr = 60;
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
