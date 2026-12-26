import { describe, expect, it } from 'vitest';
import { calcTradeValue } from '../aiStrategy';
import { MAX_CARRIED, payBudgetIncome } from '../budget';
import { advancePhase, createNewLeague, evaluateTrade, signFreeAgent } from '../league';
import { payQuestReward } from '../quests';
import {
  answerCompetitiveOffer,
  offersCompetitive,
  rivalInterest,
  rivalsAnswer,
  rivalSignings,
  rivalsGoFirst,
} from '../rivalClubs';
import { hydrateLeague } from '../storage';
import { LeagueState, Player, RivalryQuest } from '../../types';

/** A league whose free agency has just opened, with money to spend and one star nobody has. */
function market(competitive = true): { state: LeagueState; star: Player } {
  const state = createNewLeague({ competitive });
  state.phase = 'FREE_AGENCY';
  for (const t of state.teams) t.cash = 9000;
  const star = state.players.filter((p) => p.tid === -1).sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
  star.age = 22;
  star.ratings.ovr = 80;
  return { state, star };
}
const sizes = (state: LeagueState) => state.teams.map((t) => state.players.filter((p) => p.tid === t.tid).length);

describe('Competitive rivals', () => {
  it('lets every rival sign one player when the user signs someone', () => {
    const { state, star } = market();
    const mine = state.players.find((p) => p.tid === -1 && p.pid !== star.pid)!;
    const res = signFreeAgent(state, state.userTid, mine.pid);
    expect(res.ok).toBe(true);
    const moves = rivalSignings(res.state);
    expect(moves.length).toBeGreaterThan(0);
    const clubs = moves.map((e) => e.tids![0]);
    expect(new Set(clubs).size).toBe(clubs.length);
    expect(clubs).not.toContain(state.userTid);
    expect(res.state.players.find((p) => p.pid === star.pid)!.tid).toBeGreaterThanOrEqual(0);
    expect(res.state.players.find((p) => p.pid === mine.pid)!.tid).toBe(state.userTid);
    expect(Math.min(...sizes(res.state))).toBeGreaterThanOrEqual(5);
  });

  it('leaves Classic leagues alone', () => {
    const { state } = market(false);
    const before = JSON.stringify(state.players);
    rivalsGoFirst(state);
    rivalsAnswer(state);
    expect(JSON.stringify(state.players)).toBe(before);
    expect(rivalInterest(state).size).toBe(0);
  });

  it('only lets clubs that finished below the user go first', () => {
    const { state } = market();
    state.teams.forEach((t, i) => {
      t.wins = 22 - i;
      t.losses = i;
    });
    state.userTid = 6;
    rivalsGoFirst(state);
    const clubs = rivalSignings(state).map((e) => e.tids![0]);
    expect(clubs.length).toBeGreaterThan(0);
    expect(Math.min(...clubs)).toBeGreaterThan(6);
  });

  it('never spends money a rival does not have', () => {
    const { state } = market();
    for (const t of state.teams) t.cash = 0;
    rivalsAnswer(state);
    expect(rivalSignings(state)).toHaveLength(0);
  });

  it('prices a veteran at what a contender would pay, whoever sells', () => {
    const { star } = market();
    star.age = 28;
    star.ratings.ovr = 66;
    expect(calcTradeValue(star, 'rebuild_5y', true, true)).toBeGreaterThan(calcTradeValue(star, 'rebuild_5y', true) * 1.5);
  });

  it('wants more than it gives up', () => {
    const { state } = market();
    const seller = state.teams[1];
    seller.strategy = 'balanced';
    const theirs = state.players.find((p) => p.tid === 1)!;
    const mine = state.players.find((p) => p.tid === state.userTid)!;
    Object.assign(theirs, { age: 24, archetype: 'lane_bully', tradeRequested: false });
    theirs.ratings.ovr = 58;
    theirs.ratings.pot = 60;
    Object.assign(mine, { age: 24, archetype: 'lane_bully' });
    mine.ratings = { ...theirs.ratings };
    const swap = () => evaluateTrade(state, state.userTid, 1, [mine.pid], [theirs.pid]).accepted;
    expect(swap()).toBe(false);
    mine.ratings.ovr = 63;
    expect(swap()).toBe(true);
    mine.ratings.ovr = 58;
    state.settings.toughRivals = false;
    expect(swap()).toBe(true);
  });

  it('halves quest cash', () => {
    const paid = (competitive: boolean) => {
      const state = createNewLeague({ competitive });
      const team = state.teams[state.userTid];
      const before = team.cash;
      payQuestReward(state, { id: 'q', title: 'Q', reward: { cashK: 200, hype: 0, pieces: 0, badge: 'b' } } as RivalryQuest);
      return team.cash - before;
    };
    expect(paid(false)).toBe(200);
    expect(paid(true)).toBe(100);
  });

  it('stops income at the limit but never takes savings away', () => {
    const state = createNewLeague();
    state.teams[0].cash = 3000;
    state.teams[1].cash = 9000;
    state.teams[2].cash = 0;
    payBudgetIncome(state);
    expect(state.teams[0].cash).toBe(MAX_CARRIED);
    expect(state.teams[1].cash).toBe(9000);
    expect(state.teams[2].cash).toBeGreaterThan(1600);
    expect(state.teams[2].cash).toBeLessThanOrEqual(MAX_CARRIED);
  });

  it('is offered to an older league once, in the preseason', () => {
    const old = createNewLeague({ competitive: false });
    delete old.settings.toughRivals;
    const loaded = hydrateLeague(old);
    expect(offersCompetitive(loaded)).toBe(false);
    loaded.phase = 'PRESEASON';
    expect(offersCompetitive(loaded)).toBe(true);
    const no = hydrateLeague(answerCompetitiveOffer(loaded, false));
    expect(offersCompetitive(no)).toBe(false);
    expect(no.settings.toughRivals).toBe(false);
    expect(answerCompetitiveOffer(loaded, true).settings.toughRivals).toBe(true);
  });

  it('keeps every roster playable through an offseason', () => {
    let state = createNewLeague();
    state.phase = 'RESIGNING';
    for (const t of state.teams) t.history.push({ season: state.season, wins: 11, losses: 11, playoffResult: 'Missed Playoffs' } as never);
    for (let i = 0; i < 3; i++) state = advancePhase(state);
    expect(state.phase).toBe('REGULAR_SEASON');
    expect(Math.min(...sizes(state))).toBeGreaterThanOrEqual(5);
  });
});
