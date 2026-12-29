import { LeagueState, Player } from '../types';
import { isDraftOpen } from './draft';
import { domesticListings, listedProblem, listFee } from './listings';
import { askingPrice } from './storyline';
import { abroadTargets, abroadTransferProblem } from './transfers';

/**
 * Everyone who can be had right now, in one list: free agents, players a domestic club has put up for
 * buyout, and starters abroad with a buyout fee.
 */
export type MarketKind = 'free' | 'listed' | 'abroad';

export interface MarketEntry {
  player: Player;
  kind: MarketKind;
  /** The selling club: its id abroad, and its short name for the list. */
  clubId?: string;
  club?: string;
  league?: string;
  /** Buyout fee, 0 for a free agent. */
  fee: number;
  salary: number;
  years: number;
  /** Why the user can't buy them out now. Free agents are checked when signed. */
  problem?: string;
}

/** Buyouts on offer, abroad and at home. Empty outside free agency. */
export function buyoutEntries(state: LeagueState): MarketEntry[] {
  if (state.phase !== 'FREE_AGENCY') return [];
  const home: MarketEntry[] = domesticListings(state).map((player) => ({
    player,
    kind: 'listed',
    club: state.teams.find((t) => t.tid === player.tid)?.abbrev,
    fee: listFee(state, player),
    salary: player.contract.amount,
    years: Math.max(1, player.contract.exp - state.season),
    problem: listedProblem(state, state.userTid, player.pid),
  }));
  const abroad: MarketEntry[] = abroadTargets(state)
    .filter((t) => t.available)
    .map((t) => ({
      player: t.player,
      kind: 'abroad',
      clubId: t.club.id,
      club: t.club.abbrev,
      league: t.league,
      fee: t.fee,
      salary: t.demand.amount,
      years: t.demand.years,
      problem: abroadTransferProblem(state, state.userTid, t.club.id, t.player.pid),
    }));
  return [...home, ...abroad];
}

export function freeEntries(state: LeagueState): MarketEntry[] {
  return state.players
    .filter((p) => p.tid === -1)
    .map((player) => {
      const demand = askingPrice(state, player);
      return { player, kind: 'free', fee: 0, salary: demand.amount, years: demand.years };
    });
}

export function marketEntries(state: LeagueState): MarketEntry[] {
  // Players in an unfinished rookie draft can't be signed yet
  const drafted = new Set(isDraftOpen(state) && state.phase === 'FREE_AGENCY' ? state.draft!.pool : []);
  return [...freeEntries(state).filter((e) => !drafted.has(e.player.pid)), ...buyoutEntries(state)];
}

/** A player by id, including starters abroad, who aren't in the league's own list. */
export function findAnyPlayer(state: LeagueState, pid: number): Player | undefined {
  return (
    state.players.find((p) => p.pid === pid) ??
    state.internationalRivals?.flatMap((r) => r.starters).find((p) => p.pid === pid)
  );
}
