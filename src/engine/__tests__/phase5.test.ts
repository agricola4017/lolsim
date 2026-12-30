import { describe, it, expect } from 'vitest';
import { TEAM_PRESETS } from '../../data/names';
import { INTERNATIONAL_PRESETS } from '../international';
import {
  createNewLeague,
  godModeAutoPlaySeasons,
  godModeEditTeam,
  simDays,
} from '../league';
import { getPlayerLastNStats, getTeamLastNForm } from '../trends';

describe('Phase 5 Tests: Non-Generic Presets, Last-5 Trends, & God Mode Tools', () => {
  it('1. City-Owned Franchise Presets with Dual Colors & Unique Matching Icons', () => {
    expect(TEAM_PRESETS).toHaveLength(16);
    const seenNames = new Set<string>();
    const seenCities = new Set<string>();
    const seenAbbrevs = new Set<string>();
    const seenIcons = new Set<string>();

    for (const team of TEAM_PRESETS) {
      expect(team.city.trim().length).toBeGreaterThan(1);
      expect(team.mascot.trim().length).toBeGreaterThan(1);
      expect(team.name.startsWith(team.city)).toBe(true);

      expect(seenCities.has(team.city)).toBe(false);
      seenCities.add(team.city);

      expect(seenNames.has(team.name)).toBe(false);
      seenNames.add(team.name);

      expect(seenAbbrevs.has(team.abbrev)).toBe(false);
      seenAbbrevs.add(team.abbrev);

      expect(seenIcons.has(team.icon)).toBe(false);
      seenIcons.add(team.icon);

      expect(team.color).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(team.secondaryColor).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(team.color.toLowerCase()).not.toBe(team.secondaryColor.toLowerCase());

      const lowerName = team.name.toLowerCase();
      expect(lowerName.endsWith('esports')).toBe(false);
      expect(lowerName.endsWith('gaming')).toBe(false);
    }

    expect(INTERNATIONAL_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const intl of INTERNATIONAL_PRESETS) {
      expect(intl.city.trim().length).toBeGreaterThan(1);
      expect(intl.name.startsWith(intl.city)).toBe(true);
      expect(intl.color).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(intl.secondaryColor).toMatch(/^#[0-9a-fA-F]{6}$/);
      expect(intl.color.toLowerCase()).not.toBe(intl.secondaryColor.toLowerCase());
      expect(seenIcons.has(intl.icon)).toBe(false);
      seenIcons.add(intl.icon);
      const lower = intl.name.toLowerCase();
      expect(lower.endsWith('esports')).toBe(false);
      expect(lower.endsWith('gaming')).toBe(false);
    }
  });

  it('2. Last-5 Player & Team Form Trends over simulated match days', () => {
    let state = createNewLeague({ userTid: 0 });
    // Advance from PRESEASON -> REGULAR_SEASON and sim 6 match days
    state = simDays(state, 1); // enters REGULAR_SEASON if preseason, or sims day 1
    if (state.phase === 'REGULAR_SEASON' && state.games.length < 25) {
      // Coaches sit starters for some matches, so allow a few extra days
      state = simDays(state, 10);
    }

    const userTeam = state.teams.find((t) => t.tid === state.userTid)!;
    const starter = state.players.find((p) => p.tid === userTeam.tid && p.rosterSlot === 0)!;

    const pTrend = getPlayerLastNStats(state, starter.pid, 5);
    expect(pTrend.gp).toBe(5);
    expect(pTrend.wins + pTrend.losses).toBe(5);
    expect(Number.isFinite(pTrend.kda)).toBe(true);
    expect(pTrend.avgDpm).toBeGreaterThan(0);
    expect(['hot', 'steady', 'cold']).toContain(pTrend.trend);
    expect(pTrend.games).toHaveLength(5);

    const tForm = getTeamLastNForm(state, userTeam.tid, 5);
    expect(tForm.results).toHaveLength(5);
    expect(tForm.wins + tForm.losses).toBe(5);
  });

  it('3. God Mode Franchise Editor & Auto-Play Seasons', () => {
    const base = createNewLeague({ userTid: 0 });
    const startSeason = base.season;
    const edited = godModeEditTeam(base, 0, {
      city: 'Chicago',
      mascot: 'Crown',
      name: 'Chicago Crown',
      abbrev: 'chi',
      color: '#112233',
      secondaryColor: '#abcdef',
      icon: 'crown',
      cash: 4200,
      hype: 0.92,
    });

    const t0 = edited.teams.find((t) => t.tid === 0)!;
    expect(t0.city).toBe('Chicago');
    expect(t0.mascot).toBe('Crown');
    expect(t0.name).toBe('Chicago Crown');
    expect(t0.abbrev).toBe('CHI');
    expect(t0.color).toBe('#112233');
    expect(t0.secondaryColor).toBe('#abcdef');
    expect(t0.icon).toBe('crown');
    expect(t0.cash).toBe(4200);
    expect(t0.hype).toBeCloseTo(0.92, 2);

    const fastForwarded = godModeAutoPlaySeasons(edited, 2);
    expect(fastForwarded.season).toBe(startSeason + 2);
    expect(fastForwarded.awards.length).toBeGreaterThanOrEqual(2);
    expect(fastForwarded.teams.find((t) => t.tid === 0)?.name).toBe('Chicago Crown');
  }, 60_000);
});
