import { LeagueState, Player, Team } from '../types';
import { aggregateSeasonStats, computeLiveAwardRaces } from './awards';
import { cloneState } from './cloneState';
import { getStandings } from './league';
import { calcTeamOvr } from './ratings';

/**
 * Reasons to watch clubs that aren't yours: what each one's season is about, the players you let go,
 * and up to two clubs you can follow. It all reads the league as it is and changes no result.
 */

export const MAX_FOLLOWS = 2;

/** A club's id as Worlds knows it, so one follow list can hold clubs from abroad too. */
export const clubKey = (tid: number) => `reg-${tid}`;
export const isFollowing = (state: LeagueState, key: string) => Boolean(state.following?.includes(key));

/** Follow or stop following. A third follow replaces the oldest. */
export function toggleFollow(state: LeagueState, key: string): LeagueState {
  const next = cloneState(state);
  const now = next.following ?? [];
  next.following = now.includes(key) ? now.filter((k) => k !== key) : [...now, key].slice(-MAX_FOLLOWS);
  return next;
}

export interface Story {
  /** Two or three words, shown as a tag. */
  tag: string;
  text: string;
  /** The bigger, the more worth telling. */
  weight: number;
  pid?: number;
}

export interface Alumnus {
  player: Player;
  team: Team;
  /** OVR when they last played a season for you, to compare. */
  ovrThen?: number;
  lastSeason: number;
}

/** Players who once played for you and are at another club now. The best first. */
export function alumni(state: LeagueState): Alumnus[] {
  if (state.settings.spectatorMode) return [];
  const mine = state.userTid;
  const out: Alumnus[] = [];
  for (const player of state.players) {
    if (player.tid < 0 || player.tid === mine) continue;
    const seasons = player.stats.filter((s) => s.tid === mine && s.gp > 0).map((s) => s.season);
    const listed = state.rivalryTracker?.formerTeamMap?.[player.pid]?.includes(mine);
    if (seasons.length === 0 && !listed) continue;
    const team = state.teams.find((t) => t.tid === player.tid);
    if (!team) continue;
    const lastSeason = seasons.length ? Math.max(...seasons) : state.season;
    const ovrThen = player.ratingsHistory.find((r) => r.season === lastSeason)?.ovr;
    out.push({ player, team, ovrThen, lastSeason });
  }
  return out.sort((a, b) => b.player.ratings.ovr - a.player.ratings.ovr);
}

const seasonLine = (state: LeagueState, p: Player) => aggregateSeasonStats(p.stats, state.season, false, p.tid);

/** One line on how a former player is doing. */
export function alumnusLine(state: LeagueState, a: Alumnus): string {
  const line = seasonLine(state, a.player);
  const form = line && line.gp > 0 ? `${((line.kills + line.assists) / Math.max(1, line.deaths)).toFixed(1)} KDA in ${line.gp} ${line.gp === 1 ? 'game' : 'games'}` : 'yet to play';
  const moved = a.ovrThen === undefined ? 0 : a.player.ratings.ovr - a.ovrThen;
  const change = moved === 0 ? '' : moved > 0 ? `, up ${moved} since leaving` : `, down ${-moved} since leaving`;
  return `${a.player.ratings.ovr} OVR${change} · ${form}`;
}

/** Your games against a club, over every season still on record. */
export function record(state: LeagueState, tid: number): { won: number; lost: number; run: number } {
  const games = state.games.filter((g) => {
    const tids = [g.blue.tid, g.red.tid];
    return tids.includes(state.userTid) && tids.includes(tid);
  });
  const won = games.filter((g) => g.winnerTid === state.userTid).length;
  // How many of the latest went the same way: positive for you, negative for them
  let run = 0;
  for (let i = games.length - 1; i >= 0; i--) {
    const step = games[i].winnerTid === state.userTid ? 1 : -1;
    if (run !== 0 && Math.sign(run) !== step) break;
    run += step;
  }
  return { won, lost: games.length - won, run };
}

/** The next match between you and them this season, if there is one. */
export function nextMeeting(state: LeagueState, tid: number): number | undefined {
  return state.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(state.userTid) && [g.blueTid, g.redTid].includes(tid))?.day;
}

const ordinalOf = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

