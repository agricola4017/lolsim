import { HistoricalRosterSnapshot, LeagueState, OtherWorld, OtherYear, Player, PlayerRatings } from '../types';
import { simRemainingWorlds, simWorldsGame } from './international';
import { calcContractDemand, calcSkills } from './ratings';
import { advancePhase, simNextDay } from './league';
import { draftPlayer } from './draft';
import { cloneState, reuse } from './cloneState';
import { choiceSplit, otherRunning, takeBefore } from './otherWorldSplit';
import { simulateDreamMatchup } from './history';

/**
 * The other world: after a big choice, a second copy of the league plays on as if it had gone the
 * other way. The copy is kept outside the league (see useOtherWorld), which holds only the results.
 */

/** Everything the copy needs to play on, without the past matches that make up most of a league's size. */
export function slim(state: LeagueState): LeagueState {
  const next = cloneState({
    ...state,
    games: state.games.filter((g) => g.season === state.season),
    worldsHistory: (state.worldsHistory ?? []).slice(-1),
    worldsReports: [],
    historicalSnapshots: [],
    progressionHistory: {},
    playoffHistory: {},
    seasonSummaries: (state.seasonSummaries ?? []).slice(-1),
    seasonPreviews: (state.seasonPreviews ?? []).slice(-1),
    seasonReviews: [],
    events: state.events.filter((e) => e.season >= state.season - 1),
    timelines: undefined,
    otherWorlds: undefined,
    whatIfRosters: undefined,
    draftLog: undefined,
    clashHistory: undefined,
  });
  next.settings = { ...next.settings, spectatorMode: true };
  return next;
}

/** The league as it was before the choice, with the choice made the other way. */
export function openOtherWorld(before: LeagueState, world: OtherWorld): LeagueState {
  let next = cloneState(before);
  if (world.kind === 'draft') {
    // The rookie may turn the club down, as in any draft. The world is about a yes, so ask again.
    for (let i = 0; i < 40; i++) {
      next = draftPlayer(before, world.out[0]);
      if (next.players.find((p) => p.pid === world.out[0])?.tid === world.tid) break;
    }
  }
  const last = world.first + choiceSplit.SEASONS - 1;
  for (const p of next.players) {
    if (!world.out.includes(p.pid)) continue;
    if (world.kind === 'let_go') {
      p.contract.amount = calcContractDemand(p, next.settings.minContract, next.settings.maxContract).amount;
    }
    // They stay for as long as the world is followed, or it would not be the world that was promised
    p.contract.exp = Math.max(p.contract.exp, last + 1);
    p.tradeRequested = false;
    delete p.refusesTid;
    p.cornerstone = { tid: world.tid, until: last };
  }
  return slim(next);
}

/** One match day, one Worlds match or one step of the offseason. */
function step(s: LeagueState): LeagueState {
  if (s.phase === 'REGULAR_SEASON' || s.phase === 'PLAYOFFS' || s.phase === 'WORLDS_QUALIFIER') return simNextDay(s);
  if (s.phase !== 'WORLDS') return advancePhase(s);
  const open = s.worlds?.series.find((x) => !x.winnerId && x.blueId && x.redId);
  return open ? simWorldsGame(s, open.id).nextState : simRemainingWorlds(s);
}

/** Collect real-world ratings for every pre-split player in a given season. */
export function collectKnownRatings(
  state: LeagueState,
  world: OtherWorld,
  season: number
): Record<number, PlayerRatings> {
  const out: Record<number, PlayerRatings> = {};
  for (const p of state.players) {
    if (p.pid >= world.nextPid) continue;
    const r =
      p.ratings.season === season
        ? p.ratings
        : p.ratingsHistory.find((x) => x.season === season);
    if (r) out[p.pid] = { ...r };
  }
  return out;
}

function syncKnownRatings(
  state: LeagueState,
  world: OtherWorld,
  season: number,
  knownRatings?: Record<number, PlayerRatings>
): void {
  if (!knownRatings) return;
  for (const p of state.players) {
    if (p.pid >= world.nextPid) continue;
    const r = knownRatings[p.pid];
    if (!r) continue;
    p.ratings = { ...r };
    p.peakOvr = Math.max(p.peakOvr, r.ovr);
    p.skills = calcSkills(p.ratings, p.role);
    const idx = p.ratingsHistory.findIndex((x) => x.season === season);
    if (idx >= 0) p.ratingsHistory[idx] = { ...r };
  }
}

