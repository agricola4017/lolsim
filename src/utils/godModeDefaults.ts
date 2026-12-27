/** What God Mode's "Set to default" buttons compare against and restore. */
import { TEAM_PRESETS } from '../data/names';
import { DEFAULT_GOD_MODE_SETTINGS } from '../engine/league';
import { GodModeSettings, Player, Role, Team } from '../types';

export const RULE_KEYS = [
  'salaryCap',
  'capType',
  'minContract',
  'maxContract',
  'importLimit',
  'languageRamp',
  'forceTrades',
  'disableFiring',
  'noReleasePenalty',
  'spectatorMode',
] as const;

export const GROWTH_KEYS = [
  'progressionMultiplier',
  'regressionCushionMultiplier',
  'breakthroughRate',
] as const;

export type SettingKey = (typeof RULE_KEYS)[number] | (typeof GROWTH_KEYS)[number];

export function changedSettings(settings: GodModeSettings, keys: readonly SettingKey[]): SettingKey[] {
  return keys.filter((k) => (settings[k] ?? DEFAULT_GOD_MODE_SETTINGS[k]) !== DEFAULT_GOD_MODE_SETTINGS[k]);
}

/** A patch that restores these settings and leaves every other one alone. */
export function defaultsPatch(keys: readonly SettingKey[]): Partial<GodModeSettings> {
  return Object.fromEntries(keys.map((k) => [k, DEFAULT_GOD_MODE_SETTINGS[k]]));
}

/** A setting's value in words. */
export function settingText(key: SettingKey, value: GodModeSettings[SettingKey]): string {
  if (key === 'importLimit') {
    const n = Number(value ?? 2);
    return n >= 5 ? 'unlimited' : `${n} starters`;
  }
  if (key === 'languageRamp') return (value ?? true) ? 'on' : 'off';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (key === 'capType') return value === 'none' ? 'no cap' : `${value} cap`;
  if (key === 'salaryCap' || key === 'minContract' || key === 'maxContract') return `$${value}K`;
  return `${value}x`;
}

const RULE_NAMES: Record<(typeof RULE_KEYS)[number], string> = {
  salaryCap: 'Salary cap',
  capType: 'Cap type',
  minContract: 'Min contract',
  maxContract: 'Max contract',
  importLimit: 'Import limit (starters)',
  languageRamp: 'Language / comms ramp',
  forceTrades: 'Force trades',
  disableFiring: "Owner can't fire you",
  noReleasePenalty: 'No-penalty releases',
  spectatorMode: 'Spectator mode',
};

/** One line per league rule that restoring the defaults would change. */
export function describeRuleReset(settings: GodModeSettings): string[] {
  return RULE_KEYS.filter(
    (k) => (settings[k] ?? DEFAULT_GOD_MODE_SETTINGS[k]) !== DEFAULT_GOD_MODE_SETTINGS[k]
  ).map((k) => {
    const line = `${RULE_NAMES[k]}: ${settingText(k, settings[k])} to ${settingText(k, DEFAULT_GOD_MODE_SETTINGS[k])}`;
    // Leagues from before owners start with firing off, so restoring can switch it on
    return k === 'disableFiring' && settings.disableFiring ? `${line} (the owner can fire you)` : line;
  });
}

export const BRAND_KEYS = [
  'city',
  'mascot',
  'name',
  'abbrev',
  'color',
  'secondaryColor',
  'icon',
] as const;

export type Branding = Pick<Team, (typeof BRAND_KEYS)[number]>;

/**
 * The original look of a club. Clubs are numbered in preset order. None is returned when that
 * can't be trusted: the region differs, or another club now holds the preset's name.
 */
export function teamPreset(team: Team, teams: Team[]): Branding | undefined {
  const preset = TEAM_PRESETS[team.tid];
  if (!preset || (team.region && team.region !== preset.region)) return undefined;
  const taken = teams.some(
    (t) => t.tid !== team.tid && (t.name === preset.name || t.abbrev === preset.abbrev)
  );
  if (taken) return undefined;
  const { city, mascot, name, abbrev, color, secondaryColor, icon } = preset;
  return { city, mascot, name, abbrev, color, secondaryColor, icon };
}

export function changedBranding(team: Branding, preset: Branding | undefined) {
  return preset ? BRAND_KEYS.filter((k) => team[k] !== preset[k]) : [];
}

export interface ReleaseFilter {
  tid: number | 'ALL';
  role: Role | 'ANY';
  maxOvr?: number;
  minAge?: number;
  minSalary?: number;
  noPenalty: boolean;
}

/** Bulk release needs at least one filter, so one tap can't empty every roster. */
export function hasReleaseFilter(f: ReleaseFilter): boolean {
  return (
    f.tid !== 'ALL' ||
    f.role !== 'ANY' ||
    f.maxOvr !== undefined ||
    f.minAge !== undefined ||
    f.minSalary !== undefined
  );
}

/** The players godModeBulkRelease would release with this filter, best first. */
export function releaseTargets(players: Player[], f: ReleaseFilter): Player[] {
  return players
    .filter(
      (p) =>
        p.tid >= 0 &&
        (f.tid === 'ALL' || p.tid === f.tid) &&
        (f.role === 'ANY' || p.role === f.role) &&
        (f.maxOvr === undefined || p.ratings.ovr <= f.maxOvr) &&
        (f.minAge === undefined || p.age >= f.minAge) &&
        (f.minSalary === undefined || p.contract.amount >= f.minSalary)
    )
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
}