/** Every club's stories, the best first, for all clubs but yours. */
export function clubStories(state: LeagueState): Map<number, Story[]> {
  const standings = getStandings(state);
  const played = standings.some((t) => t.wins + t.losses >= 3);
  const preview = state.seasonPreviews?.find((p) => p.season === state.season);
  const mvp = state.phase === 'REGULAR_SEASON' && played ? computeLiveAwardRaces(state).mvpRace[0] : undefined;
  const byOvr = [...state.teams].sort((a, b) => calcTeamOvr(state.players, b.tid) - calcTeamOvr(state.players, a.tid));
  const old = alumni(state);
  const champion = (season: number) => state.teams.find((t) => t.history.some((h) => h.season === season && h.playoffResult === 'Champion'))?.tid;
  const out = new Map<number, Story[]>();

  for (const team of state.teams) {
    if (team.tid === state.userTid && !state.settings.spectatorMode) continue;
    const stories: Story[] = [];
    const add = (tag: string, text: string, weight: number, pid?: number) => stories.push({ tag, text, weight, pid });
    const rank = standings.findIndex((t) => t.tid === team.tid) + 1;
    const row = standings[rank - 1];
    const roster = state.players.filter((p) => p.tid === team.tid);

    if (champion(state.season - 1) === team.tid) {
      let titles = 1;
      while (champion(state.season - 1 - titles) === team.tid) titles++;
      add('Champions', titles > 1 ? `${titles} titles in a row. Somebody has to stop them.` : 'Last season’s champions, with a target on their backs.', 60 + titles * 8);
    }

    const run = played ? Number(row.streak.slice(1)) || 0 : 0;
    if (run >= 3 && row.streak.startsWith('W')) add('On a run', `${run} wins in a row. Now ${ordinalOf(rank)}.`, 40 + run * 6);
    if (run >= 3 && row.streak.startsWith('L')) add('Sliding', `${run} losses in a row, down to ${ordinalOf(rank)}.`, 30 + run * 5);

    const tipped = preview?.teams.findIndex((t) => t.tid === team.tid);
    if (played && tipped !== undefined && tipped >= 0) {
      const gap = tipped + 1 - rank;
      if (gap >= 3) add('Surprise', `Tipped ${ordinalOf(tipped + 1)}, sitting ${ordinalOf(rank)}.`, 38 + gap * 5);
      if (gap <= -3) add('In trouble', `Tipped ${ordinalOf(tipped + 1)}, only ${ordinalOf(rank)}.`, 34 + -gap * 5);
    }

    const theirs = old.find((a) => a.team.tid === team.tid);
    if (theirs) {
      add('Your old player', `${theirs.player.ign} plays here now: ${alumnusLine(state, theirs)}.`, 35 + Math.max(0, theirs.player.ratings.ovr - 55), theirs.player.pid);
    }

    const vs = record(state, team.tid);
    if (vs.run <= -3) add('Your bogey team', `They have beaten you ${-vs.run} times running.`, 45 + -vs.run * 5);
    if (vs.run >= 4) add('Out for revenge', `You have beaten them ${vs.run} times running. They remember.`, 30 + vs.run * 2);

    if (mvp && mvp.tid === team.tid) add('MVP race', `${mvp.ign} leads the race for MVP.`, 48, mvp.pid);

    const kid = roster.filter((p) => p.rosterSlot < 5 && p.age <= 19).sort((a, b) => b.ratings.pot - a.ratings.pot)[0];
    if (kid && kid.ratings.pot >= 75) add('Young star', `${kid.ign} is ${kid.age} and already starting. Could reach ${kid.ratings.pot}.`, 25 + (kid.ratings.pot - 75), kid.pid);

    const signed = [...state.events].reverse().find((e) => e.type === 'signing' && e.season === state.season && e.tids?.includes(team.tid) && e.pids?.length);
    if (signed && !played) add('New signing', signed.text, 32, signed.pids![0]);

    const best = [...roster].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    const strength = byOvr.findIndex((t) => t.tid === team.tid) + 1;
    if (best) {
      add(
        strength <= 2 ? 'Heavyweights' : strength >= state.teams.length - 1 ? 'Rebuilding' : 'One to watch',
        `${ordinalOf(strength)} strongest five, led by ${best.ign} (${best.ratings.ovr}).`,
        strength <= 2 ? 22 : 8,
        best.pid
      );
    }
    out.set(team.tid, stories.sort((a, b) => b.weight - a.weight));
  }
  return out;
}

export interface LeagueRow {
  team: Team;
  story: Story;
  followed: boolean;
  /** A followed club's latest match. */
  last?: { gid: number; text: string; won: boolean };
}

export const HEADLINES = 3;

/** Followed clubs, then the clubs with the most to say, no two for the same reason. */
export function aroundLeague(state: LeagueState): LeagueRow[] {
  const stories = clubStories(state);
  const rows = state.teams
    .filter((t) => stories.get(t.tid)?.length)
    .map((team): LeagueRow => {
      const followed = isFollowing(state, clubKey(team.tid));
      return { team, story: stories.get(team.tid)![0], followed, last: followed ? lastMatch(state, team.tid) : undefined };
    })
    .sort((a, b) => Number(b.followed) - Number(a.followed) || b.story.weight - a.story.weight);

  const out: LeagueRow[] = rows.filter((r) => r.followed);
  const told = new Set(out.map((r) => r.story.tag));
  for (const r of rows.filter((x) => !x.followed)) {
    if (out.length >= Math.max(HEADLINES, out.length)) break;
    // A club can still make it with its second story
    const story = stories.get(r.team.tid)!.find((s) => !told.has(s.tag));
    if (!story) continue;
    told.add(story.tag);
    out.push({ ...r, story });
  }
  return out;
}

function lastMatch(state: LeagueState, tid: number): LeagueRow['last'] {
  const game = [...state.games].reverse().find((g) => g.season === state.season && [g.blue.tid, g.red.tid].includes(tid));
  if (!game) return undefined;
  const [us, them] = game.blue.tid === tid ? [game.blue, game.red] : [game.red, game.blue];
  const won = game.winnerTid === tid;
  const foe = state.teams.find((t) => t.tid === them.tid)?.abbrev ?? '?';
  return { gid: game.gid, won, text: `${won ? 'Beat' : 'Lost to'} ${foe} on day ${game.day}` };
}
