import { questCash } from '../engine/quests';
import { GameRecord, LeagueState } from '../types';
import { getMatchTeams, getSeriesScore } from './matchLookup';

/** A small message in the corner of the screen. */
export interface Notice {
  id: string;
  kind: 'win' | 'loss' | 'quest' | 'feat' | 'signing' | 'trade' | 'info';
  title: string;
  subtitle: string;
  accentColor?: string;
  /** Match to open when the notice is clicked. */
  gid?: number;
}

/** Whether a match ended its series. */
function decidedSeries(state: LeagueState, game: GameRecord): boolean {
  const league = [...state.playoffs, ...(state.qualifier?.series ?? [])].find((s) => s.gids.includes(game.gid));
  if (league) return league.winnerTid !== undefined && league.gids[league.gids.length - 1] === game.gid;
  const worlds = [...(state.worlds?.series ?? []), ...(state.clash?.series ?? [])].find((s) => s.gids.includes(game.gid));
  return Boolean(worlds?.winnerId) && worlds!.gids[worlds!.gids.length - 1] === game.gid;
}

/** Matches played between two states, in the league, at the Clash and at Worlds, oldest first. */
export function getNewGames(prev: LeagueState, next: LeagueState): GameRecord[] {
  const byGid = new Map<number, GameRecord>();
  const worlds = [...(next.worldsHistory ?? []), ...(next.worlds ? [next.worlds] : [])];
  for (const games of [next.games, next.clash?.games ?? [], ...worlds.map((w) => w.games ?? [])]) {
    for (const g of games) if (g.gid >= prev.nextGid) byGid.set(g.gid, g);
  }
  return [...byGid.values()].sort((a, b) => a.gid - b.gid);
}

export function isUserGame(state: LeagueState, g: GameRecord): boolean {
  return g.blue.tid === state.userTid || g.red.tid === state.userTid;
}

/** The result of one match from the side of `tid`. */
function describeGame(state: LeagueState, g: GameRecord, tid: number) {
  const isBlue = g.blue.tid === tid;
  const teams = getMatchTeams(state, g);
  const series = getSeriesScore(state, g);
  return {
    won: g.winnerTid === tid,
    team: (isBlue ? teams.blue : teams.red)?.abbrev ?? 'Winner',
    opponent: (isBlue ? teams.red : teams.blue)?.abbrev ?? 'Opponent',
    kills: isBlue ? `${g.blue.kills}–${g.red.kills}` : `${g.red.kills}–${g.blue.kills}`,
    series: series && (isBlue ? series : ([series[1], series[0]] as const)),
  };
}

function describeUserResults(prev: LeagueState, next: LeagueState, games: GameRecord[]): Notice {
  const last = games[games.length - 1];
  const r = describeGame(next, last, next.userTid);
  const seriesText = r.series && `${r.series[0]}–${r.series[1]}`;
  const base = { id: `result-${last.gid}`, gid: last.gid };

  if (games.every((g) => g.seriesId === last.seriesId && g.season === last.season) && r.series) {
    const kind = r.won ? 'win' : 'loss';
    if (decidedSeries(next, last)) {
      const title = `${r.won ? 'WIN' : 'LOSS'} ${seriesText} vs ${r.opponent}`;
      return { ...base, kind, title, subtitle: `${last.roundName ?? 'Series'} decided` };
    }
    return {
      ...base,
      kind,
      title: `${r.won ? 'WIN' : 'LOSS'}, ${r.kills} kills`,
      subtitle: `Series ${seriesText} vs ${r.opponent}`,
    };
  }

  if (games.length === 1) {
    const title = `${r.won ? 'WIN' : 'LOSS'}, ${r.kills} kills`;
    return { ...base, kind: r.won ? 'win' : 'loss', title, subtitle: `vs ${r.opponent}` };
  }

  const wins = games.filter((g) => g.winnerTid === next.userTid).length;
  const losses = games.length - wins;
  const sameWeek = prev.season === next.season && !last.playoffs && next.day - prev.day <= 7;
  return {
    ...base,
    kind: wins >= losses ? 'win' : 'loss',
    title: `${wins}–${losses} ${sameWeek ? 'this week' : `in ${games.length} matches`}`,
    subtitle: `Last: ${r.won ? 'beat' : 'lost to'} ${r.opponent} ${
      r.series ? `in ${last.roundName ?? 'the playoffs'} (${seriesText})` : `(${r.kills} kills)`
    }`,
  };
}

