import { GamePlan, LeagueState, Player, WhyLine } from '../types';
import { choiceEdge } from './decisions';
import { STREAK_SIZE } from './form';
import { BEATS, counterEdge } from './matchPlans';
import { Edge, RATING_PER_EDGE, STYLE_NAMES, playerStyle, teamEdge } from './meta';
import { sideRolePoints } from './roleMeta';
import { OVR_SCALE } from './odds';
import type { PlayEffects } from './round2/playbook';
import { averageRampPenalty } from './imports';
import { pressWhyLines } from './pressQuotes';
import { averageBonus } from './veterancy';
import { lessonEdge } from './round2/upgrades';

/**
 * Why a match of the user's leaned the way it did, from the same numbers the match was played with.
 * Points are win chance points before the start, above zero when they helped the user.
 */

const LINES = 3;
/** Smaller effects than this are not worth a line. */
const WORTH_SAYING = 0.8;
/** Average OVR between the two fives that is worth a line. */
const GAP = 2;

/** What each season event did, told from the side it happened to: yours, then theirs. */
const EVENT_LINES: Record<string, [string, string]> = {
  fluWeek: ['$ played through illness', '$ played through illness'],
  showmatch: ['Going all out in the showmatch tired your star', 'Going all out in the showmatch tired their star'],
  sponsorShoot: ['The sponsor shoot cost you practice', 'A sponsor shoot cost them practice'],
  travelPlan: ['You flew in early and were rested', 'They flew in early and were rested'],
  homecoming: ['The home crowd’s tribute lifted your returning star', 'Your tribute lifted their returning star'],
  mediaDay: ['They talked big at Media Day, and your players remembered', 'You talked big at Media Day, and it fired them up'],
  pickOpponent: ['They picked you as the easier opponent, and your players took it badly', 'You picked them as the easier opponent, and it fired them up'],
};

export interface MatchSides {
  foeTid: number;
  foeId?: string;
  foe: string;
  ours: Player[];
  theirs: Player[];
  playoffs: boolean;
  seriesId?: string;
  /** What each side brought to a regular-season match, the user's first. */
  plans?: [GamePlan, GamePlan];
  /** What the user's plan or cards did to this game. */
  play?: PlayEffects;
  /** A visiting club's style and edge, which the league's own table doesn't hold. */
  visitor?: { style: GamePlan; edge: number };
  /** Anything else this match was played with. */
  extra?: WhyLine[];
}

/** Win chance points an OVR gap is worth. */
const GAP_STEEPNESS = 1 / OVR_SCALE;
const gapPoints = (gap: number) => 100 / (1 + Math.exp(-GAP_STEEPNESS * gap)) - 50;

const average = (list: Player[]) => list.reduce((sum, p) => sum + p.ratings.ovr, 0) / Math.max(1, list.length);

function styleLine(state: LeagueState, edge: Edge, five: Player[], who: string): string {
  const style = STYLE_NAMES[edge.style];
  const fits = five.filter((p) => playerStyle(p) === edge.style).length;
  const suit = `${fits || 'none'} of ${who === 'you' ? 'your' : 'their'} starters ${fits === 1 ? 'suits' : 'suit'} it`;
  if (edge.style === state.meta?.strong) return `${who === 'you' ? 'You' : who} play ${style}, which is strong this season, and ${suit}`;
  if (edge.style === state.meta?.weak) return `${who === 'you' ? 'You' : who} play ${style}, which is weak this season, and ${suit}`;
  return `${who === 'you' ? 'You' : who} play ${style}, and ${suit}`;
}

