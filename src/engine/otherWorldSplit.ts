import { LeagueState, OtherWorld } from '../types';
import { userActive } from './memories';

/** Where worlds split. Kept apart from otherWorld.ts, which needs the whole engine to play one. */

/** Seasons another world is followed for. */
const SEASONS = 3;
/** Finished worlds kept to look back on. */
const KEPT = 6;
/** A player this good is a big loss. */
const STAR_OVR = 60;
export const choiceSplit = { SEASONS, STAR_OVR };

/** The league just before the newest split, until the copy has been made from it. */
let before: { id: string; state: LeagueState } | undefined;

/** Hand over the league as it was before a split. Undefined if the app was closed since. */
export const takeBefore = (id: string): LeagueState | undefined => (before?.id === id ? before.state : undefined);
export const dropBefore = (id: string): void => {
  if (before?.id === id) before = undefined;
};

/** The world still being played, if any. There is one at a time. */
export const otherRunning = (state: LeagueState): OtherWorld | undefined => {
  const world = state.otherWorlds?.[state.otherWorlds.length - 1];
  if (!world || world.over || world.tid !== state.userTid || !userActive(state)) return undefined;
  return state.season < world.first + SEASONS ? world : undefined;
};

/**
 * Split the world at a choice of the user's, unless one is already being followed. A draft pick is a
 * smaller choice, so a trade or a departure takes over from it. Mutates `next`, not `prev`.
 */
export function splitWorld(
  prev: LeagueState,
  next: LeagueState,
  choice: { kind: OtherWorld['kind']; out: number[]; in: number[] }
): void {
  if (!userActive(next) || choice.out.length === 0) return;
  const running = otherRunning(next);
  if (running && !(running.kind === 'draft' && choice.kind !== 'draft')) return;
  const names = (pids: number[]) => pids.map((pid) => next.players.find((p) => p.pid === pid)?.ign ?? '?').join(' and ');
  const out = names(choice.out);
  // Once the playoffs are over the season is the same in both worlds
  const underway = ['PRESEASON', 'REGULAR_SEASON', 'PLAYOFFS'].includes(prev.phase);
  const id = `ow-${next.season}-${next.day}-${prev.phase}-${choice.kind}-${choice.out.join('-')}`;
  const world: OtherWorld = {
    id,
    kind: choice.kind,
    season: next.season,
    first: underway ? next.season : next.season + 1,
    tid: next.userTid,
    out: choice.out,
    in: choice.in,
    nextPid: prev.nextPid,
    label: choice.kind === 'draft' ? `You drafted ${out}` : `${out} stayed`,
    did:
      choice.kind === 'trade'
        ? `you traded ${out}${choice.in.length > 0 ? ` for ${names(choice.in)}` : ''}`
        : choice.kind === 'let_go'
          ? `you let ${out} go`
          : `you drafted ${names(choice.in)}`,
    years: [],
  };
  const earlier = (next.otherWorlds ?? []).filter((w) => w.years.length > 0);
  // Past worlds keep their results, without the squads only a mirror match needs
  next.otherWorlds = [...earlier.map((w) => ({ ...w, years: w.years.map((y) => ({ ...y, squad: undefined })) })), world].slice(-KEPT);
  before = { id, state: prev };
}
