import { describe, expect, it } from 'vitest';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { createNewLeague, godModeAutoPlaySeasons, makeLegendPlayer, signFreeAgent, tidyRoster } from '../league';
import { legendOvr, LEGENDS } from '../legends';
import { addLegend, askingPrice, legendPremium } from '../storyline';

const legend = (s: LeagueState, id: string) => s.players.find((p) => p.legend === id);
const abbrevOf = (s: LeagueState, tid: number) => s.teams.find((t) => t.tid === tid)?.abbrev;

describe('Storyline', () => {
  it('starts with the legends of its first season at their clubs', () => {
    const s = createNewLeague({ world: 'storyline' });
    expect(abbrevOf(s, legend(s, 'halcyon')!.tid)).toBe('SEL');
    expect(abbrevOf(s, legend(s, 'marrow')!.tid)).toBe('LAX');
    expect(legend(s, 'lanterne')).toBeUndefined();
    expect(s.players.filter((p) => p.tid === legend(s, 'halcyon')!.tid && p.rosterSlot < 5)).toHaveLength(5);
  });

  it('moves the story to a backup when the user runs the powerhouse', () => {
    const s = createNewLeague({ world: 'storyline', userTid: 4 });
    expect(abbrevOf(s, legend(s, 'halcyon')!.tid)).toBe('INC');
  });

  it('keeps legends on their written ratings', () => {
    withSeed(2, () => {
      const s = godModeAutoPlaySeasons(createNewLeague({ world: 'storyline' }), 3);
      const p = legend(s, 'halcyon')!;
      expect(Math.abs(p.ratings.ovr - legendOvr(LEGENDS[0], s.season))).toBeLessThanOrEqual(1);
      expect(legend(s, 'bulwark')).toBeDefined();
    });
  }, 60_000);

  it('charges the user a premium that fades with age', () => {
    expect([23, 27, 28, 29, 30].map(legendPremium)).toEqual([0.5, 0.35, 0.2, 0.1, 0]);
    const s = addLegend(createNewLeague(), 'lanterne', 23, -1, makeLegendPlayer, tidyRoster);
    const p = legend(s, 'lanterne')!;
    s.teams[s.userTid].cash = 9000;
    const price = askingPrice(s, p).amount;
    const signed = signFreeAgent(s, s.userTid, p.pid);
    expect(legend(signed.state, 'lanterne')!.contract.amount).toBe(price);
    expect(price).toBeGreaterThan(askingPrice({ ...s, settings: { ...s.settings, spectatorMode: true } }, p).amount);
  });

  it('gives the same players every time in a fixed history', () => {
    const roster = () => createNewLeague({ world: 'fixed' }).players.map((p) => `${p.ign}${p.ratings.ovr}`);
    expect(roster()).toEqual(roster());
  });
});
