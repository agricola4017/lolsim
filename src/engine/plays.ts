import { KillKind, Player, RatingKey, Role } from '../types';
import { effectiveRating } from './ratings';

/**
 * Who does what in a fight. Whether a side wins a fight is decided by the whole team in gameSim; this
 * decides what kind of play it was, who was in it and who gets the credit, each from the ratings that
 * the play is about.
 */

interface Fighter {
  player: Player;
  role: Role;
  slot: number;
  champ: { damage: number; toughness: number; control: number; mobility: number; utility: number };
  fit: number;
}

type Mix = Partial<Record<RatingKey, number>>;

/** What each job in a match asks for. Each adds up to 1. */
const SKILLS = {
  finish: { skillShots: 0.5, teamFighting: 0.3, riskTaking: 0.2 },
  duel: { laning: 0.4, skillShots: 0.4, positioning: 0.2 },
  escape: { positioning: 0.55, summonerSpells: 0.25, awareness: 0.2 },
  setUp: { teamPlayer: 0.45, awareness: 0.35, adaptability: 0.2 },
  protect: { teamPlayer: 0.45, summonerSpells: 0.3, positioning: 0.25 },
  frontLine: { fortitude: 0.6, teamFighting: 0.4 },
  smite: { summonerSpells: 0.5, awareness: 0.3, fortitude: 0.2 },
  damage: { skillShots: 0.5, teamFighting: 0.5 },
} satisfies Record<string, Mix>;

const AVERAGE = 55;

/**
 * How much better than average a player is at a job, as a multiplier that is 1 for an average starter.
 * A higher power makes specialists stand out more. Bounded, so God Mode ratings stay safe.
 */
export function skillEdge(p: { player: Player; fit: number }, job: keyof typeof SKILLS, power: number): number {
  const mix: Mix = SKILLS[job];
  let score = 0;
  for (const key of Object.keys(mix) as RatingKey[]) score += effectiveRating(p.player.ratings[key]) * mix[key]!;
  return Math.max(0.08, Math.min(12, ((score * p.fit) / AVERAGE) ** power));
}

/** How often each role finishes a kill, before ratings and champions. */
export const CARRY_ROLES: Record<Role, number> = { TOP: 1, JGL: 0.8, MID: 1.25, ADC: 1.38, SUP: 0.32 };
export const FINISH_POWER = 1.7;
export const ESCAPE_POWER = 1.5;

/**
 * How much a kill or a death says about a player, given who they share the map with. Strong finishers
 * on a team leave fewer kills for each other, so each counts for more, and teammates who are easy to
 * catch take deaths that would otherwise be shared. 1 with average teammates.
 */
export function creditFor<T extends Fighter>(me: T, team: T[]): { kills: number; deaths: number } {
  const compare = (weight: (p: T) => number, usual: (p: T) => number) => {
    const others = team.filter((p) => p !== me);
    const sum = (of: (p: T) => number) => others.reduce((n, p) => n + of(p), weight(me));
    return sum(weight) / sum(usual);
  };
  return {
    kills: compare((p) => CARRY_ROLES[p.role] * skillEdge(p, 'finish', FINISH_POWER), (p) => CARRY_ROLES[p.role]),
    deaths: compare((p) => 1 / skillEdge(p, 'escape', ESCAPE_POWER), () => 1),
  };
}

