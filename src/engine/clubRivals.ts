import { LeagueState, Player, Role, ROLES, TeamRivalry } from '../types';
import { getStandings } from './league';
import { playerRivalryKey, teamRivalryKey } from './rivalries';

/** Everything the user's feuds have to show. It only reads the league, so nothing is saved or changed. */

export interface ClubRival {
  tid: number;
  heat: number;
  tier: TeamRivalry['tier'];
  /** Games won against each other, all time, from the user's side. */
  wins: number;
  losses: number;
  seriesWon: number;
  seriesLost: number;
}

function toRival(state: LeagueState, r: TeamRivalry): ClubRival {
  const a = r.tidA === state.userTid;
  return {
    tid: a ? r.tidB : r.tidA,
    heat: r.heat,
    tier: r.tier,
    wins: a ? r.winsA : r.winsB,
    losses: a ? r.winsB : r.winsA,
    seriesWon: a ? r.playoffSeriesA : r.playoffSeriesB,
    seriesLost: a ? r.playoffSeriesB : r.playoffSeriesA,
  };
}

/** The user's rivals, hottest first. */
export function clubRivals(state: LeagueState, count = 3): ClubRival[] {
  if (state.settings.spectatorMode) return [];
  return Object.values(state.rivalryTracker?.teamRivalries ?? {})
    .filter((r) => (r.tidA === state.userTid || r.tidB === state.userTid) && r.heat > 0)
    .filter((r) => state.teams.some((t) => t.tid === (r.tidA === state.userTid ? r.tidB : r.tidA)))
    .sort((x, y) => y.heat - x.heat || y.winsA + y.winsB - (x.winsA + x.winsB))
    .slice(0, count)
    .map((r) => toRival(state, r));
}

/** Head to head with any club, if the two have met. */
export function recordVs(state: LeagueState, tid: number): ClubRival | undefined {
  const r = state.rivalryTracker?.teamRivalries?.[teamRivalryKey(state.userTid, tid)];
  return r && toRival(state, r);
}

/** Games one player has won and lost facing another in the same role. */
export function duel(state: LeagueState, mine: Player, theirs: Player): { wins: number; losses: number } | undefined {
  const r = state.rivalryTracker?.playerRivalries?.[playerRivalryKey(mine.pid, theirs.pid)];
  if (!r || r.games === 0) return undefined;
  return r.pidA === mine.pid ? { wins: r.winsA, losses: r.winsB } : { wins: r.winsB, losses: r.winsA };
}

export interface RivalDossier extends ClubRival {
  place: number;
  seasonWins: number;
  seasonLosses: number;
  /** Match day of the next meeting this season. */
  nextDay?: number;
  last?: { gid: number; won: boolean; kills: number; against: number };
  lanes: { role: Role; mine: Player; theirs: Player; wins: number; losses: number }[];
  news: { id: string; text: string }[];
}

export function rivalDossier(state: LeagueState, rival: ClubRival): RivalDossier {
  const standings = getStandings(state);
  const place = standings.findIndex((t) => t.tid === rival.tid);
  const both = (a: number, b: number) =>
    (a === state.userTid && b === rival.tid) || (a === rival.tid && b === state.userTid);
  const game = [...state.games].reverse().find((g) => both(g.blue.tid, g.red.tid));
  const starter = (tid: number, slot: number) => state.players.find((p) => p.tid === tid && p.rosterSlot === slot);
  return {
    ...rival,
    place: place + 1,
    seasonWins: standings[place]?.wins ?? 0,
    seasonLosses: standings[place]?.losses ?? 0,
    nextDay: state.phase === 'REGULAR_SEASON' ? state.schedule.find((g) => !g.played && both(g.blueTid, g.redTid))?.day : undefined,
    last: game && {
      gid: game.gid,
      won: game.winnerTid === state.userTid,
      kills: game.blue.tid === state.userTid ? game.blue.kills : game.red.kills,
      against: game.blue.tid === state.userTid ? game.red.kills : game.blue.kills,
    },
    lanes: ROLES.flatMap((role, slot) => {
      const mine = starter(state.userTid, slot);
      const theirs = starter(rival.tid, slot);
      if (!mine || !theirs) return [];
      return [{ role, mine, theirs, ...(duel(state, mine, theirs) ?? { wins: 0, losses: 0 }) }];
    }),
    news: state.events
      .filter((e) => e.season === state.season && e.tids?.includes(rival.tid) && !e.tids.includes(state.userTid))
      .slice(-3)
      .reverse()
      .map((e) => ({ id: e.id, text: e.text })),
  };
}