function describeOtherResults(next: LeagueState, games: GameRecord[]): Notice {
  const last = games[games.length - 1];
  const r = describeGame(next, last, last.winnerTid);
  const score = r.series ? `series ${r.series[0]}–${r.series[1]}` : `${r.kills} kills`;
  if (next.worlds?.completed && next.worlds.games.some((g) => g.gid === last.gid)) {
    return {
      id: `result-${last.gid}`,
      gid: last.gid,
      kind: 'info',
      title: `${next.worlds.championName} won Worlds`,
      subtitle: `Beat ${r.opponent} in the final, ${score}`,
    };
  }
  return {
    id: `result-${last.gid}`,
    gid: last.gid,
    kind: 'info',
    title: games.length === 1 ? `${r.team} beat ${r.opponent}` : `${games.length} matches played`,
    subtitle: games.length === 1 ? score : `Last: ${r.team} beat ${r.opponent}, ${score}`,
  };
}

/**
 * What to announce after simulating from one state to the next: at most one card each for results,
 * quests and feats. `shownGid` is a match whose result is already on screen.
 */
export function getSimNotices(prev: LeagueState, next: LeagueState, shownGid?: number): Notice[] {
  const notices: Notice[] = [];
  const games = getNewGames(prev, next);
  const mine = games.filter((g) => isUserGame(next, g));
  if (mine.length > 0) {
    if (mine.length > 1 || mine[0].gid !== shownGid) {
      notices.push(describeUserResults(prev, next, mine));
    }
  } else if (games.length > 0 && !(games.length === 1 && games[0].gid === shownGid)) {
    notices.push(describeOtherResults(next, games));
  }

  const open = new Set((prev.quests ?? []).filter((q) => !q.completed).map((q) => q.id));
  const done = (next.quests ?? []).filter((q) => q.completed && open.has(q.id));
  if (done.length > 0) {
    const cash = done.reduce((sum, q) => sum + questCash(next, q), 0);
    const tokens = done.filter((q) => q.reward.token).length;
    notices.push({
      id: `quest-${done.map((q) => q.id).join('-')}`,
      kind: 'quest',
      title: done.length === 1 ? 'Quest complete' : `${done.length} quests complete`,
      subtitle: `${done.map((q) => q.title).join(', ')} · +$${cash}K${tokens > 0 ? ` · +${tokens} growth token${tokens > 1 ? 's' : ''}` : ''}`,
    });
  }

  const offered = new Set((prev.tradeOffers ?? []).map((o) => o.id));
  const offers = (next.tradeOffers ?? []).filter((o) => !offered.has(o.id));
  if (offers.length > 0) {
    const from = offers.map((o) => next.teams.find((t) => t.tid === o.fromTid)?.abbrev).join(' and ');
    notices.push({
      id: offers[0].id,
      kind: 'trade',
      title: offers.length === 1 ? 'Trade offer' : `${offers.length} trade offers`,
      subtitle: `From ${from}. Answer on Home before the next match day.`,
    });
  }

  const known = new Set(prev.events.map((e) => e.id));
  const feats = next.events.filter(
    (e) =>
      (e.type === 'feat' || e.id.startsWith('revsweep-')) &&
      e.tids?.[0] === next.userTid &&
      !known.has(e.id)
  );
  if (feats.length > 0) {
    const last = feats[feats.length - 1];
    notices.push({
      id: last.id,
      kind: 'feat',
      title: feats.length === 1 ? 'Achievement' : `${feats.length} achievements`,
      subtitle: last.text,
      gid: last.gid,
    });
  }
  return notices;
}
