import { describe, expect, it } from 'vitest';
import { GameRecord } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { simulateGame } from '../gameSim';
import { getGameTags, getGameVerdict } from '../gameTags';
import { createNewLeague } from '../league';
import { getTeamStarters } from '../ratings';

function runRoundRobins(reps: number): GameRecord[] {
  return withSeed(11, () => {
    const out: GameRecord[] = [];
    for (let rep = 0; rep < reps; rep++) {
      const s = createNewLeague();
      const starters = s.teams.map((t) => getTeamStarters(s.players, t.tid));
      for (let a = 0; a < s.teams.length; a++) {
        for (let b = 0; b < s.teams.length; b++) {
          if (a === b) continue;
          out.push(
            simulateGame({
              gid: out.length + 1,
              season: s.season,
              day: 1,
              blueTeam: s.teams[a],
              redTeam: s.teams[b],
              blueStarters: starters[a],
              redStarters: starters[b],
              champions: s.champions,
            })
          );
        }
      }
    }
    return out;
  });
}

function makeStubGame(opts: { durationMin: number; goldTimeline: { min: number; diff: number }[] }): GameRecord {
  const finalDiff = opts.goldTimeline[opts.goldTimeline.length - 1]?.diff ?? 0;
  return {
    gid: 999,
    season: 2026,
    day: 1,
    playoffs: false,
    durationMin: opts.durationMin,
    blue: {
      tid: 0,
      won: true,
      kills: 18,
      deaths: 9,
      assists: 32,
      gold: 60000 + Math.max(0, finalDiff),
      damage: 90000,
      towers: 10,
      inhibitors: 2,
      dragons: 3,
      heralds: 1,
      barons: 1,
      bans: [],
      picks: [],
      players: [],
    },
    red: {
      tid: 1,
      won: false,
      kills: 9,
      deaths: 18,
      assists: 14,
      gold: 60000 - Math.min(0, finalDiff),
      damage: 70000,
      towers: 4,
      inhibitors: 0,
      dragons: 1,
      heralds: 1,
      barons: 0,
      bans: [],
      picks: [],
      players: [],
    },
    winnerTid: 0,
    mvpPid: 1,
    playByPlay: [],
    goldTimeline: opts.goldTimeline,
  };
}

describe('Match realism', () => {
  it('prevents 2+ Barons in games ending by 29:00, keeps <=29m gold leads realistic, and allows 4 dragons', () => {
    const games = runRoundRobins(2);
    const shortGames = games.filter((g) => g.durationMin <= 29);
    expect(shortGames.length).toBeGreaterThan(0);

    for (const g of shortGames) {
      expect(g.blue.barons + g.red.barons).toBeLessThanOrEqual(1);
    }

    const leads = shortGames
      .map((g) => Math.abs(g.blue.gold - g.red.gold))
      .sort((a, b) => a - b);
    const medianLead = leads[Math.floor(leads.length / 2)];
    expect(medianLead).toBeGreaterThanOrEqual(6500);
    expect(medianLead).toBeLessThanOrEqual(12500);

    const fourDragonGames = games.filter((g) => Math.max(g.blue.dragons, g.red.dragons) >= 4);
    expect(fourDragonGames.length).toBeGreaterThan(0);
  });

  it('marks a 10k+ gold lead as a stomp regardless of duration while preserving comebacks', () => {
    const lateStomp = makeStubGame({
      durationMin: 40,
      goldTimeline: [
        { min: 0, diff: 0 },
        { min: 15, diff: 3200 },
        { min: 25, diff: 6800 },
        { min: 40, diff: 10200 },
      ],
    });
    expect(getGameVerdict(lateStomp).id).toBe('stomp');
    expect(getGameTags(lateStomp).some((t) => t.id === 'stomp')).toBe(true);

    const comeback = makeStubGame({
      durationMin: 35,
      goldTimeline: [
        { min: 0, diff: 0 },
        { min: 15, diff: -4200 },
        { min: 25, diff: -1800 },
        { min: 35, diff: 2800 },
      ],
    });
    expect(getGameVerdict(comeback).id).toBe('comeback');
  });
});
