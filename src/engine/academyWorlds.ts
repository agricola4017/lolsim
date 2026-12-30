import { AcademyWorlds, AcademyWorldsMatch, AcademyWorldsPick, LeagueState, Player, Role, ROLES, TimelineEvent } from '../types';
import { withSeed } from '../utils/seededRandom';
import { ACADEMY_TID } from './academy';
import { estimateWinChance } from './odds';
import { settleOvr } from './progression';
import { calcSkills, RATING_KEYS } from './ratings';
import { hashText, rollText } from './round2/state';

/**
 * Academy Worlds. Few clubs have five kids of their own, so when the regular season ends the kids of
 * every academy are drafted into mixed sides of about the same strength. They play a round robin and
 * then knockouts, and the top three sides come home better players. Everything runs on fixed rolls,
 * so holding it never changes what happens anywhere else.
 */

/** OVR for each player of the champions, the runners-up and third place. A player never passes their POT. */
export const ACADEMY_WORLDS_BONUS = [4, 2, 1];
/** What a side loses in strength for each player out of position. */
export const OFF_ROLE_COST = 5;
const SIDE_NAMES = ['Ember', 'Tide', 'Grove', 'Summit', 'Comet', 'Anvil', 'Lantern', 'Gale', 'Quartz', 'Harbor'];
const PLACE_WORDS = ['won Academy Worlds', 'finished 2nd at Academy Worlds', 'finished 3rd at Academy Worlds'];

/** Everyone in an academy who is at home. Loaned players are busy abroad. */
export const academyWorldsPool = (state: LeagueState): Player[] =>
  state.players
    .filter((p) => p.tid === ACADEMY_TID && p.academyTid !== undefined && !p.loan)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr || a.pid - b.pid);

interface Entry {
  player: Player;
  slot: Role;
  strength: number;
}

interface Side {
  picks: AcademyWorldsPick[];
  total: number;
}

/**
 * The best kids of each role take that role, and the best of those left over cover any gap. They are
 * then picked strongest first, each going to the weakest side that still needs that role.
 */
export function draftSides(pool: Player[], count: number): Side[] {
  const chosen = new Set<number>();
  const entries: Entry[] = [];
  const short: Role[] = [];
  for (const role of ROLES) {
    const natural = pool.filter((p) => p.role === role).slice(0, count);
    for (const player of natural) {
      chosen.add(player.pid);
      entries.push({ player, slot: role, strength: player.ratings.ovr });
    }
    for (let i = natural.length; i < count; i++) short.push(role);
  }
  const spare = pool.filter((p) => !chosen.has(p.pid));
  short.forEach((slot, i) => entries.push({ player: spare[i], slot, strength: spare[i].ratings.ovr - OFF_ROLE_COST }));

  const sides: Side[] = Array.from({ length: count }, () => ({ picks: [], total: 0 }));
  entries
    .sort((a, b) => b.strength - a.strength || a.player.pid - b.player.pid)
    .forEach(({ player, slot, strength }, i) => {
      const side = sides
        .filter((s) => !s.picks.some((x) => x.role === slot))
        .sort((a, b) => a.total - b.total || a.picks.length - b.picks.length)[0];
      side.total += strength;
      side.picks.push({
        pid: player.pid,
        ign: player.ign,
        role: slot,
        offRole: player.role !== slot,
        ovr: player.ratings.ovr,
        gain: 0,
        clubTid: player.academyTid!,
        pick: i + 1,
      });
    });
  for (const side of sides) side.picks.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  return sides;
}

/** Play the group and the knockouts, and give back the sides from first place down. */
function playOut(seed: string, strengths: number[]): { matches: AcademyWorldsMatch[]; order: number[] } {
  const matches: AcademyWorldsMatch[] = [];
  const play = (round: AcademyWorldsMatch['round'], a: number, b: number, bestOf: number): [winner: number, loser: number] => {
    const chance = estimateWinChance(strengths[a] - strengths[b]);
    const match = { round, a, b, aWins: 0, bWins: 0 };
    while (Math.max(match.aWins, match.bWins) <= bestOf / 2) {
      if (rollText(`${seed}-${round}-${a}-${b}-${match.aWins + match.bWins}`) < chance) match.aWins++;
      else match.bWins++;
    }
    matches.push(match);
    return match.aWins > match.bWins ? [a, b] : [b, a];
  };

  const sides = strengths.map((_, i) => i);
  const wins = sides.map(() => 0);
  const beat = new Set<string>();
  for (const a of sides) {
    for (const b of sides.slice(a + 1)) {
      const [w, l] = play('Group', a, b, 1);
      wins[w]++;
      beat.add(`${w}-${l}`);
    }
  }
  const amongLevel = (i: number) => sides.filter((j) => wins[j] === wins[i] && beat.has(`${i}-${j}`)).length;
  const table = [...sides].sort(
    (a, b) => wins[b] - wins[a] || amongLevel(b) - amongLevel(a) || strengths[b] - strengths[a] || a - b
  );

  if (table.length < 4) {
    const [champion, second] = play('Final', table[0], table[1], 3);
    return { matches, order: [champion, second, ...table.slice(2)] };
  }
  const [first, lost1] = play('Semifinal', table[0], table[3], 3);
  const [second, lost2] = play('Semifinal', table[1], table[2], 3);
  const [third, fourth] = play('Third place', lost1, lost2, 3);
  const [champion, runnerUp] = play('Final', first, second, 3);
  return { matches, order: [champion, runnerUp, third, fourth, ...table.slice(4)] };
}

