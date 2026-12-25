import { describe, expect, it } from 'vitest';
import {
  changedBranding,
  changedSettings,
  defaultsPatch,
  describeRuleReset,
  GROWTH_KEYS,
  hasReleaseFilter,
  releaseTargets,
  RULE_KEYS,
  teamPreset,
} from '../../utils/godModeDefaults';
import { parseTyped, snapValue, stepValue } from '../../utils/stepper';
import {
  createNewLeague,
  DEFAULT_GOD_MODE_SETTINGS,
  godModeBulkRelease,
  godModeEditTeam,
  updateGodModeSettings,
} from '../league';

describe('stepper numbers', () => {
  const tenths = { min: 0, max: 3, step: 0.1 };
  const fives = { min: 0.5, max: 2.5, step: 0.05 };

  it('rounds to the step without floating-point noise', () => {
    expect(snapValue(0.1 + 0.2, tenths)).toBe(0.3);
    expect(snapValue(1.23, fives)).toBe(1.25);
    expect(stepValue(0.2, 1, tenths)).toBe(0.3);
    let v = 0.5;
    for (let i = 0; i < 40; i++) v = stepValue(v, 1, fives);
    expect(v).toBe(2.5);
  });

  it('stays inside the range', () => {
    expect(snapValue(99, tenths)).toBe(3);
    expect(snapValue(-1, fives)).toBe(0.5);
    expect(stepValue(3, 1, tenths)).toBe(3);
    expect(stepValue(0.5, -1, fives)).toBe(0.5);
  });

  it('moves a value between steps to the next one that way', () => {
    const hype = { min: 0, max: 1, step: 0.05 };
    expect(stepValue(0.82, 1, hype)).toBe(0.85);
    expect(stepValue(0.82, -1, hype)).toBe(0.8);
  });

  it('reads typed text, and rejects what is not a number', () => {
    expect(parseTyped(' 1.5 ')).toBe(1.5);
    expect(parseTyped('1,5')).toBe(1.5);
    expect(parseTyped('.5')).toBe(0.5);
    for (const bad of ['', '.', '1.2.3', 'abc', '1e3', '2x']) expect(parseTyped(bad)).toBeNull();
  });
});

describe('set to default', () => {
  it('restores only the fields of its section', () => {
    let state = createNewLeague({ userTid: 0 });
    state = updateGodModeSettings(state, {
      enabled: true,
      salaryCap: 9000,
      disableFiring: true,
      progressionMultiplier: 2,
    });
    expect(changedSettings(state.settings, RULE_KEYS)).toEqual(['salaryCap', 'disableFiring']);
    const reset = updateGodModeSettings(state, defaultsPatch(RULE_KEYS)).settings;
    expect(changedSettings(reset, RULE_KEYS)).toEqual([]);
    expect(reset.enabled).toBe(true);
    expect(reset.godModeInPast).toBe(true);
    expect(reset.realBudget).toBe(state.settings.realBudget);
    expect(reset.progressionMultiplier).toBe(2);
    expect(changedSettings(reset, GROWTH_KEYS)).toEqual(['progressionMultiplier']);
  });

  it('says when restoring switches firing on', () => {
    const lines = describeRuleReset({ ...DEFAULT_GOD_MODE_SETTINGS, disableFiring: true });
    expect(lines).toEqual(["Owner can't fire you: on to off (the owner can fire you)"]);
    expect(describeRuleReset(DEFAULT_GOD_MODE_SETTINGS)).toEqual([]);
  });

  it('restores a club to its original look, keeping cash and hype', () => {
    const state = createNewLeague({ userTid: 0 });
    for (const t of state.teams) {
      expect(changedBranding(t, teamPreset(t, state.teams))).toEqual([]);
    }
    const edited = godModeEditTeam(state, 1, { name: 'My Club', color: '#000000', cash: 5 });
    const team = edited.teams[1];
    const preset = teamPreset(team, edited.teams)!;
    expect(changedBranding(team, preset)).toEqual(['name', 'color']);
    const restored = godModeEditTeam(edited, 1, preset).teams[1];
    expect(changedBranding(restored, preset)).toEqual([]);
    expect(restored.cash).toBe(5);
  });

  it('offers no preset when the club number cannot be trusted', () => {
    const state = createNewLeague({ userTid: 0 });
    expect(teamPreset({ ...state.teams[0], tid: 99 }, state.teams)).toBeUndefined();
    const taken = godModeEditTeam(state, 2, { name: state.teams[1].name });
    taken.teams[1] = { ...taken.teams[1], name: 'Renamed', abbrev: 'RNM' };
    expect(teamPreset(taken.teams[1], taken.teams)).toBeUndefined();
  });
});

describe('bulk release preview', () => {
  const all = { tid: 'ALL', role: 'ANY', noPenalty: true } as const;

  it('needs a filter', () => {
    expect(hasReleaseFilter(all)).toBe(false);
    expect(hasReleaseFilter({ ...all, maxOvr: 0 })).toBe(true);
    expect(hasReleaseFilter({ ...all, tid: 0 })).toBe(true);
  });

  it('lists the same players the release takes', () => {
    const state = createNewLeague({ userTid: 0 });
    const filter = { ...all, role: 'MID', minAge: 20, maxOvr: 60 } as const;
    const targets = releaseTargets(state.players, filter);
    const result = godModeBulkRelease(state, filter);
    expect(targets.length).toBeGreaterThan(0);
    expect(result.releasedCount).toBe(targets.length);
    for (const p of targets) {
      expect(result.state.players.find((x) => x.pid === p.pid)!.tid).toBe(-1);
    }
  });
});
