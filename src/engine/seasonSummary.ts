import {
  GameRecord,
  GameTeamBox,
  LeagueState,
  SeasonPlayerLine,
  SeasonSummary,
  SeasonTeamLine,
  WorldsTournament,
} from '../types';
import { ANALYSTS, countRightPicks, getOddsFor } from './analysts';
import { computeGameOpggRatings } from './opggRatings';
import { worldsPlace, worldsReward } from './worldsFinish';
import { isSwiss } from './worldsFormat';
import { buildWorldsReport } from './worldsReport';

interface Side {
  tid: number;
  team: string;
  box: GameTeamBox;
}

/** Add up every player's matches. Averages are taken once all matches are in. */
export function playerLines(games: GameRecord[], sidesOf: (g: GameRecord) => Side[]): SeasonPlayerLine[] {
  const lines = new Map<number, SeasonPlayerLine & { minutes: number; cs: number; opSum: number }>();
  for (const game of games) {
    const opRatings = computeGameOpggRatings(game);
    for (const { tid, team, box } of sidesOf(game)) {
      for (const p of box.players) {
        let line = lines.get(p.pid);
        if (!line) {
          line = {
            pid: p.pid, ign: p.ign, role: p.role, team, tid, gp: 0, wins: 0,
            kills: 0, deaths: 0, assists: 0, dpm: 0, csm: 0, gd15: 0, mvp: 0, kp: 0, minutes: 0, cs: 0, opSum: 0,
          };
          lines.set(p.pid, line);
        }
        line.team = team;
        line.tid = tid;
        line.gp++;
        if (box.won) line.wins++;
        line.kills += p.kills;
        line.deaths += p.deaths;
        line.assists += p.assists;
        line.dpm += p.dpm;
        line.gd15 += p.goldDiff15;
        line.mvp += p.mvpScore;
        line.opSum += opRatings.get(p.pid)?.score ?? 5.0;
        line.kp += p.kp;
        line.cs += p.cs;
        line.minutes += game.durationMin;
      }
    }
  }
  const round = (v: number, places = 0) => Number(v.toFixed(places));
  return [...lines.values()].map(({ minutes, cs, opSum, ...line }) => ({
    ...line,
    dpm: round(line.dpm / line.gp),
    csm: round(cs / Math.max(1, minutes), 1),
    gd15: round(line.gd15 / line.gp),
    mvp: round(line.mvp / line.gp, 1),
    op: round(opSum / line.gp, 1),
    kp: round(line.kp / line.gp, 3),
  }));
}

function teamLines(state: LeagueState, season: number, games: GameRecord[]): SeasonTeamLine[] {
  return state.teams
    .map((team) => {
      const own = games.filter((g) => g.blue.tid === team.tid || g.red.tid === team.tid);
      const n = Math.max(1, own.length);
      const boxes = own.map((g) => (g.blue.tid === team.tid ? g.blue : g.red));
      const perGame = (pick: (b: GameTeamBox) => number) =>
        Number((boxes.reduce((sum, b) => sum + pick(b), 0) / n).toFixed(2));
      const blue = own.filter((g) => g.blue.tid === team.tid);
      const red = own.filter((g) => g.red.tid === team.tid);
      const won = (list: GameRecord[]) => list.filter((g) => g.winnerTid === team.tid).length;
      return {
        tid: team.tid,
        name: team.name,
        abbrev: team.abbrev,
        color: team.color,
        wins: won(own),
        losses: own.length - won(own),
        blueWins: won(blue),
        blueGames: blue.length,
        redWins: won(red),
        redGames: red.length,
        gold15: Math.round(perGame((b) => b.players.reduce((sum, p) => sum + p.goldDiff15, 0))),
        dragons: perGame((b) => b.dragons),
        heralds: perGame((b) => b.heralds),
        barons: perGame((b) => b.barons),
        towers: perGame((b) => b.towers),
        minutes: Number((own.reduce((sum, g) => sum + g.durationMin, 0) / n).toFixed(1)),
        finish: team.history.find((h) => h.season === season)?.playoffResult ?? '',
      };
    })
    .filter((t) => t.wins + t.losses > 0)
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.gold15 - a.gold15);
}

function worldsOf(state: LeagueState, season: number): WorldsTournament | undefined {
  if (state.worlds?.season === season) return state.worlds;
  return state.worldsHistory?.find((w) => w.season === season);
}

function worldsSides(worlds: WorldsTournament) {
  const teamById = new Map(worlds.participants.map((p) => [p.id, p]));
  const seriesById = new Map(worlds.series.map((s) => [s.id, s]));
  return (g: GameRecord): Side[] => {
    const series = seriesById.get(g.seriesId ?? '');
    return ([['blue', series?.blueId], ['red', series?.redId]] as const).map(([side, id]) => {
      const team = teamById.get(id ?? '');
      return { tid: team?.tid ?? -1, team: team?.abbrev ?? '???', box: g[side] };
    });
  };
}