/** Play the copy to the end of a season's Worlds, managed by the AI, and write down the year. */
export function playOtherYear(
  start: LeagueState,
  world: OtherWorld,
  season: number,
  knownRatings?: Record<number, PlayerRatings>
): { state: LeagueState; year: OtherYear } {
  // Copying the league before every match would be most of the work, and nobody else reads this one
  let s = cloneState(start);
  let synced = false;
  if (knownRatings && s.season === season) {
    syncKnownRatings(s, world, season, knownRatings);
    synced = true;
  }
  for (let i = 0; i < 600 && !(s.season === season && s.phase === 'RESIGNING'); i++) {
    s = step(reuse(s));
    if (knownRatings && !synced && s.season === season) {
      syncKnownRatings(s, world, season, knownRatings);
      synced = true;
    }
  }
  if (s.season !== season || s.phase !== 'RESIGNING') throw new Error(`The other world never finished season ${season}.`);
  if (knownRatings) syncKnownRatings(s, world, season, knownRatings);
  return { state: slim(s), year: writeYear(s, world, season) };
}

/** Only what a match is played from, so the squad stays small in the save. */
const light = (snap: HistoricalRosterSnapshot): HistoricalRosterSnapshot => ({
  ...snap,
  starters: snap.starters.map((p) => ({ ...p, stats: [], storyline: [], awards: [], ratingsHistory: [], memories: undefined })),
});

const seasonStats = (p: Player, season: number) => {
  const lines = p.stats.filter((l) => l.season === season && !l.playoffs);
  const sum = (key: 'gp' | 'kills' | 'deaths' | 'assists') => lines.reduce((n, l) => n + l[key], 0);
  return { gp: sum('gp'), kda: Math.round((10 * (sum('kills') + sum('assists'))) / Math.max(1, sum('deaths'))) / 10 };
};

/** A season's line in a player's career, as it stood when the season's Worlds ended. */
export function lifeLine(p: Player, season: number) {
  const ratings = p.ratings.season === season ? p.ratings : (p.ratingsHistory.find((r) => r.season === season) ?? p.ratings);
  const played = p.stats.filter((l) => l.season === season);
  return {
    pid: p.pid,
    tid: played.length > 0 ? played[played.length - 1].tid : p.tid,
    ovr: ratings.ovr,
    pot: ratings.pot,
    ...seasonStats(p, season),
    awards: [...new Set(p.awards.filter((a) => a.season === season).map((a) => a.type))],
  };
}

export function writeYear(s: LeagueState, world: OtherWorld, season: number): OtherYear {
  const award = s.awards.find((a) => a.season === season)!;
  const mine = s.teams.find((t) => t.tid === world.tid)!.history.find((h) => h.season === season)!;
  const worlds = s.worlds?.season === season ? s.worlds : s.worldsHistory?.find((w) => w.season === season);
  const snap = s.historicalSnapshots?.find((x) => x.season === season && x.tid === world.tid);
  const chosen = [...world.out, ...world.in];
  return {
    season,
    wins: mine.wins,
    losses: mine.losses,
    result: mine.playoffResult,
    championTid: award.championTid,
    mvp: award.mvp && { ign: award.mvp.ign, tid: award.mvp.tid },
    worldsChampion: worlds?.championName,
    wonWorlds: worlds?.championId === `reg-${world.tid}`,
    table: s.teams
      .map((t) => ({ tid: t.tid, h: t.history.find((h) => h.season === season)! }))
      .map(({ tid, h }) => ({ tid, wins: h.wins, losses: h.losses }))
      .sort((a, b) => b.wins - a.wins || a.tid - b.tid),
    squad: snap && light(snap),
    // Players who arrive later are different people in each world, so their numbers can't be matched up
    lives: s.players
      .filter((p) => p.pid < world.nextPid && (chosen.includes(p.pid) || p.stats.some((l) => l.season === season)))
      .map((p) => lifeLine(p, season)),
  };
}

/** Add seasons the copy has finished. Returns the same league if there is nothing new. */
export function addOtherYears(state: LeagueState, id: string, years: OtherYear[]): LeagueState {
  const world = state.otherWorlds?.find((w) => w.id === id);
  const fresh = years.filter((y) => !world?.years.some((x) => x.season === y.season));
  if (!world || fresh.length === 0) return state;
  // Only the newest squad is still needed, for the mirror match
  const kept = (all: OtherYear[]) =>
    all.map((y) => (y.squad && y.season < state.season - 1 ? { ...y, squad: undefined } : y));
  return {
    ...state,
    otherWorlds: state.otherWorlds!.map((w) =>
      w.id === id ? { ...w, years: kept([...w.years, ...fresh].sort((a, b) => a.season - b.season)) } : w
    ),
  };
}

/** The copy is gone, for example after the league was moved to another device. What was seen stays. */
export const endOtherWorld = (state: LeagueState, id: string): LeagueState => ({
  ...state,
  otherWorlds: state.otherWorlds?.map((w) => (w.id === id ? { ...w, over: true } : w)),
});

/** The season the copy should play next, or undefined while there is nothing to do. It never runs past the present one. */
export function nextOtherSeason(state: LeagueState): { world: OtherWorld; season: number } | undefined {
  const world = otherRunning(state);
  if (!world) return undefined;
  const now = state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY' ? state.season + 1 : state.season;
  const season = world.first + world.years.length;
  return season <= Math.min(now, world.first + choiceSplit.SEASONS - 1) ? { world, season } : undefined;
}

