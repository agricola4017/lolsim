import { GameRecord, LeagueState, Player, PlayerStatsLine, Situation, Team } from '../types';
import { summarizeImpact } from './impact';
import { recordChampion } from './signatures';
import { specialistOf } from './specialists';
import { hasTrait, TRAITS } from './traits';

/** Hot and cold streaks, plus the record a player builds up in each trait situation. */

/** Chance an idle player starts a streak in a match, so about one in six is on one. */
const STREAK_START = 0.057;
/** Rating points a streak adds or takes away. */
export const STREAK_SIZE = 5;
/** Matches kept for the hot and cold tags. */
const RECENT_KEPT = 5;

/** How many matches the Drill sergeant takes off a cold spell and a hot streak. */
const DRILL_COLD = 2;
const DRILL_HOT = 1;

function advanceStreak(p: Player, teammates: Player[], drilled?: Team): void {
  if (p.streak) {
    p.streak.left -= 1;
    if (p.streak.left <= 0) delete p.streak;
    return;
  }
  if (Math.random() >= STREAK_START * (hasTrait(p, 'streaky') ? 2 : 1)) return;
  const hot = Math.random() < 0.5;
  let length = 2 + Math.floor(Math.random() * 4);
  if (!hot) {
    if (hasTrait(p, 'metronome')) length = 2;
    if (teammates.some((t) => t.pid !== p.pid && hasTrait(t, 'locker_room_glue'))) length -= 1;
  }
  const left = Math.max(1, length - (drilled ? (hot ? DRILL_HOT : DRILL_COLD) : 0));
  if (drilled && !hot) drilled.specialist!.saved = (drilled.specialist!.saved ?? 0) + Math.max(1, length) - left;
  p.streak = { hot, left };
}

/** Update streaks, recent form and trait records after a match. `formerFoes` have faced old friends. */
export function recordForm(
  state: LeagueState,
  game: GameRecord,
  players: Map<number, Player>,
  formerFoes: Set<number>
): void {
  for (const box of [game.blue, game.red]) {
    const squad = box.players.flatMap((pb) => players.get(pb.pid) ?? []);
    const club = state.teams.find((t) => t.tid === box.tid);
    const drilled = specialistOf(state, club) === 'drill_sergeant' ? club : undefined;
    const situations = new Set<Situation>(box.situations ?? []);
    for (const pb of box.players) {
      const p = players.get(pb.pid);
      if (!p) continue;
      advanceStreak(p, squad, drilled);
      if (pb.impact === undefined) continue;
      recordChampion(p, pb.champName, pb.impact, game.season);
      p.recentImpact = [...(p.recentImpact ?? []), pb.impact].slice(-RECENT_KEPT);

      const own = new Set(situations);
      if (formerFoes.has(p.pid)) own.add('former');
      p.splits = { ...p.splits };
      for (const s of own) {
        const [n, total] = p.splits[s] ?? [0, 0];
        p.splits[s] = [n + 1, total + pb.impact];
      }
      for (const trait of p.traits ?? []) {
        const situation = TRAITS[trait.id].situation;
        const always = situation === 'always' || situation === 'streak' || situation === 'team';
        if (always || own.has(situation)) trait.seen += 1;
      }
    }
  }
}

/** A very good player stuck on a weak, losing team. These are the players to trade for. */
export function isStuckStar(state: LeagueState, p: Player): boolean {
  const team = state.teams.find((t) => t.tid === p.tid);
  if (!team) return false;
  const usual = summarizeImpact(p.stats.filter((s) => s.season === state.season && !s.playoffs));
  if (!usual || usual.gp < 6 || usual.impact < 112) return false;
  const played = team.wins + team.losses;
  if (played === 0 || team.wins / played >= 0.45) return false;
  const starters = state.players.filter((x) => x.tid >= 0 && x.rosterSlot < 5);
  const average = (list: Player[]) => list.reduce((sum, x) => sum + x.ratings.ovr, 0) / Math.max(1, list.length);
  return average(starters.filter((x) => x.tid === p.tid && x.pid !== p.pid)) < average(starters);
}

/** A player is tagged hot or cold once two matches running are far from their own average. */
const TAG_GAP = 18;

export function getFormTag(p: Player, season: number): 'hot' | 'cold' | undefined {
  const recent = p.recentImpact?.slice(-2) ?? [];
  if (recent.length < 2) return undefined;
  const lines = p.stats.filter((s: PlayerStatsLine) => s.season === season);
  const usual = summarizeImpact(lines);
  if (!usual || usual.gp < 4) return undefined;
  if (recent.every((v) => v >= usual.impact + TAG_GAP)) return 'hot';
  if (recent.every((v) => v <= usual.impact - TAG_GAP)) return 'cold';
  return undefined;
}
