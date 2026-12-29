import { GameRecord, GameTeamBox, LeagueState, Role, ROLES, SeasonPlayerLine, WorldsAwards, WorldsSeries, WorldsTournament } from '../types';
import { ordinal } from '../utils/format';
import { championLines, ChampionLine, Record2 } from './seasonReport';
import { playerLineOp } from './opggRatings';
import { playerLines } from './seasonSummary';
import { worldsPlace, worldsReward } from './worldsFinish';
import { pastMeetings, worldsRevenge, yearLines } from './worldsStory';
import { isSwiss, isSwissRound, swissRecord } from './worldsFormat';

/**
 * The long read on one Worlds. It is kept when the season ends, because old Worlds lose most of their
 * matches to keep saves small.
 */

export interface WorldsReportGame {
  gid: number;
  won: boolean;
  kills: number;
  foeKills: number;
  gold15: number;
  minutes: number;
  mvp: string;
  picks: string[];
}

export interface WorldsReportSeries {
  id: string;
  round: string;
  knockout: boolean;
  a: string;
  b: string;
  /** Wins for a and b. */
  score: [number, number];
  winner: string;
  mvp?: string;
}

export interface WorldsRunSeries extends WorldsReportSeries {
  foeName: string;
  foeRegion: string;
  foeOvr: number;
  won: boolean;
  games: WorldsReportGame[];
  /** Games of the series that are no longer saved. */
  missing: number;
  /** What you and this club had done to each other at earlier Worlds. */
  history?: string;
}

export interface WorldsFieldTeam {
  id: string;
  abbrev: string;
  name: string;
  region: string;
  seed: string;
  ovr: number;
  place: number;
  series: Record2;
  games: Record2;
  swiss?: Record2;
  yours: boolean;
}

export interface WorldsReport {
  season: number;
  champion: string;
  championRegion: string;
  championFive: { pid: number; ign: string; role: Role; ovr: number }[];
  finalsMvp?: string;
  story: string[];
  you?: { id: string; abbrev: string; place: number; label: string; series: Record2; games: Record2; ovr: number };
  run: WorldsRunSeries[];
  /** Your players at Worlds, with their regular season beside them. */
  players: { worlds: SeasonPlayerLine; season?: SeasonPlayerLine }[];
  final?: WorldsRunSeries;
  field: WorldsFieldTeam[];
  series: WorldsReportSeries[];
  regions: { region: string; clubs: number; best: number; series: Record2; games: Record2 }[];
  awards?: WorldsAwards;
  /** What each visiting club changed the winter before, best finish first. */
  winter?: { abbrev: string; name: string; was: number; now: number; lines: string[] }[];
  leaders: { label: string; rows: { pid: number; ign: string; team: string; value: string }[] }[];
  records: { label: string; value: number; ign: string; team: string; opponent: string; gid: number }[];
  champions: ChampionLine[];
  upsets: { winner: string; loser: string; round: string; gap: number; score: string }[];
  /** True when some matches were already gone, so the stats cover only what is left. */
  partial: boolean;
}

const record = (): Record2 => ({ wins: 0, losses: 0 });
const add = (r: Record2, wins: number, losses: number) => {
  r.wins += wins;
  r.losses += losses;
};
const shortRound = (name: string) => name.replace(/^Worlds /, '');

export function findWorlds(state: LeagueState, season: number): WorldsTournament | undefined {
  if (state.worlds?.season === season) return state.worlds;
  return state.worldsHistory?.find((w) => w.season === season);
}

