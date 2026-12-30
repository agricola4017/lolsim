import { describe, expect, it } from 'vitest';
import { LeagueState, ROLES, RosterPicks } from '../../types';
import { advancePhase, createNewLeague, godModeAutoPlaySeasons } from '../league';
import { importCap, isResident } from '../imports';
import { latestRosterSeason, lockRosters, MAX_ROSTERS, takeSeasonStart } from '../rosterLock';
import { addRosterSeason, applyRoster, pendingRosters, planRoster, playRosterSeason, setRosterPick } from '../rosterWorlds';
import { cloneState } from '../cloneState';

const startersOf = (s: LeagueState, tid: number) => ROLES.map((_, slot) => s.players.find((p) => p.tid === tid && p.rosterSlot === slot)!);

/** A rival's local starter, so the import limit never gets in the way. */
function borrowable(s: LeagueState, slot: number) {
  const team = s.teams.find((t) => t.tid === s.userTid)!;
  return s.players
    .filter((p) => p.tid >= 0 && p.tid !== s.userTid && p.role === ROLES[slot] && p.rosterSlot === slot)
    .find((p) => isResident({ ...p, tid: team.tid, yearsWithTeam: 0 }, team))!;
}

describe('picked rosters', () => {
  it('gives a borrowed player’s club your player in that role', () => {
    const s = createNewLeague();
    const mine = startersOf(s, s.userTid)[2];
    const theirs = borrowable(s, 2);
    const club = theirs.tid;
    const copy = cloneState(s);
    applyRoster(copy, { MID: theirs.pid });
    expect(startersOf(copy, s.userTid)[2].pid).toBe(theirs.pid);
    expect(startersOf(copy, club)[2].pid).toBe(mine.pid);
    // The league itself is untouched
    expect(startersOf(s, s.userTid)[2].pid).toBe(mine.pid);
    expect(s.players.find((p) => p.pid === theirs.pid)!.tid).toBe(club);
  });

  it('keeps to the import limit', () => {
    const s = createNewLeague();
    const team = s.teams.find((t) => t.tid === s.userTid)!;
    const picks: RosterPicks = {};
    ROLES.forEach((role) => {
      const abroad = s.players.find(
        (p) => p.tid >= 0 && p.tid !== s.userTid && p.role === role && !isResident({ ...p, tid: team.tid, yearsWithTeam: 0 }, team)
      );
      if (abroad) picks[role] = abroad.pid;
    });
    const plan = planRoster(s, picks);
    const imports = plan.filter((x) => !isResident(x.player!.tid === team.tid ? x.player! : { ...x.player!, tid: team.tid, yearsWithTeam: 0 }, team));
    expect(imports.length).toBeLessThanOrEqual(Math.max(importCap(s), 2));
    expect(plan.some((x) => x.blocked === 'import')).toBe(true);
  });

  it('locks the picks when a season starts and plays that season with them', () => {
    // A new league opens with its season already begun, so play on to the next preseason
    let s = godModeAutoPlaySeasons(createNewLeague(), 1);
    while (s.phase !== 'PRESEASON') s = advancePhase(s);
    const theirs = borrowable(s, 3);
    const other = borrowable(s, 0);
    s = setRosterPick(s, 1, 'ADC', theirs.pid);
    s = setRosterPick(s, 2, 'TOP', other.pid);
    expect(setRosterPick(s, MAX_ROSTERS + 1, 'TOP', other.pid)).toBe(s);
    expect(pendingRosters(s)).toHaveLength(0);

    s = advancePhase(s);
    expect(s.phase).toBe('REGULAR_SEASON');
    const pending = pendingRosters(s);
    expect(pending.map((r) => r.id)).toEqual([1, 2]);
    const key = pending[0].locked!.key;
    const start = takeSeasonStart(key)!;

    // A change made now is for next season
    s = setRosterPick(s, 1, 'ADC', undefined);
    const year = playRosterSeason(start, pending[0].locked!);
    expect(year.season).toBe(s.season);
    const adc = year.lineup.find((p) => p.role === 'ADC')!;
    expect(adc.pid).toBe(theirs.pid);
    expect(adc.from).toBe(theirs.tid);
    expect(adc.gp).toBeGreaterThan(0);
    expect(year.wins + year.losses).toBeGreaterThan(0);
    expect(year.table).toHaveLength(s.teams.length);

    s = addRosterSeason(s, 1, key, year);
    expect(addRosterSeason(s, 1, key, year)).toBe(s);
    expect(pendingRosters(s).map((r) => r.id)).toEqual([2]);
    // Not shown until the user's own season is over
    expect(latestRosterSeason(s)).toBeUndefined();
    expect(latestRosterSeason({ ...s, phase: 'RESIGNING' })).toBe(year.season);
  }, 60000);

  it('is not locked by automatic play', () => {
    let s = createNewLeague();
    s = setRosterPick(s, 1, 'MID', borrowable(s, 2).pid);
    s = godModeAutoPlaySeasons(s, 1);
    expect(s.whatIfRosters![0].locked).toBeUndefined();
    const before = s.whatIfRosters;
    lockRosters({ ...s, settings: { ...s.settings, spectatorMode: true } });
    expect(s.whatIfRosters).toBe(before);
  }, 120000);
});
