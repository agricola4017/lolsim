import { describe, expect, it } from 'vitest';
import { LeagueState, TeamStrategy } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { PLAN_YEARS } from '../aiStrategy';
import { advancePhase, createNewLeague, simToPhaseEnd } from '../league';

/** Each team's plan at the start of every season, over six seasons. */
const seasons = withSeed(61, () => {
  let s: LeagueState = createNewLeague();
  s.settings.spectatorMode = true;
  const first = s.season;
  const starts: LeagueState[] = [s];
  while (s.season < first + 6) {
    const before = s.season;
    s = s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' ? simToPhaseEnd(s) : advancePhase(s);
    if (s.season !== before) starts.push(s);
  }
  return starts;
});

describe('AI team plans', () => {
  it('gives every team a plan and uses all three', () => {
    const used = new Set<TeamStrategy>();
    for (const s of seasons) {
      for (const t of s.teams) {
        expect(t.planSince).toBeGreaterThanOrEqual(seasons[0].season);
        used.add(t.strategy!);
      }
    }
    expect([...used].sort()).toEqual(['rebuild_5y', 'retool_2_3y', 'win_now']);
  });

  it('never holds a plan past its length', () => {
    for (const s of seasons) {
      for (const t of s.teams) {
        expect(s.season - t.planSince!).toBeLessThan(PLAN_YEARS[t.strategy!]);
      }
    }
  });

  it('keeps every roster able to field a team', () => {
    for (const s of seasons.slice(1)) {
      for (const t of s.teams) {
        const squad = advancePhase(s).players.filter((p) => p.tid === t.tid);
        expect(squad.length).toBeGreaterThanOrEqual(5);
      }
    }
  });
});
