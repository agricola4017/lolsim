import { GameRecord, GameTeamBox, LeagueState, PlayoffSeries, Role, ROLES, SeasonPlayerLine } from '../types';
import { benchPlayers } from './workload';
import { ordinal } from '../utils/format';
import { getOddsFor } from './analysts';
import { getSeasonSummary, playerLines } from './seasonSummary';

/**
 * The long read on one league season, worked out from its saved matches and from the club's point of view.
 * Nothing here is stored: a season's league matches stay in the save.
 */

export interface ReportGame {
  gid: number;
  /** "Day 12" or the playoff round. */
  stage: string;
  opponent: string;
  won: boolean;
  kills: number;
  foeKills: number;
  minutes: number;
}

export interface Moment extends ReportGame {
  label: string;
  note: string;
}

export interface ChampionLine {
  name: string;
  games: number;
  wins: number;
  bans: number;
}

export interface ReportPlayer {
  line: SeasonPlayerLine;
  /** Place among everyone in the role who played enough, by average match score. */
  rank?: number;
  of: number;
  rolePar: { dpm: number; gd15: number; kda: number; kp: number };
  champions: ChampionLine[];
  best?: ReportGame & { k: number; d: number; a: number };
  playoffs?: SeasonPlayerLine;
  awards: string[];
  /** Rating before and after the offseason that followed, once it has happened. */
  change?: { from: number; to: number; note: string };
}

export interface TeamRank {
  label: string;
  value: number;
  average: number;
  rank: number;
  of: number;
  digits: number;
  signed?: boolean;
}

export interface Record2 {
  wins: number;
  losses: number;
}

export interface SeriesLine {
  id: string;
  round: string;
  home: string;
  away: string;
  score: string;
  winner: string;
  yours: boolean;
  games: ReportGame[];
}

/** Matches off the bench before a substitute is ranked best or worst. */
export const MIN_JUDGED_GAMES = 3;

export interface BenchLine {
  pid: number;
  ign: string;
  role: Role;
  games: number;
  wins: number;
  kda: number;
  /** Average match impact, where 100 is average. */
  impact?: number;
}

export interface SeasonReport {
  season: number;
  /** A few plain sentences on how it went. */
  story: string[];
  place?: number;
  teams: number;
  record: Record2;
  lastRecord?: Record2 & { place: number };
  predicted?: number;
  /** Wins minus losses after each league match, in order. */
  form: { day: number; net: number; won: boolean; gid: number; opponent: string }[];
  firstHalf: Record2;
  secondHalf: Record2;
  blue: Record2;
  red: Record2;
  winStreak: number;
  lossStreak: number;
  moments: Moment[];
  opponents: (Record2 & { team: string; gold15: number })[];
  ranks: TeamRank[];
  players: ReportPlayer[];
  /** Your substitutes, best first. */
  bench: BenchLine[];
  /** Who went into the playoffs worn from playing too much of the season. */
  worn: { pid: number; ign: string; played: number; total: number; percent: number }[];
  clubChampions: ChampionLine[];
  leagueChampions: ChampionLine[];
  playoffs: SeriesLine[];
  qualifier: SeriesLine[];
  news: string[];
}

const tally = (games: GameRecord[], tid: number): Record2 => {
  const wins = games.filter((g) => g.winnerTid === tid).length;
  return { wins, losses: games.length - wins };
};

const sideOf = (g: GameRecord, tid: number): GameTeamBox => (g.blue.tid === tid ? g.blue : g.red);
const otherSide = (g: GameRecord, tid: number): GameTeamBox => (g.blue.tid === tid ? g.red : g.blue);

/** Picks, wins and bans for each champion across these matches, from one club's side or everyone's. */
export function championLines(games: GameRecord[], boxesOf: (g: GameRecord) => GameTeamBox[]): ChampionLine[] {
  const lines = new Map<string, ChampionLine>();
  const get = (name: string) => {
    let line = lines.get(name);
    if (!line) lines.set(name, (line = { name, games: 0, wins: 0, bans: 0 }));
    return line;
  };
  for (const g of games) {
    for (const box of boxesOf(g)) {
      for (const p of box.players) {
        const line = get(p.champName);
        line.games++;
        if (box.won) line.wins++;
      }
      for (const ban of box.bans) get(ban).bans++;
    }
  }
  return [...lines.values()].sort((a, b) => b.games - a.games || b.bans - a.bans || b.wins - a.wins);
}

