import { describe, expect, it } from 'vitest';
import { withSeed } from '../../utils/seededRandom';
import { createNewLeague } from '../league';
import { sightsOf } from '../explore';
import { GROUPS } from '../stages';
import {
  buildHashUrl,
  NAV_SECTIONS,
  PALETTE_TAB_TARGETS,
  parseHashRoute,
  resolveNavTarget,
} from '../../utils/navigation';
import { buildPaletteIndex, searchPalette } from '../../utils/paletteSearch';
import { canQuickSim, isPaletteShortcut } from '../../utils/shortcuts';
import { clearOverlayBackForTest, dispatchOverlayBack, registerOverlayBack } from '../../utils/overlayBack';
import { getMatchTeams } from '../../utils/matchLookup';
import { simNextDay } from '../league';

const makeLeague = (seed = 1) => withSeed(seed, () => createNewLeague());

describe('Navigation & legacy route aliases', () => {
  it('round-trips canonical hub routes and sub-tabs', () => {
    const cases = [
      { view: 'dashboard' as const },
      { view: 'playoffs' as const, tab: 'history' },
      { view: 'playoffs' as const, tab: 'review' },
      { view: 'standings' as const, tab: 'rankings' },
      { view: 'standings' as const, tab: 'preview' },
      { view: 'standings' as const, tab: 'analysts' },
      { view: 'stats' as const, tab: 'ratings' },
      { view: 'stats' as const, tab: 'archive' },
      { view: 'stats' as const, tab: 'review' },
      { view: 'roster' as const, tid: 2, tab: 'academy' },
      { view: 'roster' as const, tid: 2, tab: 'dev' },
      { view: 'club' as const, tab: 'stories' },
      { view: 'club' as const, tab: 'trophies' },
      { view: 'draft' as const, tab: 'lookback' },
      { view: 'compare' as const, tab: 'watch' },
      { view: 'compare' as const, tab: 'compare', comparePids: [12, 34] },
      { view: 'club' as const, tid: 2, tab: 'history' },
      { view: 'club' as const, tab: 'museum' },
      { view: 'other_world' as const, tab: 'puzzles' },
      { view: 'world' as const, path: 'LCK' },
    ];
    for (const route of cases) {
      const url = buildHashUrl(route);
      expect(parseHashRoute(url, 2)).toEqual(route);
    }
  });

  it('redirects all 10 legacy hash aliases to their consolidated hub and tab', () => {
    expect(parseHashRoute('#/worlds', 4)).toEqual({ view: 'playoffs', tab: 'bracket' });
    expect(parseHashRoute('#/worlds-report', 4)).toEqual({ view: 'playoffs', tab: 'review' });
    expect(parseHashRoute('#/power-rankings', 4)).toEqual({ view: 'standings', tab: 'rankings' });
    expect(parseHashRoute('#/season-preview', 4)).toEqual({ view: 'standings', tab: 'preview' });
    expect(parseHashRoute('#/season-stats', 4)).toEqual({ view: 'stats', tab: 'archive' });
    expect(parseHashRoute('#/season-report', 4)).toEqual({ view: 'stats', tab: 'review' });
    expect(parseHashRoute('#/development', 4)).toEqual({ view: 'roster', tid: 4, tab: 'dev' });
    expect(parseHashRoute('#/draft-look-back', 4)).toEqual({ view: 'draft', tab: 'lookback' });
    expect(parseHashRoute('#/watch-list', 4)).toEqual({ view: 'compare', tab: 'watch' });
    expect(parseHashRoute('#/puzzles', 4)).toEqual({ view: 'other_world', tab: 'puzzles' });
    expect(parseHashRoute('#/team-history', 4)).toEqual({ view: 'club', tid: 4, tab: 'history' });
    expect(parseHashRoute('#/team-history/2', 4)).toEqual({ view: 'club', tid: 2, tab: 'history' });
    expect(parseHashRoute('#/team-history/museum', 4)).toEqual({ view: 'club', tab: 'museum' });
    expect(parseHashRoute('#/team-history/2/museum', 4)).toEqual({ view: 'club', tab: 'museum' });
  });

  it('disambiguates #/compare/watch from numeric PID lists and falls back on unknown routes', () => {
    expect(parseHashRoute('#/compare/watch', 0)).toEqual({ view: 'compare', tab: 'watch' });
    expect(parseHashRoute('#/compare/12,34', 0)).toEqual({
      view: 'compare',
      tab: 'compare',
      comparePids: [12, 34],
    });
    expect(parseHashRoute('#/definitely-not-a-page', 0)).toEqual({ view: 'dashboard' });
  });

  it('round-trips ?season= and ?world= query params across canonical routes and legacy aliases', () => {
    const statsRev = { view: 'stats' as const, tab: 'review', season: 2027 };
    expect(parseHashRoute(buildHashUrl(statsRev), 0)).toEqual(statsRev);
    expect(parseHashRoute('#/season-report?season=2027', 0)).toEqual(statsRev);
    expect(parseHashRoute('#/worlds-report?season=2027', 0)).toEqual({
      view: 'playoffs',
      tab: 'review',
      season: 2027,
    });
    expect(parseHashRoute('#/draft-look-back?season=2026', 0)).toEqual({
      view: 'draft',
      tab: 'lookback',
      season: 2026,
    });
    const otherWorld = { view: 'other_world' as const, tab: 'world', worldId: 'w-1', season: 2028 };
    expect(parseHashRoute(buildHashUrl(otherWorld), 0)).toEqual(otherWorld);
    expect(parseHashRoute('#/other-world?world=w-1&season=2028', 0)).toEqual(otherWorld);
  });

  it('exposes PRL tid metadata on getMatchTeams for clickable box-score headers', () => {
    const s = withSeed(4, () => simNextDay(createNewLeague()));
    const g = s.games[0];
    expect(g).toBeDefined();
    const { blue, red } = getMatchTeams(s, g);
    expect(blue?.tid).toBe(g.blue.tid);
    expect(red?.tid).toBe(g.red.tid);
  });

  it('keeps NAV_SECTIONS unique and every explore sight pointing at a valid hub route', () => {
    const ids = NAV_SECTIONS.flatMap((g) => g.items.map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(18);

    const state = makeLeague();
    for (const group of GROUPS) {
      for (const sight of sightsOf(state, group.id).sights) {
        const resolved = resolveNavTarget(sight.view, state.userTid);
        expect(ids).toContain(resolved.view);
      }
    }
    for (const tab of PALETTE_TAB_TARGETS) {
      const resolved = resolveNavTarget(tab.target, state.userTid);
      expect(ids).toContain(resolved.view);
    }
  });
});

describe('Command palette search & shortcuts', () => {
  it('ranks exact IGN prefix matches first and masks unseen Origin prospects', () => {
    const state = makeLeague(7);
    const starter = state.players.find((p) => p.tid === state.userTid)!;
    const prospect = state.players.find((p) => p.tid === -1) ?? state.players[0];
    prospect.ign = 'HiddenGemX';
    prospect.tid = -1;
    prospect.origin = { season: state.season, wish: 'champion' as any, cards: [], step: 0, debutOvr: undefined } as any;
    state.originRun = { season: state.season, pid: prospect.pid } as any;
    state.draft = {
      season: state.season,
      next: 0,
      picks: [{ tid: state.userTid, round: 1 }],
    } as any;

    const index = buildPaletteIndex(state, [
      { id: 'sim', title: 'Advance 1 day', subtitle: 'Sim', run: () => {} },
    ]);

    const hit = searchPalette(index, starter.ign.toLowerCase());
    expect(hit[0]?.id).toBe(`player:${starter.pid}`);

    const hiddenHit = searchPalette(index, 'hiddengemx');
    expect(hiddenHit[0]?.subtitle).toContain('Ratings unseen');
    expect(hiddenHit[0]?.subtitle).not.toContain('OVR');

    const team = state.teams[0];
    const teamHits = searchPalette(index, team.abbrev.toLowerCase());
    expect(teamHits.some((i) => i.id === `team:${team.tid}`)).toBe(true);
  });

  it('shows recent jumps before actions and pages on an empty query', () => {
    const state = makeLeague(3);
    const index = buildPaletteIndex(state, [
      { id: 'sim', title: 'Advance 1 day', subtitle: 'Sim', run: () => {} },
    ]);
    const list = searchPalette(index, '', ['page:world', 'page:world', 'team:0'], 10);
    expect(list[0].id).toBe('page:world');
    expect(list[0].badge).toBe('Recent');
    expect(list[1].id).toBe('team:0');
    expect(list.filter((x) => x.id === 'page:world')).toHaveLength(1);
  });

  it('matches Ctrl+K / Cmd+K and blocks quick-sim while palette is open', () => {
    expect(isPaletteShortcut({ key: 'k', ctrlKey: true, metaKey: false, altKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: 'K', ctrlKey: false, metaKey: true, altKey: false })).toBe(true);
    expect(isPaletteShortcut({ key: 'k', ctrlKey: true, metaKey: false, altKey: true })).toBe(false);
    expect(isPaletteShortcut({ key: 's', ctrlKey: false, metaKey: false, altKey: false })).toBe(false);
    expect(canQuickSim({ phase: 'REGULAR_SEASON', repeat: false, popupOpen: true })).toBe(false);
    expect(canQuickSim({ phase: 'REGULAR_SEASON', repeat: false, popupOpen: false })).toBe(true);
  });
});

describe('Android overlay Back stack', () => {
  it('closes only the topmost active overlay in LIFO order', () => {
    clearOverlayBackForTest();
    const closed: string[] = [];
    const rm1 = registerOverlayBack(() => closed.push('drawer'));
    const rm2 = registerOverlayBack(() => closed.push('palette'));

    expect(dispatchOverlayBack()).toBe(true);
    expect(closed).toEqual(['palette']);
    rm2();

    expect(dispatchOverlayBack()).toBe(true);
    expect(closed).toEqual(['palette', 'drawer']);
    rm1();

    expect(dispatchOverlayBack()).toBe(false);
  });
});
