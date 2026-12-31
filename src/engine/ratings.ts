import {
  Player,
  PlayerArchetype,
  PlayerRatings,
  RatingKey,
  Role,
  ROLES,
  SkillBadge,
} from '../types';
import { ImportSortOpts, isResident, UNLIMITED_IMPORTS } from './imports';

export const RATING_KEYS: RatingKey[] = [
  'adaptability',
  'fortitude',
  'consistency',
  'teamPlayer',
  'leadership',
  'awareness',
  'laning',
  'teamFighting',
  'riskTaking',
  'positioning',
  'skillShots',
  'lastHitting',
  'summonerSpells',
  'stamina',
  'injuryResistance',
];

export const RATING_GROUPS: {
  title: string;
  keys: { key: RatingKey; label: string; short: string }[];
}[] = [
  {
    title: 'Mental',
    keys: [
      { key: 'adaptability', label: 'Adaptability', short: 'Adp' },
      { key: 'fortitude', label: 'Fortitude', short: 'Frt' },
      { key: 'consistency', label: 'Consistency', short: 'Con' },
      { key: 'teamPlayer', label: 'Team Player', short: 'TmP' },
      { key: 'leadership', label: 'Leadership', short: 'Ldr' },
    ],
  },
  {
    title: 'Tactical',
    keys: [
      { key: 'awareness', label: 'Awareness', short: 'Awr' },
      { key: 'laning', label: 'Laning', short: 'Lan' },
      { key: 'teamFighting', label: 'Team Fighting', short: 'TmF' },
      { key: 'riskTaking', label: 'Risk Taking', short: 'Rsk' },
    ],
  },
  {
    title: 'Mechanical',
    keys: [
      { key: 'positioning', label: 'Positioning', short: 'Pos' },
      { key: 'skillShots', label: 'Skill Shots', short: 'SkS' },
      { key: 'lastHitting', label: 'Last Hitting', short: 'LsH' },
      { key: 'summonerSpells', label: 'Summoner Spells', short: 'Sum' },
    ],
  },
  {
    title: 'Physical',
    keys: [
      { key: 'stamina', label: 'Stamina', short: 'Sta' },
      { key: 'injuryResistance', label: 'Durability', short: 'Dur' },
    ],
  },
];

/**
 * Clamp a rating safely.
 * - Normal mode: [0, 100]
 * - God Mode / uncapped: [0, 999999] (prevents negative, NaN, or Infinity)
 */
export function limitRating(value: number, allowUncapped = false): number {
  if (!Number.isFinite(value)) return 50;
  const rounded = Math.round(value);
  if (rounded < 0) return 0;
  if (allowUncapped) return Math.min(999_999, rounded);
  return Math.min(100, rounded);
}

/**
 * Monotonic saturating transform for match simulation math.
 * - For r <= 100: linear exact value (0..100).
 * - For r > 100 (God Mode): smooth logarithmic compression so arbitrarily high
 *   ratings (e.g. 200, 1000, 99999) strictly dominate without breaking probabilities,
 *   economy, or causing NaN/Infinity/overflow.
 *   Examples: 100 -> 100, 150 -> 127.5, 500 -> 170.8, 9999 -> 249.8
 */
export function effectiveRating(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw <= 100) return raw;
  return 100 + 25 * Math.log1p((raw - 100) / 25);
}

/**
 * Normalized 0..~2.5 rating factor for simulation composites.
 */
export function normRating(raw: number): number {
  return effectiveRating(raw) / 100;
}

