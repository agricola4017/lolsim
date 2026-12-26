import { LeagueState } from '../types';
import { getStandings, getWorldsPlaces } from './league';

/** Whether a club that is out of the playoffs still goes to Worlds, as far as can be told. */
export function worldsOutlook(state: LeagueState): 'none' | 'third' | 'missed' | 'open' {
  const places = getWorldsPlaces(state);
  if (!places.semifinalLosers.includes(state.userTid)) return 'none';
  if (places.third !== undefined) return places.third === state.userTid ? 'third' : 'missed';
  // The third place goes to whichever semifinal loser had the better season
  const order = getStandings(state).map((t) => t.tid);
  const other = state.playoffs.find((s) => s.round === 1 && s.winnerTid === undefined);
  const others = other ? [other.highSeedTid, other.lowSeedTid].filter((tid) => tid >= 0) : [];
  if (others.length < 2) return 'open';
  const above = others.filter((tid) => order.indexOf(state.userTid) < order.indexOf(tid)).length;
  return above === 2 ? 'third' : above === 0 ? 'missed' : 'open';
}