/** The furthest one side got ahead in gold, from blue's side: [blue's best, red's best]. */
function biggestLeads(g: GameRecord): [number, number] {
  let blue = 0;
  let red = 0;
  for (const point of g.goldTimeline) {
    blue = Math.max(blue, point.diff);
    red = Math.max(red, -point.diff);
  }
  return [blue, red];
}

function moments(state: LeagueState, games: GameRecord[], tid: number, view: (g: GameRecord) => ReportGame): Moment[] {
  const out: Moment[] = [];
  const used = new Set<number>();
  const pick = (label: string, score: (g: GameRecord) => number | undefined, note: (g: GameRecord, v: number) => string) => {
    let best: GameRecord | undefined;
    let value = -Infinity;
    for (const g of games) {
      const v = used.has(g.gid) ? undefined : score(g);
      if (v !== undefined && v > value) [best, value] = [g, v];
    }
    if (!best) return;
    used.add(best.gid);
    out.push({ ...view(best), label, note: note(best, value) });
  };
  const won = (g: GameRecord) => g.winnerTid === tid;
  const lead = (g: GameRecord, mine: boolean) => {
    const [blue, red] = biggestLeads(g);
    return (g.blue.tid === tid) === mine ? blue : red;
  };
  const k = (v: number) => `${(v / 1000).toFixed(1)}k`;
  pick('Best comeback', (g) => (won(g) && lead(g, false) >= 1000 ? lead(g, false) : undefined), (_, v) => `Won from ${k(v)} gold behind`);
  pick('Lead thrown away', (g) => (!won(g) && lead(g, true) >= 1000 ? lead(g, true) : undefined), (_, v) => `Lost after leading by ${k(v)} gold`);
  pick('Upset win', (g) => {
    const odds = won(g) ? getOddsFor(g, tid) : undefined;
    return odds !== undefined && odds < 50 ? -odds : undefined;
  }, (_, v) => `The analysts gave you ${-v}%`);
  pick('Bad loss', (g) => {
    const odds = !won(g) ? getOddsFor(g, tid) : undefined;
    return odds !== undefined && odds > 50 ? odds : undefined;
  }, (_, v) => `The analysts had you at ${v}%`);
  pick('Biggest win', (g) => (won(g) ? sideOf(g, tid).gold - otherSide(g, tid).gold : undefined), (_, v) => `Finished ${k(v)} gold ahead`);
  pick('Heaviest defeat', (g) => (!won(g) ? otherSide(g, tid).gold - sideOf(g, tid).gold : undefined), (_, v) => `Finished ${k(v)} gold behind`);
  pick('Longest game', (g) => g.durationMin, (_, v) => `${Math.round(v)} minutes`);
  return out;
}

export function seriesLines(
  state: LeagueState,
  series: PlayoffSeries[],
  games: GameRecord[],
  tid: number,
  abbrev: (tid: number) => string
): SeriesLine[] {
  const byGid = new Map(games.map((g) => [g.gid, g]));
  return series
    .filter((s) => s.winnerTid !== undefined)
    .sort((a, b) => a.round - b.round)
    .map((s) => {
      const yours = s.highSeedTid === tid || s.lowSeedTid === tid;
      // Your series read from your side, the rest from the higher seed's
      const home = s.lowSeedTid === tid ? s.lowSeedTid : s.highSeedTid;
      const away = home === s.highSeedTid ? s.lowSeedTid : s.highSeedTid;
      const homeWins = s.gids.filter((gid) => byGid.get(gid)?.winnerTid === home).length;
      return {
        id: s.id,
        round: s.roundName,
        home: abbrev(home),
        away: abbrev(away),
        score: `${homeWins}–${s.gids.length - homeWins}`,
        winner: abbrev(s.winnerTid!),
        yours,
        games: s.gids.flatMap((gid) => {
          const g = byGid.get(gid);
          if (!g) return [];
          return [{
            gid,
            stage: s.roundName,
            opponent: abbrev(away),
            won: g.winnerTid === home,
            kills: sideOf(g, home).kills,
            foeKills: otherSide(g, home).kills,
            minutes: g.durationMin,
          }];
        }),
      };
    });
}

