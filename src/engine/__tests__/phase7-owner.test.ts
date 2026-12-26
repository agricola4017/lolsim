import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { advancePhase, createNewLeague, godModeAutoPlaySeasons } from '../league';
import { acceptJob, demandsAtRisk, gradeFor, writeReport } from '../owner';
import { hydrateLeague } from '../storage';

const me = (s: LeagueState) => s.teams.find((t) => t.tid === s.userTid)!;

describe('Owner reviews', () => {
  it('opens a new league with a meeting', () => {
    const s = createNewLeague();
    expect(s.owner!.security).toBe(60);
    expect(s.owner!.meeting!.season).toBe(s.season);
  });

  it('warns before a player the owner wants kept leaves', () => {
    const s = createNewLeague();
    const pid = s.players.find((p) => p.tid === s.userTid)!.pid;
    s.owner!.meeting!.imperative = { kind: 'keep_star', pid };
    expect(demandsAtRisk(s, [pid])).toHaveLength(1);
    expect(demandsAtRisk(s, [-99])).toEqual([]);
  });

  it('grades on the plan’s scale', () => {
    expect([85, 84, 70, 55, 40, 39].map(gradeFor)).toEqual(['A', 'B', 'B', 'C', 'D', 'F']);
  });

  it('writes a report card each season and opens the next meeting', () => {
    withSeed(5, () => {
      // Spectator mode has no owner, so step the phases as a manager who never acts
      let s = createNewLeague();
      s.settings.disableFiring = true;
      const first = s.season;
      for (let i = 0; i < 40 && !(s.season > first && s.phase === 'PRESEASON'); i++) s = advancePhase(s);
      expect(s.owner!.reports).toHaveLength(1);
      expect(s.owner!.reports[0].season).toBe(first);
      expect(s.owner!.meeting!.season).toBe(first + 1);
    });
  }, 60_000);

  it('fires a manager who reaches zero, offers three clubs and keeps the record', () => {
    const s = createNewLeague();
    s.owner!.security = 5;
    s.owner!.meeting!.imperativeMet = false;
    me(s).history.push({
      season: s.season, wins: 0, losses: 22, playoffResult: 'Missed Playoffs', teamOvr: 30, payroll: 0, rosterPids: [],
    });
    s.owner!.meeting!.expectedRank = 1;
    writeReport(s);
    expect(s.owner!.reports[0].fired).toBe(true);
    expect(s.owner!.jobOffers).toHaveLength(3);
    const tid = s.owner!.jobOffers![1].tid;
    const moved = acceptJob(s, tid);
    expect(moved.userTid).toBe(tid);
    expect(moved.owner!.security).toBe(60);
    expect(moved.owner!.reports).toHaveLength(1);
  });


  it('starts an older league with firing switched off', () => {
    const old = createNewLeague();
    delete old.owner;
    const loaded = hydrateLeague(old);
    expect(loaded.settings.disableFiring).toBe(true);
    expect(loaded.owner!.meeting).toBeDefined();
  });

  it('has no owner when spectating', () => {
    const s = godModeAutoPlaySeasons({ ...createNewLeague(), owner: undefined }, 1);
    expect(s.owner).toBeUndefined();
  });
});
