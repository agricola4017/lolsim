import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WorldsBracket } from '../../components/WorldsBracket';
import { WorldsStage } from '../../components/WorldsStage';
import { INTERNATIONAL_PRESETS } from '../../data/rivals';
import { LeagueState, WorldsSeries } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { buildWorldsTournament, ensureInternationalRivals, evolveInternationalRivals, simRemainingWorlds, simWorldsRound } from '../international';
import { createNewLeague, simToPhaseEnd } from '../league';
import { getSimNotices } from '../../utils/notices';
import { simToMyMatch, waitingForMatch } from '../skips';
import { userStillIn } from '../stages';
import { avgOvr } from '../ratings';
import { nemesisOf } from '../worldsStory';
import { worldsPlace } from '../worldsFinish';
import { getWorldsFinal, isKnockedOut, pairUp, SWISS_ROUNDS, swissQualifiers, swissRecord } from '../worldsFormat';

const atWorlds = withSeed(41, () => {
  let s = createNewLeague();
  while (s.phase !== 'WORLDS') s = simToPhaseEnd(s);
  return s;
});
const over = withSeed(42, () => simRemainingWorlds(atWorlds));
const done = over.worlds!;
const swiss = done.series.filter((s) => s.round < SWISS_ROUNDS);
const league = (id: string) => {
  const p = done.participants.find((x) => x.id === id)!;
  return p.tid === undefined ? p.region : 'PRL';
};

describe('Swiss rounds', () => {
  it('start with sixteen clubs, and nobody meets their own league first', () => {
    const { participants, series } = atWorlds.worlds!;
    expect(new Set(participants.map((p) => p.id)).size).toBe(16);
    expect(participants.filter((p) => p.tid !== undefined)).toHaveLength(3);
    expect(series).toHaveLength(8);
    for (const s of series) expect(league(s.blueId)).not.toBe(league(s.redId));
  });

  it('send eight through with three wins and eight home with three losses', () => {
    const records = done.participants.map((p) => swissRecord(done, p.id));
    expect(records.filter((r) => r.wins === 3 && r.losses < 3)).toHaveLength(8);
    expect(records.filter((r) => r.losses === 3 && r.wins < 3)).toHaveLength(8);
    expect(swiss).toHaveLength(33);
  });

  it('pair clubs on the same record, never twice, and best of three when it decides something', () => {
    const met = new Set<string>();
    for (const s of swiss) {
      const [a, b] = [s.blueId, s.redId].map((id) => swissRecord(done, id, s.round));
      expect(a).toEqual(b);
      expect(s.bestOf).toBe(a.wins === 2 || a.losses === 2 ? 3 : 1);
      const key = [s.blueId, s.redId].sort().join();
      expect(met.has(key)).toBe(false);
      met.add(key);
    }
  });

  it('settle for a rematch only when there is no other way', () => {
    const pairs = pairUp(['a', 'b', 'c', 'd'], (x, y) => (['ab', 'ba', 'cd', 'dc'].includes(x + y) ? 100 : 0));
    for (const p of pairs) expect(['ab', 'cd']).not.toContain([...p].sort().join(''));
    expect(pairUp(['a', 'b'], () => 100)).toHaveLength(1);
  });
});

describe('Knockout', () => {
  const at = (key: string) => done.series.find((s) => s.id.endsWith(`-${key}`))!;

  it('draws the best record against the worst, then plays to one champion', () => {
    const order = swissQualifiers(done);
    expect(order).toHaveLength(8);
    expect([at('qf1').blueId, at('qf1').redId]).toEqual([order[0], order[7]]);
    expect(swissRecord(done, order[0]).losses).toBeLessThanOrEqual(swissRecord(done, order[7]).losses);
    expect(done.series.filter((s) => s.round >= SWISS_ROUNDS)).toHaveLength(7);
    expect(getWorldsFinal(done)!.winnerId).toBe(done.championId);
    expect(getWorldsFinal(atWorlds.worlds!)).toBeUndefined();
    const places = done.participants.map((p) => worldsPlace(done, p.id)!).sort((a, b) => a - b);
    expect(places).toEqual([1, 2, 3, 3, 5, 5, 5, 5, ...Array(8).fill(9)]);
  });

  it('keeps the user’s matches and the knockout in history', () => {
    const saved = over.worldsHistory![0];
    const knockout = done.series.filter((s) => s.round >= SWISS_ROUNDS).flatMap((s) => s.gids);
    const kept = new Set(saved.games.map((g) => g.gid));
    for (const gid of knockout) expect(kept.has(gid)).toBe(true);
    expect(saved.games.length).toBeLessThan(done.games.length);
  });
});

