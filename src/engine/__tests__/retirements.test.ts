import { describe, expect, it } from 'vitest';
import { withSeed } from '../../utils/seededRandom';
import { getSeasonEventBuzz } from '../../components/SeasonEventsCard';
import { ANALYSTS, resolveGameAnalystOdds } from '../analysts';
import { openClash } from '../clash';
import { simWorldsGame } from '../international';
import { advancePhase, createNewLeague, simDays, simToPhaseEnd } from '../league';
import { buildCareerBlurb, calcRetirementChance, getSeasonRetirements, isNotableRetiree } from '../retirements';
import { LeagueState } from '../../types';

function makeLeague(seed = 1): LeagueState {
  return withSeed(seed, () => createNewLeague({ userTid: 0 }));
}

describe('Retirements, career blurbs, Worlds/Clash analyst odds, and storyline caps', () => {
  it('prevents strong, relatively young starters on good teams from retiring (Umbra regression)', () => {
    const state = makeLeague(10);
    const team = state.teams[0];
    team.wins = 19;
    team.losses = 3;
    const p = state.players.find((x) => x.tid === 0)!;
    p.legend = undefined;
    p.locked = false;
    p.age = 30;
    p.peakOvr = 61;
    p.ratings = { ...p.ratings, ovr: 61, pot: 61 };
    p.contract = { amount: 500, exp: state.season };
    p.stats = [
      {
        ...p.stats[0],
        season: state.season,
        tid: 0,
        playoffs: false,
        gp: 22,
        wins: 19,
        losses: 3,
        minutes: 660,
        kills: 60,
        deaths: 44,
        assists: 90,
        cs: 5400,
        csAt15: 3000,
        csDiff15: 600,
        gold: 260000,
        goldDiff15: 17800,
        damage: 330000,
        damageShareSum: 4.3,
        kpSum: 9.4,
        visionScore: 365,
        wardsPlaced: 120,
        wardsCleared: 45,
        firstBloods: 3,
        soloKills: 10,
        towers: 30,
        dragons: 20,
        heralds: 8,
        barons: 6,
        mvpScoreSum: 120,
        champsPlayed: { camille: 12, darius: 5, sion: 3 },
      },
    ];
    expect(calcRetirementChance(state, p)).toBe(0);

    // Age 31, 60-OVR rostered starter also stays
    p.age = 31;
    p.ratings = { ...p.ratings, ovr: 60 };
    expect(calcRetirementChance(state, p)).toBe(0);

    // Age 30, 48-OVR bench player can retire
    p.age = 30;
    p.ratings = { ...p.ratings, ovr: 48 };
    expect(calcRetirementChance(state, p)).toBeGreaterThanOrEqual(0.45);

    // Age 35, 52-OVR -> high retirement chance
    p.age = 35;
    p.ratings = { ...p.ratings, ovr: 52 };
    expect(calcRetirementChance(state, p)).toBeGreaterThanOrEqual(0.72);

    // Age 38 -> guaranteed retirement
    p.age = 38;
    p.ratings = { ...p.ratings, ovr: 70 };
    expect(calcRetirementChance(state, p)).toBe(1);

    // Young washed FA (age 24, 43 OVR) -> 0.65
    p.tid = -1;
    p.age = 24;
    p.ratings = { ...p.ratings, ovr: 43 };
    expect(calcRetirementChance(state, p)).toBe(0.65);
  });

  it('builds grounded zero-OVR career blurbs and partitions season retirements', () => {
    const state = makeLeague(12);
    const [hofPlayer, goodPlayer, benchPlayer] = state.players.filter((p) => p.tid === 0);
    const baseStat = {
      season: state.season,
      tid: 0,
      playoffs: false,
      gp: 22,
      wins: 18,
      losses: 4,
      minutes: 660,
      kills: 110,
      deaths: 36,
      assists: 140,
      cs: 5500,
      csAt15: 3000,
      csDiff15: 500,
      gold: 270000,
      goldDiff15: 10000,
      damage: 420000,
      damageShareSum: 5.5,
      kpSum: 14,
      visionScore: 400,
      wardsPlaced: 120,
      wardsCleared: 40,
      firstBloods: 4,
      soloKills: 12,
      towers: 30,
      dragons: 22,
      heralds: 8,
      barons: 8,
      mvpScoreSum: 150,
      champsPlayed: { ahri: 10, azir: 8 },
      impactGp: 22,
      impactSum: 22 * 114,
      laningSum: 22 * 110,
      fightingSum: 22 * 116,
      visionImpactSum: 22 * 105,
      goodGames: 19,
    };

    hofPlayer.tid = -2;
    hofPlayer.retiredYear = state.season;
    hofPlayer.hof = true;
    hofPlayer.peakOvr = 86;
    hofPlayer.stats = [baseStat, { ...baseStat, season: state.season - 1 }];
    hofPlayer.awards = [
      { season: state.season, type: 'Champion', tid: 0 },
      { season: state.season, type: 'Regular Season MVP', tid: 0 },
    ];

    goodPlayer.tid = -2;
    goodPlayer.retiredYear = state.season;
    goodPlayer.hof = false;
    goodPlayer.peakOvr = 62;
    goodPlayer.stats = [baseStat];
    goodPlayer.awards = [];

    benchPlayer.tid = -2;
    benchPlayer.retiredYear = state.season;
    benchPlayer.hof = false;
    benchPlayer.peakOvr = 48;
    benchPlayer.stats = [];
    benchPlayer.awards = [];

    expect(isNotableRetiree(state, hofPlayer)).toBe(true);
    expect(isNotableRetiree(state, goodPlayer)).toBe(true);
    expect(isNotableRetiree(state, benchPlayer)).toBe(false);

    const blurb = buildCareerBlurb(state, hofPlayer);
    expect(blurb).toContain(state.teams[0].name);
    expect(blurb).toContain('44 GP');
    expect(blurb).toContain('MVP');
    expect(blurb).toContain('Hall of Fame');
    expect(blurb).not.toMatch(/\bOVR\b/);

    const goodBlurb = buildCareerBlurb(state, goodPlayer);
    expect(goodBlurb).toContain('22 GP');
    expect(goodBlurb).not.toMatch(/\bOVR\b/);

    const summary = getSeasonRetirements(state, state.season);
    expect(summary.hofClass.map((r) => r.pid)).toEqual([hofPlayer.pid]);
    expect(summary.notable.map((r) => r.pid)).toEqual([goodPlayer.pid]);
    expect(summary.others.map((r) => r.pid)).toEqual([benchPlayer.pid]);
    expect(summary.total).toBe(3);
  });

  it('records 5-analyst odds on Worlds and Midseason Clash games', () => {
    const base = makeLeague(15);
    // Simulate to day 11 for Midseason Clash
    const mid = withSeed(15, () => simDays(base, 11));
    openClash(mid);
    if (mid.clash && mid.clash.games.length > 0) {
      const cg = mid.clash.games[0];
      expect(cg.analystOdds).toHaveLength(ANALYSTS.length);
      for (const pct of cg.analystOdds!) {
        expect(pct).toBeGreaterThanOrEqual(2);
        expect(pct).toBeLessThanOrEqual(98);
      }
      expect(resolveGameAnalystOdds(mid, cg)).toEqual(cg.analystOdds);
    }

    // Build a Worlds tournament and play one game
    let s = base;
    s = withSeed(15, () => {
      let cur = s;
      for (let i = 0; i < 60 && !cur.worlds; i++) {
        cur = simToPhaseEnd(cur);
        if (!cur.worlds) cur = advancePhase(cur);
      }
      return cur;
    });
    expect(s.worlds).toBeDefined();
    const openSeries = s.worlds!.series.find((sr) => !sr.winnerId && sr.blueId && sr.redId)!;
    const res = withSeed(16, () => simWorldsGame(s, openSeries.id));
    expect(res.game).toBeDefined();
    expect(res.game!.analystOdds).toHaveLength(ANALYSTS.length);
    for (const pct of res.game!.analystOdds!) {
      expect(pct).toBeGreaterThanOrEqual(2);
      expect(pct).toBeLessThanOrEqual(98);
    }
    expect(resolveGameAnalystOdds(res.nextState, res.game!)).toEqual(res.game!.analystOdds);
  });

  it('caps season event buzz stories and rumours at top 3', () => {
    const state = makeLeague(20);
    state.phase = 'REGULAR_SEASON';
    state.day = 5;
    state.seasonEvents = {
      ...(state.seasonEvents ?? {
        season: state.season,
        seed: 1,
        plan: [],
        asked: 0,
        queue: [],
        edges: [],
        out: [],
        rumours: [],
        stories: [],
        fired: {},
        bounty: [],
        done: [],
      }),
      season: state.season,
      rumours: [
        { pid: 1, tid: 1, text: 'Rumour 1' },
        { pid: 2, tid: 2, text: 'Rumour 2' },
        { pid: 3, tid: 3, text: 'Rumour 3' },
        { pid: 4, tid: 4, text: 'Rumour 4' },
        { pid: 5, tid: 5, text: 'Rumour 5' },
      ],
      stories: [
        { season: state.season, day: 1, event: 'bounty', text: 'Story 1' },
        { season: state.season, day: 2, event: 'bounty', text: 'Story 2' },
        { season: state.season, day: 3, event: 'bounty', text: 'Story 3' },
        { season: state.season, day: 4, event: 'bounty', text: 'Story 4' },
        { season: state.season, day: 5, event: 'bounty', text: 'Story 5' },
      ],
    } as unknown as LeagueState['seasonEvents'];

    const buzz = getSeasonEventBuzz(state)!;
    expect(buzz.stories).toHaveLength(3);
    expect(buzz.stories.map((x) => x.text)).toEqual(['Story 5', 'Story 4', 'Story 3']);
    expect(buzz.rumours).toHaveLength(3);
    expect(buzz.rumours.map((x) => x.text)).toEqual(['Rumour 5', 'Rumour 4', 'Rumour 3']);
  });
});