function singleGameRecords(games: GameRecord[], sidesOf: (g: GameRecord) => Side[]) {
  const stats: { label: string; of: (p: GameTeamBox['players'][number], ratings: ReturnType<typeof computeGameOpggRatings>) => number }[] = [
    { label: 'Most kills', of: (p) => p.kills },
    { label: 'Most assists', of: (p) => p.assists },
    { label: 'Highest damage per minute', of: (p) => Math.round(p.dpm) },
    { label: 'Biggest gold lead at 15', of: (p) => p.goldDiff15 },
    { label: 'Highest OP score', of: (p, ratings) => ratings.get(p.pid)?.score ?? 0 },
  ];
  return stats.flatMap(({ label, of }) => {
    let best: SeasonSummary['records'][number] | undefined;
    for (const g of games) {
      const ratings = computeGameOpggRatings(g);
      const [blue, red] = sidesOf(g);
      for (const [own, other] of [[blue, red], [red, blue]]) {
        for (const p of own.box.players) {
          const val = of(p, ratings);
          if (best && val <= best.value) continue;
          best = { label, value: val, pid: p.pid, ign: p.ign, team: own.team, opponent: other.team, gid: g.gid };
        }
      }
    }
    return best ? [best] : [];
  });
}

/** Everything the season page shows, worked out from a season's saved matches. */
export function buildSeasonSummary(state: LeagueState, season: number): SeasonSummary {
  const games = state.games.filter((g) => g.season === season);
  const regular = games.filter((g) => !g.playoffs);
  const abbrev = new Map(state.teams.map((t) => [t.tid, t.abbrev]));
  const leagueSides = (g: GameRecord): Side[] =>
    [g.blue, g.red].map((box) => ({ tid: box.tid, team: abbrev.get(box.tid) ?? '???', box }));

  const worlds = worldsOf(state, season);
  const awards = state.awards.find((a) => a.season === season);
  const teams = teamLines(state, season, regular);
  const teamName = (tid?: number) => state.teams.find((t) => t.tid === tid)?.name;

  const userPlace = teams.findIndex((t) => t.tid === state.userTid) + 1;
  const userWorlds = worlds?.participants.find((p) => p.tid === state.userTid);
  const worldsResult = !worlds
    ? undefined
    : !userWorlds
      ? 'Did not qualify'
      : worldsReward(state, worldsPlace(worlds, userWorlds.id) ?? Infinity, isSwiss(worlds)).label;

  const preview = state.seasonPreviews?.find((p) => p.season === season);
  const graded = preview?.record ?? countRightPicks(games);
  const picks = preview?.analysts.map((pick) => {
    const i = ANALYSTS.findIndex((a) => a.id === pick.id);
    return {
      name: ANALYSTS[i]?.name ?? pick.id,
      champion: abbrev.get(pick.championTid) ?? '???',
      championRight: awards ? pick.championTid === awards.championTid : undefined,
      matchPct: graded.total > 0 ? Math.round((graded.right[i] / graded.total) * 100) : undefined,
    };
  });

  const upsets = games
    .filter((g) => g.analystOdds)
    .map((g) => ({
      gid: g.gid,
      chance: getOddsFor(g, g.winnerTid)!,
      winner: abbrev.get(g.winnerTid) ?? '???',
      loser: abbrev.get(g.winnerTid === g.blue.tid ? g.red.tid : g.blue.tid) ?? '???',
      stage: g.playoffs ? (g.roundName ?? 'Playoffs') : `Day ${g.day}`,
    }))
    .filter((u) => u.chance < 50)
    .sort((a, b) => a.chance - b.chance)
    .slice(0, 5);

  return {
    season,
    userTid: state.userTid,
    champion: teamName(awards?.championTid),
    worldsChampion: worlds?.championName,
    worldsResult,
    userFinish:
      userPlace > 0
        ? {
            place: userPlace,
            wins: teams[userPlace - 1].wins,
            losses: teams[userPlace - 1].losses,
            playoffs: teams[userPlace - 1].finish,
          }
        : undefined,
    awards: [
      ['MVP', awards?.mvp],
      ['Finals MVP', awards?.finalsMvp],
      ['Rookie of the Year', awards?.roy],
      ['Most Improved', awards?.mip],
      ['Sixth Man', awards?.sixthMan],
    ].flatMap(([label, who]) =>
      who && typeof who === 'object'
        ? [{ label: label as string, pid: who.pid, ign: who.ign, team: abbrev.get(who.tid) ?? '???' }]
        : []
    ),
    picks,
    teams,
    players: {
      regular: playerLines(regular, leagueSides),
      playoffs: playerLines(games.filter((g) => g.playoffs), leagueSides),
      worlds: worlds ? playerLines(worlds.games, worldsSides(worlds)) : [],
    },
    records: singleGameRecords(games, leagueSides),
    upsets,
  };
}

/** A season's summary: the saved one once the season is over, otherwise worked out from today. */
export function getSeasonSummary(state: LeagueState, season: number): SeasonSummary {
  return state.seasonSummaries?.find((s) => s.season === season) ?? buildSeasonSummary(state, season);
}

/** Seasons with something to show, newest first. */
export function listSummarySeasons(state: LeagueState): number[] {
  const seasons = new Set((state.seasonSummaries ?? []).map((s) => s.season));
  for (const g of state.games) seasons.add(g.season);
  return [...seasons].sort((a, b) => b - a);
}

/** Keep the season's summary. Call before the season number moves on. */
export function saveSeasonSummary(state: LeagueState): void {
  if (!state.games.some((g) => g.season === state.season)) return;
  state.seasonSummaries = [
    ...(state.seasonSummaries ?? []).filter((s) => s.season !== state.season),
    buildSeasonSummary(state, state.season),
  ];
  const worlds = worldsOf(state, state.season);
  const report = worlds && buildWorldsReport(state, worlds, state.userTid, getSeasonSummary(state, state.season).players.regular);
  if (report) state.worldsReports = [...(state.worldsReports ?? []).filter((r) => r.season !== report.season), report];
}
