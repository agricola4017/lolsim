import { afterEach, describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { dueLookBack, listLookBacks } from '../draftLookBack';
import { draftPlayer, userPick } from '../draft';
import { simRemainingWorlds } from '../international';
import { advancePhase, createNewLeague, executeTrade, simToPhaseEnd } from '../league';
import {
  addOtherYears,
  canPlayMirror,
  listOtherWorlds,
  nextOtherSeason,
  openOtherWorld,
  otherLife,
  playMirror,
  playOtherYear,
  seenYears,
} from '../otherWorld';
import { otherRunning, takeBefore } from '../otherWorldSplit';
import { copyOtherWorld, deleteLeagueSlot, loadOtherWorld, saveOtherWorld, setLeagueStoreForTests } from '../storage';

const step = (s: LeagueState): LeagueState =>
  s.phase === 'WORLDS'
    ? simRemainingWorlds(s)
    : s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' || s.phase === 'WORLDS_QUALIFIER'
      ? simToPhaseEnd(s)
      : advancePhase(s);

function playTo(state: LeagueState, phase: LeagueState['phase']): LeagueState {
  let s = state;
  do s = step(s);
  while (s.phase !== phase);
  return s;
}

/** A league in its first season, just after the user trades a star away. */
function traded() {
  return withSeed(4, () => {
    const s = playTo(createNewLeague(), 'REGULAR_SEASON');
    const other = (s.userTid + 3) % s.teams.length;
    const star = s.players.find((p) => p.tid === s.userTid && p.rosterSlot === 2)!;
    star.ratings.ovr = 72;
    // Only one world is followed at a time, so start without one from the season just played
    delete s.otherWorlds;
    const get = s.players.find((p) => p.tid === other && p.role === star.role)!;
    s.settings = { ...s.settings, enabled: true, forceTrades: true };
    const done = executeTrade(s, s.userTid, other, [star.pid], [get.pid]);
    if (!done.ok) throw new Error(done.error);
    return { before: s, after: done.state, star: star.pid };
  });
}

describe('The other world', () => {
  it('splits at a big trade, plays on without it and stays hidden until your season ends', () => {
    const { before, after, star } = traded();
    const { world, season } = nextOtherSeason(after)!;
    expect(world).toMatchObject({ kind: 'trade', out: [star], first: before.season });
    expect(takeBefore(world.id)).toBe(before);

    const start = openOtherWorld(before, world);
    const untouched = JSON.stringify(start);
    // A seed where the star is still at the club a year later, which most are
    const played = withSeed(10, () => playOtherYear(start, world, season));
    expect(JSON.stringify(start)).toBe(untouched);
    expect(before.players.find((p) => p.pid === star)!.cornerstone).toBeUndefined();
    expect(played.year.lives.find((l) => l.pid === star)!.tid).toBe(before.userTid);

    // Playing in place has to give exactly what copying every match gives
    const copied = withSeed(10, () => playTo(start, 'RESIGNING'));
    const facts = (s: LeagueState) => s.players.map((p) => [p.pid, p.tid, p.ratings.ovr, p.contract.amount, p.stats.length]);
    expect(facts(played.state)).toEqual(facts(copied));

    let s = addOtherYears(after, world.id, [played.year]);
    expect(addOtherYears(s, world.id, [played.year])).toBe(s);
    expect(nextOtherSeason(s)).toBeUndefined();
    expect(seenYears(s, s.otherWorlds![0])).toHaveLength(0);

    s = withSeed(5, () => playTo(s, 'RESIGNING'));
    const now = listOtherWorlds(s)[0];
    expect(seenYears(s, now)).toHaveLength(1);
    expect(nextOtherSeason(s)!.season).toBe(season + 1);
    const life = otherLife(s, s.players.find((p) => p.pid === star)!)!;
    expect(life.there.tid).toBe(s.userTid);
    expect(life.here.tid).not.toBe(s.userTid);

    expect(canPlayMirror(s, now)).toBe(true);
    s = playMirror(s, now.id);
    const [mirror] = s.otherWorlds![0].mirrors!;
    expect(Math.max(mirror.games.filter((g) => g.won).length, mirror.games.filter((g) => !g.won).length)).toBe(3);
    expect(canPlayMirror(s, s.otherWorlds![0])).toBe(false);
  }, 60_000);

  it('keeps shared pre-split players at identical OVRs during playOtherYear and playMirror', () => {
    const { before, after, star } = traded();
    const { world, season } = nextOtherSeason(after)!;
    const start = openOtherWorld(before, world);
    const starPlayer = start.players.find((p) => p.pid === star)!;
    const overrideRatings = { ...starPlayer.ratings, ovr: 84, pot: 88 };
    const knownRatings = { [star]: overrideRatings };

    const played = withSeed(9, () => playOtherYear(start, world, season, knownRatings));
    expect(played.year.lives.find((l) => l.pid === star)?.ovr).toBe(84);

    // Simulate diverged saved squad OVR and confirm playMirror re-syncs shared players
    let s = addOtherYears(after, world.id, [played.year]);
    s = withSeed(5, () => playTo(s, 'RESIGNING'));
    const realSnap = s.historicalSnapshots!.find((x) => x.season === season && x.tid === world.tid)!;
    const sharedStarter = realSnap.starters[0];
    const targetYear = s.otherWorlds![0].years.find((y) => y.season === season)!;
    if (targetYear.squad) {
      targetYear.squad.starters[0] = {
        ...sharedStarter,
        ratings: { ...sharedStarter.ratings, ovr: Math.max(40, sharedStarter.ratings.ovr - 12) },
      };
      s = playMirror(s, world.id);
      const [mirror] = s.otherWorlds![0].mirrors!;
      expect(mirror.theirs[0].ovr).toBe(mirror.ours[0].ovr);
    }
  }, 60_000);

  it('follows one world at a time and leaves small trades alone', () => {
    const { after } = traded();
    const again = after.players.filter((p) => p.tid === after.userTid)[0];
    const other = after.players.find((p) => p.tid === 5 && p.role === again.role)!;
    again.ratings.ovr = 75;
    const second = executeTrade(after, after.userTid, 5, [again.pid], [other.pid]);
    expect(second.ok).toBe(true);
    expect(second.state.otherWorlds).toHaveLength(1);
    expect(second.state.otherWorlds![0].id).toBe(after.otherWorlds![0].id);
  });

  it('splits when a star is let go, from the next season on', () => {
    const s = withSeed(12, () => playTo(createNewLeague(), 'RESIGNING'));
    const star = s.players.find((p) => p.tid === s.userTid)!;
    star.ratings.ovr = 78;
    star.contract.exp = s.season;
    const next = withSeed(3, () => advancePhase(s));
    const world = otherRunning(next)!;
    expect(world).toMatchObject({ kind: 'let_go', out: [star.pid], first: s.season + 1 });
    const there = withSeed(2, () => playOtherYear(openOtherWorld(s, world), world, world.first));
    expect(there.year.lives.find((l) => l.pid === star.pid)!.tid).toBe(s.userTid);
  }, 60_000);
});

describe('Looking back on a draft', () => {
  it('keeps each draft, splits at your pick and judges it after three seasons', () => {
    // A seed where the user doesn't pick last, so there is a rookie to have passed on
    withSeed(22, () => {
      let s = createNewLeague();
      s.userTid = 6;
      s = playTo(s, 'FREE_AGENCY');
      for (const p of s.players.filter((x) => x.tid === s.userTid).slice(4)) p.tid = -1;
      const pick = userPick(s)!;
      const take = s.players.find((p) => s.draft!.pool.includes(p.pid) && p.tid === -1)!;
      // As above: the draft can only split off a world if none is running
      delete s.otherWorlds;
      const before = s;
      s = draftPlayer(s, take.pid);
      if (!s.draft!.picks.some((p) => p.pid === take.pid && p.heldOut)) {
        const world = otherRunning(s)!;
        expect(world.kind).toBe('draft');
        const there = openOtherWorld(before, world);
        expect(there.players.find((p) => p.pid === world.out[0])!.tid).toBe(s.userTid);
      }
      expect(pick.tid).toBe(s.userTid);
      expect(listLookBacks(s)).toHaveLength(0);
      const first = s.season + 1;
      while (!(s.season === first + 2 && s.phase === 'RESIGNING')) s = step(s);
      const back = listLookBacks(s).find((l) => l.season === first)!;
      expect(back.played).toBe(3);
      expect(back.rows.some((r) => r.pick !== undefined)).toBe(true);
      if (back.rows.some((r) => r.mine)) expect(dueLookBack(s)?.season).toBe(first);
      // A save from before drafts were kept still has them in its news
      const old = listLookBacks({ ...s, draftLog: undefined, draft: undefined });
      expect(old.find((l) => l.season === first)!.rows.map((r) => r.player.pid)).toEqual(back.rows.map((r) => r.player.pid));
    });
  }, 60_000);
});

describe('Saving the other world', () => {
  afterEach(() => setLeagueStoreForTests(null));

  it('keeps it beside its slot, copies it and deletes it with the slot', async () => {
    const kept = new Map<string, unknown>();
    setLeagueStoreForTests({
      get: async (id) => kept.get(id),
      put: async (id, value) => void kept.set(id, value),
      remove: async (id) => void kept.delete(id),
    });
    const local = new Map<string, string>();
    Object.assign(globalThis, {
      localStorage: { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => local.set(k, v), removeItem: (k: string) => local.delete(k) },
    });
    const save = { id: 'ow-1', state: createNewLeague(), years: [] };
    await saveOtherWorld('slot-a', save);
    await copyOtherWorld('slot-a', 'slot-b');
    await deleteLeagueSlot('slot-a');
    expect(await loadOtherWorld('slot-a')).toBeUndefined();
    expect((await loadOtherWorld('slot-b'))?.id).toBe('ow-1');
  });
});
