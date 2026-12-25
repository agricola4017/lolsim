import { LeagueState, Mystery, MysteryKind, Player } from '../types';
import { withSeed } from '../utils/seededRandom';
import { cloneState } from './cloneState';
import { remember, userActive } from './memories';

/**
 * Once a season something is wrong in the team house. The user gets three clues, each true of the
 * player behind it and checkable on the profiles, and one conversation. Together the clues fit only
 * one of the suspects. Leaving it alone, or simming past it, costs nothing.
 */

const SUSPECTS = 4;
const CLUES = 3;
/** The match day it surfaces falls in this range. */
const FIRST_DAY = 7;
const DAY_SPREAD = 8;
/** Matches a hot or cold run lasts afterwards. */
const AFTERMATH = 4;

export const MYSTERIES: Record<MysteryKind, { title: string; opening: string; question: string }> = {
  burnout: {
    title: 'Someone is burnt out',
    opening: 'Scrims have been flat all week, and the coaches think one player is running on empty.',
    question: 'Who do you sit down with?',
  },
  leak: {
    title: 'Someone is leaking drafts',
    opening: 'Two opponents in a row banned exactly what you practised in private.',
    question: 'Who do you call into the office?',
  },
  rival: {
    title: 'Someone is talking to a rival',
    opening: 'An analyst heard that one of yours has been taking calls from another club.',
    question: 'Who do you ask about it?',
  },
};

interface Fact {
  /** Reads after “The one you want ”. */
  text: string;
  fits: (p: Player) => boolean;
}

const gamesThisSeason = (state: LeagueState, p: Player) =>
  p.stats.filter((s) => s.season === state.season && !s.playoffs).reduce((n, s) => n + s.gp, 0);

/** Statements a user can check from the roster and player pages. */
export function facts(state: LeagueState): Fact[] {
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  const played = team.wins + team.losses;
  const has = (p: Player, good: boolean) => Boolean(p.memories?.some((m) => m.tid === state.userTid && m.good === good));
  return [
    { text: 'has a contract that runs out this season', fits: (p) => p.contract.exp <= state.season },
    { text: 'is signed beyond this season', fits: (p) => p.contract.exp > state.season },
    { text: 'is 21 or younger', fits: (p) => p.age <= 21 },
    { text: 'is at least 22', fits: (p) => p.age >= 22 },
    { text: 'is in the starting five', fits: (p) => p.rosterSlot < 5 },
    { text: 'has been coming off the bench', fits: (p) => p.rosterSlot >= 5 },
    { text: 'plays top, jungle or mid', fits: (p) => p.role === 'TOP' || p.role === 'JGL' || p.role === 'MID' },
    { text: 'plays in the bottom lane, as bot or support', fits: (p) => p.role === 'ADC' || p.role === 'SUP' },
    { text: 'has played every match this season', fits: (p) => played > 0 && gamesThisSeason(state, p) >= played },
    { text: 'has missed at least one match this season', fits: (p) => gamesThisSeason(state, p) < played },
    { text: `earns less than $${median(state)}K`, fits: (p) => p.contract.amount < median(state) },
    { text: `earns $${median(state)}K or more`, fits: (p) => p.contract.amount >= median(state) },
    { text: 'remembers something they hold against you', fits: (p) => has(p, false) },
    { text: 'remembers something you did right by them', fits: (p) => has(p, true) },
  ];
}

function median(state: LeagueState): number {
  const pay = state.players.filter((p) => p.tid === state.userTid).map((p) => p.contract.amount).sort((a, b) => a - b);
  return pay[Math.floor(pay.length / 2)] ?? 0;
}

/** How likely each player is to be behind it, from what is true about them. */
function motive(state: LeagueState, kind: MysteryKind, p: Player): number {
  const grudge = p.memories?.some((m) => m.tid === state.userTid && !m.good) ? 3 : 0;
  const unhappy = (p.happiness ?? 65) < 55 ? 2 : 0;
  if (kind === 'burnout') return 1 + (p.rosterSlot < 5 ? 2 : 0) + (p.traits?.some((t) => t.id === 'burnout') ? 4 : 0);
  if (kind === 'leak') return 1 + grudge + unhappy + (p.rosterSlot >= 5 ? 2 : 0);
  return 1 + grudge + unhappy + (p.contract.exp <= state.season ? 3 : 0);
}

function pickWeighted<T>(list: T[], weight: (item: T) => number): T {
  let roll = Math.random() * list.reduce((sum, item) => sum + weight(item), 0);
  return list.find((item) => (roll -= weight(item)) <= 0) ?? list[list.length - 1];
}

