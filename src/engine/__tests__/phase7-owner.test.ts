import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { advancePhase, createNewLeague, godModeAutoPlaySeasons } from '../league';
import { acceptJob, gradeFor, makePromises, openOwnerMeeting, promisesAtRisk, PROMISE_TERMS, writeReport } from '../owner';
import { hydrateLeague } from '../storage';

const me = (s: LeagueState) => s.teams.find((t) => t.tid === s.userTid)!;

describe('Owner reviews', () => {
  it('opens a new league with a meeting, and pays for up to three promises', () => {
    const s = createNewLeague();
    const meeting = s.owner!.meeting!;
    expect(s.owner!.security).toBe(60);
    expect(meeting.offers.length).toBeGreaterThanOrEqual(3);
    const next = makePromises(s, [0, 1, 2, 3]);
    const made = next.owner!.meeting!.promises;
    expect(made).toHaveLength(3);
    expect(me(next).cash - me(s).cash).toBe(made.reduce((n, p) => n + PROMISE_TERMS[p.kind].cash, 0));
    expect(makePromises(next, [4])).toBe(next);
  });

  it('warns before a promised player leaves', () => {
    const s = createNewLeague();
    const keep = s.owner!.meeting!.offers.findIndex((o) => o.kind === 'keep');
    const next = makePromises(s, [keep]);
    const pid = next.owner!.meeting!.promises[0].pid!;
    expect(promisesAtRisk(next, [pid])[0]).toContain('all season');
    expect(promisesAtRisk(next, [-99])).toEqual([]);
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

  it('gives the new club a meeting when the season starts before a club was picked', () => {
    const s = createNewLeague();
    s.owner!.jobOffers = [{ tid: (s.userTid + 1) % s.teams.length, type: 'youth' }];
    delete s.owner!.meeting;
    openOwnerMeeting(s);
    expect(s.owner!.meeting!.season).toBe(s.season);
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