const ROLE_WEIGHTS: Record<Role, Record<RatingKey, number>> = {
  TOP: {
    adaptability: 2,
    fortitude: 2,
    consistency: 2,
    teamPlayer: 2,
    leadership: 3,
    awareness: 2,
    laning: 5,
    teamFighting: 2,
    riskTaking: 3,
    positioning: 2,
    skillShots: 2,
    lastHitting: 4,
    summonerSpells: 2,
    stamina: 1,
    injuryResistance: 1,
  },
  JGL: {
    adaptability: 2,
    fortitude: 2,
    consistency: 2,
    teamPlayer: 3,
    leadership: 3,
    awareness: 4,
    laning: 1,
    teamFighting: 2,
    riskTaking: 3,
    positioning: 2,
    skillShots: 2,
    lastHitting: 1,
    summonerSpells: 4,
    stamina: 1,
    injuryResistance: 1,
  },
  MID: {
    adaptability: 2,
    fortitude: 2,
    consistency: 2,
    teamPlayer: 2,
    leadership: 2,
    awareness: 2,
    laning: 4,
    teamFighting: 3,
    riskTaking: 2,
    positioning: 3,
    skillShots: 4,
    lastHitting: 4,
    summonerSpells: 1,
    stamina: 1,
    injuryResistance: 1,
  },
  ADC: {
    adaptability: 2,
    fortitude: 2,
    consistency: 3,
    teamPlayer: 2,
    leadership: 2,
    awareness: 2,
    laning: 4,
    teamFighting: 4,
    riskTaking: 1,
    positioning: 4,
    skillShots: 2,
    lastHitting: 4,
    summonerSpells: 1,
    stamina: 1,
    injuryResistance: 1,
  },
  SUP: {
    adaptability: 2,
    fortitude: 2,
    consistency: 2,
    teamPlayer: 4,
    leadership: 5,
    awareness: 5,
    laning: 1,
    teamFighting: 4,
    riskTaking: 1,
    positioning: 3,
    skillShots: 3,
    lastHitting: 1,
    summonerSpells: 1,
    stamina: 1,
    injuryResistance: 1,
  },
};

/**
 * Role-specific OVR calculation. Linear even above 100 so God Mode stats show true superhuman OVR.
 */
export function calcOvr(ratings: Omit<PlayerRatings, 'ovr' | 'pot' | 'season'> | PlayerRatings, role: Role): number {
  const weights = ROLE_WEIGHTS[role];
  let sum = 0;
  let totalWeight = 0;
  for (const key of RATING_KEYS) {
    const val = Number.isFinite(ratings[key]) ? Math.max(0, ratings[key]) : 50;
    sum += val * weights[key];
    totalWeight += weights[key];
  }
  return Math.round(sum / totalWeight);
}

/**
 * Calculate discrete skill badges from player ratings.
 */
export function calcSkills(r: PlayerRatings, role?: Role): SkillBadge[] {
  const badges: SkillBadge[] = [];
  const sc = (r.awareness * 2 + r.leadership * 2 + r.adaptability) / 5;
  const tp = (r.teamPlayer * 2 + r.fortitude + r.adaptability) / 4;
  const jc = (r.awareness * 2 + r.summonerSpells * 2 + r.riskTaking) / 5;
  const tw = (r.laning + r.awareness + r.lastHitting + r.teamPlayer) / 4;
  const ck = (r.skillShots * 2 + r.riskTaking + r.laning + r.positioning) / 5;
  const cs = (r.lastHitting * 3 + r.consistency + r.laning) / 5;
  const ag = (r.riskTaking * 2 + r.laning + r.skillShots) / 4;
  const ln = (r.laning * 3 + r.lastHitting + r.skillShots) / 5;
  const tf = (r.teamFighting * 3 + r.positioning * 2 + r.fortitude) / 6;

  if (sc >= 63) badges.push('SC');
  if (tp >= 63) badges.push('TP');
  // Jungle Control badge only applies to junglers (or unspecified legacy calls)
  if ((!role || role === 'JGL') && jc >= 63) badges.push('JC');
  if (tw >= 63) badges.push('Tw');
  if (ck >= 64) badges.push('CK');
  if ((!role || role !== 'SUP') && cs >= 65) badges.push('CS');
  if (ag >= 65) badges.push('Ag');
  if ((!role || role !== 'JGL') && ln >= 65) badges.push('Ln');
  if (tf >= 65) badges.push('TF');

  return badges;
}

/**
 * Role suitability penalty if playing out of primary/secondary role.
 */
