import { describe, expect, it } from 'vitest';
import { LeagueState, TeamSeasonHistory } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { createNewLeague, godModeAutoPlaySeasons } from '../league';
import { buildChapters, Chapter, finalStakes } from '../story/chapters';

type Season = Partial<TeamSeasonHistory> & { r: string };
const C = 'Champion';
const F = 'Finals';
const M = 'Missed Playoffs';
const S = 'Semifinals';

/** A league whose clubs have the given pasts, starting in season 1. Clubs left out have none. */
function league(past: Record<number, (string | Season)[]>): LeagueState {
  const s = createNewLeague();
  s.teams.forEach((t) => {
    t.history = (past[t.tid] ?? []).map((x, i) => {
      const season: Season = typeof x === 'string' ? { r: x } : x;
      return { season: i + 1, wins: 0, losses: 0, teamOvr: 50, payroll: 0, rosterPids: [], ...season, playoffResult: season.r };
    });
  });
  s.season = 1 + Math.max(0, ...s.teams.map((t) => t.history.length));
  return s;
}

const only = (s: LeagueState, kind: Chapter['kind']) => buildChapters(s).filter((c) => c.kind === kind);

describe('Chapters', () => {
  it('opens a finals curse at the second lost final and lets a title break it', () => {
    expect(only(league({ 0: [F] }), 'curse')).toEqual([]);
    expect(only(league({ 0: [F, S, S, S, S, F] }), 'curse')).toEqual([]);
    const [open] = only(league({ 0: [F, S, F, S, F] }), 'curse');
    expect(open).toMatchObject({ from: 1, open: true, tids: [0] });
    expect(open.lines.map((l) => l.season)).toEqual([1, 3, 5]);
    const [broken] = only(league({ 0: [F, F, C] }), 'curse');
    expect(broken).toMatchObject({ open: false, ending: 'Broken', to: 3 });
  });

  it('lets a curse fade after six seasons without a final', () => {
    expect(only(league({ 0: [F, F, S, S, S, S, S] }), 'curse')[0].open).toBe(true);
    expect(only(league({ 0: [F, F, S, S, S, S, S, S] }), 'curse')[0]).toMatchObject({ open: false, ending: 'Faded', to: 8 });
  });

  it('opens a drought at five missed seasons and ends it at the playoffs', () => {
    expect(only(league({ 0: [M, M, M, M] }), 'drought')).toEqual([]);
    expect(only(league({ 0: [M, M, M, M, M, M] }), 'drought')[0]).toMatchObject({ from: 1, to: 6, open: true });
    expect(only(league({ 0: [M, M, M, M, M, S] }), 'drought')[0]).toMatchObject({ open: false, to: 6 });
    const long = only(league({ 0: Array(12).fill(M) }), 'drought')[0];
    expect(long.to).toBe(12);
    expect(long.lines.map((l) => l.season)).toEqual([5, 10]);
  });

  it('opens a dynasty at two titles in three seasons and ends it after two without', () => {
    expect(only(league({ 0: [C, S, S, C] }), 'dynasty')).toEqual([]);
    expect(only(league({ 0: [C, S, C, S] }), 'dynasty')[0]).toMatchObject({ from: 1, open: true });
    expect(only(league({ 0: [C, C, S, S] }), 'dynasty')[0]).toMatchObject({ open: false, ending: 'Over', to: 4 });
  });

  it('opens a rivalry at the third playoff meeting and cools after three seasons apart', () => {
    const met = { r: S, meetings: [{ tid: 1, won: true }] };
    const back = { r: S, meetings: [{ tid: 0, won: false }] };
    expect(only(league({ 0: [met, met], 1: [back, back] }), 'rivalry')).toEqual([]);
    const [open] = only(league({ 0: [met, met, met], 1: [back, back, back] }), 'rivalry');
    expect(open).toMatchObject({ tids: [0, 1], from: 1, open: true });
    const [cooled] = only(league({ 0: [met, met, met, S, S, S], 1: [back, back, back, S, S, S] }), 'rivalry');
    expect(cooled).toMatchObject({ open: false, ending: 'Cooled', to: 6 });
  });

  it('follows a homegrown core until only one of them is left', () => {
    const three = { r: S, homegrown: [1, 2, 3], rosterPids: [1, 2, 3, 4, 5] };
    expect(only(league({ 0: [three] }), 'core')).toEqual([]);
    const [open] = only(league({ 0: [three, three] }), 'core');
    expect(open).toMatchObject({ from: 1, open: true, pids: [1, 2, 3] });
    const [gone] = only(league({ 0: [three, three, { r: S, rosterPids: [1, 4, 5] }] }), 'core');
    expect(gone).toMatchObject({ open: false, ending: 'Broken up' });
  });

  it('remembers who was there and who rose during it', () => {
    const s = league({ 0: [{ r: F, rosterPids: [1, 2] }, { r: F, rosterPids: [2, 3], risers: [{ pid: 3, delta: 4 }] }] });
    const [curse] = only(s, 'curse');
    expect(curse.pids).toEqual([1, 2, 3]);
    expect(curse.jumps).toEqual([{ pid: 3, season: 2, delta: 4 }]);
    expect(curse.lines[1].text).toContain('rose 4 OVR');
  });

  it('says what a final would settle', () => {
    const s = league({ 0: [F, F], 1: [C, C] });
    const lines = finalStakes(s, [0, 1]);
    expect(lines.join(' ')).toContain('lost 2 finals since S1');
    expect(lines.join(' ')).toContain('title number 3');
    expect(finalStakes(s, [2, 3])).toEqual([]);
  });

  it('records playoff meetings as seasons are played', () => {
    const s = withSeed(3, () => godModeAutoPlaySeasons(createNewLeague(), 2));
    const meetings = s.teams.flatMap((t) => t.history.flatMap((h) => h.meetings ?? []));
    expect(meetings.length).toBeGreaterThan(0);
    // Every series is written down from both sides
    expect(meetings.filter((m) => m.won).length).toBe(meetings.length / 2);
  }, 120_000);
});
