import { Player, PlaystyleId, RatingKey, Role } from '../types';
import { effectiveRating } from './ratings';

/**
 * How a player plays. A style is read from the ratings, so it is never hidden and it moves as the
 * player develops. It changes what they do in a match (see gameSim), and each one has a price.
 */
export interface Playstyle {
  id: PlaystyleId;
  role: Role;
  name: string;
  /** What you will see them do. */
  does: string;
  /** What you give up. */
  price: string;
  /** What a counted moment is, for "1.4 ___ a game". */
  moment: string;
  mix: Partial<Record<RatingKey, number>>;
  /** Added when reading the style, so rarer mixes still turn up. */
  ease: number;
}

const style = (
  id: PlaystyleId, role: Role, name: string, mix: Playstyle['mix'], does: string, price: string, moment: string, ease = 0
): Playstyle => ({ id, role, name, mix, does, price, moment, ease });

export const PLAYSTYLES: Playstyle[] = [
  style('split', 'TOP', 'Split pusher', { lastHitting: 1, riskTaking: 1, stamina: 0, adaptability: 1 },
    'Takes side towers alone', 'Often missing from team fights', 'towers taken alone', 2.5),
  style('anchor', 'TOP', 'Anchor', { fortitude: 2, consistency: 1, teamPlayer: 1 },
    'Soaks up pressure and gets out of dives', 'Little carry damage', 'dives and ganks survived', -1),
  style('duelist', 'TOP', 'Duelist', { laning: 2, skillShots: 1, riskTaking: 1 },
    'Hunts solo kills in lane', 'Easier to gank', 'solo kills'),
  style('ganker', 'JGL', 'Ganker', { riskTaking: 1, skillShots: 1, teamPlayer: 1 },
    'Visits lanes early and often', 'Falls behind in farm', 'early ganks', 2.5),
  style('farmer', 'JGL', 'Farming carry', { lastHitting: 2, positioning: 1, teamFighting: 1 },
    'Farms the jungle and takes over late', 'Lanes get less help early', 'late kills'),
  style('warden', 'JGL', 'Objective boss', { awareness: 1, summonerSpells: 1, adaptability: 1 },
    'Sets up dragons and Barons, and steals them', 'Few kills', 'dragons and Barons', -0.5),
  style('roamer', 'MID', 'Roamer', { awareness: 1, teamPlayer: 1, adaptability: 1 },
    'Leaves mid to make plays in the side lanes', 'Loses farm in mid', 'roams'),
  style('assassin', 'MID', 'Assassin', { skillShots: 2, riskTaking: 1, summonerSpells: 1 },
    'Catches players alone', 'Gets caught too', 'picks and solo kills'),
  style('mage', 'MID', 'Control mage', { teamFighting: 2, positioning: 1, skillShots: 1 },
    'Farms safely and shapes big fights', 'Quiet early', 'big-fight kills'),
  style('hypercarry', 'ADC', 'Hypercarry', { teamFighting: 2, positioning: 1, fortitude: 1 },
    'Takes over team fights after 20 minutes', 'Weak early', 'late fight kills', 1),
  style('bully', 'ADC', 'Lane bully', { laning: 2, skillShots: 1, riskTaking: 1 },
    'Wins lane and snowballs', 'Fades in long games', 'kills before 15'),
  style('safe', 'ADC', 'Safe hands', { consistency: 2, summonerSpells: 1, awareness: 1 },
    'Almost never gets caught', 'Fewer big games', 'ganks and dives escaped', -2),
  style('engage', 'SUP', 'Engage', { teamFighting: 1, fortitude: 1, leadership: 1 },
    'Starts the fights', 'Dies more', 'fights started'),
  style('protector', 'SUP', 'Protector', { teamPlayer: 1, positioning: 1, summonerSpells: 1 },
    'Saves teammates', 'Few takedowns', 'saves'),
  style('rover', 'SUP', 'Rover', { awareness: 1, riskTaking: 1, adaptability: 1 },
    'Roams with the jungler', 'The ADC is left alone', 'roams'),
];

