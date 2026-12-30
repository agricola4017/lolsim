import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HomeHighlightsCard } from '../../components/home/HomeHighlightsCard';
import { MiniStandingsCard } from '../../components/home/MiniStandingsCard';
import { RiftPulse } from '../../components/home/RiftPulse';
import { buildPlayerHoverSummary } from '../../components/PlayerHoverCard';
import { MysteryCard } from '../../components/StoryCards';
import { LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { sightsOf } from '../explore';
import { getVisibleHomeHighlights, updateHomeHighlights } from '../homeHighlights';
import { advancePhase, createNewLeague, simDays, simNextDay, simToPhaseEnd } from '../league';
import { starters, talksOf } from '../lockerRoom';
import { answerCall, callResult, callScore, callWaiting, openCall } from '../quickCall';
import { GROUPS } from '../stages';
import { hydrateLeague } from '../storage';

const league = (seed = 1) => withSeed(seed, () => createNewLeague());

describe('Quick call', () => {
  it('asks who wins a match elsewhere, waits for it and keeps score', () => {
    const s = league(3);
    const call = openCall(s)!;
    const game = s.schedule.find((g) => g.id === call.pick?.match)!;
    expect([game.blueTid, game.redTid]).not.toContain(s.userTid);

    const said = answerCall(s, call.options[0].id);
    expect(openCall(said)).toBeUndefined();
    expect(callWaiting(said)).toBe(true);
    expect(callScore(said)).toEqual({ right: 0, total: 0 });

    const next = withSeed(3, () => simNextDay(said));
    const right = String(next.games.find((g) => g.gid === next.schedule.find((x) => x.id === game.id)!.gid)!.winnerTid) === call.options[0].id;
    expect(callResult(next, next.r2!.call!)?.right).toBe(right);
    expect(callScore(next)).toEqual({ right: right ? 1 : 0, total: 1 });
    // The next guess keeps that point and doesn't count it twice
    const again = answerCall(next, openCall(next)!.options[0].id);
    const known = again.r2!.call!.known;
    expect(callScore(again).total).toBe(known ? 2 : 1);
    expect(hydrateLeague(structuredClone(again)).r2?.callScore).toEqual(again.r2!.callScore);
  });

  it('answers a question about the league on the spot, and changes nothing else', () => {
    const s = league(4);
    s.day = 2; // every third day asks about the league
    const call = openCall(s)!;
    expect(call.answer).toBeDefined();
    const said = answerCall(s, call.answer!.id);
    expect(said.r2!.call!.known!.right).toBe(true);
    expect(callScore(said)).toEqual({ right: 1, total: 1 });
    expect({ ...said, r2: undefined }).toEqual({ ...s, r2: undefined });
    expect(answerCall(said, call.options[0].id)).toBe(said);
  });

  it('always has something valid to say through two seasons, and never gets stuck', () => {
    withSeed(9, () => {
      let s: LeagueState = createNewLeague();
      const asked = new Set<string>();
      let waited = 0;
      for (let i = 0; i < 400 && s.season < 2028; i++) {
        const call = openCall(s);
        if (call) {
          waited = 0;
          asked.add(call.ask.replace(/^.*:/, ''));
          expect(call.options.length).toBeGreaterThan(1);
          expect(new Set(call.options.map((o) => o.id)).size).toBe(call.options.length);
          s = answerCall(s, call.options[i % call.options.length].id);
        } else waited += 1;
        // The longest wait is one series of five games
        expect(waited).toBeLessThan(12);
        for (const p of starters(s)) {
          const talks = talksOf(s, p);
          expect(talks.length).toBeGreaterThan(0);
          for (const t of talks) expect(t.text).not.toMatch(/undefined|NaN/);
        }
        s = simNextDay(s);
      }
      const { right, total } = callScore(s);
      expect(total).toBeGreaterThan(30);
      expect(right).toBeGreaterThan(5);
      expect(right).toBeLessThan(total);
      expect(asked.size).toBeGreaterThan(5);
    });
  }, 60_000);
});

describe('Locker room', () => {
  it('talks about the match just played and the next opponent', () => {
    const s = withSeed(5, () => simNextDay(league(5)));
    const all = starters(s).flatMap((p) => talksOf(s, p));
    expect(all.find((t) => t.id === 'last')?.lead).toMatchObject({ to: 'game' });
    expect(all.some((t) => t.id === 'foe')).toBe(true);
    // They don't all open with the same thing
    expect(new Set(starters(s).map((p) => talksOf(s, p)[0].id)).size).toBeGreaterThan(1);
    const p = starters(s)[2];
    p.tradeRequested = true;
    expect(talksOf(s, p)[0].id).toBe('out');
  });
});

describe('Things to explore', () => {
  it('has pages for every part of the year, each once', () => {
    const s = league();
    for (const g of GROUPS) {
      const views = sightsOf(s, g.id).sights.map((x) => x.view);
      expect(views.length).toBeGreaterThan(2);
      expect(new Set(views).size).toBe(views.length);
    }
    expect(sightsOf(s, 'offseason').sights.some((x) => x.view === 'draft')).toBe(Boolean(s.draft));
  });
});

describe('Mini standings & Home spotlight', () => {
  it('tracks prevStandingsRanks after day 1, renders all 16 clubs, and clears on new season', () => {
    const fresh = league(21);
    const preseason = { ...fresh, phase: 'PRESEASON' as const };
    expect(renderToStaticMarkup(createElement(MiniStandingsCard, { state: preseason, onNavigate: () => {} }))).toBe('');

    const d1 = withSeed(21, () => simNextDay(fresh));
    expect(d1.prevStandingsRanks).toBeUndefined();

    const d3 = withSeed(22, () => simDays(d1, 2));
    expect(Object.keys(d3.prevStandingsRanks ?? {})).toHaveLength(16);

    const html = renderToStaticMarkup(
      createElement(MiniStandingsCard, { state: d3, onNavigate: () => {} })
    );
    expect(html).toContain('Top 8 · PO 1–6');
    expect(html).toContain('Outside');
    for (const t of d3.teams) {
      expect(html).toContain(t.abbrev);
      expect(html).toContain(`${t.wins}-${t.losses}`);
    }
    expect(html).toMatch(/▲|▼/);

    let rolled: LeagueState = withSeed(23, () => simToPhaseEnd(d3));
    while (rolled.season === fresh.season) rolled = withSeed(24, () => advancePhase(rolled));
    expect(rolled.prevStandingsRanks).toBeUndefined();
    expect(rolled.homeHighlights).toBeUndefined();
  });

  it('rate-limits cross-page highlights and deduplicates milestones even for dominant clubs', () => {
    let s = league(32);
    // Boost user starters so they flood leaderboards if anti-spam failed
    for (const p of s.players.filter((x) => x.tid === s.userTid && x.rosterSlot < 5)) {
      p.ratings = { ...p.ratings, ovr: 86, pot: 90, laning: 88, teamFighting: 88, lastHitting: 88 };
    }
    const perDayAdds: number[] = [];
    const seenIds = new Set<string>();
    for (let d = 0; d < 12; d++) {
      const before = s.homeHighlights?.items.length ?? 0;
      const beforeIds = new Set((s.homeHighlights?.items ?? []).map((it) => it.id));
      s = withSeed(32 + d, () => simNextDay(s));
      const newItems = (s.homeHighlights?.items ?? []).filter((it) => !beforeIds.has(it.id));
      perDayAdds.push(newItems.length);
      expect(newItems.length).toBeLessThanOrEqual(2);
      expect(newItems.filter((it) => it.source === 'Stats').length).toBeLessThanOrEqual(1);
      for (const it of newItems) {
        expect(seenIds.has(it.id)).toBe(false);
        seenIds.add(it.id);
      }
      expect(getVisibleHomeHighlights(s).length).toBeLessThanOrEqual(3);
      if (s.phase !== 'REGULAR_SEASON') break;
      void before;
    }

    expect(perDayAdds.some((n) => n > 0)).toBe(true);
    const seenKeys = s.homeHighlights?.seen ?? [];
    expect(new Set(seenKeys).size).toBe(seenKeys.length);

    // Calling twice on the same day never re-fires
    const countBefore = s.homeHighlights!.items.length;
    updateHomeHighlights(s);
    expect(s.homeHighlights!.items.length).toBe(countBefore);

    const cardHtml = renderToStaticMarkup(
      createElement(HomeHighlightsCard, { state: s, onNavigate: () => {} })
    );
    if (getVisibleHomeHighlights(s).length > 0) {
      expect(cardHtml).toContain('Spotlight');
    }
  });
});

describe('Merged RiftPulse, hover card & MysteryCard clarity', () => {
  it('folds season event stories, rumours, and urgent next-match tags into RiftPulse', () => {
    const s = withSeed(44, () => simDays(league(44), 3));
    const next = s.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(s.userTid))!;
    const rival = next.blueTid === s.userTid ? next.redTid : next.blueTid;
    s.seasonEvents = {
      ...(s.seasonEvents ?? {
        season: s.season,
        seed: 1,
        done: [],
        edges: [],
        plan: [],
        asked: [],
        queue: [],
        out: [],
        bounty: [],
        rumours: [],
        stories: [],
      }),
      season: s.season,
      bounty: [rival],
      rumours: [{ text: 'Scout buzz: a trade could drop before deadline.' }],
      stories: [{ season: s.season, day: s.day, text: 'The league title race is heating up.' }],
    } as LeagueState['seasonEvents'];

    const html = renderToStaticMarkup(
      createElement(RiftPulse, {
        state: s,
        onSelectPlayer: () => {},
        onSelectGame: () => {},
        onNavigate: () => {},
      })
    );
    expect(html).toContain('Bounty');
    expect(html).toContain('League buzz &amp; rumours');
    expect(html).toContain('The league title race is heating up.');
    expect(html).toContain('Scout buzz: a trade could drop before deadline.');
  });

  it('builds rich player hover summaries and renders inline suspect facts on MysteryCard', () => {
    const s = withSeed(45, () => simDays(league(45), 3));
    const p = s.players.find((x) => x.tid === s.userTid && x.rosterSlot < 5)!;
    p.memories = [{ id: 'm1', season: s.season, day: s.day, tid: s.userTid, good: false, weight: 2, text: 'Benched me in finals.' }];

    const summary = buildPlayerHoverSummary(s, p.pid)!;
    expect(summary.gp).toBeGreaterThan(0);
    expect(summary.teamGp).toBeGreaterThanOrEqual(summary.gp);
    expect(summary.kda).toBeTruthy();
    expect(summary.memories[0]?.text).toBe('Benched me in finals.');

    // Unseen draft prospect masks ratings
    const prospect = s.players.find((x) => x.tid === -1)!;
    prospect.origin = { season: s.season, wish: 'champion' as any, cards: [], step: 0 } as any;
    s.originRun = { season: s.season, pid: prospect.pid } as any;
    s.draft = { season: s.season, next: 0, picks: [{ tid: s.userTid, round: 1 }], pool: [prospect.pid] } as any;
    expect(buildPlayerHoverSummary(s, prospect.pid)?.unseen).toBe(true);

    // MysteryCard inline suspect facts
    const suspects = s.players.filter((x) => x.tid === s.userTid).slice(0, 4).map((x) => x.pid);
    s.mystery = {
      season: s.season,
      kind: 'burnout',
      culprit: suspects[0],
      suspects,
      clues: ['The one you want is in the starting five.'],
    };
    const mysteryHtml = renderToStaticMarkup(
      createElement(MysteryCard, { state: s, onChange: (fn) => fn(s), onSelectPlayer: () => {} })
    );
    expect(mysteryHtml).toContain('Someone is burnt out');
    expect(mysteryHtml).toContain('Hover any name for memories');
    expect(mysteryHtml).not.toContain('remembers you');
    expect(mysteryHtml).toContain(`/${s.teams[s.userTid].wins + s.teams[s.userTid].losses} GP`);

    // Universal hover card works for rival PRL, FA, and international rival starters
    const rivalPlayer = s.players.find((x) => x.tid >= 0 && x.tid !== s.userTid)!;
    rivalPlayer.fatigue = 52;
    const rivalSummary = buildPlayerHoverSummary(s, rivalPlayer.pid)!;
    expect(rivalSummary.coreRatings).toBeDefined();
    expect(rivalSummary.value).toBeTruthy();
    expect(rivalSummary.archetypeLabel).toBeTruthy();
    expect(rivalSummary.fatigue).toBe(52);

    const faPlayer = s.players.find((x) => x.tid === -1 && x.pid !== prospect.pid)!;
    const faSummary = buildPlayerHoverSummary(s, faPlayer.pid)!;
    expect(faSummary.coreRatings).toBeDefined();
    expect(faSummary.value).toBeTruthy();

    const intlStarter = s.internationalRivals![0].starters[0];
    const intlSummary = buildPlayerHoverSummary(s, intlStarter.pid)!;
    expect(intlSummary.isInternational).toBe(true);
    expect(intlSummary.coreRatings).toBeDefined();
    expect(intlSummary.value).toBeTruthy();
    expect(intlSummary.archetypeLabel).toBeTruthy();
  });
});