describe('Following a club through Worlds', () => {
  it('plays a round at a time, and finds the user’s next match', () => {
    const tid = atWorlds.worlds!.participants[0].tid!;
    let s: LeagueState = { ...atWorlds, userTid: tid };
    const next = withSeed(3, () => simWorldsRound(s));
    expect(next.worlds!.series).toHaveLength(16);
    expect(next.worlds!.series.filter((x) => x.winnerId)).toHaveLength(8);
    const [notice] = getSimNotices(s, next);
    expect(notice.title).toMatch(/^(WIN|LOSS) (1–0|0–1) vs/);
    withSeed(4, () => {
      for (let i = 0; i < 60 && s.phase === 'WORLDS' && userStillIn(s); i++) {
        expect(isKnockedOut(s.worlds!, `reg-${tid}`)).toBe(false);
        s = waitingForMatch(s) ? simToMyMatch(s) : simWorldsRound(s);
      }
    });
    expect(s.phase === 'RESIGNING' || isKnockedOut(s.worlds!, `reg-${tid}`)).toBe(true);
  }, 30_000);

  it('shows every club, the round and the knockout', () => {
    const none = () => {};
    const page = renderToStaticMarkup(
      createElement(WorldsBracket, { worlds: done, userTid: 0, canPlay: false, onSimGame: none, onSimSeries: none, onSelectGame: none, onSelectTeam: none })
    );
    expect(page.match(/worlds-slot/g)).toHaveLength(7);
    expect(page).toContain('Quarterfinal 4');
    const stage = renderToStaticMarkup(createElement(WorldsStage, { worlds: atWorlds.worlds!, userTid: 0, spectating: false }));
    for (const p of atWorlds.worlds!.participants) expect(stage).toContain(p.name.replace('&', '&amp;'));
    expect(stage).toContain('Round 1 of 5');
  });
});

describe('Rival clubs', () => {
  it('rise and fall, with at least three at their peak', () => {
    withSeed(6, () => {
      const s = createNewLeague();
      const phases = new Set<string>();
      const seen = new Map<string, Set<string>>();
      ensureInternationalRivals(s);
      for (let i = 0; i < 12; i++) {
        evolveInternationalRivals(s);
        s.season += 1;
        const rivals = s.internationalRivals!;
        expect(rivals).toHaveLength(INTERNATIONAL_PRESETS.length);
        expect(rivals.filter((r) => r.era!.phase === 'peak').length).toBeGreaterThanOrEqual(3);
        for (const r of rivals) {
          phases.add(r.era!.phase);
          seen.set(r.id, (seen.get(r.id) ?? new Set()).add(r.era!.phase));
        }
      }
      expect(phases.size).toBe(4);
      for (const [, eras] of seen) expect(eras.size).toBeGreaterThanOrEqual(3);
    });
  });

  it('don’t get stronger because the user’s club did', () => {
    const levels = (boost: number) =>
      withSeed(7, () => {
        const s = createNewLeague();
        for (const p of s.players) if (p.tid === s.userTid) p.ratings.ovr += boost;
        buildWorldsTournament(s, 1, 2, 3);
        return s.leagueBests!;
      });
    expect(levels(30)).toEqual(levels(0));
  });

  it('change every winter: clubs buy and sell, and the ratings follow', () => {
    withSeed(12, () => {
      const s = createNewLeague();
      ensureInternationalRivals(s);
      let kept = 0;
      let moved = 0;
      let bought = 0;
      const years = 10;
      for (let i = 0; i < years; i++) {
        const before = structuredClone(s.internationalRivals!);
        evolveInternationalRivals(s);
        s.season += 1;
        const now = s.internationalRivals!;
        const pids = now.flatMap((r) => r.starters.map((p) => p.pid));
        expect(new Set(pids).size).toBe(INTERNATIONAL_PRESETS.length * 5);
        for (const [k, r] of now.entries()) {
          const old = new Set(before[k].starters.map((p) => p.pid));
          kept += r.starters.filter((p) => old.has(p.pid)).length;
          moved += Math.abs(avgOvr(r.starters) - avgOvr(before[k].starters));
          bought += r.year!.joined.filter((m) => m.club).length;
          expect(r.year!.joined).toHaveLength(r.year!.left.length);
          if (r.star) expect(r.starters.some((p) => p.pid === r.star!.pid)).toBe(true);
        }
      }
      const clubYears = years * INTERNATIONAL_PRESETS.length;
      expect(kept / clubYears).toBeLessThan(3.8);
      expect(kept / clubYears).toBeGreaterThan(2.4);
      expect(moved / clubYears).toBeGreaterThan(2.5);
      expect(bought).toBeGreaterThan(years * 4);
    });
  });

  it('send their best after the club that beat them, or that they beat, in the last knockout', () => {
    const s = structuredClone(over);
    const foe = 'intl-lpl-3';
    s.season = s.worldsHistory![0].season;
    s.userTid = 0;
    s.worldsHistory![0].series.push({
      id: 'w-x-sf1', round: 6, roundName: 'Worlds Semifinals', bestOf: 5, blueId: 'reg-0', redId: foe, blueWins: 3, redWins: 1, gids: [], winnerId: 'reg-0',
    });
    s.worldsHistory![0].series = s.worldsHistory![0].series.filter((x) => x.id === 'w-x-sf1' || ![x.blueId, x.redId].includes('reg-0'));
    expect(nemesisOf(s)).toBe(foe);
    withSeed(3, () => evolveInternationalRivals(s));
    const club = s.internationalRivals!.find((r) => r.id === foe)!;
    expect(club.era!.phase).toBe('peak');
    expect(s.events.some((e) => e.text.includes(`${club.name} have spent the winter preparing for you`))).toBe(true);
  });

  it('join a save that only knew the first five, keeping those as they were', () => {
    const s = withSeed(8, () => createNewLeague());
    withSeed(9, () => ensureInternationalRivals(s));
    const old = structuredClone(s.internationalRivals!.slice(0, 5));
    old.forEach((r, i) => {
      delete r.era;
      r.worldsTitles = i;
    });
    const save = { ...s, internationalRivals: structuredClone(old) };
    const rivals = withSeed(10, () => ensureInternationalRivals(save));
    expect(rivals).toHaveLength(INTERNATIONAL_PRESETS.length);
    rivals.slice(0, 5).forEach((r, i) => {
      expect(r.starters).toEqual(old[i].starters);
      expect(r.worldsTitles).toBe(i);
    });
    const pids = rivals.flatMap((r) => r.starters.map((p) => p.pid));
    expect(new Set(pids).size).toBe(INTERNATIONAL_PRESETS.length * 5);
  });
});

