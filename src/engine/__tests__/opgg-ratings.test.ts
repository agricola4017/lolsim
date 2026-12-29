import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BoxScore } from '../../components/BoxScore';
import { RecentMatchups } from '../../components/RecentMatchups';
import { ResultBanner } from '../../components/ResultBanner';
import { GamePlayerBox, GameRecord, LeagueState } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { createNewLeague, simNextDay } from '../league';
import { computeGameOpggRatings, getGameAce, playerLineOp } from '../opggRatings';
import { getPlayerLastNStats } from '../trends';

const makeBox = (patch: Partial<GamePlayerBox> & { pid: number; ign: string; role: GamePlayerBox['role'] }): GamePlayerBox => ({
  champId: 'ahri',
  champName: 'Ahri',
  ovr: 55,
  kills: 3,
  deaths: 3,
  assists: 5,
  cs: 220,
  csAt15: 130,
  csDiff15: 0,
  gold: 11500,
  goldDiff15: 0,
  damage: 18000,
  dpm: 580,
  damageShare: 0.2,
  kp: 0.55,
  visionScore: 28,
  wardsPlaced: 12,
  wardsCleared: 4,
  firstBlood: false,
  soloKills: 0,
  mvpScore: 100,
  impact: 100,
  laningImpact: 100,
  fightingImpact: 100,
  visionImpact: 100,
  ...patch,
});

function buildSampleState(): { state: LeagueState; game: GameRecord } {
  return withSeed(101, () => {
    let s = createNewLeague();
    while (s.games.length === 0) s = simNextDay(s);
    return { state: s, game: s.games[0] };
  });
}

