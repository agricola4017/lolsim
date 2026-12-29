import { GamePlan, LeagueState, Player, ROLES } from '../types';
import { playerStyle, styleOf } from './meta';
import { effectiveRating } from './ratings';
import { leanBonus } from './playstyle';
import { getKnownTraits, REVEAL_AGE, SITUATION_LABELS, TRAIT_SIZE, TraitInfo } from './traits';

/**
 * What the scouts have to say about one player: the parts of their game that OVR hides. Every number
 * here comes from what the match engine uses.
 */

export interface Phases {
  lane: number;
  fight: number;
  macro: number;
}

/** Lane, teamfight and macro strength, weighted as `createTeamState` weighs them before champion, style and plan. */
export function phasesOf(p: Player): Phases {
  const r = p.ratings;
  const e = effectiveRating;
  // The position's own lean counts in a match too
  const lean = leanBonus(p, p.role);
  return {
    lane: Math.round(e(r.laning) * 0.36 + e(r.lastHitting) * 0.22 + e(r.skillShots) * 0.22 + e(r.riskTaking) * 0.1 + e(r.consistency) * 0.1 + lean),
    fight: Math.round(e(r.teamFighting) * 0.32 + e(r.positioning) * 0.24 + e(r.skillShots) * 0.18 + e(r.fortitude) * 0.14 + e(r.teamPlayer) * 0.12 + lean),
    macro: Math.round(e(r.awareness) * 0.34 + e(r.leadership) * 0.26 + e(r.adaptability) * 0.2 + e(r.summonerSpells) * 0.2 + lean),
  };
}

export interface Habit {
  trait: TraitInfo;
  when: string;
  /** What the player performs like, in OVR terms, while the habit is in play. */
  playsLike: number;
}

export interface ScoutReport {
  /** Whether there is nothing left to find out about their habits. */
  settled: boolean;
  habits: Habit[];
  phases: Phases;
  /** The user's starter in the same role, to compare against. */
  starter?: { pid: number; ign: string; ovr: number; phases: Phases };
  lean: GamePlan;
  /** Whether that lean is how the user's club plays. */
  suitsPlan: boolean;
  champions: { name: string; mastery: number }[];
  verdict: string;
}

const isOwn = (state: LeagueState, p: Player) => p.tid === state.userTid || p.academyTid === state.userTid;

export function habitsSettled(state: LeagueState, p: Player): boolean {
  if (p.age >= REVEAL_AGE || state.scouted?.includes(p.pid)) return true;
  return Boolean(p.traits?.length) && p.traits!.every((t) => getKnownTraits(p).some((k) => k.id === t.id)) && isOwn(state, p);
}

export function habitsOf(p: Player): Habit[] {
  return getKnownTraits(p).map((trait) => ({
    trait,
    when: SITUATION_LABELS[trait.situation],
    playsLike: p.ratings.ovr + (trait.good ? TRAIT_SIZE : -TRAIT_SIZE),
  }));
}

/** One line on what the habits mean for someone reading the list by OVR. */
function verdictFor(p: Player, habits: Habit[], settled: boolean, own: boolean): string {
  const always = habits.find((h) => h.trait.situation === 'always');
  if (always) {
    return always.trait.good
      ? `Better than the paper says: plays like a ${always.playsLike} every match.`
      : `Worse than the paper says: plays like a ${always.playsLike} every match.`;
  }
  const bad = habits.filter((h) => !h.trait.good);
  const good = habits.filter((h) => h.trait.good);
  if (good.length && bad.length) return `Two sides: ${good[0].trait.name} and ${bad[0].trait.name}.`;
  if (good.length) return `A reason to pay up: ${good[0].trait.desc.toLowerCase()}.`;
  if (bad.length) return `Think twice: ${bad[0].trait.desc.toLowerCase()}.`;
  if (settled) return `No hidden habits. ${p.ign} plays to their rating.`;
  if (own) return 'Nothing has shown yet. Habits come out as they play.';
  return 'Habits unknown. A report will tell you what the rating hides.';
}

export function scoutReport(state: LeagueState, p: Player): ScoutReport {
  const settled = habitsSettled(state, p);
  const habits = habitsOf(p);
  const slot = ROLES.indexOf(p.role);
  const starter = state.players.find((x) => x.tid === state.userTid && x.rosterSlot === slot && x.pid !== p.pid);
  const team = state.teams.find((t) => t.tid === state.userTid);
  const lean = playerStyle(p);
  const champions = Object.entries(p.champMastery)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .flatMap(([id, mastery]) => {
      const champ = state.champions.find((c) => c.id === id);
      return champ ? [{ name: champ.name, mastery: Math.round(mastery) }] : [];
    });
  return {
    settled,
    habits,
    phases: phasesOf(p),
    starter: starter && { pid: starter.pid, ign: starter.ign, ovr: starter.ratings.ovr, phases: phasesOf(starter) },
    lean,
    suitsPlan: Boolean(team) && styleOf(team!) === lean,
    champions,
    verdict: verdictFor(p, habits, settled, isOwn(state, p)),
  };
}