describe('A save from the eight-club Worlds', () => {
  /** The old double-elimination bracket: where each series sends its winner and its loser. */
  const OLD: [key: string, round: number, win?: string, lose?: string][] = [
    ['u1', 0, 'us1-blue', 'l1-blue'], ['u2', 0, 'us1-red', 'l1-red'], ['u3', 0, 'us2-blue', 'l2-blue'], ['u4', 0, 'us2-red', 'l2-red'],
    ['us1', 1, 'uf-blue', 'm2-blue'], ['us2', 1, 'uf-red', 'm1-blue'],
    ['l1', 2, 'm1-red'], ['l2', 2, 'm2-red'], ['m1', 3, 'ls-blue'], ['m2', 3, 'ls-red'],
    ['uf', 4, 'gf-blue', 'lf-blue'], ['ls', 5, 'lf-red'], ['lf', 6, 'gf-red'], ['gf', 7],
  ];

  it('finishes in its own format, out on the second loss', () => {
    const s = structuredClone(atWorlds);
    const w = s.worlds!;
    delete w.format;
    delete w.qualifier;
    w.participants = w.participants.slice(0, 8);
    const to = (target: string | undefined, id: 'nextSeriesId' | 'loserSeriesId', slot: 'nextSlot' | 'loserSlot') => {
      const [key, side] = target?.split('-') ?? [];
      return key ? { [id]: `w-1-${key}`, [slot]: side } : {};
    };
    w.series = OLD.map(([key, round, win, lose], i) => ({
      id: `w-1-${key}`, round, roundName: `Worlds ${key}`, bestOf: 5, blueWins: 0, redWins: 0, gids: [],
      blueId: i < 4 ? w.participants[i * 2].id : '',
      redId: i < 4 ? w.participants[i * 2 + 1].id : '',
      ...to(win, 'nextSeriesId', 'nextSlot'),
      ...to(lose, 'loserSeriesId', 'loserSlot'),
    })) as WorldsSeries[];
    const end = withSeed(11, () => simRemainingWorlds(s)).worlds!;
    expect(end.completed).toBe(true);
    expect(end.series).toHaveLength(14);
    expect(end.series.every((x) => x.winnerId)).toBe(true);
    const places = end.participants.map((p) => worldsPlace(end, p.id)!).sort((a, b) => a - b);
    expect(places).toEqual([1, 2, 3, 4, 5, 5, 7, 7]);
  });
});
