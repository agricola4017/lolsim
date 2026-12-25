import { describe, expect, it } from 'vitest';
import { createNewLeague } from '../league';
import { fadeSignatures, recordChampion } from '../signatures';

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
