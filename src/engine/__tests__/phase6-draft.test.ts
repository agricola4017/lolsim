import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { DraftView } from '../../views/DraftView';
import { ACADEMY_TID, getProspects } from '../academy';
import { availableRookies, draftPlayer, isYouthRound, isDraftOpen, userPick } from '../draft';
import { advancePhase, createNewLeague, signFreeAgent, simToPhaseEnd } from '../league';

const opened = withSeed(71, () => {
  let s: LeagueState = createNewLeague();
  while (s.phase !== 'FREE_AGENCY') {
    s = s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' ? simToPhaseEnd(s) : advancePhase(s);
  }
  return s;
});

describe('Rookie draft', () => {
  it('orders two rounds and stops at the user’s turn', () => {
    const { picks, next } = opened.draft!;
    expect(picks).toHaveLength(32);
    expect(new Set(picks.slice(0, 16).map((p) => p.tid)).size).toBe(16);
    expect(picks.slice(16).map((p) => p.tid)).toEqual(picks.slice(0, 16).map((p) => p.tid));
    expect(userPick(opened)?.tid).toBe(opened.userTid);
    expect(next).toBe(picks.findIndex((p) => p.tid === opened.userTid));
  });

  it('puts teams that missed the playoffs first', () => {
    const results = opened.draft!.picks.slice(0, 16).map(
      (p) => opened.teams.find((t) => t.tid === p.tid)!.history.at(-1)!.playoffResult
    );
    expect(results.slice(0, 10).every((r) => r.startsWith('Missed'))).toBe(true);
  });

  it('keeps drafted rookies out of free agency while it runs', () => {
    const pid = availableRookies(opened)[0].pid;
    expect(signFreeAgent(opened, opened.userTid, pid).ok).toBe(false);
  });

  it('lets the user pick and then finishes', () => {
    const state = withSeed(72, () => {
      let s = opened;
      while (userPick(s)) s = draftPlayer(s, (isYouthRound(userPick(s)) ? getProspects(s) : availableRookies(s))[0].pid);
      return s;
    });
    expect(isDraftOpen(state)).toBe(false);
    for (const pick of state.draft!.picks.filter((p) => p.pid !== undefined)) {
      const player = state.players.find((p) => p.pid === pick.pid)!;
      if (pick.round === 2) expect([player.tid, player.academyTid]).toEqual([ACADEMY_TID, pick.tid]);
      else expect(player.tid).toBe(pick.heldOut ? -1 : pick.tid);
    }
    expect(state.draft!.picks.filter((p) => p.tid === state.userTid && p.pid !== undefined)).toHaveLength(2);
  });

  it('is finished for the user if they advance without picking', () => {
    const after = withSeed(73, () => advancePhase(opened));
    expect(isDraftOpen(after)).toBe(false);
  });

  it('can lose a bidding war for a promising rookie', () => {
    const passed = withSeed(74, () => {
      let s = opened;
      while (userPick(s)) s = draftPlayer(s);
      return s;
    });
    const target = availableRookies(passed)[0];
    target.ratings.pot = 75;
    const outcomes = Array.from({ length: 30 }, (_, i) =>
      withSeed(100 + i, () => signFreeAgent(passed, passed.userTid, target.pid, 50))
    );
    const lost = outcomes.find((o) => !o.ok)!;
    expect(lost.error).toContain('chose');
    expect(lost.state.players.find((p) => p.pid === target.pid)!.tid).not.toBe(passed.userTid);
  });

  it('renders', () => {
    const page = renderToStaticMarkup(
      createElement(DraftView, { state: opened, onDraft: () => {}, onReleaseKid: () => {}, onSelectPlayer: () => {} })
    );
    expect(page).toContain('Your pick');
  });
});
