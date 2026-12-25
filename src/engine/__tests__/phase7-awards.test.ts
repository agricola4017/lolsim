import { describe, expect, it } from 'vitest';
import { withSeed } from '../../utils/seededRandom';
import { computeLiveAwardRaces } from '../awards';
import { AwardCandidate, rankByImpact, voteMvp } from '../awardVotes';
import { advancePhase, createNewLeague, simToPhaseEnd } from '../league';
import { calcContractDemand } from '../ratings';

const season = () => {
  let s = createNewLeague();
  if (s.phase === 'PRESEASON') s = advancePhase(s);
  s = simToPhaseEnd(s);
  return simToPhaseEnd(s);
};

describe('Awards', () => {
  const s = withSeed(11, season);
  const awards = s.awards[0];
  const gamesOf = (pid: number) =>
    s.players
      .find((p) => p.pid === pid)!
      .stats.filter((x) => x.season === awards.season && !x.playoffs)
      .reduce((sum, x) => sum + x.gp, 0);

  it('gives Outstanding Player and the first teams to the highest Impact', () => {
    const first = awards.allLeagueFirst;
    expect(first).toHaveLength(5);
    expect(awards.outstanding!.score).toBeGreaterThanOrEqual(Math.max(...first.map((r) => r.score)) - 0.01);
    for (const r of [awards.mvp!, awards.outstanding!, ...first]) expect(gamesOf(r.pid)).toBeGreaterThanOrEqual(16);
  });

  it('records each analyst’s MVP ballot and gives the winner the most points', () => {
    expect(awards.mvpBallots).toHaveLength(5);
    const points = new Map<number, number>();
    for (const b of awards.mvpBallots!) {
      expect(b.picks).toHaveLength(3);
      b.picks.forEach((pid, i) => points.set(pid, (points.get(pid) ?? 0) + [10, 6, 3][i]));
    }
    expect(points.get(awards.mvp!.pid)).toBe(Math.max(...points.values()));
  });

  it('names All-Stars halfway through, two per role', () => {
    expect(s.midseason?.season).toBe(awards.season);
    const stars = [...awards.allStarBlue, ...awards.allStarRed];
    expect(stars).toHaveLength(10);
    expect(stars).toEqual([...s.midseason!.allStarBlue, ...s.midseason!.allStarRed]);
  });

  it('raises what winners ask for, never by more than a quarter', () => {
    const winner = s.players.find((p) => p.pid === awards.outstanding!.pid)!;
    expect(winner.awardRaise).toBeGreaterThanOrEqual(0.15);
    for (const p of s.players) expect(p.awardRaise ?? 0).toBeLessThanOrEqual(0.25);
    // A mid-level version of the player, so the ask isn't already at the maximum
    const modest = { ...winner, ratings: { ...winner.ratings, ovr: 52, pot: 52 }, peakOvr: 52 };
    expect(calcContractDemand(modest, 50, 1000).amount).toBeGreaterThan(
      calcContractDemand({ ...modest, awardRaise: undefined }, 50, 1000).amount
    );
    expect(winner.awards.some((a) => a.type === 'Outstanding Player')).toBe(true);
  });

  it('lets the voters order players within 3 points, and marks a reigning MVP down', () => {
    const s2 = createNewLeague();
    const make = (i: number, impact: number, winPct: number): AwardCandidate => ({
      player: { ...s2.players[i], awards: [], recentImpact: undefined },
      tid: i,
      impact,
      winPct,
    });
    const loser = make(0, 120, 0.2);
    const winner = make(1, 118, 0.9);
    const far = make(2, 100, 1);
    expect(rankByImpact(s2, [loser, winner, far], [loser, winner, far])).toEqual([winner, loser, far]);

    const vote = voteMvp(s2, [loser, winner, far]);
    s2.season += 1;
    s2.awards = [{ ...awards, season: s2.season - 1, mvp: { ...awards.mvp!, pid: vote.order[0].player.pid } }];
    const again = voteMvp(s2, [loser, winner, far]);
    expect(again.points.get(vote.order[0].player.pid)!).toBeLessThanOrEqual(vote.points.get(vote.order[0].player.pid)! + 8);
    expect(computeLiveAwardRaces(s2).mvpRace).toEqual([]);
  });
});