export function buildWorldsReport(
  state: LeagueState,
  worlds: WorldsTournament,
  userTid: number,
  /** The league's regular-season lines that year. */
  regular: SeasonPlayerLine[]
): WorldsReport | undefined {
  if (!worlds.completed || !worlds.championId) return undefined;
  const byId = new Map(worlds.participants.map((p) => [p.id, p]));
  const abbrev = (id: string) => byId.get(id)?.abbrev ?? '???';
  const ovrOf = (id: string) => {
    const five = byId.get(id)?.starters.slice(0, 5) ?? [];
    return Math.round(five.reduce((n, p) => n + p.ratings.ovr, 0) / Math.max(1, five.length));
  };
  const series = worlds.series.filter((s) => s.winnerId).sort((a, b) => a.round - b.round);
  const seriesByGid = new Map(series.flatMap((s) => s.gids.map((gid) => [gid, s] as const)));
  const games = worlds.games.filter((g) => seriesByGid.has(g.gid));
  const knockout = (s: WorldsSeries) => !isSwissRound(worlds, s);
  const sidesOf = (g: GameRecord) => {
    const s = seriesByGid.get(g.gid)!;
    return ([['blue', s.blueId], ['red', s.redId]] as const).map(([side, id]) => ({
      tid: byId.get(id)?.tid ?? -1,
      team: abbrev(id),
      id,
      box: g[side] as GameTeamBox,
    }));
  };
  const winsOf = (s: WorldsSeries, id: string): [number, number] =>
    s.blueId === id ? [s.blueWins, s.redWins] : [s.redWins, s.blueWins];

  const lineFor = (s: WorldsSeries): WorldsReportSeries => {
    const a = s.winnerId!;
    const b = a === s.blueId ? s.redId : s.blueId;
    return { id: s.id, round: shortRound(s.roundName), knockout: knockout(s), a: abbrev(a), b: abbrev(b), score: winsOf(s, a), winner: abbrev(a), mvp: s.mvpIgn };
  };

  const before = (foeId: string): string | undefined => {
    if (userTid !== state.userTid) return undefined;
    const met = pastMeetings(state, foeId).filter((m) => m.season < worlds.season);
    if (met.length === 0) return undefined;
    const ending = [...met].reverse().find((m) => m.final);
    return (
      `You had met ${met.length} ${met.length === 1 ? 'time' : 'times'} before and won ${met.filter((m) => m.won).length}.` +
      (ending ? (ending.won ? ` You ended their ${ending.season} run.` : ` They ended your ${ending.season} run.`) : '')
    );
  };

  /** One series read from a club's side, game by game. */
  const club = (id: string) => byId.get(id)?.tid === userTid;
  const runSeries = (s: WorldsSeries, id: string): WorldsRunSeries => {
    const foeId = s.blueId === id ? s.redId : s.blueId;
    const foe = byId.get(foeId);
    const played = games.filter((g) => seriesByGid.get(g.gid) === s);
    return {
      ...lineFor(s),
      a: abbrev(id),
      b: abbrev(foeId),
      score: winsOf(s, id),
      foeName: foe?.name ?? '???',
      foeRegion: foe?.region ?? '',
      foeOvr: ovrOf(foeId),
      won: s.winnerId === id,
      history: club(id) ? before(foeId) : undefined,
      missing: s.gids.length - played.length,
      games: played.map((g) => {
        const [us, them] = sidesOf(g).sort((x) => (x.id === id ? -1 : 1));
        const all = [...g.blue.players, ...g.red.players];
        return {
          gid: g.gid,
          won: us.box.won,
          kills: us.box.kills,
          foeKills: them.box.kills,
          gold15: us.box.players.reduce((n, p) => n + p.goldDiff15, 0),
          minutes: g.durationMin,
          mvp: all.find((p) => p.pid === g.mvpPid)?.ign ?? '',
          picks: us.box.picks,
        };
      }),
    };
  };

  const field: WorldsFieldTeam[] = worlds.participants
    .map((club) => {
      const own = series.filter((s) => s.blueId === club.id || s.redId === club.id);
      const total = { series: record(), games: record() };
      for (const s of own) {
        const [w, l] = winsOf(s, club.id);
        add(total.games, w, l);
        add(total.series, s.winnerId === club.id ? 1 : 0, s.winnerId === club.id ? 0 : 1);
      }
      const swiss = isSwiss(worlds) ? swissRecord(worlds, club.id) : undefined;
      return {
        id: club.id,
        abbrev: club.abbrev,
        name: club.name,
        region: club.region,
        seed: club.seedLabel,
        ovr: ovrOf(club.id),
        place: worldsPlace(worlds, club.id) ?? worlds.participants.length,
        ...total,
        swiss: swiss && { wins: swiss.wins, losses: swiss.losses },
        yours: club.tid === userTid,
      };
    })
    .sort((a, b) => a.place - b.place || b.series.wins - a.series.wins || b.games.wins - b.games.losses - (a.games.wins - a.games.losses));

  const regions = [...new Set(field.map((t) => t.region))]
    .map((region) => {
      const clubs = field.filter((t) => t.region === region);
      const total = { series: record(), games: record() };
      for (const s of series) {
        const [blue, red] = [byId.get(s.blueId), byId.get(s.redId)];
        // Only matches against other regions say anything about a region
        if (!blue || !red || blue.region === red.region) continue;
        const mine = blue.region === region ? blue : red.region === region ? red : undefined;
        if (!mine) continue;
        const [w, l] = winsOf(s, mine.id);
        add(total.games, w, l);
        add(total.series, s.winnerId === mine.id ? 1 : 0, s.winnerId === mine.id ? 0 : 1);
      }
      return { region, clubs: clubs.length, best: Math.min(...clubs.map((c) => c.place)), ...total };
    })
    .sort((a, b) => a.best - b.best || b.series.wins - b.series.losses - (a.series.wins - a.series.losses));

  const me = field.find((t) => t.yours);
  const myClub = me && byId.get(me.id);
  const run = me ? series.filter((s) => s.blueId === me.id || s.redId === me.id).map((s) => runSeries(s, me.id)) : [];

  const lines = playerLines(games, sidesOf);
  const myAbbrev = me?.abbrev;
  const players = lines
    .filter((p) => myClub && p.team === myAbbrev)
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || b.gp - a.gp)
    .map((p) => ({ worlds: p, season: regular.find((r) => r.pid === p.pid) }));

  const enough = lines.filter((p) => p.gp >= Math.min(5, Math.max(...lines.map((l) => l.gp))));
  const stats: [string, (p: SeasonPlayerLine) => number, (v: number) => string][] = [
    ['OP score', (p) => playerLineOp(p), (v) => v.toFixed(1)],
    ['KDA', (p) => (p.kills + p.assists) / Math.max(1, p.deaths), (v) => v.toFixed(2)],
    ['Kills', (p) => p.kills, String],
    ['Damage a minute', (p) => p.dpm, (v) => String(Math.round(v))],
    ['Gold diff at 15', (p) => p.gd15, (v) => `${v > 0 ? '+' : ''}${Math.round(v)}`],
    ['CS a minute', (p) => p.csm, (v) => v.toFixed(1)],
  ];
  const leaders = stats.map(([label, of, show]) => ({
    label,
    rows: [...enough]
      .sort((a, b) => of(b) - of(a))
      .slice(0, 5)
      .map((p) => ({ pid: p.pid, ign: p.ign, team: p.team, value: show(of(p)) })),
  }));

  const records = (
    [
      ['Most kills in a game', (p) => p.kills],
      ['Most assists in a game', (p) => p.assists],
      ['Highest damage a minute', (p) => Math.round(p.dpm)],
      ['Biggest gold lead at 15', (p) => p.goldDiff15],
    ] as [string, (p: GameTeamBox['players'][number]) => number][]
  ).flatMap(([label, of]) => {
    let best: WorldsReport['records'][number] | undefined;
    for (const g of games) {
      const [blue, red] = sidesOf(g);
      for (const [own, other] of [[blue, red], [red, blue]]) {
        for (const p of own.box.players) {
          if (!best || of(p) > best.value) best = { label, value: of(p), ign: p.ign, team: own.team, opponent: other.team, gid: g.gid };
        }
      }
    }
    return best ? [best] : [];
  });

  const upsets = series
    .map((s) => {
      const loserId = s.winnerId === s.blueId ? s.redId : s.blueId;
      const [w, l] = winsOf(s, s.winnerId!);
      return {
        winner: abbrev(s.winnerId!),
        loser: abbrev(loserId),
        round: shortRound(s.roundName),
        gap: ovrOf(loserId) - ovrOf(s.winnerId!),
        score: `${w}–${l}`,
      };
    })
    .filter((u) => u.gap >= 2)
    .sort((a, b) => b.gap - a.gap)
    .slice(0, 6);

  const champion = byId.get(worlds.championId)!;
  const finalSeries = series.find((s) => s.final) ?? series.filter((s) => !s.nextSeriesId && knockout(s)).pop();
  const final = finalSeries && runSeries(finalSeries, worlds.championId);
  const reward = me && worldsReward(state, me.place, isSwiss(worlds));
  const championRow = field.find((t) => t.id === champion.id)!;
  const titles = (state.worldsHistory ?? []).filter((w) => w.championId === champion.id && w.season <= worlds.season).length;

  const story: string[] = [];
  story.push(
    `${champion.name} (${champion.region}) won the Season ${worlds.season} World Championship` +
      (final ? `, beating ${final.foeName} ${final.score[0]}–${final.score[1]} in the final.` : '.') +
      (titles > 1 ? ` It is their ${ordinal(titles)} world title.` : '')
  );
  story.push(
    `They won ${championRow.games.wins} games and lost ${championRow.games.losses} on the way` +
      (worlds.finalsMvpIgn ? `, and ${worlds.finalsMvpIgn} was Finals MVP.` : '.')
  );
  const favourite = [...field].sort((a, b) => b.ovr - a.ovr)[0];
  if (favourite.id !== champion.id) {
    story.push(`${favourite.name} had the strongest five on paper (${favourite.ovr} OVR) and finished ${ordinal(favourite.place)}.`);
  }
  if (me && reward) {
    const out = [...run].reverse().find((s) => !s.won);
    story.push(
      me.place === 1
        ? `Your club went all the way: ${me.series.wins} series won, ${me.games.wins}–${me.games.losses} in games.`
        : `Your club went ${me.series.wins}–${me.series.losses} in series and ${me.games.wins}–${me.games.losses} in games. ${reward.label}` +
            (out ? `, with the last defeat against ${out.foeName}, ${out.score[0]}–${out.score[1]}.` : '.')
    );
  } else {
    story.push('Your club did not qualify.');
  }
  const revenge = userTid === state.userTid ? worldsRevenge(state, worlds.season) : undefined;
  if (revenge) story.push(`You got your revenge: ${revenge}, who had ended an earlier run of yours, went home at your hands.`);
  const winter = field.flatMap((t) => {
    const rival = byId.get(t.id)!;
    return rival.tid === undefined && rival.year?.season === worlds.season
      ? [{ abbrev: t.abbrev, name: t.name, was: Math.round(rival.year.was), now: t.ovr, lines: yearLines(rival) }]
      : [];
  });

  return {
    season: worlds.season,
    champion: champion.name,
    championRegion: champion.region,
    championFive: champion.starters.slice(0, 5).map((p, i) => ({ pid: p.pid, ign: p.ign, role: ROLES[i], ovr: p.ratings.ovr })),
    finalsMvp: worlds.finalsMvpIgn,
    story,
    you: me && reward && { id: me.id, abbrev: me.abbrev, place: me.place, label: reward.label, series: me.series, games: me.games, ovr: me.ovr },
    run,
    players,
    final,
    field,
    series: series.map(lineFor),
    regions,
    awards: worlds.awards,
    winter: winter.length ? winter : undefined,
    leaders,
    records,
    champions: championLines(games, (g) => [g.blue, g.red]),
    upsets,
    partial: series.some((s) => s.gids.length > games.filter((g) => seriesByGid.get(g.gid) === s).length),
  };
}

/** The saved report once the season is over, otherwise worked out from the Worlds just played. */
export function getWorldsReport(state: LeagueState, season: number): WorldsReport | undefined {
  const saved = state.worldsReports?.find((r) => r.season === season);
  if (saved) return saved;
  const summary = state.seasonSummaries?.find((s) => s.season === season);
  const worlds = findWorlds(state, season);
  const regular =
    summary?.players.regular ??
    playerLines(
      state.games.filter((g) => g.season === season && !g.playoffs),
      (g) => [g.blue, g.red].map((box) => ({ tid: box.tid, team: state.teams.find((t) => t.tid === box.tid)?.abbrev ?? '???', box }))
    );
  return worlds && buildWorldsReport(state, worlds, summary?.userTid ?? state.userTid, regular);
}

/** Seasons with a finished Worlds to read about, newest first. */
export function listWorldsSeasons(state: LeagueState): number[] {
  const seasons = new Set((state.worldsReports ?? []).map((r) => r.season));
  for (const w of state.worldsHistory ?? []) if (w.completed) seasons.add(w.season);
  if (state.worlds?.completed) seasons.add(state.worlds.season);
  return [...seasons].sort((a, b) => b - a);
}
