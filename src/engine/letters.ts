import { HopeKind, LeagueState, Player } from '../types';
import { bequeath } from './heirlooms';
import { userActive } from './memories';

/**
 * In their first season with the user a player writes down what they hope for. It is sealed until
 * they retire, then opened beside what happened.
 */

const HOPES: Record<HopeKind, string> = {
  title: 'I want to lift the trophy at least once.',
  title_friends: 'I want to win one with people I like.',
  allleague: 'I want to be named All-League, so nobody can say I just filled a seat.',
  stay: 'I want this to be the last club I play for.',
  worlds: 'I want to play on the Worlds stage.',
  starter: 'I want to play, every week, for a long time. A hundred games at least.',
};
const KINDS = Object.keys(HOPES) as HopeKind[];

export const LETTER_SEALED = 'Sealed until they retire.';

/** Write the letters of everyone new to the user's club. Mutates the state. */
export function writeLetters(state: LeagueState): void {
  if (!userActive(state)) return;
  for (const p of state.players) {
    if (p.tid !== state.userTid || p.letter) continue;
    const hope = KINDS[(Math.imul(p.pid + 17, 2654435761) >>> 4) % KINDS.length];
    p.letter = { season: state.season, tid: state.userTid, hope, text: HOPES[hope] };
  }
}

const titles = (p: Player) => p.awards.filter((a) => a.type === 'Champion');

function granted(state: LeagueState, p: Player, hope: HopeKind, tid: number): boolean {
  switch (hope) {
    case 'title':
      return titles(p).length > 0;
    case 'title_friends':
      // With people they liked: a title at this club, and nothing held against it
      return titles(p).some((a) => a.tid === tid) && !(p.memories ?? []).some((m) => m.tid === tid && !m.good);
    case 'allleague':
      return p.awards.some((a) => a.type.includes('All-League'));
    case 'stay': {
      const last = [...p.stats].sort((a, b) => b.season - a.season)[0];
      return last?.tid === tid;
    }
    case 'worlds':
      return [...(state.worldsHistory ?? []), ...(state.worlds ? [state.worlds] : [])].some((w) =>
        w.participants.some((t) => t.rosterPids?.includes(p.pid) || t.starters.some((s) => s.pid === p.pid))
      );
    case 'starter':
      return p.stats.reduce((sum, s) => sum + s.gp, 0) >= 100;
  }
}

/** Open the letter of anyone who has just retired. Mutates the state. */
export function openLetters(state: LeagueState): void {
  if (!userActive(state)) return;
  for (const p of state.players) {
    if (p.tid !== -2 || p.retiredYear !== state.season || !p.letter) continue;
    if (state.openedLetters?.some((l) => l.pid === p.pid && l.season === state.season)) continue;
    const { hope, tid, season, text } = p.letter;
    const yes = granted(state, p, hope, tid);
    const seasons = new Set(p.stats.map((s) => s.season)).size;
    const rings = titles(p).length;
    const allLeague = p.awards.filter((a) => a.type.includes('All-League')).length;
    const career = `Retired at ${p.age} after ${seasons} ${seasons === 1 ? 'season' : 'seasons'}, with ${rings} ${
      rings === 1 ? 'title' : 'titles'
    } and ${allLeague} All-League ${allLeague === 1 ? 'team' : 'teams'}.`;
    (state.openedLetters ??= []).push({
      pid: p.pid,
      ign: p.ign,
      season: state.season,
      written: season,
      text,
      happened: `${career} ${yes ? 'They got what they asked for.' : 'It never happened.'}`,
      granted: yes,
    });
    const withYou = new Set(p.stats.filter((s) => s.tid === state.userTid).map((s) => s.season)).size;
    if (withYou >= 2 || yes) bequeath(state, p);
  }
}