export const PLAYSTYLE_BY_ID = Object.fromEntries(PLAYSTYLES.map((s) => [s.id, s])) as Record<PlaystyleId, Playstyle>;

/** The ratings a match reads. Stamina and durability only matter between matches. */
const MATCH_KEYS: RatingKey[] = [
  'adaptability', 'fortitude', 'consistency', 'teamPlayer', 'leadership', 'awareness', 'laning',
  'teamFighting', 'riskTaking', 'positioning', 'skillShots', 'lastHitting', 'summonerSpells',
];

/** How far a mix of ratings stands above the player's own average. */
function standout(p: Player, mix: Partial<Record<RatingKey, number>>): number {
  const average = MATCH_KEYS.reduce((n, k) => n + effectiveRating(p.ratings[k]), 0) / MATCH_KEYS.length;
  let total = 0;
  let weight = 0;
  for (const [key, w] of Object.entries(mix) as [RatingKey, number][]) {
    total += effectiveRating(p.ratings[key]) * w;
    weight += w;
  }
  return total / Math.max(1, weight) - average;
}

/** A mix has to stand out this much to make a style. */
const CLEAR = 3.5;
/** Standing out this much is the style at full strength. */
const FULL = 13;

export interface StyleRead {
  style: Playstyle;
  /** 0.5 to 1: how strongly they play to it. */
  strength: number;
}

/** A player's style in a role, or undefined for an all-rounder. */
export function playstyleOf(p: Player, role: Role = p.role): StyleRead | undefined {
  let best: Playstyle | undefined;
  let most = CLEAR;
  for (const s of PLAYSTYLES) {
    if (s.role !== role) continue;
    const score = standout(p, s.mix) + s.ease;
    if (score >= most) {
      best = s;
      most = score;
    }
  }
  if (!best) return undefined;
  return { style: best, strength: Math.min(1, 0.5 + (0.5 * (most - CLEAR)) / (FULL - CLEAR)) };
}

export const styleName = (p: Player, role: Role = p.role): string => playstyleOf(p, role)?.style.name ?? 'All-rounder';

/** The ratings each position leans on a little. */
export const ROLE_LEAN: Record<Role, RatingKey[]> = {
  TOP: ['laning', 'fortitude'],
  JGL: ['awareness', 'summonerSpells'],
  MID: ['skillShots', 'laning'],
  ADC: ['teamFighting', 'positioning'],
  SUP: ['teamPlayer', 'awareness'],
};

export const LEAN_LABELS: Record<Role, string> = {
  TOP: 'Laning and fortitude',
  JGL: 'Awareness and summoner spells',
  MID: 'Skill shots and laning',
  ADC: 'Team fighting and positioning',
  SUP: 'Team play and awareness',
};

/** Share of a position's lean that turns into rating points in a match. */
const LEAN_SHARE: Record<Role, number> = { TOP: 0.28, JGL: 0.22, MID: 0.4, ADC: 0.22, SUP: 0.32 };

/** Rating points a player gains or gives up for how well they suit the position's lean. */
export function leanBonus(p: Player, role: Role): number {
  const mix = Object.fromEntries(ROLE_LEAN[role].map((k) => [k, 1]));
  return Math.max(-7, Math.min(7, standout(p, mix) * LEAN_SHARE[role]));
}

/** How much each position's lane, fight and map power count towards the team's. */
export const ROLE_SAY: Record<'lane' | 'fight' | 'macro', Record<Role, number>> = {
  lane: { TOP: 1.6, JGL: 0.6, MID: 1.3, ADC: 1.0, SUP: 0.8 },
  fight: { TOP: 1.0, JGL: 0.9, MID: 1.2, ADC: 2.15, SUP: 0.9 },
  macro: { TOP: 0.65, JGL: 0.65, MID: 0.7, ADC: 0.35, SUP: 0.8 },
};