function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Three true statements about the culprit that together rule everyone else out. */
function cluesFor(all: Fact[], culprit: Player, others: Player[]): string[] | undefined {
  let left = others;
  let pool = shuffle(all.filter((f) => f.fits(culprit) && others.some((p) => !f.fits(p))));
  const chosen: Fact[] = [];
  while (chosen.length < CLUES && pool.length > 0) {
    // Narrow things down a little at a time, so no single clue gives it away
    const ruledOut = (f: Fact) => left.filter((p) => !f.fits(p)).length;
    const useful = pool.filter((f) => ruledOut(f) > 0);
    const needed = Math.ceil(left.length / (CLUES - chosen.length));
    const next = useful.find((f) => ruledOut(f) === needed) ?? useful.sort((a, b) => ruledOut(b) - ruledOut(a))[0] ?? pool[0];
    chosen.push(next);
    left = left.filter((p) => next.fits(p));
    pool = pool.filter((f) => f !== next);
  }
  if (left.length > 0 || chosen.length < CLUES) return undefined;
  return shuffle(chosen).map((f) => `The one you want ${f.text}.`);
}

/** Call after a match day. Mutates the state. */
export function openMystery(state: LeagueState): void {
  if (!userActive(state) || state.mystery?.season === state.season) return;
  const seed = Math.imul(state.season * 977 + state.userTid, 2654435761) >>> 0;
  if (state.day < FIRST_DAY + (seed % DAY_SPREAD)) return;
  const roster = state.players.filter((p) => p.tid === state.userTid);
  if (roster.length < SUSPECTS) return;

  state.mystery = withSeed(seed, () => {
    const kinds = Object.keys(MYSTERIES) as MysteryKind[];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const all = facts(state);
    for (let attempt = 0; attempt < 30; attempt++) {
      const culprit = pickWeighted(roster, (p) => motive(state, kind, p));
      const others = shuffle(roster.filter((p) => p.pid !== culprit.pid)).slice(0, SUSPECTS - 1);
      const clues = cluesFor(all, culprit, others);
      if (!clues) continue;
      return { season: state.season, kind, culprit: culprit.pid, suspects: shuffle([culprit, ...others]).map((p) => p.pid), clues };
    }
    return undefined;
  });
}

/** The mystery still waiting on the user, if every suspect is still around. */
export function openCase(state: LeagueState): Mystery | undefined {
  const m = state.mystery;
  if (!m || m.season !== state.season || state.phase !== 'REGULAR_SEASON') return undefined;
  return m.suspects.every((pid) => state.players.some((p) => p.pid === pid && p.tid === state.userTid)) ? m : undefined;
}

const ACCUSED: Record<MysteryKind, string> = {
  burnout: 'You told me I looked finished',
  leak: 'You accused me of leaking drafts',
  rival: 'You accused me of going behind your back',
};
const CAUGHT: Record<MysteryKind, string> = {
  burnout: 'You saw I was burnt out before I said it',
  leak: 'You heard me out about the drafts and kept me',
  rival: 'You asked me to my face, and then asked me to stay',
};
const UNHEARD: Record<MysteryKind, string> = {
  burnout: 'I was running on empty and you never noticed',
  leak: 'You let me keep sending those drafts out',
  rival: 'Another club called and you never asked why I answered',
};

/** The one conversation. With no player, the user lets it be and nothing happens. */
export function confront(state: LeagueState, pid?: number): LeagueState {
  const current = openCase(state);
  if (!current || current.result) return state;
  if (pid !== undefined && !current.suspects.includes(pid)) return state;
  const next = cloneState(state);
  const mystery = next.mystery!;
  if (pid === undefined) {
    mystery.result = 'You let it be. The week passes.';
    return next;
  }
  const accused = next.players.find((p) => p.pid === pid)!;
  const culprit = next.players.find((p) => p.pid === mystery.culprit)!;
  const { kind, season } = mystery;

  if (accused.pid === culprit.pid) {
    culprit.streak = { hot: true, left: AFTERMATH };
    culprit.happiness = Math.min(100, (culprit.happiness ?? 65) + 10);
    remember(next, culprit, { id: `case-${season}-${culprit.pid}`, good: true, weight: 3, text: `${CAUGHT[kind]} (${season}).` });
    mystery.result = `It was ${culprit.ign}. You talk for an hour, and ${culprit.ign} comes out of it ready to play.`;
    return next;
  }

  accused.happiness = Math.max(0, (accused.happiness ?? 65) - 12);
  remember(next, accused, { id: `case-${season}-${accused.pid}`, good: false, weight: 2, text: `${ACCUSED[kind]} (${season}). It wasn’t me.` });
  culprit.streak = { hot: false, left: AFTERMATH };
  remember(next, culprit, { id: `case-${season}-${culprit.pid}`, good: false, weight: 2, text: `${UNHEARD[kind]} (${season}).` });
  mystery.result = `It wasn’t ${accused.ign}, and they won’t forget being asked. It was ${culprit.ign}, who is still struggling.`;
  return next;
}
