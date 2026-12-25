import { Player, PlayerTrait, Situation, TraitId } from '../types';

/**
 * Hidden traits say how a player performs in a certain situation. They sit beside the visible
 * archetypes and OVR never includes them. Sizes are in rating points added to a player's lane, fight
 * and macro power while the situation lasts.
 */
export interface TraitInfo {
  id: TraitId;
  name: string;
  good: boolean;
  situation: Situation;
  desc: string;
}

/** A trait is worth about 4 points of win chance while its situation lasts. */
export const TRAIT_SIZE = 5;
/** All traits on a team together are capped at about 6 points of win chance. */
export const TEAM_TRAIT_CAP = 7.5;
/** Matches in the situation before a trait is confirmed and named. */
export const MATCHES_TO_CONFIRM = 10;
/** Every trait left is revealed at this age. */
export const REVEAL_AGE = 26;

export const SITUATION_LABELS: Record<Situation, string> = {
  playoffs: 'Playoffs and Worlds',
  decider: 'Deciding games',
  late_series: 'Later games of a series',
  behind: 'Behind by 3,000+ gold',
  ahead: 'Ahead by 3,000+ gold',
  early: 'Before 15 minutes',
  long_game: 'After 30 minutes',
  stronger: 'Against a stronger team',
  former: 'Against a former team or rival',
  season_end: 'Last quarter of the season',
  new_style: 'The year’s strong style changes',
  streak: 'Streaks',
  team: 'Around teammates',
  always: 'Matches compared with ratings',
};

type Pair = [Situation, [TraitId, string, string], [TraitId, string, string]];

const PAIRS: Pair[] = [
  ['playoffs', ['playoff_riser', 'Playoff Riser', 'Plays better in the playoffs and at Worlds'], ['stage_fright', 'Stage Fright', 'Plays worse in the playoffs and at Worlds']],
  ['decider', ['clutch', 'Clutch', 'Raises their game when a series is on the line'], ['shaky_hands', 'Shaky Hands', 'Struggles in the deciding game of a series']],
  ['late_series', ['quick_study', 'Quick Study', 'Gets better as a series goes on'], ['easy_to_read', 'Easy to Read', 'Gets figured out as a series goes on']],
  ['behind', ['comeback_king', 'Comeback King', 'Plays better from far behind'], ['tilter', 'Tilter', 'Falls apart when far behind']],
  ['ahead', ['closer', 'Closer', 'Finishes off big leads'], ['coin_flipper', 'Coin Flipper', 'Gets careless with a big lead']],
  ['early', ['early_demon', 'Early Demon', 'Strong before 15 minutes'], ['slow_starter', 'Slow Starter', 'Weak before 15 minutes']],
  ['long_game', ['late_night', 'Late Night', 'Strong after 30 minutes'], ['fades_late', 'Fades Late', 'Weak after 30 minutes']],
  ['stronger', ['upset_artist', 'Upset Artist', 'Plays up against stronger teams'], ['flat_track_bully', 'Flat-Track Bully', 'Shrinks against stronger teams']],
  ['former', ['grudge_holder', 'Grudge Holder', 'Plays better against former teams and rivals'], ['overthinker', 'Overthinker', 'Plays worse against former teams and rivals']],
  ['season_end', ['iron_man', 'Iron Man', 'Stays fresh late in the season'], ['burnout', 'Burnout', 'Tires late in the season']],
  ['new_style', ['trendsetter', 'Trendsetter', 'Thrives when the strong style changes'], ['stuck_in_past', 'Stuck in the Past', 'Struggles when the strong style changes']],
  ['streak', ['metronome', 'Metronome', 'Cold spells are short'], ['streaky', 'Streaky', 'Runs hot and cold more often']],
  ['team', ['locker_room_glue', 'Locker Room Glue', 'Shortens teammates’ cold spells'], ['diva', 'Diva', 'Plays worse beside a bigger star']],
  ['always', ['gamer', 'Gamer', 'Plays above their ratings'], ['practice_hero', 'Practice Hero', 'Plays below their ratings']],
];

export const TRAITS: Record<TraitId, TraitInfo> = Object.fromEntries(
  PAIRS.flatMap(([situation, good, bad]) =>
    ([good, bad] as const).map(([id, name, desc], i) => [id, { id, name, desc, situation, good: i === 0 }])
  )
) as Record<TraitId, TraitInfo>;

const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

/** A repeatable random stream for one player, so loading an old save always gives the same traits. */
function playerRandom(p: Player, salt: string): () => number {
  const key = `${salt}|${p.pid}|${p.ign}|${p.firstName}|${p.lastName}`;
  let a = 2166136261;
  for (let i = 0; i < key.length; i++) a = Math.imul(a ^ key.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Give a player their hidden traits if they don't have them yet: about 45% have none, 40% one and
 * 15% two. Young players also get an analyst rumour, which is right about two times in three.
 */
export function ensureTraits(p: Player): void {
  if (p.traits) return;
  const rand = playerRandom(p, 'traits');
  const pick = (from: TraitId[]) => from[Math.floor(rand() * from.length)];
  const roll = rand();
  const count = roll < 0.45 ? 0 : roll < 0.85 ? 1 : 2;
  const traits: PlayerTrait[] = [];
  for (let i = 0; i < count; i++) {
    const open = TRAIT_IDS.filter((id) => !traits.some((t) => TRAITS[t.id].situation === TRAITS[id].situation));
    traits.push({ id: pick(open), seen: 0 });
  }
  p.traits = traits;

  if (p.age > 20) return;
  const truthful = rand() < 0.75;
  if (traits.length > 0 && truthful) p.rumor = traits[0].id;
  else if (rand() < (traits.length > 0 ? 1 : 0.25)) {
    p.rumor = pick(TRAIT_IDS.filter((id) => !traits.some((t) => t.id === id)));
  }
}

export function isTraitKnown(p: Player, trait: PlayerTrait): boolean {
  return p.age >= REVEAL_AGE || trait.seen >= MATCHES_TO_CONFIRM || Boolean(trait.revealed);
}

export function getKnownTraits(p: Player): TraitInfo[] {
  return (p.traits ?? []).filter((t) => isTraitKnown(p, t)).map((t) => TRAITS[t.id]);
}

/** The rumour is only worth showing while the player still has things to find out. */
export function getRumor(p: Player): TraitInfo | undefined {
  if (!p.rumor || p.age >= REVEAL_AGE || getKnownTraits(p).length > 0) return undefined;
  const seen = p.stats.reduce((sum, s) => sum + s.gp, 0);
  return seen < MATCHES_TO_CONFIRM * 2 ? TRAITS[p.rumor] : undefined;
}

export function hasTrait(p: Player, id: TraitId): boolean {
  return Boolean(p.traits?.some((t) => t.id === id));
}
