import { LeagueState, Player } from '../types';
import { isYouthRound } from './draft';

/** Looking back on a draft: who you took, who you passed over, and what became of them. */

/** Seasons before a class is worth judging. */
export const JUDGE_AFTER = 3;

export interface LookBackRow {
  /** Place in the draft. Unknown for drafts from before they were kept. */
  pick?: number;
  tid: number;
  player: Player;
  mine: boolean;
  /** Taken after your first pick, so you could have had them. */
  passedOver: boolean;
  then: number;
}

export interface LookBack {
  /** The season the class first played. */
  season: number;
  played: number;
  rows: LookBackRow[];
  verdict: string;
}

/** Seasons this class has finished. */
const seasonsPlayed = (state: LeagueState, first: number) =>
  state.season - first + (state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY' ? 1 : 0);

function verdictOf(rows: LookBackRow[]): string {
  const mine = rows.filter((r) => r.mine);
  if (mine.length === 0) return 'You took nobody in the first round.';
  const best = (all: LookBackRow[]) => all.reduce((a, b) => (b.player.peakOvr > a.player.peakOvr ? b : a));
  const top = best(mine);
  const passed = rows.filter((r) => r.passedOver);
  if (passed.length === 0) return `${top.player.ign} was the last pick of the round.`;
  const missed = best(passed);
  const gap = missed.player.peakOvr - top.player.peakOvr;
  if (gap <= 0) return `You got it right. Nobody taken after ${top.player.ign} has been better, at a peak of ${top.player.peakOvr} OVR.`;
  if (gap <= 3) return `Close call. ${missed.player.ign} has peaked at ${missed.player.peakOvr} OVR, and ${top.player.ign} at ${top.player.peakOvr}.`;
  return `${missed.player.ign} is the one that got away: a peak of ${missed.player.peakOvr} OVR, against ${top.player.peakOvr} for ${top.player.ign}.`;
}

/** Every first round on record whose class has played a season, the newest first. */
export function listLookBacks(state: LeagueState): LookBack[] {
  const byPid = new Map(state.players.map((p) => [p.pid, p]));
  const found = new Map<number, { pick?: number; tid: number; pid: number }[]>();
  // Drafts from before they were kept can still be read from the news
  for (const e of state.events) {
    if (e.pids?.length !== 1 || !e.tids || e.id !== `draft-${e.season}-${e.pids[0]}` || !e.text.includes(' drafted ')) continue;
    found.set(e.season, [...(found.get(e.season) ?? []), { tid: e.tids[0], pid: e.pids[0] }]);
  }
  for (const d of [...(state.draftLog ?? []), ...(state.draft ? [state.draft] : [])]) {
    found.set(
      d.season,
      d.picks.flatMap((p, i) => (p.pid === undefined || p.heldOut || isYouthRound(p) ? [] : [{ pick: i + 1, tid: p.tid, pid: p.pid }]))
    );
  }
  return [...found]
    .map(([year, picks]) => {
      const first = year + 1;
      const firstMine = picks.findIndex((p) => p.tid === state.userTid);
      const rows = picks.flatMap((p, i): LookBackRow[] => {
        const player = byPid.get(p.pid);
        if (!player) return [];
        const mine = p.tid === state.userTid;
        const debut = player.ratingsHistory.find((r) => r.season === first) ?? player.ratingsHistory[0] ?? player.ratings;
        return [{ ...p, player, mine, passedOver: !mine && firstMine >= 0 && i > firstMine, then: debut.ovr }];
      });
      return { season: first, played: seasonsPlayed(state, first), rows, verdict: verdictOf(rows) };
    })
    .filter((l) => l.played >= 1 && l.rows.length > 0)
    .sort((a, b) => b.season - a.season);
}

/** The class that has just finished its third season, for the offseason. */
export function dueLookBack(state: LeagueState): LookBack | undefined {
  if (!['RESIGNING', 'FREE_AGENCY', 'PRESEASON'].includes(state.phase)) return undefined;
  return listLookBacks(state).find((l) => l.played === JUDGE_AFTER && l.rows.some((r) => r.mine));
}
