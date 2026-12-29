import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { owedNextSeason } from '../budget';
import { userSeries } from '../elimination';
import { advancePhase, createNewLeague, executeTrade, getStandings, godModeAutoPlaySeasons, signFreeAgent, simNextDay, simToPhaseEnd } from '../league';
import { STYLES, styleOf } from '../meta';
import { advanceQualifier, buildQualifier, finishingOrder, qualifierPlaces, qualifierStatus, worldsEntrants } from '../qualifier';
import { simToMyMatch } from '../skips';
import { getStage, userStillIn } from '../stages';
import {
  CAMP_PLACES, campCandidates, campOf, coachesPicks, setWorldsStyle, signForWorlds, signingProblem, toggleCamp, windowOpen, windowTargets,
} from '../worldsPrep';
import { paidThisSeason } from '../progression';

const start = withSeed(12, () => {
  let s = createNewLeague();
  while (s.phase !== 'WORLDS_PREP') s = simToPhaseEnd(s);
  return s;
});
const places = finishingOrder(start);
/** The same league run by the club that finished in `place`. */
const as = (place: number): LeagueState => ({ ...start, userTid: places[place - 1] });
const open = (place: number) => withSeed(3, () => advancePhase(as(place)));
const roster = (s: LeagueState, tid: number) => s.players.filter((p) => p.tid === tid);

describe('Finishing order', () => {
  it('follows the playoffs, then the table', () => {
    const table = getStandings(start).map((t) => t.tid);
    const final = start.playoffs.find((s) => s.round === 2)!;
    expect(new Set(places).size).toBe(start.teams.length);
    expect(places[0]).toBe(final.winnerTid);
    expect(new Set(places.slice(0, 6))).toEqual(new Set(table.slice(0, 6)));
    expect(places.slice(6)).toEqual(table.slice(6));
  });
});

describe('Roster window', () => {
  it('opens after the awards, and is passed over by a club whose season is done', () => {
    expect(getStage(as(4))).toBe('playoff_awards');
    expect(getStage(open(4))).toBe('window');
    const out = open(9);
    expect(out.phase).toBe('WORLDS_QUALIFIER');
    expect(userStillIn(out)).toBe(false);
    expect(campOf(out, places[8])).toHaveLength(0);
  });

  it('moves the strong style without touching champions', () => {
    const s = open(4);
    expect(s.meta!.strong).not.toBe(start.meta!.strong);
    expect(s.meta!.previousStrong).toBe(start.meta!.strong);
    expect(s.champions).toEqual(start.champions);
  });

  it('lets a club sign one free agent, for half a season’s salary now', () => {
    const s = open(8);
    const { player, amount, fee } = windowTargets(s)[0];
    const cash = s.teams.find((t) => t.tid === s.userTid)!.cash;
    const res = signForWorlds(s, player.pid);
    expect(res.ok).toBe(true);
    const mine = res.state.teams.find((t) => t.tid === s.userTid)!;
    expect(fee).toBe(Math.round(amount / 2));
    expect(mine.cash).toBe(cash - fee);
    const signed = res.state.players.find((p) => p.pid === player.pid)!;
    expect(signed.contract).toEqual({ amount, exp: s.season + 1 });
    expect(owedNextSeason(res.state, s.userTid)).toBe(owedNextSeason(s, s.userTid) + amount);
    const slots = roster(res.state, s.userTid).map((p) => p.rosterSlot);
    expect(new Set(slots).size).toBe(slots.length);
    const again = windowTargets(res.state)[0].player;
    expect(signForWorlds(res.state, again.pid).ok).toBe(false);
  });

  it('refuses a signing the club can’t pay for', () => {
    const s = structuredClone(open(8));
    s.teams.find((t) => t.tid === s.userTid)!.cash = 0;
    expect(signingProblem(s, s.userTid, windowTargets(s)[0].player)).toMatch(/can’t cover/);
  });

  it('sends lower clubs first', () => {
    const below = new Set(places.slice(4, 8));
    const s = open(4);
    for (const x of s.prep!.signed) expect(below.has(x.tid)).toBe(true);
    const champion = open(1);
    const after = withSeed(4, () => advancePhase(champion));
    expect(after.prep!.signed.length).toBe(champion.prep!.signed.length);
  });

  it('closes every other way to change a roster until Worlds is over', () => {
    const s = open(4);
    const free = s.players.find((p) => p.tid === -1)!;
    expect(signFreeAgent(s, s.userTid, free.pid).ok).toBe(false);
    expect(executeTrade(s, s.userTid, places[0], [], []).error).toMatch(/one signing/);
    const later = withSeed(4, () => advancePhase(s));
    expect(signFreeAgent(later, s.userTid, free.pid).error).toMatch(/locked/);
    later.settings.enabled = true;
    expect(signFreeAgent(later, s.userTid, free.pid).error ?? '').not.toMatch(/locked/);
  });

  it('keeps style and camp open to change until it closes', () => {
    let s = open(4);
    const other = STYLES.find((x) => x !== styleOf(s.teams.find((t) => t.tid === s.userTid)!))!;
    s = setWorldsStyle(s, other);
    expect(styleOf(s.teams.find((t) => t.tid === s.userTid)!)).toBe(other);
    const [p] = campCandidates(s, s.userTid);
    const sent = toggleCamp(s, p.pid);
    const there = sent.players.find((x) => x.pid === p.pid)!;
    expect(there.ratings.ovr).toBeGreaterThan(p.ratings.ovr);
    expect(there.ratings.ovr).toBeLessThanOrEqual(p.ratings.pot);
    expect(toggleCamp(sent, p.pid).players.find((x) => x.pid === p.pid)!.ratings).toEqual(p.ratings);
    expect(campOf(coachesPicks(s), s.userTid).length).toBeLessThanOrEqual(CAMP_PLACES);
    const closed = withSeed(4, () => advancePhase(sent));
    expect(windowOpen(closed)).toBe(false);
    expect(toggleCamp(closed, p.pid)).toBe(closed);
  });

  it('takes the camp’s growth back before the offseason moves ratings', () => {
    withSeed(6, () => {
      let s = advancePhase(open(1));
      const [pick] = s.prep!.camp;
      const player = (x: LeagueState) => x.players.find((p) => p.pid === pick.pid)!;
      const before = player(start).ratings.ovr;
      expect(player(s).ratings.ovr).toBe(before + pick.gain);
      while (s.phase !== 'PRESEASON') s = simToPhaseEnd(s);
      expect(s.prep).toBeUndefined();
      const entry = s.lastProgressionReport.find((r) => r.pid === pick.pid);
      // The report compares with the start of the season, before any mid-season growth
      if (entry) expect(entry.oldOvr).toBe(before - paidThisSeason(start, player(start)));
    });
  }, 60_000);
});

