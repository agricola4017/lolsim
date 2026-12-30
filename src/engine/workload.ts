import { GameRecord, LeagueState, Player, ROLES } from '../types';

/**
 * Playing too much of the regular season costs skill, then and in the playoffs, so a club needs a
 * bench it can rotate. How much is too much depends on stamina. Also who counts as that bench, for
 * the season review and Sixth Man of the Year.
 */

/** Share of the club's regular-season matches a player of average stamina can play and stay fresh. */
export const FRESH_SHARE = 0.8;
/** How much that share moves for each point of stamina above or below 50. */
export const SHARE_PER_STAMINA = 0.004;
/** Matches over the share before anything is lost, so an early run of matches costs nothing. */
export const FRESH_GRACE = 2;
/** Skill lost for each match past that, and the most that can be lost. */
export const WEAR_PER_MATCH = 0.015;
export const MAX_WEAR = 0.1;

/** Share of matches this much stamina carries: about 7 in 10 at the low end, 9 in 10 at the high. */
export const freshShare = (stamina: number): number =>
  Math.max(0.68, Math.min(0.95, FRESH_SHARE + (stamina - 50) * SHARE_PER_STAMINA));

/** Most of `total` matches a player can have played and still be fresh. */
export const freshMatches = (total: number, stamina: number): number =>
  Math.min(total, Math.floor(total * freshShare(stamina)) + FRESH_GRACE);
/** Substitutes a club is told it needs. It takes three for rest days to keep every starter fresh. */
export const SUBS_NEEDED = 2;

/** Saves part way through a season when the rule arrived start counting from their next one. */
export const restRuleOn = (state: LeagueState): boolean => state.restRule === true;

export const regularGames = (player: Player, season: number): number =>
  player.stats.filter((s) => s.season === season && !s.playoffs).reduce((n, s) => n + s.gp, 0);

/** Regular-season matches this season that a player played for one club. */
export const clubGames = (player: Player, season: number, tid: number): number =>
  player.stats.filter((s) => s.season === season && s.tid === tid && !s.playoffs).reduce((n, s) => n + s.gp, 0);

/** Regular-season matches won and played this season for one club. */
export const clubRecord = (player: Player, season: number, tid: number): { wins: number; gp: number } =>
  player.stats
    .filter((s) => s.season === season && s.tid === tid && !s.playoffs)
    .reduce((r, s) => ({ wins: r.wins + s.wins, gp: r.gp + s.gp }), { wins: 0, gp: 0 });

/**
 * Players who played regular-season matches for a club this season and aren't on its roster now.
 * With these, the roster's games add up to five a match.
 */
export const gamesOffRoster = (state: LeagueState, tid: number): { player: Player; gp: number }[] =>
  state.players
    .filter((p) => p.tid !== tid)
    .map((player) => ({ player, gp: clubGames(player, state.season, tid) }))
    .filter((x) => x.gp > 0)
    .sort((a, b) => b.gp - a.gp || a.player.pid - b.player.pid);

/** Regular-season matches on a club's schedule. */
export const seasonLength = (state: LeagueState, tid: number): number =>
  state.schedule.filter((g) => g.blueTid === tid || g.redTid === tid).length;

/** Fraction of skill lost by someone who has played `played` of their club's `total` matches. */
export const wearFor = (played: number, total: number, stamina: number): number =>
  Math.min(MAX_WEAR, Math.max(0, played - freshMatches(total, stamina)) * WEAR_PER_MATCH);

export interface Workload {
  played: number;
  /** Matches the club has played so far. */
  total: number;
  share: number;
  /** Most matches of a full season they can play and stay fresh. */
  limit: number;
  /** Fraction of skill the matches they have played cost them now. */
  wear: number;
}

export function workload(state: LeagueState, player: Player): Workload {
  const team = state.teams.find((t) => t.tid === player.tid);
  const total = team ? team.wins + team.losses : 0;
  const played = regularGames(player, state.season);
  const share = total > 0 ? Math.min(1, played / total) : 0;
  return {
    played,
    total,
    share,
    limit: team ? freshMatches(seasonLength(state, team.tid), player.ratings.stamina) : 0,
    wear: restRuleOn(state) ? wearFor(played, total, player.ratings.stamina) : 0,
  };
}

/** What a player loses in this playoff match. Regular-season matches apply theirs in the lineup. */
export const playoffWear = (state: LeagueState, player: Player): number =>
  state.phase === 'PLAYOFFS' ? workload(state, player).wear : 0;

/** Wear as a whole percentage, for showing. Anything real shows as at least 1. */
export const wearPercent = (wear: number): number => (wear > 0 ? Math.max(1, Math.round(wear * 100)) : 0);

/** Would playing the next match leave this player over the line? Coaches rest them if a sub is ready. */
export function overWorked(state: LeagueState, player: Player): boolean {
  if (!restRuleOn(state)) return false;
  const { played, total } = workload(state, player);
  return total >= 2 && (played + 1) / (total + 1) > freshShare(player.ratings.stamina);
}

export const inPlayoffs = (state: LeagueState, tid: number): boolean =>
  state.playoffs.some((s) => s.highSeedTid === tid || s.lowSeedTid === tid);

/** Note which of the user's players go into the playoffs worn, and tell them. Mutates. */
export function noteWear(state: LeagueState): void {
  if (!restRuleOn(state) || state.settings.spectatorMode || !inPlayoffs(state, state.userTid)) return;
  const worn = state.players
    .filter((p) => p.tid === state.userTid)
    .map((p) => ({ p, ...workload(state, p) }))
    .filter((w) => w.wear > 0)
    .sort((a, b) => b.wear - a.wear);
  state.wornLog = [
    ...(state.wornLog ?? []).filter((w) => w.season !== state.season),
    ...worn.map((w) => ({
      season: state.season,
      pid: w.p.pid,
      ign: w.p.ign,
      played: w.played,
      total: w.total,
      percent: wearPercent(w.wear),
    })),
  ];
  if (worn.length === 0) return;
  state.events.push({
    id: `worn-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: `Worn for the playoffs: ${worn.map((w) => `${w.p.ign} −${wearPercent(w.wear)}% (${w.played} of ${w.total} matches)`).join(', ')}. More subs would have kept them fresh.`,
    pids: worn.map((w) => w.p.pid),
    tids: [state.userTid],
  });
}

/**
 * For each club, everyone who came off the bench in these matches: all but the player who played
 * each position most.
 */
export function benchPlayers(games: GameRecord[]): Map<number, Set<number>> {
  const counts = new Map<number, Map<number, number>[]>();
  for (const g of games) {
    for (const box of [g.blue, g.red]) {
      let slots = counts.get(box.tid);
      if (!slots) counts.set(box.tid, (slots = ROLES.map(() => new Map())));
      box.players.slice(0, ROLES.length).forEach((p, i) => slots![i].set(p.pid, (slots![i].get(p.pid) ?? 0) + 1));
    }
  }
  const out = new Map<number, Set<number>>();
  for (const [tid, slots] of counts) {
    const regulars = new Set<number>();
    for (const slot of slots) {
      const most = [...slot].sort((a, b) => b[1] - a[1]).find(([pid]) => !regulars.has(pid));
      if (most) regulars.add(most[0]);
    }
    out.set(tid, new Set(slots.flatMap((slot) => [...slot.keys()]).filter((pid) => !regulars.has(pid))));
  }
  return out;
}
