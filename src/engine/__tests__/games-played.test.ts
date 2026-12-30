import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RosterView } from '../../views/RosterView';
import { withSeed } from '../../utils/seededRandom';
import { LeagueState } from '../../types';
import { getPlayerDevStatus } from '../archetypes';
import { benchCredit } from '../benchLife';
import { createNewLeague, releasePlayer, signFreeAgent, simNextDay, simToPhaseEnd } from '../league';
import { clubGames, gamesOffRoster } from '../workload';

/** A season in which the user lets a starter go after a few matches and signs a replacement. */
function seasonWithAMove() {
  return withSeed(7, () => {
    let state = createNewLeague({ userTid: 0 });
    for (let i = 0; i < 6; i++) state = simNextDay(state);
    const leaver = state.players
      .filter((p) => p.tid === 0)
      .sort((a, b) => clubGames(b, state.season, 0) - clubGames(a, state.season, 0))[0];
    state = releasePlayer(state, leaver.pid, true);
    const cheap = state.players
      .filter((p) => p.tid === -1 && p.role === leaver.role)
      .sort((a, b) => a.ratings.ovr - b.ratings.ovr);
    let joiner: number | undefined;
    for (const fa of cheap) {
      const signed = signFreeAgent(state, 0, fa.pid);
      state = signed.state;
      if (signed.ok) {
        joiner = fa.pid;
        break;
      }
    }
    return { state: simToPhaseEnd(state), leaverPid: leaver.pid, joiner };
  });
}

const clubTotal = (state: LeagueState, tid: number) =>
  state.players.filter((p) => p.tid === tid).reduce((n, p) => n + clubGames(p, state.season, tid), 0) +
  gamesOffRoster(state, tid).reduce((n, x) => n + x.gp, 0);

describe('games played', () => {
  const { state, leaverPid, joiner } = seasonWithAMove();

  it('adds up to five a match for every club, starters, bench and leavers together', () => {
    expect(state.phase).toBe('PLAYOFFS');
    expect(joiner).toBeDefined();
    for (const t of state.teams) expect(clubTotal(state, t.tid)).toBe(5 * (t.wins + t.losses));
    expect(gamesOffRoster(state, 0).map((x) => x.player.pid)).toContain(leaverPid);
  });

  it('keeps playoff matches out of the regular season counts', () => {
    let later = state;
    for (let i = 0; i < 12 && later.phase === 'PLAYOFFS'; i++) later = simNextDay(later);
    expect(later.games.some((g) => g.season === state.season && g.playoffs)).toBe(true);
    for (const t of later.teams) expect(clubTotal(later, t.tid)).toBe(5 * (t.wins + t.losses));
    for (const p of later.players.filter((x) => x.tid === 0)) {
      expect(benchCredit(later, p).gp).toBe(clubGames(p, later.season, 0));
      const status = getPlayerDevStatus(p, later.season);
      const regular = p.stats.filter((s) => s.season === later.season && !s.playoffs).reduce((n, s) => n + s.gp, 0);
      expect(status.gp - status.playoffGp).toBe(regular);
    }
  });

  it('lists on the roster screen who played and has since left', () => {
    const none = () => {};
    const html = renderToStaticMarkup(
      React.createElement(RosterView, {
        state,
        selectedTid: 0,
        onSelectTid: none,
        onSelectPlayer: none,
        onComparePlayer: none,
        onSwapSlots: none,
        onReleasePlayer: none,
        onResignPlayer: none,
      })
    );
    const leaver = state.players.find((p) => p.pid === leaverPid)!;
    expect(html).toContain('not on the roster now');
    expect(html).toContain(`${leaver.ign} ${clubGames(leaver, state.season, 0)} GP`);
  });
});
