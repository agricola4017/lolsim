import { ACADEMY_TID, callUpProblem } from '../engine/academy';
import { buyoutProblem } from '../engine/buyouts';
import { isCornerstone } from '../engine/decisions';
import { ABROAD_TID } from '../engine/transfers';
import { LeagueState, ROLES } from '../types';
import { PlayerAction } from '../components/PlayerActions';

export interface PlayerActionHandlers {
  closeQuickScout: () => void;
  navigate: (target: string) => void;
  resignPlayer: (pid: number) => void;
  swapSlots: (tid: number, pidA: number, pidB: number) => void;
  releasePlayer: (pid: number) => void;
  tradeFor: (partnerTid: number) => void;
  callUp: (pid: number) => void;
  recallLoan?: (pid: number) => void;
}

/** What can be done with a player, by whose player they are. */
export function buildPlayerActions(
  state: LeagueState,
  pid: number,
  handlers: PlayerActionHandlers
): PlayerAction[] {
  const p = state.players.find((x) => x.pid === pid);
  if (!p || state.settings.spectatorMode || state.owner?.jobOffers) return [];
  const tid = state.userTid;
  const go = (target: string) => () => {
    handlers.closeQuickScout();
    handlers.navigate(target);
  };

  if (p.tid === tid) {
    const starter = state.players.find((x) => x.tid === tid && x.rosterSlot === ROLES.indexOf(p.role));
    const list: PlayerAction[] = [];
    if (state.phase === 'RESIGNING' && p.contract.exp <= state.season) {
      list.push({ label: 'Re-sign', primary: true, run: () => handlers.resignPlayer(pid) });
    }
    if (p.rosterSlot >= 5 && starter) {
      list.push({
        label: `Start over ${starter.ign}`,
        run: () => handlers.swapSlots(tid, pid, starter.pid),
      });
    }
    list.push({ label: 'Growth', run: go(`roster/${tid}/dev`) });
    list.push({
      label: 'Release',
      confirm: `Release ${p.ign}?`,
      problem:
        isCornerstone(state, p) && !state.settings.enabled
          ? `Your cornerstone until the end of season ${p.cornerstone!.until}`
          : undefined,
      run: () => handlers.releasePlayer(pid),
    });
    return list;
  }
  if (p.tid >= 0) {
    return [
      {
        label: 'Trade for',
        primary: true,
        run: () => {
          handlers.closeQuickScout();
          handlers.tradeFor(p.tid);
        },
      },
      ...(buyoutProblem(state, tid, pid) ? [] : [{ label: 'Buy out', run: go('trade') }]),
    ];
  }
  if (p.tid === -1) return [{ label: 'Sign as a free agent', primary: true, run: go('free_agents') }];
  if (p.tid === ABROAD_TID) {
    const club = state.internationalRivals?.find((r) => r.id === p.abroadClubId);
    const list: PlayerAction[] = [];
    if (club) list.push({ label: `Open ${club.name}`, primary: true, run: go(`world/${club.id}`) });
    if (state.phase === 'FREE_AGENCY') {
      list.push({ label: 'Winter Market', run: go('world/transfers') });
    }
    return list;
  }
  if (p.tid === ACADEMY_TID && p.academyTid === tid) {
    return [
      { label: 'Call up', primary: true, problem: callUpProblem(state, p), run: () => handlers.callUp(pid) },
      ...(p.loan && handlers.recallLoan
        ? [{ label: 'Recall from loan', run: () => handlers.recallLoan!(pid) }]
        : []),
    ];
  }
  if (p.tid === ACADEMY_TID && p.academyTid === undefined) {
    return [{ label: 'Draft board', run: go('draft') }];
  }
  return [];
}