describe('Worlds qualifier', () => {
  const win = (s: { highWins: number; lowWins: number; winnerTid?: number; highSeedTid: number; lowSeedTid: number }, high: boolean) => {
    if (high) s.highWins = 3;
    else s.lowWins = 3;
    s.winnerTid = high ? s.highSeedTid : s.lowSeedTid;
  };

  it('brings better clubs in later, and gives the runner-up a second chance', () => {
    const q = buildQualifier(start, places);
    const at = (key: string) => q.series.find((s) => s.id.endsWith(`-${key}`))!;
    const seeds = (key: string) => [at(key).highSeed, at(key).lowSeed];
    expect([seeds('a'), seeds('b')]).toEqual([[5, 8], [6, 7]]);
    win(at('a'), false); // 8th beats 5th
    win(at('b'), true);
    advanceQualifier(q);
    // Third meets the lower of the two winners
    expect([seeds('c'), seeds('d')]).toEqual([[3, 8], [4, 6]]);
    win(at('c'), true);
    win(at('d'), true);
    advanceQualifier(q);
    expect(seeds('seed')).toEqual([2, 3]);
    expect(at('last').highSeedTid).toBe(-1);
    win(at('seed'), false);
    advanceQualifier(q);
    expect(seeds('last')).toEqual([2, 4]);
    expect(qualifierStatus(q, places[1])).toBe('playing');
    expect(qualifierStatus(q, places[2])).toBe('through');
    win(at('last'), true);
    advanceQualifier(q);
    expect(worldsEntrants(q)).toEqual([places[0], places[2], places[1]]);
    expect(qualifierStatus(q, places[3])).toBe('out');
  });

  it('sends its winners to Worlds and never the same club twice', () => {
    let s = withSeed(5, () => advancePhase(open(7)));
    expect(userSeries(s)?.name).toBe('Qualifier Round 1');
    const waiting = { ...s, userTid: places[1] };
    const ready = withSeed(5, () => simToMyMatch(waiting));
    expect(userSeries(ready)?.name).toBe('Second Seed Match');
    withSeed(5, () => {
      for (let i = 0; i < 40 && s.phase === 'WORLDS_QUALIFIER'; i++) s = simNextDay(s);
    });
    expect(s.phase).toBe('WORLDS');
    const there = s.worlds!.participants.flatMap((p) => p.tid ?? []);
    expect(new Set(there)).toEqual(new Set(worldsEntrants(s.qualifier!)));
    expect(there).toHaveLength(qualifierPlaces(s.qualifier!));
    expect(s.worlds!.qualifier!.series.every((x) => x.winnerTid !== undefined)).toBe(true);
  }, 60_000);

  it('runs hands-free for several seasons', () => {
    const s = withSeed(8, () => godModeAutoPlaySeasons(createNewLeague(), 3));
    expect(s.season).toBe(createNewLeague().season + 3);
    expect(s.worldsHistory).toHaveLength(3);
    for (const w of s.worldsHistory!) expect(w.qualifier!.places).toHaveLength(8);
  }, 90_000);
});
