import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { getStarPromise, judgePromises, promisePenalty, recordPromise } from '../frontOffice';
import { createNewLeague, signFreeAgent } from '../league';

const fresh = withSeed(91, () => createNewLeague());
const me = (s: LeagueState) => s.teams.find((t) => t.tid === s.userTid)!;

describe('Star promises', () => {
  const star = () => {
    const s = structuredClone(fresh);
    const player = s.players.find((p) => p.tid === -1)!;
    player.ratings.ovr = 66;
    return { s, player };
  };

  it('are asked only by stars, and recorded on signing', () => {
    const { s, player } = star();
    s.settings.capType = 'soft';
    expect(getStarPromise(s, player)).toBeDefined();
    const signed = signFreeAgent(s, s.userTid, player.pid);
    expect(signed.ok).toBe(true);
    expect(signed.state.promises!.map((p) => p.pid)).toEqual([player.pid]);
    expect(getStarPromise(s, { ...player, ratings: { ...player.ratings, ovr: 55 } })).toBeUndefined();
  });

  it('cost a quarter of the salary when broken, and can end the relationship', () => {
    const outcomes = Array.from({ length: 20 }, (_, i) => {
      const { s, player } = star();
      player.tid = s.userTid;
      player.contract = { amount: 800, exp: s.season };
      recordPromise(s, player, s.userTid);
      s.promises![0].kind = 'playoffs';
      const before = me(s).cash;
      me(s).history.push({ season: s.season, wins: 2, losses: 20, playoffResult: 'Missed Playoffs', teamOvr: 40, payroll: 0, rosterPids: [] });
      withSeed(200 + i, () => judgePromises(s));
      expect(me(s).cash).toBe(before - promisePenalty(800));
      expect(s.promises).toEqual([]);
      return { s, player };
    });
    const refused = outcomes.find((o) => o.player.refusesTid === o.s.userTid)!;
    refused.player.tid = -1;
    expect(signFreeAgent(refused.s, refused.s.userTid, refused.player.pid).ok).toBe(false);
  });
});