export function buildSeasonReport(state: LeagueState, season: number): SeasonReport {
  const summary = getSeasonSummary(state, season);
  const tid = summary.userTid;
  const names = new Map(summary.teams.map((t) => [t.tid, t.abbrev]));
  for (const t of state.teams) if (!names.has(t.tid)) names.set(t.tid, t.abbrev);
  const abbrev = (id: number) => names.get(id) ?? '???';

  const games = state.games.filter((g) => g.season === season);
  const regular = games.filter((g) => !g.playoffs);
  const mine = games.filter((g) => g.blue.tid === tid || g.red.tid === tid);
  const league = mine.filter((g) => !g.playoffs).sort((a, b) => a.day - b.day || a.gid - b.gid);
  const view = (g: GameRecord): ReportGame => ({
    gid: g.gid,
    stage: g.playoffs ? (g.roundName ?? 'Playoffs') : `Day ${g.day}`,
    opponent: abbrev(otherSide(g, tid).tid),
    won: g.winnerTid === tid,
    kills: sideOf(g, tid).kills,
    foeKills: otherSide(g, tid).kills,
    minutes: g.durationMin,
  });

  let net = 0;
  let run = 0;
  let winStreak = 0;
  let lossStreak = 0;
  const form = league.map((g) => {
    const won = g.winnerTid === tid;
    net += won ? 1 : -1;
    run = won ? Math.max(1, run + 1) : Math.min(-1, run - 1);
    winStreak = Math.max(winStreak, run);
    lossStreak = Math.max(lossStreak, -run);
    return { day: g.day, net, won, gid: g.gid, opponent: abbrev(otherSide(g, tid).tid) };
  });
  const half = Math.ceil(league.length / 2);

  const opponents = [...new Set(mine.map((g) => otherSide(g, tid).tid))]
    .map((foe) => {
      const met = mine.filter((g) => otherSide(g, tid).tid === foe);
      const gold15 = met.reduce((n, g) => n + sideOf(g, tid).players.reduce((s, p) => s + p.goldDiff15, 0), 0);
      return { team: abbrev(foe), ...tally(met, tid), gold15: Math.round(gold15 / met.length) };
    })
    .sort((a, b) => b.wins - b.losses - (a.wins - a.losses) || b.gold15 - a.gold15);

  const place = summary.userFinish?.place;
  const team = summary.teams.find((t) => t.tid === tid);
  const ranks: TeamRank[] = team
    ? (
        [
          ['Gold lead at 15', 'gold15', false, 0, true],
          ['Dragons a game', 'dragons', false, 1],
          ['Heralds a game', 'heralds', false, 1],
          ['Barons a game', 'barons', false, 1],
          ['Towers a game', 'towers', false, 1],
          ['Game length (shortest first)', 'minutes', true, 1],
        ] as const
      ).map(([label, key, low, digits, signed]) => ({
        label,
        value: team[key],
        average: summary.teams.reduce((n, t) => n + t[key], 0) / summary.teams.length,
        rank: 1 + summary.teams.filter((t) => (low ? t[key] < team[key] : t[key] > team[key])).length,
        of: summary.teams.length,
        digits,
        signed,
      }))
    : [];

  const all = summary.players.regular;
  const minGames = Math.ceil(Math.max(0, ...all.map((p) => p.gp)) * 0.4);
  const kda = (p: SeasonPlayerLine) => (p.kills + p.assists) / Math.max(1, p.deaths);
  const myBoxes = (g: GameRecord) => [sideOf(g, tid)];
  const sides = (g: GameRecord) =>
    [sideOf(g, tid), otherSide(g, tid)].map((box) => ({ tid: box.tid, team: abbrev(box.tid), box }));
  // Lines built from your own side only, so a player who later left still counts what they did for you
  const ownLines = (list: GameRecord[]) =>
    playerLines(list, (g) => [sides(g)[0]]).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || b.gp - a.gp);
  const playoffLines = ownLines(mine.filter((g) => g.playoffs));
  const after = state.progressionHistory?.[season + 1];
  const players: ReportPlayer[] = ownLines(league.length > 0 ? league : mine).map((line) => {
    const peers = all.filter((p) => p.role === line.role && p.gp >= minGames);
    const everyone = peers.length > 0 ? peers : [line];
    const par = (of: (p: SeasonPlayerLine) => number) => everyone.reduce((n, p) => n + of(p), 0) / everyone.length;
    const played = mine.filter((g) => sideOf(g, tid).players.some((p) => p.pid === line.pid));
    const champions = championLines(played, (g) => [
      { ...sideOf(g, tid), bans: [], players: sideOf(g, tid).players.filter((p) => p.pid === line.pid) },
    ]);
    let best: ReportPlayer['best'];
    let top = -Infinity;
    for (const g of played) {
      const p = sideOf(g, tid).players.find((x) => x.pid === line.pid)!;
      if (p.mvpScore > top) {
        top = p.mvpScore;
        best = { ...view(g), k: p.kills, d: p.deaths, a: p.assists };
      }
    }
    const rankIndex = [...peers].sort((a, b) => b.mvp - a.mvp).findIndex((p) => p.pid === line.pid);
    const player = state.players.find((p) => p.pid === line.pid);
    const grown = after?.find((r) => r.pid === line.pid);
    return {
      line,
      rank: rankIndex >= 0 ? rankIndex + 1 : undefined,
      of: peers.length,
      rolePar: { dpm: par((p) => p.dpm), gd15: par((p) => p.gd15), kda: par(kda), kp: par((p) => p.kp) },
      champions: champions.slice(0, 3),
      best,
      playoffs: playoffLines.find((p) => p.pid === line.pid),
      awards: [...new Set((player?.awards ?? []).filter((a) => a.season === season).map((a) => a.type))],
      change: grown ? { from: grown.oldOvr, to: grown.newOvr, note: grown.note } : undefined,
    };
  });

  // Who came off your bench, and how well each of them did there
  const subs = benchPlayers(league).get(tid) ?? new Set<number>();
  const bench: BenchLine[] = players
    .filter((p) => subs.has(p.line.pid))
    .map(({ line }) => {
      const impacts = league.flatMap((g) => sideOf(g, tid).players.filter((x) => x.pid === line.pid && x.impact !== undefined));
      return {
        pid: line.pid,
        ign: line.ign,
        role: line.role,
        games: line.gp,
        wins: line.wins,
        kda: kda(line),
        impact: impacts.length > 0 ? impacts.reduce((n, x) => n + x.impact!, 0) / impacts.length : undefined,
      };
    })
    .sort((a, b) => (b.impact ?? 0) - (a.impact ?? 0) || b.kda - a.kda || b.games - a.games);
  const worn = (state.wornLog ?? []).filter((w) => w.season === season);

  const saved = state.playoffHistory?.[season] ?? (season === state.season ? state.playoffs : []);
  const qualifier =
    state.qualifier?.season === season
      ? state.qualifier
      : [state.worlds, ...(state.worldsHistory ?? [])].find((w) => w?.season === season)?.qualifier;
  const playoffs = seriesLines(state, saved.filter((s) => s.round < 10), games, tid, abbrev);

  const lastSummary = state.seasonSummaries?.find((s) => s.season === season - 1);
  const preview = state.seasonPreviews?.find((p) => p.season === season && p.user.tid === tid);
  const record = tally(league, tid);
  const lastRecord =
    lastSummary?.userTid === tid && lastSummary.userFinish
      ? { wins: lastSummary.userFinish.wins, losses: lastSummary.userFinish.losses, place: lastSummary.userFinish.place }
      : undefined;
  const firstHalf = tally(league.slice(0, half), tid);
  const secondHalf = tally(league.slice(half), tid);

  const story: string[] = [];
  const club = state.teams.find((t) => t.tid === tid)?.name ?? 'Your club';
  if (place) {
    story.push(
      `${club} finished ${ordinal(place)} of ${summary.teams.length} at ${record.wins}–${record.losses}` +
        (preview ? `, after the analysts picked them ${ordinal(preview.user.rank)}.` : '.') +
        (lastRecord ? ` The year before they were ${ordinal(lastRecord.place)} at ${lastRecord.wins}–${lastRecord.losses}.` : '')
    );
  }
  if (league.length >= 6) {
    const rate = (r: Record2) => r.wins / Math.max(1, r.wins + r.losses);
    const swing = rate(secondHalf) - rate(firstHalf);
    const shape =
      swing >= 0.15 ? 'The season got better as it went' : swing <= -0.15 ? 'The season faded' : 'The form held steady';
    story.push(
      `${shape}: ${firstHalf.wins}–${firstHalf.losses} in the first half and ${secondHalf.wins}–${secondHalf.losses} in the second. ` +
        `The longest winning run was ${winStreak} and the longest losing run ${lossStreak}.`
    );
  }
  const myRun = playoffs.filter((s) => s.yours);
  const champion = summary.champion;
  if (myRun.length > 0) {
    const last = myRun[myRun.length - 1];
    story.push(
      last.winner === last.home
        ? `In the playoffs they won it all, taking the last series against ${last.away} ${last.score}.`
        : `The playoffs ended in the ${last.round.toLowerCase()} against ${last.away}, ${last.score}.` +
            (champion ? ` ${champion} took the title.` : '')
    );
  } else if (champion) {
    story.push(`They missed the playoffs, and ${champion} took the title.`);
  }
  const star = [...players].filter((p) => p.line.gp >= minGames).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || b.line.mvp - a.line.mvp)[0];
  if (star?.rank) story.push(`${star.line.ign} led the way, ${ordinal(star.rank)} of ${star.of} at ${star.line.role} by average match score.`);
  // Game length is neither a strength nor a weakness
  const bestAt = ranks.filter((r) => !r.label.startsWith('Game length')).sort((a, b) => a.rank - b.rank);
  if (bestAt.length > 1) {
    const [strong, weak] = [bestAt[0], bestAt[bestAt.length - 1]];
    story.push(
      `Strongest suit: ${strong.label.toLowerCase()} (${ordinal(strong.rank)} in the league). Weakest: ${weak.label.toLowerCase()} (${ordinal(weak.rank)}).`
    );
  }

  const called = (b: BenchLine) =>
    `${b.ign} (${b.wins}–${b.games - b.wins} in ${b.games} ${b.games === 1 ? 'game' : 'games'}${b.impact === undefined ? '' : `, impact ${Math.round(b.impact)}`})`;
  // A game or two is too few to call anyone the best or worst
  const judged = bench.filter((b) => b.games >= MIN_JUDGED_GAMES);
  if (judged.length === 1) story.push(`Off the bench, only ${called(judged[0])} played enough to judge.`);
  if (judged.length > 1) story.push(`Off the bench, ${called(judged[0])} did best and ${called(judged[judged.length - 1])} did worst.`);
  if (worn.length > 0) {
    const most = Math.max(...worn.map((w) => w.played));
    const least = Math.min(...worn.map((w) => w.played));
    story.push(
      `${worn.map((w) => w.ign).join(', ')} went into the playoffs worn after playing ` +
        `${least === most ? most : `${least} to ${most}`} of ${worn[0].total} matches. More rest would have kept their full skill.`
    );
  }

  return {
    season,
    story,
    place,
    teams: summary.teams.length,
    record,
    lastRecord,
    predicted: preview?.user.rank,
    form,
    firstHalf,
    secondHalf,
    blue: tally(league.filter((g) => g.blue.tid === tid), tid),
    red: tally(league.filter((g) => g.red.tid === tid), tid),
    winStreak,
    lossStreak,
    moments: moments(state, mine, tid, view),
    opponents,
    ranks,
    players,
    bench,
    worn,
    clubChampions: championLines(mine, myBoxes),
    leagueChampions: championLines(games, (g) => [g.blue, g.red]),
    playoffs,
    qualifier: qualifier
      ? seriesLines(state, qualifier.series, [...games, ...(state.worlds?.games ?? [])], tid, abbrev)
      : [],
    news: state.events
      .filter(
        (e) =>
          e.season === season &&
          (e.type === 'championship' || (e.tids?.includes(tid) && ['trade', 'signing', 'release', 'breakout', 'feat', 'award', 'retirement', 'mentor', 'league'].includes(e.type)))
      )
      .map((e) => e.text),
  };
}