describe('OP.GG-style match ratings', () => {
  it('assigns valid 1.0–10.0 scores, unique ranks 1..10, MVP matching game.mvpPid, and losing ACE', () => {
    const { game } = buildSampleState();
    const ratings = computeGameOpggRatings(game);
    expect(ratings.size).toBe(10);

    const all = [...ratings.values()];
    const ranks = all.map((r) => r.rank).sort((a, b) => a - b);
    expect(ranks).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

    for (const r of all) {
      expect(Number.isFinite(r.score)).toBe(true);
      expect(r.score).toBeGreaterThanOrEqual(1.0);
      expect(r.score).toBeLessThanOrEqual(10.0);
    }

    const mvps = all.filter((r) => r.badge === 'mvp');
    const aces = all.filter((r) => r.badge === 'ace');
    expect(mvps).toHaveLength(1);
    expect(aces).toHaveLength(1);
    expect(mvps[0].pid).toBe(game.mvpPid);
    expect(mvps[0].rankLabel).toBe('MVP');
    expect(mvps[0].struggled).toBe(false);
    expect(mvps[0].won).toBe(true);

    const winnerScores = all.filter((r) => r.won).map((r) => r.score);
    expect(mvps[0].score).toBe(Math.max(...winnerScores));

    expect(aces[0].won).toBe(false);
    expect(aces[0].rankLabel).toBe('ACE');
    expect(getGameAce(game)?.player.pid).toBe(aces[0].pid);
  });

  it('flags severe feeders as Struggled (capped at 3, never MVP) and marks strong losing ACE as Unlucky', () => {
    const bluePlayers = [
      makeBox({ pid: 1, ign: 'Carry', role: 'MID', kills: 9, deaths: 1, assists: 8, mvpScore: 155, impact: 148, goldDiff15: 1200 }),
      makeBox({ pid: 2, ign: 'TopW', role: 'TOP', kills: 4, deaths: 2, assists: 6, mvpScore: 115, impact: 110 }),
      makeBox({ pid: 3, ign: 'JglW', role: 'JGL', kills: 3, deaths: 2, assists: 10, mvpScore: 118, impact: 112 }),
      makeBox({ pid: 4, ign: 'AdcW', role: 'ADC', kills: 5, deaths: 2, assists: 7, mvpScore: 122, impact: 115 }),
      makeBox({ pid: 5, ign: 'SupW', role: 'SUP', kills: 0, deaths: 3, assists: 14, mvpScore: 102, impact: 102 }),
    ];
    const redPlayers = [
      makeBox({ pid: 6, ign: 'LoneWolf', role: 'ADC', kills: 8, deaths: 2, assists: 3, mvpScore: 142, impact: 162, goldDiff15: 900, dpm: 920 }),
      makeBox({ pid: 7, ign: 'Feeder1', role: 'TOP', kills: 0, deaths: 9, assists: 1, mvpScore: 30, impact: 48, goldDiff15: -1800 }),
      makeBox({ pid: 8, ign: 'Feeder2', role: 'JGL', kills: 0, deaths: 8, assists: 2, mvpScore: 35, impact: 52, goldDiff15: -1500 }),
      makeBox({ pid: 9, ign: 'Feeder3', role: 'MID', kills: 1, deaths: 8, assists: 1, mvpScore: 40, impact: 56, goldDiff15: -1400 }),
      makeBox({ pid: 10, ign: 'Feeder4', role: 'SUP', kills: 0, deaths: 7, assists: 2, mvpScore: 42, impact: 58, goldDiff15: -1200 }),
    ];

    const synthetic: GameRecord = {
      gid: 999,
      season: 2026,
      day: 1,
      playoffs: false,
      durationMin: 30,
      blue: { tid: 0, won: true, kills: 21, deaths: 10, assists: 45, gold: 60000, damage: 90000, towers: 9, inhibitors: 2, dragons: 3, heralds: 1, barons: 1, bans: [], picks: [], players: bluePlayers },
      red: { tid: 1, won: false, kills: 9, deaths: 34, assists: 9, gold: 47000, damage: 64000, towers: 2, inhibitors: 0, dragons: 1, heralds: 0, barons: 0, bans: [], picks: [], players: redPlayers },
      winnerTid: 0,
      mvpPid: 1,
      playByPlay: [],
      goldTimeline: [],
    };

    const ratings = computeGameOpggRatings(synthetic);
    expect(ratings.get(1)?.badge).toBe('mvp');
    expect(ratings.get(1)?.struggled).toBe(false);

    const ace = ratings.get(6)!;
    expect(ace.badge).toBe('ace');
    expect(ace.unlucky).toBe(true);
    expect(ace.struggled).toBe(false);

    const struggled = [...ratings.values()].filter((r) => r.struggled);
    expect(struggled.length).toBeGreaterThanOrEqual(1);
    expect(struggled.length).toBeLessThanOrEqual(3);
    expect(struggled.some((r) => r.pid === 7)).toBe(true);
  });

  it('falls back to gameImpact() cleanly for legacy GamePlayerBox entries missing impact', () => {
    const { game } = buildSampleState();
    const legacy: GameRecord = {
      ...game,
      blue: {
        ...game.blue,
        players: game.blue.players.map(({ impact: _i, laningImpact: _l, fightingImpact: _f, visionImpact: _v, ...rest }) => rest),
      },
      red: {
        ...game.red,
        players: game.red.players.map(({ impact: _i, laningImpact: _l, fightingImpact: _f, visionImpact: _v, ...rest }) => rest),
      },
    };
    const ratings = computeGameOpggRatings(legacy);
    expect(ratings.size).toBe(10);
    for (const r of ratings.values()) {
      expect(Number.isFinite(r.score)).toBe(true);
      expect(r.score).toBeGreaterThanOrEqual(1.0);
      expect(r.score).toBeLessThanOrEqual(10.0);
    }
  });

  it('renders OP Score, MVP, and ACE in BoxScore, ResultBanner, and RecentMatchups', () => {
    const { state, game } = buildSampleState();
    const boxHtml = renderToStaticMarkup(
      createElement(BoxScore, { game, userTid: state.userTid, renderName: (p) => p.ign })
    );
    expect(boxHtml).toContain('>OP<');
    expect(boxHtml).toContain('MVP');
    expect(boxHtml).toContain('ACE');
    expect(boxHtml).toContain('box-h2h-table');
    expect(boxHtml).toContain('± OP =');
    expect(boxHtml).toContain('box-dmg-card');
    expect(boxHtml).toContain('Damage to Champions');
    expect(boxHtml).toContain('box-dmg-bar');
    expect(boxHtml).not.toContain('MVP score');

    const lineWithOp = { op: 8.4, mvpScore: 90, gp: 1, kills: 3, deaths: 1, assists: 6 } as any;
    expect(playerLineOp(lineWithOp)).toBe(8.4);
    const legacyLine = { mvp: 100, wins: 1, gp: 1, kills: 3, deaths: 1, assists: 6 } as any;
    const legacyOp = playerLineOp(legacyLine);
    expect(legacyOp).toBeGreaterThanOrEqual(1.0);
    expect(legacyOp).toBeLessThanOrEqual(10.0);

    const bannerHtml = renderToStaticMarkup(
      createElement(ResultBanner, { state, game, onSelectPlayer: () => {} })
    );
    expect(bannerHtml).toContain('MVP');
    expect(bannerHtml).toContain('ACE');

    const samplePid = game.blue.players[0].pid;
    const last5 = getPlayerLastNStats(state, samplePid, 5);
    expect(last5.avgOp).toBeGreaterThanOrEqual(1.0);
    expect(last5.avgOp).toBeLessThanOrEqual(10.0);
    const recentHtml = renderToStaticMarkup(
      createElement(RecentMatchups, { state, pid: samplePid, gids: [game.gid] })
    );
    expect(recentHtml).toContain('lane-op-chip');
  });
});