const seasonOver = (state: LeagueState, season: number) =>
  state.season > season || (state.season === season && (state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY'));

/** Years the user may see: those that have also finished in their own world. */
export const seenYears = (state: LeagueState, world: OtherWorld): OtherYear[] =>
  world.years.filter((y) => seasonOver(state, y.season));

/** Worlds with something to show or to wait for, the newest first. */
export const listOtherWorlds = (state: LeagueState): OtherWorld[] =>
  [...(state.otherWorlds ?? [])]
    .filter((w) => seenYears(state, w).length > 0 || otherRunning(state)?.id === w.id)
    .reverse();

/* ---------- A player's two careers ---------- */

export interface OtherLife {
  world: OtherWorld;
  season: number;
  here: ReturnType<typeof lifeLine>;
  there: ReturnType<typeof lifeLine>;
  /** Titles and awards since the worlds split. */
  hereAwards: string[];
  thereAwards: string[];
}

/** How a player's career went in the newest world where it means something: they were part of the choice, or of your club in either world. */
export function otherLife(state: LeagueState, player: Player): OtherLife | undefined {
  for (const world of listOtherWorlds(state)) {
    const years = seenYears(state, world);
    const lines = years.flatMap((y) => y.lives.filter((l) => l.pid === player.pid).map((l) => ({ season: y.season, ...l })));
    const last = lines[lines.length - 1];
    if (!last) continue;
    const mine = (seasons: number[]) => seasons.some((x) => player.stats.some((l) => l.season === x && l.tid === world.tid));
    const seasons = years.map((y) => y.season);
    if (![...world.out, ...world.in].includes(player.pid) && !lines.some((l) => l.tid === world.tid) && !mine(seasons)) continue;
    return {
      world,
      season: last.season,
      here: lifeLine(player, last.season),
      there: last,
      hereAwards: player.awards.filter((a) => a.season >= world.first && a.season <= last.season).map((a) => a.type),
      thereAwards: lines.flatMap((l) => l.awards),
    };
  }
  return undefined;
}

/* ---------- Mirror match ---------- */

const mirrorSquads = (state: LeagueState, world: OtherWorld) => {
  const ended = state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY' ? state.season : state.season - 1;
  const theirs = seenYears(state, world).find((y) => y.season === ended)?.squad;
  const ours = state.historicalSnapshots?.find((x) => x.season === ended && x.tid === world.tid);
  return ours && theirs && ours.starters.length === 5 && theirs.starters.length === 5 ? { season: ended, ours, theirs } : undefined;
};

/** Once each offseason, before the first match of the new season. */
export const canPlayMirror = (state: LeagueState, world: OtherWorld): boolean => {
  if (!['RESIGNING', 'FREE_AGENCY', 'PRESEASON'].includes(state.phase) || world.tid !== state.userTid) return false;
  const squads = mirrorSquads(state, world);
  return squads !== undefined && !world.mirrors?.some((m) => m.season === squads.season);
};

/** Your club against the club you would have had, best of five. It changes nothing else. */
export function playMirror(state: LeagueState, id: string): LeagueState {
  const world = state.otherWorlds?.find((w) => w.id === id);
  if (!world || !canPlayMirror(state, world)) return state;
  const { season, ours, theirs } = mirrorSquads(state, world)!;
  const oursByPid = new Map(ours.starters.map((p) => [p.pid, p]));
  const known = collectKnownRatings(state, world, season);
  const syncedTheirs: HistoricalRosterSnapshot = {
    ...theirs,
    starters: theirs.starters.map((p) => {
      if (p.pid >= world.nextPid) return p;
      const oursMatch = oursByPid.get(p.pid);
      const realRatings = oursMatch?.ratings ?? known[p.pid];
      if (!realRatings) return p;
      return {
        ...p,
        ratings: { ...realRatings },
        skills: oursMatch ? [...oursMatch.skills] : calcSkills(realRatings, p.role),
      };
    }),
  };
  const res = simulateDreamMatchup(state, ours, syncedTheirs, 5);
  const line = (snap: HistoricalRosterSnapshot) => snap.starters.slice(0, 5).map((p) => ({ ign: p.ign, ovr: p.ratings.ovr }));
  const mirror = {
    season,
    won: res.winnerSide === 'blue',
    mvp: res.mvpIgn,
    ours: line(ours),
    theirs: line(syncedTheirs),
    games: res.games.map((g) => ({
      won: g.winnerTid === g.blue.tid,
      kills: g.blue.kills,
      foeKills: g.red.kills,
      minutes: Math.round(g.durationMin),
    })),
  };
  return {
    ...state,
    otherWorlds: state.otherWorlds!.map((w) => (w.id === id ? { ...w, mirrors: [...(w.mirrors ?? []), mirror] } : w)),
  };
}

export { otherRunning, takeBefore };