export function getRoleFitMultiplier(player: Player, assignedRole: Role): number {
  if (player.role === assignedRole) return 1.0;
  if (player.secondaryRole === assignedRole) return 0.9;
  return 0.72;
}

/**
 * Compute trade / free-agency value (0..100+ scale) blending OVR, POT, age, and role.
 * `agingRate` is the share of value lost for each year past 25.
 */
export function calcPlayerValue(p: Player, agingRate = 0.035): number {
  const cur = effectiveRating(p.ratings.ovr);
  const pot = effectiveRating(p.ratings.pot);
  let blended = cur;
  if (p.age <= 18) blended = pot * 0.55 + cur * 0.45;
  else if (p.age === 19) blended = pot * 0.4 + cur * 0.6;
  else if (p.age === 20) blended = pot * 0.25 + cur * 0.75;
  else if (p.age <= 22) blended = pot * 0.15 + cur * 0.85;
  else if (p.age <= 25) blended = cur;
  else blended = cur * Math.max(0.75, 1 - (p.age - 25) * agingRate);

  // Archetype bonus for late bloomers who haven't peaked yet
  if (p.archetype === 'late_bloomer' && p.age <= 24) {
    blended = Math.max(blended, pot * 0.3 + cur * 0.7);
  }
  return Math.round(blended * 10) / 10;
}

const SALARY_AGING = 0.012;

/**
 * Compute fair annual contract demand in $K based on value, role, and league salary bounds.
 */
export function calcContractDemand(
  p: Player,
  minContract: number,
  maxContract: number
): { amount: number; years: number } {
  const roleMult: Record<Role, number> = {
    MID: 1.25,
    ADC: 1.15,
    TOP: 1.05,
    JGL: 1.0,
    SUP: 0.85,
  };
  const cur = effectiveRating(p.ratings.ovr);
  const pot = effectiveRating(p.ratings.pot);
  // Wages fall away with age far more slowly than trade value does
  const val = calcPlayerValue(p, SALARY_AGING);
  // Unproven low-OVR players shouldn't ask starter money purely off POT
  const salaryVal =
    cur < 56 ? Math.min(val, cur + Math.max(0, pot - cur) * 0.22) : val;
  // Steep star-weighted curve above replacement level (41):
  // <=44 OVR -> $50K-$55K | 48 OVR -> $60K-$70K | 52 OVR -> $85K-$110K
  // 55 OVR -> $140K-$185K | 60 OVR -> $265K-$350K | 65 OVR -> $450K-$590K | 70+ -> $680K-$1.2M
  const normalized = Math.max(0, (salaryVal - 41) / 41);
  let raw =
    minContract +
    Math.pow(normalized, 2.55) * (maxContract - minContract) * roleMult[p.role];
  if (p.archetype === 'mercenary') raw *= 1.18;
  raw *= 1 + (p.awardRaise ?? 0);
  const amount = Math.round(Math.max(minContract, Math.min(maxContract, raw)) / 5) * 5;
  const years =
    p.archetype === 'mercenary'
      ? 1
      : p.age >= 27
        ? 1
        : val >= 60
          ? 3
          : val >= 49
            ? 2
            : 1;
  return { amount, years };
}

/**
 * Archetype attribute biases used when generating new players so shapes feel genuinely distinct.
 */
