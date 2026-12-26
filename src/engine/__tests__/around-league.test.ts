import { describe, expect, it } from 'vitest';
import { withSeed } from '../../utils/seededRandom';
import { alumni, aroundLeague, clubStories, record } from '../aroundLeague';
import { clubKey, isFollowing, toggleFollow } from '../following';
import { createNewLeague, releasePlayer, simDays, simToPhaseEnd, advancePhase } from '../league';

const league = (seed = 1) => withSeed(seed, () => createNewLeague());

describe('Around the league', () => {
  it('has a story for every other club, and three different headlines', () => {
    const s = withSeed(2, () => simDays(league(2), 8));
    const stories = clubStories(s);
    expect(stories.size).toBe(s.teams.length - 1);
    expect(stories.has(s.userTid)).toBe(false);
    const rows = aroundLeague(s);
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r) => r.story.tag)).size).toBe(3);
  });

  it('follows at most two clubs, lists them first with their last result, and lets them go', () => {
    const s = withSeed(3, () => simDays(league(3), 5));
    const others = s.teams.filter((t) => t.tid !== s.userTid).map((t) => t.tid);
    let next = s;
    for (const tid of others.slice(0, 3)) next = toggleFollow(next, clubKey(tid));
    expect(next.following).toEqual([clubKey(others[1]), clubKey(others[2])]);
    expect(s.following).toBeUndefined();
    const rows = aroundLeague(next);
    expect(rows.slice(0, 2).every((r) => r.followed && r.last)).toBe(true);
    expect(rows).toHaveLength(3);
    expect(isFollowing(toggleFollow(next, clubKey(others[1])), clubKey(others[1]))).toBe(false);
  });

  it('remembers a player you let go once another club has them', () => {
    const s = league(4);
    const gone = s.players.find((p) => p.tid === s.userTid)!;
    expect(alumni(s)).toEqual([]);
    const released = releasePlayer(s, gone.pid, true);
    expect(alumni(released)).toEqual([]);
    const other = s.teams.find((t) => t.tid !== s.userTid)!.tid;
    released.players.find((p) => p.pid === gone.pid)!.tid = other;
    expect(alumni(released).map((a) => a.player.pid)).toEqual([gone.pid]);
    expect(clubStories(released).get(other)!.some((x) => x.tag === 'Your old player')).toBe(true);
  });

  it('counts your record against a club', () => {
    const s = withSeed(5, () => simDays(league(5), 9));
    const total = s.teams.filter((t) => t.tid !== s.userTid).reduce((n, t) => n + record(s, t.tid).won + record(s, t.tid).lost, 0);
    expect(total).toBe(s.games.filter((g) => [g.blue.tid, g.red.tid].includes(s.userTid)).length);
  });

  it('names the champions the next season', () => {
    let s = league(6);
    s = withSeed(6, () => {
      let x = s;
      for (let i = 0; i < 40 && x.season === s.season; i++) x = advancePhase(simToPhaseEnd(x));
      return x;
    });
    const champ = s.teams.find((t) => t.history.some((h) => h.season === s.season - 1 && h.playoffResult === 'Champion'))!;
    if (champ.tid !== s.userTid) expect(clubStories(s).get(champ.tid)!.some((x) => x.tag === 'Champions')).toBe(true);
  });
});
