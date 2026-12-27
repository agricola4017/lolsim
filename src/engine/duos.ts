import { GameRecord, LeagueState, Player, TimelineEvent } from '../types';
import { remember } from './memories';
import { inheritedPlay } from './round2/playbook';
import { sameClass } from './round2/upgrades';

/**
 * Teammates who go through enough together become a duo and invent a named play. The play lives only
 * while both are on the same team.
 */

/** Shared matches needed, with playoff games counting double and deciders four times. */
export const DUO_BOND = 40;

const FIRST = ['Midnight', 'Paper', 'Glass', 'Thunder', 'Velvet', 'Iron', 'Phantom', 'Sunset', 'Quiet', 'Neon',
  'Frozen', 'Lantern', 'Copper', 'Hollow', 'Scarlet', 'Lucky', 'Double', 'Second', 'Northern', 'Last'];
const SECOND = ['Dive', 'Lantern', 'Handshake', 'Door', 'Waltz', 'Trap', 'Knock', 'Encore', 'Flank', 'Promise',
  'Curtain', 'Ambush', 'Relay', 'Heist', 'Detour', 'Signal', 'Gambit', 'Echo', 'Switch', 'Parade'];

export const bondKey = (a: number, b: number) => `${Math.min(a, b)}-${Math.max(a, b)}`;

function playName(a: number, b: number, season: number): string {
  const n = Math.imul(a * 7919 + b * 104729 + season, 2654435761) >>> 0;
  return `${FIRST[n % FIRST.length]} ${SECOND[(n >>> 8) % SECOND.length]}`;
}

/** Count a match towards every pair who started it together, and form duos that are ready. */
export function recordBonds(state: LeagueState, game: GameRecord, players: Map<number, Player>): void {
  const decider = game.playoffs && (game.gameNumber ?? 0) >= 5;
  const worth = decider ? 4 : game.playoffs ? 2 : 1;
  for (const box of [game.blue, game.red]) {
    const team = state.teams.find((t) => t.tid === box.tid);
    if (!team) continue;
    const squad = box.players.flatMap((b) => players.get(b.pid) ?? []);
    team.bonds ??= {};
    for (let i = 0; i < squad.length; i++) {
      for (let j = i + 1; j < squad.length; j++) {
        const [a, b] = [squad[i], squad[j]];
        const key = bondKey(a.pid, b.pid);
        // Winning together counts for a little more
        // A class that came up together knows each other already
        const closeness = sameClass(state, a.pid, b.pid) ? 1.25 : 1;
        const comms = a.synergyRamp || b.synergyRamp ? 0.5 : 1;
        team.bonds[key] = (team.bonds[key] ?? 0) + (worth + (box.won ? 0.25 : 0)) * closeness * comms;
        if (team.bonds[key] >= DUO_BOND && !a.duo && !b.duo) formDuo(state, a, b);
      }
    }
  }
}

function formDuo(state: LeagueState, a: Player, b: Player): void {
  // One duo a team, so it stays something special
  if (state.players.some((p) => p.tid === a.tid && p.duo)) return;
  const old = inheritedPlay(state, a, b);
  const play = old?.play ?? playName(a.pid, b.pid, state.season);
  a.duo = { pid: b.pid, ign: b.ign, play };
  b.duo = { pid: a.pid, ign: a.ign, play };
  const ev: TimelineEvent = {
    id: `duo-${state.season}-${a.pid}-${b.pid}`,
    season: state.season,
    day: state.day,
    type: 'feat',
    text: old
      ? `${a.ign} and ${b.ign} have learned the ${play}, first run by ${old.from}.`
      : `${a.ign} and ${b.ign} have a play of their own now: the ${play}.`,
    pids: [a.pid, b.pid],
    tids: [a.tid],
  };
  a.storyline.push(ev);
  b.storyline.push(ev);
  if (a.tid !== state.userTid) return;
  state.events.push(ev);
  for (const [me, other] of [[a, b], [b, a]]) {
    remember(state, me, {
      id: `duo-${state.season}-${me.pid}-${other.pid}`,
      good: true,
      weight: 2,
      about: other.pid,
      text: `${other.ign} and I found the ${play} (${state.season}).`,
    });
  }
}

/** End duos whose players are no longer teammates, and forget the bonds of those who left. */
export function settleDuos(state: LeagueState): void {
  const byPid = new Map(state.players.map((p) => [p.pid, p]));
  for (const a of state.players) {
    if (!a.duo) continue;
    const b = byPid.get(a.duo.pid);
    if (b && a.tid >= 0 && a.tid === b.tid) continue;
    const { play } = a.duo;
    delete a.duo;
    if (b?.duo?.pid === a.pid) delete b.duo;
    if (!b) continue;
    for (const [me, gone] of [[a, b], [b, a]]) {
      if (me.tid !== state.userTid) continue;
      remember(state, me, {
        id: `duobroken-${state.season}-${me.pid}-${gone.pid}`,
        good: false,
        weight: 3,
        about: gone.pid,
        text: `The ${play} ended when ${gone.ign} left (${state.season}).`,
      });
    }
  }
}

/** The duo in a starting five, if both halves of one are playing. */
export function duoIn(starters: Player[]): [Player, Player] | undefined {
  for (const a of starters) {
    const b = a.duo && starters.find((p) => p.pid === a.duo!.pid);
    if (b) return [a, b];
  }
  return undefined;
}
