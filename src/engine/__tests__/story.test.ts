import { describe, expect, it } from 'vitest';
import { createNewLeague, simNextDay, advancePhase } from '../league';
import { simulateGame } from '../gameSim';
import { getGameStory } from '../story/gameStory';
import { awardEpithets } from '../story/nicknames';
import { readChronicle, seasonStories } from '../story/seasonStory';
import { DUO_BOND, MAX_LEAGUE_DUOS, recordBonds } from '../duos';
import { getTeamStarters } from '../ratings';
import { withSeed } from '../../utils/seededRandom';
import { LeagueState } from '../../types';

const playSeason = (start: LeagueState, check: (s: LeagueState, before: number) => void) => {
  let s = start;
  const year = s.season;
  for (let steps = 0; s.season === year && steps < 300; steps++) {
    const before = s.games.length;
    const next = simNextDay(s);
    s = next === s ? advancePhase(s) : next;
    check(s, before);
  }
  return s;
};

const unfilled = /\{\w+\}|undefined|NaN/;

describe('Narrative', () => {
  it('tells every match and season without gaps, and keeps a chronicle', () => {
    withSeed(3, () => {
      let s = createNewLeague();
      const lines = new Set<string>();
      for (let season = 0; season < 2; season++) {
        s = playSeason(s, (now, before) => {
          for (const g of now.games.slice(before)) {
            for (const e of g.playByPlay) {
              expect(e.text).not.toMatch(unfilled);
              lines.add(e.text);
            }
            const story = getGameStory(now, g, (box) => now.teams.find((t) => t.tid === box.tid)!.abbrev);
            expect(story.headline).not.toMatch(unfilled);
            expect(story.lines.length).toBeGreaterThan(0);
            for (const line of story.lines) expect(line.text).not.toMatch(unfilled);
          }
          for (const x of seasonStories(now)) expect(`${x.headline} ${x.line}`).not.toMatch(unfilled);
        });
      }
      expect(lines.size).toBeGreaterThan(3000);
      const chronicle = readChronicle(s);
      expect(chronicle.map((c) => c.season)).toEqual([s.season - 1, s.season - 2]);
      for (const c of chronicle) expect(c.entries.length).toBeGreaterThan(2);
      const names = s.players.filter((p) => p.tid >= 0 && p.epithet).map((p) => p.epithet!.name);
      expect(names.length).toBeGreaterThanOrEqual(2);
      expect(names.length).toBeLessThanOrEqual(Math.max(8, Math.round(s.teams.length * 0.65) + 1));
      expect(new Set(names).size).toBe(names.length);
    });
  }, 120_000);

  it('reads the same match the same way without using the dice', () => {
    const s = createNewLeague();
    const [blueTeam, redTeam] = s.teams;
    const play = () =>
      withSeed(9, () => {
        const game = simulateGame({
          gid: 1, season: s.season, day: 1, blueTeam, redTeam, champions: s.champions,
          blueStarters: getTeamStarters(s.players, blueTeam.tid), redStarters: getTeamStarters(s.players, redTeam.tid),
        });
        return { words: game.playByPlay.map((e) => e.text), next: Math.random() };
      });
    expect(play()).toEqual(play());
  });

  it('gives a league no nicknames until someone has earned one', () => {
    const s = createNewLeague();
    awardEpithets(s);
    expect(s.players.some((p) => p.epithet)).toBe(false);
  });

  it('keeps signature duos rare, win-driven, and capped league-wide', () => {
    const s = createNewLeague();
    const players = new Map(s.players.map((p) => [p.pid, p]));
    const box = (tid: number, won: boolean) => ({
      tid,
      won,
      players: s.players.filter((p) => p.tid === tid && p.rosterSlot < 5).map((p) => ({ pid: p.pid })),
    });
    // Losses build bond slowly and should not form a signature duo
    s.teams[0].wins = 1;
    s.teams[0].losses = 10;
    for (let i = 0; i < 40; i++) {
      recordBonds(s, { blue: box(0, false), red: box(1, true), playoffs: false } as never, players);
    }
    expect(s.players.some((p) => p.tid === 0 && p.duo)).toBe(false);

    // Winning teams can form duos, but total active duos stay capped league-wide
    const leagueCap = Math.max(MAX_LEAGUE_DUOS, Math.floor(s.teams.length / 3));
    for (let tid = 0; tid < s.teams.length; tid++) {
      const opp = (tid + 1) % s.teams.length;
      s.teams[tid].wins = 12;
      s.teams[tid].losses = 2;
      for (let i = 0; i < DUO_BOND; i++) {
        recordBonds(s, { blue: box(tid, true), red: box(opp, false), playoffs: false } as never, players);
      }
    }
    const activeTeams = new Set(s.players.filter((p) => p.tid >= 0 && p.duo).map((p) => p.tid));
    expect(activeTeams.size).toBe(leagueCap);
  });
});