export function whyLines(state: LeagueState, sides: MatchSides): WhyLine[] {
  const { foe, ours, theirs, playoffs } = sides;
  const lines: WhyLine[] = [];
  const add = (text: string, points: number) => {
    if (Math.abs(points) >= WORTH_SAYING) lines.push({ text, points: Math.round(points * 10) / 10 });
  };

  const gap = average(ours) - average(theirs);
  if (Math.abs(gap) >= GAP) {
    add(
      gap > 0
        ? `You had the stronger five, ${Math.round(average(ours))} OVR to ${Math.round(average(theirs))}`
        : `${foe} had the stronger five, ${Math.round(average(theirs))} OVR to ${Math.round(average(ours))}`,
      gapPoints(gap)
    );
  }

  const together = (averageBonus(ours) - averageBonus(theirs)) / RATING_PER_EDGE;
  add(together > 0 ? 'Your five have been at the club longer than theirs' : `${foe}’s five have been together longer than yours`, together);

  const ourRamping = ours.filter((p) => p.synergyRamp);
  if (ourRamping.length > 0) {
    const names = ourRamping
      .map((p) => `${p.ign} (${p.synergyRamp!.games}/${p.synergyRamp!.need})`)
      .join(', ');
    add(`${names} still adjusting to team comms`, averageRampPenalty(ours) / RATING_PER_EDGE);
  }
  const theirRamping = theirs.filter((p) => p.synergyRamp);
  if (theirRamping.length > 0) {
    const names = theirRamping
      .map((p) => `${p.ign} (${p.synergyRamp!.games}/${p.synergyRamp!.need})`)
      .join(', ');
    add(`${foe}: ${names} still adjusting to team comms`, -averageRampPenalty(theirs) / RATING_PER_EDGE);
  }

  const roles = state.meta ? (sideRolePoints(ours, state.season) - sideRolePoints(theirs, state.season)) / RATING_PER_EDGE : 0;
  add(roles > 0 ? 'Your five suit the role meta better' : `${foe}’s five suit the role meta better`, roles);

  const [plan, theirPlan] = sides.plans ?? [];
  if (plan && theirPlan) {
    const beat = counterEdge(plan, theirPlan) - counterEdge(theirPlan, plan);
    const [winner, loser] = BEATS[plan] === theirPlan ? [plan, theirPlan] : [theirPlan, plan];
    add(`${beat > 0 ? 'Your' : `${foe}’s`} ${STYLE_NAMES[winner]} plan beat ${beat > 0 ? 'their' : 'your'} ${STYLE_NAMES[loser]}`, beat);
  }

  const mine = teamEdge(state, state.userTid, plan);
  add(styleLine(state, mine, ours, 'you'), mine.meta + mine.fit);
  add(`You have ${mine.experience} ${mine.experience === 1 ? 'season' : 'seasons'} of practice at ${STYLE_NAMES[mine.style]}`, mine.experience);
  if (playoffs) add('Rivals have studied how champions like you play', mine.studied);
  if (sides.visitor) {
    add(`${foe} came well prepared to play ${STYLE_NAMES[sides.visitor.style]}`, -sides.visitor.edge);
  } else {
    const other = teamEdge(state, sides.foeTid, theirPlan);
    add(styleLine(state, other, theirs, foe), -(other.meta + other.fit));
    add(`${foe} have ${other.experience} ${other.experience === 1 ? 'season' : 'seasons'} of practice at ${STYLE_NAMES[other.style]}`, -other.experience);
    if (playoffs) add(`You have studied how ${foe} play`, -other.studied);
  }
  const ourChoices = choiceEdge(state, state.userTid);
  const theirChoices = choiceEdge(state, sides.foeTid);
  const now = ourChoices.now - theirChoices.now;
  const foeStaff = sides.visitor ? `${foe} spent months preparing for Worlds` : `${foe}’s staff are working to win now`;
  add(now > 0 ? 'Your staff are working to win now' : foeStaff, now);
  add('You are building this season, so results come second', ourChoices.aim);
  const hold = ourChoices.hold - theirChoices.hold;
  add(hold > 0 ? 'You kept your squad together' : `${foe} kept their squad together`, hold);
  add(`You have learned from losing to ${foe}`, lessonEdge(state, sides.foeTid));

  const events = state.seasonEvents?.season === state.season ? state.seasonEvents.edges : [];
  for (const e of events) {
    const own = e.tid === state.userTid;
    const against = own ? sides.foeTid : state.userTid;
    if ((!own && e.tid !== sides.foeTid) || e.worlds) continue;
    if (e.series ? e.series !== sides.seriesId : e.vs !== undefined && e.vs !== against) continue;
    const player = [...ours, ...theirs].find((p) => p.pid === e.pid);
    if (e.pid !== undefined && !player) continue;
    const text = EVENT_LINES[e.event]?.[own ? 0 : 1];
    if (text) add(text.replace('$', player?.ign ?? ''), own ? e.value : -e.value);
  }

  if (sides.play?.bold) {
    const { right, points } = sides.play.bold;
    add(right ? `You went bold and read ${foe} right` : `You went bold and read ${foe} wrong`, points);
  }

  for (const card of sides.play?.cards ?? []) add(card.text, card.points);

  for (const { text, points } of sides.extra ?? []) add(text, points);

  for (const { text, points } of pressWhyLines(state, sides.foeTid, sides.foeId, ours)) add(text, points);

  // One player of five on a streak moves the side's average by a fifth of it
  const streak = STREAK_SIZE / 5 / RATING_PER_EDGE;
  for (const hot of [true, false]) {
    for (const own of [true, false]) {
      const names = (own ? ours : theirs).filter((p) => p.streak?.hot === hot).map((p) => p.ign);
      if (names.length === 0) continue;
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
      add(`${list}${own ? '' : ` (${foe})`} ${names.length > 1 ? 'were' : 'was'} on a ${hot ? 'hot' : 'cold'} streak`, streak * names.length * (hot === own ? 1 : -1));
    }
  }

  return lines.sort((a, b) => Math.abs(b.points) - Math.abs(a.points)).slice(0, LINES);
}