export function weightedPick<T>(items: T[], weights: number[]): T {
  let total = 0;
  const safe = weights.map((w) => {
    const sw = Number.isFinite(w) && w > 0 ? w : 0.01;
    total += sw;
    return sw;
  });
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= safe[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

const pickBy = <T>(items: T[], weight: (item: T) => number): T => weightedPick(items, items.map(weight));

// Junglers and supports roam with the play, so they join more kills than solo laners. Junglers also get their ganks
const ASSIST_WEIGHT: Record<Role, number> = { TOP: 0.85, JGL: 1.05, MID: 1, ADC: 0.95, SUP: 1.6 };

/** Pick up to `count` different players to share an assist. */
export function pickAssisters<T extends Fighter>(pool: T[], count: number): T[] {
  const left = [...pool];
  const picked: T[] = [];
  while (picked.length < count && left.length > 0) {
    const next = pickBy(left, (p) => ASSIST_WEIGHT[p.role] * skillEdge(p, 'setUp', 2.2));
    picked.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return picked;
}

const LANE_OF: Record<Role, 'TOP' | 'MID' | 'BOT' | undefined> = { TOP: 'TOP', JGL: undefined, MID: 'MID', ADC: 'BOT', SUP: 'BOT' };
/** How often each role is left alone with its opponent. */
const DUEL_ROLES: Record<Role, number> = { TOP: 1, JGL: 0.35, MID: 0.85, ADC: 0.4, SUP: 0.04 };

export interface Play<T> {
  kind: KillKind;
  /** Those on the winning side who are there, the only ones who can score. */
  attackers: T[];
  /** Those who can be caught. */
  targets: T[];
}

/** Turn a won skirmish into a play: a duel in lane, a gank, a dive under a tower, or a pick on the map. */
export function planSkirmish<T extends Fighter>(winners: T[], losers: T[], minute: number, caught: (p: T) => number): Play<T> {
  const roll = Math.random();
  const laning = minute < 15;

  if (roll < (laning ? 0.27 : 0.08)) {
    const lanes = winners.flatMap((a) => {
      const foe = losers.find((l) => l.slot === a.slot);
      return foe ? [{ a, foe }] : [];
    });
    if (lanes.length > 0) {
      const { a, foe } = pickBy(lanes, ({ a, foe }) => (DUEL_ROLES[a.role] * skillEdge(a, 'duel', 2.5)) / skillEdge(foe, 'duel', 2.5));
      return { kind: 'solo', attackers: [a], targets: [foe] };
    }
  }

  if (laning) {
    const inLane = losers.filter((p) => p.role !== 'JGL');
    const jungler = winners.find((p) => p.role === 'JGL');
    if (inLane.length > 0 && jungler) {
      const victim = pickBy(inLane, caught);
      const lane = LANE_OF[victim.role];
      const laners = winners.filter((p) => LANE_OF[p.role] === lane);
      if (laners.length > 0) {
        const dive = minute >= 8 && roll > 0.82;
        // A dive needs a third player, who walks over from another lane
        const extra = dive ? pickAssisters(winners.filter((p) => p !== jungler && !laners.includes(p)), 1) : [];
        return { kind: dive ? 'dive' : 'gank', attackers: [jungler, ...laners, ...extra], targets: [victim] };
      }
    }
  }

  const dive = !laning && roll > 0.86;
  const caller = pickBy(winners, (p) => skillEdge(p, 'finish', 2));
  const others = pickAssisters(winners.filter((p) => p !== caller), 2 + (Math.random() < 0.4 ? 1 : 0));
  return { kind: dive ? 'dive' : 'pick', attackers: [caller, ...others], targets: losers };
}

/** Chance that a skirmish costs the winners a player too. Diving a tower is the risky way to do it. */
export const TRADE_CHANCE: Record<KillKind, number> = { solo: 0.06, gank: 0.13, dive: 0.4, pick: 0.13, teamfight: 0.55 };

const SAVE_ROLES: Record<Role, number> = { TOP: 0.8, JGL: 0.9, MID: 0.5, ADC: 0.3, SUP: 2.2 };
const saveWeight = (p: Fighter) =>
  SAVE_ROLES[p.role] * skillEdge(p, 'protect', 2.5) * (0.5 + (p.champ.control + p.champ.utility) / 220);

/** A teammate who gets the target out alive, if any. More and better protectors nearby make it likelier. */
export function findSaver<T extends Fighter>(friends: T[]): T | undefined {
  if (friends.length === 0) return undefined;
  const total = friends.reduce((sum, p) => sum + saveWeight(p), 0);
  if (Math.random() >= Math.min(0.45, total * 0.04)) return undefined;
  return pickBy(friends, saveWeight);
}

/** How much of the enemy's damage a player soaks up. */
export function frontLineWeight(p: Fighter): number {
  return (0.25 + (p.champ.toughness / 70) ** 1.6) * skillEdge(p, 'frontLine', 0.8) * (p.role === 'SUP' ? 0.75 : 1);
}

const STEAL_CHANCE = 0.03;

/** Someone on the side about to lose a dragon or Baron who takes it anyway, if anyone does. */
export function findStealer<T extends Fighter>(thieves: T[], owners: T[]): T | undefined {
  if (thieves.length === 0) return undefined;
  const weight = (p: T) => (p.role === 'JGL' ? 6 : 0.4) * skillEdge(p, 'smite', 3);
  const thief = pickBy(thieves, weight);
  const guard = owners.find((p) => p.role === 'JGL');
  const edge = skillEdge(thief, 'smite', 1.5) / (guard ? skillEdge(guard, 'smite', 1.5) : 0.5);
  return Math.random() < Math.min(0.2, STEAL_CHANCE * edge) ? thief : undefined;
}