/** Lift a kid's OVR, stopping at their POT. Returns what they actually gained. */
function reward(state: LeagueState, p: Player, bonus: number, seed: string): number {
  if (p.locked || p.legend || state.world === 'fixed') return 0;
  const before = p.ratings.ovr;
  const target = Math.min(before + bonus, Math.max(p.ratings.pot, before));
  if (target === before) return 0;
  const next = { ...p.ratings };
  withSeed(hashText(`${seed}-${p.pid}`), () => settleOvr(next, p.role, target, (key) => p.ratings[key] > 100));
  if (RATING_KEYS.every((key) => next[key] === p.ratings[key])) return 0;
  p.ratings = next;
  p.peakOvr = Math.max(p.peakOvr, next.ovr);
  p.skills = [...new Set([...calcSkills(next, p.role), ...(p.learnedSkills ?? [])])];
  return next.ovr - before;
}

/** Draft the sides, play the tournament and hand out the rewards. Once a season. Mutates the state. */
export function holdAcademyWorlds(state: LeagueState): void {
  if (state.academyWorlds?.season === state.season) return;
  const pool = academyWorldsPool(state);
  const count = Math.min(SIDE_NAMES.length, Math.floor(pool.length / ROLES.length));
  if (count < 2) return;

  const seed = `academy-worlds-${state.name}-${state.season}-${pool[0].ign}`;
  const sides = draftSides(pool, count);
  const strengths = sides.map((s) => s.total / s.picks.length);
  const { matches, order } = playOut(seed, strengths);
  const result: AcademyWorlds = {
    season: state.season,
    sides: sides.map((s, i) => ({ name: `Team ${SIDE_NAMES[i]}`, strength: Math.round(strengths[i] * 10) / 10, picks: s.picks })),
    matches,
    order,
  };
  state.academyWorlds = result;

  const tell = (key: string, text: string, pids: number[], tids: number[]): TimelineEvent => {
    const event: TimelineEvent = {
      id: `academy-worlds-${state.season}-${key}`,
      season: state.season,
      day: state.day,
      type: 'league',
      text,
      pids,
      tids,
    };
    state.events.push(event);
    return event;
  };
  const byPid = new Map(state.players.map((p) => [p.pid, p]));
  const mine = state.settings.spectatorMode ? undefined : state.userTid;

  // The last side never gets anything, however few entered
  order.slice(0, Math.min(ACADEMY_WORLDS_BONUS.length, count - 1)).forEach((index, place) => {
    const side = result.sides[index];
    for (const pick of side.picks) {
      const player = byPid.get(pick.pid)!;
      pick.gain = reward(state, player, ACADEMY_WORLDS_BONUS[place], seed);
      const text = `${player.ign} ${PLACE_WORDS[place]} with ${side.name}${pick.gain ? ` (+${pick.gain} OVR)` : ''}.`;
      player.storyline.push({
        id: `academy-worlds-${state.season}-${player.pid}`,
        season: state.season,
        day: state.day,
        type: 'league',
        text,
        pids: [player.pid],
        tids: [pick.clubTid],
      });
    }
  });

  const champions = result.sides[order[0]];
  tell(
    'champions',
    `${champions.name} won Academy Worlds: ${champions.picks.map((p) => p.ign).join(', ')}.`,
    champions.picks.map((p) => p.pid),
    [...new Set(champions.picks.map((p) => p.clubTid))]
  );
  const kids = result.sides.flatMap((side, index) =>
    side.picks.filter((p) => p.clubTid === mine).map((p) => ({ ...p, place: order.indexOf(index) + 1, side: side.name }))
  );
  if (mine !== undefined && kids.length) {
    const lines = kids.map((k) => `${k.ign} placed ${k.place} of ${count} with ${k.side}${k.gain ? ` (+${k.gain} OVR)` : ''}`);
    tell('yours', `Your kids at Academy Worlds: ${lines.join('; ')}.`, kids.map((k) => k.pid), [mine]);
  }
}
