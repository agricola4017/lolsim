import { LeagueState, Player, ROLES, Timeline } from '../types';
import { withSeed } from '../utils/seededRandom';
import { userActive } from './memories';
import { estimateWinChance } from './odds';
import { getRoleFitMultiplier } from './ratings';

/**
 * The other timeline: after a big trade, each season's end works out how the year would likely have
 * gone had the user said no. No second league is simulated. The user's real results are moved by
 * how much stronger or weaker the other lineup is, so it costs almost nothing.
 */

/** A trade is big when it moves a player at least this good. */
export const BIG_TRADE_OVR = 60;
const SEASONS_TRACKED = 3;
const MAX_TRACKED = 2;
const PLAYOFF_TEAMS = 6;

/** Note a trade of the user's to keep playing out. Call after the players have moved. */
export function startTimeline(state: LeagueState, outPids: number[], inPids: number[]): void {
  if (!userActive(state) || outPids.length === 0) return;
  const moved = state.players.filter((p) => outPids.includes(p.pid) || inPids.includes(p.pid));
  if (!moved.some((p) => p.ratings.ovr >= BIG_TRADE_OVR)) return;
  const names = state.players.filter((p) => outPids.includes(p.pid)).map((p) => p.ign);
  const all = state.timelines ?? [];
  all.push({
    id: `tl-${state.season}-${state.day}-${outPids.join('-')}`,
    season: state.season,
    tid: state.userTid,
    out: outPids,
    in: inPids,
    label: `${names.join(' and ')} stayed`,
    reports: [],
  });
  // Keep every timeline's history, but only play out the newest ones
  state.timelines = all.slice(-6);
}

const activeTimelines = (state: LeagueState) =>
  (state.timelines ?? [])
    .filter((t) => t.tid === state.userTid && state.season - t.season < SEASONS_TRACKED)
    .slice(-MAX_TRACKED);

/** Average rating of the best player available in each role. */
function strength(roster: Player[]): number {
  const free = [...roster];
  let total = 0;
  for (const role of ROLES) {
    const best = free.sort(
      (a, b) => b.ratings.ovr * getRoleFitMultiplier(b, role) - a.ratings.ovr * getRoleFitMultiplier(a, role)
    )[0];
    if (!best) continue;
    total += best.ratings.ovr * getRoleFitMultiplier(best, role);
    free.shift();
  }
  return total / ROLES.length;
}

/** Call once the playoffs are over, before rosters change. Mutates the state. */
export function playOtherTimelines(state: LeagueState): void {
  if (!userActive(state)) return;
  for (const line of activeTimelines(state)) {
    if (line.reports.some((r) => r.season === state.season)) continue;
    const report = playOne(state, line);
    if (report) line.reports.push(report);
  }
}

function playOne(state: LeagueState, line: Timeline): Timeline['reports'][number] | undefined {
  const tid = state.userTid;
  const mine = state.players.filter((p) => p.tid === tid);
  // Anyone retired is gone in both timelines
  const stayed = state.players.filter((p) => line.out.includes(p.pid) && p.tid !== -2 && p.tid !== tid);
  if (stayed.length === 0) return undefined;
  const other = [...mine.filter((p) => !line.in.includes(p.pid)), ...stayed];
  const strengths = new Map(state.teams.map((t) => [t.tid, strength(state.players.filter((p) => p.tid === t.tid))]));
  const actualStrength = strengths.get(tid)!;
  const otherStrength = strength(other);

  const games = state.schedule.filter((g) => g.played && !g.playoffs && (g.blueTid === tid || g.redTid === tid));
  const team = state.teams.find((t) => t.tid === tid)!;
  const shift = games.reduce((sum, g) => {
    const foe = strengths.get(g.blueTid === tid ? g.redTid : g.blueTid)!;
    return sum + estimateWinChance(otherStrength - foe) - estimateWinChance(actualStrength - foe);
  }, 0);
  const otherWins = Math.max(0, Math.min(games.length, Math.round(team.wins + shift)));

  const seed = state.season * 7919 + line.out.reduce((a, b) => a + b, 0);
  const { otherTitle, odds } = withSeed(seed, () => {
    const wins = (t: { tid: number; wins: number }) => (t.tid === tid ? otherWins : t.wins);
    const seeds = [...state.teams].sort((a, b) => wins(b) - wins(a)).slice(0, PLAYOFF_TEAMS).map((t) => t.tid);
    strengths.set(tid, otherStrength);
    const series = (a: number, b: number) => {
      const p = estimateWinChance(strengths.get(a)! - strengths.get(b)!);
      let x = 0;
      let y = 0;
      while (x < 3 && y < 3) Math.random() < p ? x++ : y++;
      return x === 3 ? a : b;
    };
    const champion = () =>
      seeds.length < PLAYOFF_TEAMS
        ? seeds[0]
        : series(series(seeds[0], series(seeds[3], seeds[4])), series(seeds[1], series(seeds[2], seeds[5])));
    const first = champion() === tid;
    let count = 0;
    for (let i = 0; i < 300; i++) if (champion() === tid) count++;
    return { otherTitle: first, odds: count / 300 };
  });

  const actualTitle = state.awards.find((a) => a.season === state.season)?.championTid === tid;
  const record = (w: number) => `${w}–${games.length - w}`;
  const ending = otherTitle
    ? actualTitle
      ? 'and still won the title'
      : 'and won the title'
    : actualTitle
      ? 'and won no title'
      : 'and fell short too';
  return {
    season: state.season,
    actualWins: team.wins,
    otherWins,
    games: games.length,
    actualTitle,
    otherTitle,
    text: `In the other timeline, ${line.label}: you went ${record(otherWins)} (you went ${record(team.wins)}) ${ending}. That side wins it about ${Math.round(odds * 10)} times in 10.`,
  };
}
