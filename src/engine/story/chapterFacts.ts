import { LeagueState, Player, TeamSeasonHistory } from '../../types';
import { paidThisSeason } from '../progression';

/** The smallest mid-season rise worth remembering. */
const RISE = 2;

/** What chapters need from a season that won't be readable later. Call once the playoffs are over. */
export function chapterFacts(
  state: LeagueState,
  tid: number,
  starters: Player[]
): Pick<TeamSeasonHistory, 'meetings' | 'homegrown' | 'risers'> {
  const meetings = state.playoffs.flatMap((s) => {
    if (s.winnerTid === undefined || (s.highSeedTid !== tid && s.lowSeedTid !== tid)) return [];
    return [{ tid: s.highSeedTid === tid ? s.lowSeedTid : s.highSeedTid, won: s.winnerTid === tid }];
  });
  const homegrown = starters.filter((p) => p.homegrownTid === tid).map((p) => p.pid);
  const risers = state.players
    .filter((p) => p.tid === tid)
    .map((p) => ({ pid: p.pid, delta: paidThisSeason(state, p) }))
    .filter((r) => r.delta >= RISE);
  return {
    ...(meetings.length ? { meetings } : {}),
    ...(homegrown.length ? { homegrown } : {}),
    ...(risers.length ? { risers } : {}),
  };
}
