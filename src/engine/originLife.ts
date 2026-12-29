import { LeagueState, OriginArea, Player } from '../types';
import { cloneState } from './cloneState';
import { cheerUp, userActive } from './memories';
import { Wheel } from './wheel';
import { ORIGIN_AREAS, originSheet } from './origin';

/**
 * What happens around an Origin Run beyond the cards: the shape the child is taking, the friend they
 * grew up with, and a diary through their first pro season.
 */

const LEANS: Record<string, OriginArea[]> = {
  'r:TOP': ['laning', 'nerve'],
  'r:JGL': ['sense', 'sense'],
  'r:MID': ['mechanics', 'laning'],
  'r:ADC': ['mechanics', 'fights'],
  'r:SUP': ['sense', 'fights'],
  'c:Fighter': ['fights'],
  'c:Mage': ['sense'],
  'c:Assassin': ['mechanics'],
  'c:Tank': ['nerve', 'fights'],
  'c:Marksman': ['laning'],
  'c:Support': ['sense'],
  't:clutch': ['nerve'],
  't:closer': ['nerve'],
  't:playoff_riser': ['nerve'],
  't:comeback_king': ['nerve'],
  't:iron_man': ['nerve'],
  't:metronome': ['nerve'],
  't:quick_study': ['sense'],
  't:overthinker': ['sense'],
  't:trendsetter': ['sense'],
  't:early_demon': ['laning'],
  't:practice_hero': ['laning'],
  't:gamer': ['mechanics'],
  't:locker_room_glue': ['fights'],
};

/** The five areas as the child's days have leaned them. A picture of who they are, not of how good. */
export function originShape(state: LeagueState): Wheel | undefined {
  const sheet = originSheet(state);
  if (!sheet || sheet.story.length === 0) return undefined;
  const areas = Object.keys(ORIGIN_AREAS) as OriginArea[];
  const count = new Map<OriginArea, number>();
  for (const [tag, times] of Object.entries(sheet.leans)) {
    for (const area of LEANS[tag] ?? []) count.set(area, (count.get(area) ?? 0) + times);
  }
  const build = state.originRun?.build;
  const values = areas.map((a) => {
    const bent = (build?.strength === a ? 20 : 0) - (build?.weakness === a ? 20 : 0);
    return Math.max(10, Math.min(100, 30 + (count.get(a) ?? 0) * 12 + bent));
  });
  return { axes: areas.map((a) => ORIGIN_AREAS[a].label), values, mode: 'ratings' };
}

export interface FriendRecord {
  friend: Player;
  /** Matches on opposite sides: the player's wins and losses. */
  wins: number;
  losses: number;
  /** Matches on the same side. */
  together: number;
}

/** How two children who grew up together have done against and beside each other. */
export function friendRecord(state: LeagueState, p: Player): FriendRecord | undefined {
  const friend = state.players.find(
    (x) => x.pid !== p.pid && (x.pid === p.origin?.friendPid || x.origin?.friendPid === p.pid)
  );
  if (!friend) return undefined;
  let wins = 0;
  let losses = 0;
  let together = 0;
  for (const g of state.games) {
    const sides = [g.blue, g.red];
    const mine = sides.find((b) => b.players.some((x) => x.pid === p.pid));
    const theirs = sides.find((b) => b.players.some((x) => x.pid === friend.pid));
    if (!mine || !theirs) continue;
    if (mine === theirs) together++;
    else if (g.winnerTid === mine.tid) wins++;
    else losses++;
  }
  return { friend, wins, losses, together };
}

/** Match days of the first season when the child writes home. */
export const DIARY_DAYS = [3, 9, 16];

interface DiaryCard {
  time: string;
  scene: (ign: string, veteran: string) => string;
  choices: [{ label: string; line: string; mood: number }, { label: string; line: string; mood: number }];
}

export const DIARY: DiaryCard[] = [
  {
    time: 'First weeks',
    scene: (ign) => `${ign} writes late at night: “My hands won’t stop shaking before matches.”`,
    choices: [
      { label: 'Everyone’s hands shake', line: 'You said everyone’s hands shake. They slept.', mood: 8 },
      { label: 'Go over your replays', line: 'You sent them to the replays. They studied till two.', mood: 3 },
    ],
  },
  {
    time: 'Settling in',
    scene: (ign, veteran) => `${veteran} has started saving ${ign} a seat at lunch, and ${ign} isn’t sure why.`,
    choices: [
      { label: 'Take the seat', line: 'They took the seat, and found someone to ask.', mood: 7 },
      { label: 'Earn it first', line: 'They ate alone another month, then earned it.', mood: 2 },
    ],
  },
  {
    time: 'The big one',
    scene: (ign) => `${ign}’s first match that really matters is coming. They want to know how to play it.`,
    choices: [
      { label: 'Play your own game', line: 'You told them to play their own game.', mood: 5 },
      { label: 'Trust your captain', line: 'You told them to trust the captain.', mood: 5 },
    ],
  },
];

export interface DueDiary {
  player: Player;
  card: DiaryCard;
  veteran: string;
}

/** The diary page waiting on the user, if their child is in a first season and has written. */
export function dueDiary(state: LeagueState): DueDiary | undefined {
  if (!userActive(state) || state.phase !== 'REGULAR_SEASON') return undefined;
  const player = state.players.find((p) => p.origin && p.origin.season + 1 === state.season && p.tid >= 0);
  if (!player) return undefined;
  const read = player.origin!.diary?.length ?? 0;
  if (read >= DIARY.length || state.day < DIARY_DAYS[read]) return undefined;
  const veteran = state.players
    .filter((p) => p.tid === player.tid && p.pid !== player.pid)
    .sort((a, b) => b.age - a.age)[0];
  return { player, card: DIARY[read], veteran: veteran?.ign ?? 'A veteran' };
}

export function answerDiary(state: LeagueState, choice: 0 | 1): LeagueState {
  const next = cloneState(state);
  const due = dueDiary(next);
  if (!due) return state;
  const picked = due.card.choices[choice];
  const origin = due.player.origin!;
  origin.diary = [...(origin.diary ?? []), picked.line];
  cheerUp(due.player, picked.mood);
  return next;
}