export const ARCHETYPE_BIASES: Record<PlayerArchetype, Partial<Record<RatingKey, number>>> = {
  exciting_newbie: {
    skillShots: 10,
    riskTaking: 12,
    laning: 7,
    awareness: -7,
    consistency: -8,
    leadership: -8,
  },
  high_iq_vet: {
    awareness: 13,
    leadership: 12,
    fortitude: 10,
    consistency: 10,
    teamPlayer: 8,
    skillShots: -6,
    stamina: -5,
  },
  late_bloomer: {
    adaptability: 10,
    fortitude: 8,
    consistency: 6,
    stamina: 8,
    injuryResistance: 8,
  },
  lane_bully: {
    laning: 14,
    lastHitting: 10,
    riskTaking: 8,
    skillShots: 6,
    teamPlayer: -5,
  },
  teamfight_carry: {
    teamFighting: 14,
    positioning: 12,
    fortitude: 6,
    laning: -4,
  },
  mechanical_prodigy: {
    skillShots: 14,
    positioning: 10,
    summonerSpells: 10,
    lastHitting: 8,
    leadership: -6,
  },
  shotcaller: {
    leadership: 15,
    awareness: 12,
    teamPlayer: 10,
    adaptability: 8,
    riskTaking: -4,
  },
  mercenary: {
    consistency: 8,
    laning: 7,
    teamFighting: 7,
    fortitude: 6,
    teamPlayer: -6,
    leadership: -4,
  },
};

/**
 * Compute starting-5 team OVR cleanly.
 */
export function calcTeamOvr(players: Player[], tid: number): number {
  const five = fillLineup(players.filter((p) => p.tid === tid));
  let total = 0;
  let count = 0;
  five.forEach((s, slot) => {
    if (!s) return;
    total += s.ratings.ovr * getRoleFitMultiplier(s, ROLES[slot]);
    count += 1;
  });
  return count === 0 ? 0 : Math.round(total / count);
}

/** The five role slots (TOP..SUP) as they stand on the roster. An open slot is undefined. */
export function lineupSlots(roster: Player[]): (Player | undefined)[] {
  const lineup: (Player | undefined)[] = ROLES.map(() => undefined);
  for (const p of [...roster].sort((a, b) => a.rosterSlot - b.rosterSlot)) {
    if (p.rosterSlot >= 0 && p.rosterSlot < 5 && !lineup[p.rosterSlot]) lineup[p.rosterSlot] = p;
  }
  return lineup;
}

/**
 * The five with every open slot filled from the bench, without changing the roster. Starters keep
 * their slots. Each open slot takes the bench player with the highest OVR after the role penalty
 * (own role in full, secondary role 90%, any other 72%), so only the newcomer changes role.
 */
export function fillLineup(roster: Player[], importOpts?: ImportSortOpts): (Player | undefined)[] {
  const lineup = lineupSlots(roster);
  if (lineup.every(Boolean)) return lineup;
  const bench = roster.filter((p) => !lineup.includes(p));
  const enforceCap = Boolean(importOpts && importOpts.importLimit < UNLIMITED_IMPORTS);
  const isImport = (p: Player) => enforceCap && !isResident(p, importOpts!.team);
  let imports = lineup.filter((p) => p && isImport(p)).length;

  while (bench.length > 0) {
    // An import over the limit only plays if no resident is left for any open slot
    const overCap = (p: Player) => isImport(p) && imports >= importOpts!.importLimit;
    const options = ROLES.flatMap((role, slot) =>
      lineup[slot]
        ? []
        : bench.map((p) => ({ p, slot, natural: p.role === role, strength: p.ratings.ovr * getRoleFitMultiplier(p, role) }))
    );
    const best = options.sort(
      (a, b) =>
        Number(overCap(a.p)) - Number(overCap(b.p)) ||
        b.strength - a.strength ||
        Number(b.natural) - Number(a.natural) ||
        a.slot - b.slot ||
        a.p.pid - b.p.pid
    )[0];
    if (!best) break;
    lineup[best.slot] = best.p;
    if (isImport(best.p)) imports += 1;
    bench.splice(bench.indexOf(best.p), 1);
  }
  return lineup;
}

/** The average rating of a five, 0 for none. */
export const avgOvr = (five: Player[]): number =>
  five.reduce((sum, p) => sum + p.ratings.ovr, 0) / Math.max(1, five.length);

/** Who would play now, ordered TOP..SUP. An open slot is covered from the bench (see fillLineup). */
export function getTeamStarters(players: Player[], tid: number, importOpts?: ImportSortOpts): Player[] {
  const roster = players.filter((p) => p.tid === tid);
  return fillLineup(roster, importOpts).filter((p): p is Player => Boolean(p));
}
