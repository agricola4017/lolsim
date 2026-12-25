import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { callEffects, makeCall, seriesStyle, userSeries } from '../elimination';
import { createNewLeague } from '../league';
import { fadeSignatures, recordChampion } from '../signatures';

const playoffs = (): LeagueState => {
  const s = createNewLeague();
  s.phase = 'PLAYOFFS';
  s.playoffs = [
    {
      id: 'qf1', round: 0, roundName: 'Quarterfinals', bestOf: 5,
      highSeedTid: s.userTid, lowSeedTid: 1, highSeed: 3, lowSeed: 6, highWins: 0, lowWins: 0, gids: [],
    },
  ];
  return s;
};

describe('Signature champions', () => {
  it('takes eight above-average games, one per player, and fades unused', () => {
    const s = createNewLeague();
    const p = s.players[0];
    for (let i = 0; i < 7; i++) recordChampion(p, 'Ahri', 120, 2026);
    expect(p.signature).toBeUndefined();
    recordChampion(p, 'Ahri', 120, 2026);
    for (let i = 0; i < 9; i++) recordChampion(p, 'Zed', 130, 2026);
    expect(p.signature?.champ).toBe('Ahri');
    s.season = 2027;
    fadeSignatures(s);
    expect(p.signature).toBeUndefined();
  });
});

describe('Elimination call', () => {
  it('rewards reading their style and costs a little when wrong', () => {
    const s = playoffs();
    const theirs = seriesStyle(s, userSeries(s)!);
    const right = makeCall(s, 'counter', theirs);
    expect(callEffects(right, 'qf1', s.userTid, 1)!.edge).toEqual([5, 0]);
    const wrong = makeCall(s, 'counter', theirs === 'lane' ? 'fight' : 'lane');
    expect(callEffects(wrong, 'qf1', 1, 1)!.edge).toEqual([0, -2]);
  });

  it('bans for Deny, fades after two games, and locks once the series starts', () => {
    const s = makeCall(playoffs(), 'deny');
    expect(callEffects(s, 'qf1', s.userTid, 2)!.banned).toHaveLength(1);
    expect(callEffects(s, 'qf1', s.userTid, 3)!.edge).toEqual([0, 0]);
    s.playoffs[0].gids.push(1);
    expect(makeCall(s, 'comfort')).toBe(s);
  });

  it('leaves other series alone', () => {
    expect(callEffects(playoffs(), 'qf2', 4, 1)).toBeUndefined();
  });
});
