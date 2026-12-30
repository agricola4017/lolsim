import { describe, expect, it } from 'vitest';
import { ROLES } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { ACADEMY_TID } from '../academy';
import { ACADEMY_WORLDS_BONUS, academyWorldsPool, holdAcademyWorlds } from '../academyWorlds';
import { cloneState } from '../cloneState';
import { createNewLeague, simNextDay, simToPhaseEnd } from '../league';
import { RATING_KEYS } from '../ratings';

/** A league with `each` kids of every role spread over the academies, at a mix of ratings. */
function withKids(each: number) {
  const state = withSeed(3, () => createNewLeague());
  state.players = state.players.filter((p) => p.tid !== ACADEMY_TID);
  let n = 0;
  for (const role of ROLES) {
    const donors = state.players.filter((p) => p.role === role && p.tid >= 0).slice(0, each);
    for (const donor of donors) {
      const kid = structuredClone(donor);
      kid.pid = state.nextPid++;
      kid.ign = `Kid${kid.pid}`;
      kid.tid = ACADEMY_TID;
      kid.academyTid = state.teams[n++ % state.teams.length].tid;
      const ovr = 15 + ((n * 7) % 35);
      for (const key of RATING_KEYS) kid.ratings[key] = ovr;
      kid.ratings.ovr = ovr;
      kid.ratings.pot = 80;
      state.players.push(kid);
    }
  }
  return state;
}

describe('Academy Worlds', () => {
  it('drafts every role into sides of about the same strength', () => {
    const state = withKids(7);
    holdAcademyWorlds(state);
    const worlds = state.academyWorlds!;
    expect(worlds.sides).toHaveLength(7);
    for (const side of worlds.sides) expect(side.picks.map((p) => p.role)).toEqual(ROLES);
    const strengths = worlds.sides.map((s) => s.strength);
    expect(Math.max(...strengths) - Math.min(...strengths)).toBeLessThan(4);
    expect(new Set(worlds.sides.flatMap((s) => s.picks.map((p) => p.pid))).size).toBe(35);
  });

  it('rewards the top three sides and never passes POT', () => {
    const state = withKids(6);
    const before = new Map(academyWorldsPool(state).map((p) => [p.pid, p.ratings.ovr]));
    holdAcademyWorlds(state);
    const { sides, order } = state.academyWorlds!;
    order.forEach((index, place) => {
      for (const pick of sides[index].picks) {
        const p = state.players.find((x) => x.pid === pick.pid)!;
        expect(p.ratings.ovr - before.get(p.pid)!).toBe(ACADEMY_WORLDS_BONUS[place] ?? 0);
        expect(pick.gain).toBe(ACADEMY_WORLDS_BONUS[place] ?? 0);
      }
    });

    const capped = withKids(6);
    for (const p of academyWorldsPool(capped)) p.ratings.pot = p.ratings.ovr + 1;
    holdAcademyWorlds(capped);
    for (const p of academyWorldsPool(capped)) expect(p.ratings.ovr).toBeLessThanOrEqual(p.ratings.pot);
  });

  it('gives the last side nothing when only three or two enter', () => {
    for (const each of [3, 2]) {
      const state = withKids(each);
      holdAcademyWorlds(state);
      const { sides, order } = state.academyWorlds!;
      expect(sides[order[order.length - 1]].picks.every((p) => p.gain === 0)).toBe(true);
      expect(sides[order[0]].picks.every((p) => p.gain === ACADEMY_WORLDS_BONUS[0])).toBe(true);
    }
  });

  it('covers a missing role with someone out of position', () => {
    const state = withKids(5);
    state.players = state.players.filter((p) => !(p.tid === ACADEMY_TID && p.role === 'SUP' && p.ratings.ovr > 0));
    const extra = academyWorldsPool(state).slice(0, 2);
    for (const p of extra) state.players.push({ ...structuredClone(p), pid: state.nextPid++ });
    holdAcademyWorlds(state);
    const picks = state.academyWorlds!.sides.flatMap((s) => s.picks);
    expect(picks.filter((p) => p.role === 'SUP').every((p) => p.offRole)).toBe(true);
  });

  it('is held once, when the regular season ends', () => {
    let state = withSeed(5, () => createNewLeague());
    state = withSeed(6, () => simToPhaseEnd(simNextDay(state)));
    expect(state.phase).toBe('PLAYOFFS');
    expect(state.academyWorlds?.season).toBe(state.season);
    const again = cloneState(state);
    const champions = again.academyWorlds;
    holdAcademyWorlds(again);
    expect(again.academyWorlds).toBe(champions);
  });
});
