import { GameRecord, LeagueState, Player, ROLES, SeasonPreview, Team } from '../types';
import { forecastSeason, TeamForecast } from './forecast';
import { estimateWinChance } from './odds';
import { calcTeamOvr, getTeamStarters } from './ratings';

export type AnalystId = 'loyalist' | 'star' | 'historian' | 'form' | 'numbers';

export interface Analyst {
  id: AnalystId;
  name: string;
  type: string;
  voice: string;
  trusts: string;
  mistake: string;
  /** What they say when their pick is near the top, in the playoff places, or below them. */
  says: [string, string, string];
}

/** In a fixed order: each match stores their numbers by position. */
export const ANALYSTS: Analyst[] = [
  {
    id: 'loyalist',
    name: 'Marlow Reyes',
    type: 'Club loyalist',
    voice: 'Trophies don’t win themselves. Clubs do.',
    trusts: 'titles, history and big clubs',
    mistake: 'overrates fading champions',
    says: ['Class tells.', 'Big clubs wake up late.', 'A great club is having a poor year.'],
  },
  {
    id: 'star',
    name: 'Jules Tanaka',
    type: 'Star watcher',
    voice: 'Show me your best player and I’ll show you your season.',
    trusts: 'the best two players on a team',
    mistake: 'ignores a weak lane or bench',
    says: ['Stars deliver.', 'One big game from the stars changes this.', 'Even stars need help, it turns out.'],
  },
  {
    id: 'historian',
    name: 'Edda Quill',
    type: 'Historian',
    voice: 'I’ve seen this story before, and I know how it ends.',
    trusts: 'careers and past awards',
    mistake: 'is slow to notice rookies',
    says: ['History holds.', 'I have seen slower starts end in trophies.', 'Some stories end differently.'],
  },
  {
    id: 'form',
    name: 'Rook Adeyemi',
    type: 'Form reader',
    voice: 'Forget the name on the shirt. Who won last week?',
    trusts: 'recent results',
    mistake: 'overreacts to a hot streak',
    says: ['Ride the streak.', 'One good week and they’re back.', 'They’ve gone cold.'],
  },
  {
    id: 'numbers',
    name: 'Priya Sand',
    type: 'Numbers analyst',
    voice: 'The table lies early. The numbers don’t.',
    trusts: 'ratings, stats and depth',
    mistake: 'misses rivalries and momentum',
    says: ['The numbers check out.', 'The sample is still small.', 'My model missed something.'],
  },
];

const average = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

/** Everything the analysts look at for one team. */
interface TeamView {
  team: Team;
  starters: Player[];
  ovr: number;
  stars: Player[];
  starGap: number; // how far the best two stand above the team average
  bench: number;
  pedigree: number;
  titles: number;
  career: number; // starters' last-season level, so new players start low
  awards: number;
  recent: { wins: number; games: number };
  form: number; // -0.5 to 0.5
  lead15: number;
  lastRecord?: { wins: number; losses: number };
}

const TROPHY_AWARDS = /MVP|All-League|Champion|Rookie of the Year|All-Star/;

function viewTeam(state: LeagueState, team: Team, games: GameRecord[]): TeamView {
  const roster = state.players.filter((p) => p.tid === team.tid);
  const starters = getTeamStarters(state.players, team.tid);
  const starting = new Set(starters.map((p) => p.pid));
  const ovr = calcTeamOvr(state.players, team.tid);
  const stars = [...starters].sort((a, b) => b.ratings.ovr - a.ratings.ovr).slice(0, 2);
  const bench = roster.filter((p) => !starting.has(p.pid)).map((p) => p.ratings.ovr);

  const past = team.history.filter((h) => h.season < state.season);
  const worth: Record<string, number> = { Champion: 3, Finals: 1.5, Semifinals: 0.6 };
  const pedigree = past.reduce(
    (sum, h) => sum + (worth[h.playoffResult] ?? 0) * 0.85 ** (state.season - 1 - h.season),
    team.hype * 2
  );

  const lastLevel = starters.map((p) => {
    const before = p.ratingsHistory.filter((r) => r.season < state.season).pop();
    // In a league's first season nobody has a past, so age stands in for it
    if (!before) return p.ratings.ovr + Math.max(-5, Math.min(2, (p.age - 22) * 0.8));
    return before.ovr;
  });
  const awards = starters.reduce(
    (sum, p) => sum + p.awards.filter((a) => TROPHY_AWARDS.test(a.type)).length,
    0
  );

  const own = games.filter((g) => g.blue.tid === team.tid || g.red.tid === team.tid);
  const last5 = own.slice(-5);
  const wins = (list: GameRecord[]) => list.filter((g) => g.winnerTid === team.tid).length;
  const lastRecord = past.find((h) => h.season === state.season - 1);
  const before = lastRecord
    ? lastRecord.wins / Math.max(1, lastRecord.wins + lastRecord.losses) - 0.5
    : 0;
  // Last season counts until there are five new results
  const now = last5.length > 0 ? wins(last5) / last5.length - 0.5 : 0;
  const share = last5.length / 5;
  const lead15 = average(
    own.map((g) =>
      (g.blue.tid === team.tid ? g.blue : g.red).players.reduce((sum, p) => sum + p.goldDiff15, 0)
    )
  );

  return {
    team,
    starters,
    ovr,
    stars,
    starGap: average(stars.map((p) => p.ratings.ovr)) - ovr,
    bench: bench.length > 0 ? Math.max(...bench) : 30,
    pedigree,
    titles: past.filter((h) => h.playoffResult === 'Champion').length,
    career: average(lastLevel) + Math.min(3, awards * 0.25),
    awards,
    recent: { wins: wins(last5), games: last5.length },
    form: now * share + before * 0.5 * (1 - share),
    lead15: own.length >= 3 ? lead15 : 0,
    lastRecord,
  };
}

export interface AnalystDesk {
  views: Map<number, TeamView>;
  /** Each analyst's team strengths in OVR points, in the order of ANALYSTS. */
  strengths: Map<number, number>[];
}

/** What the analysts know today. Build it once per page or match day. */
export function openAnalystDesk(state: LeagueState): AnalystDesk {
  const games = state.games.filter((g) => g.season === state.season);
  const views = state.teams.map((t) => viewTeam(state, t, games));
  const mean = (key: 'starGap' | 'bench' | 'pedigree' | 'career' | 'ovr') =>
    average(views.map((v) => v[key]));
  const means = {
    starGap: mean('starGap'),
    bench: mean('bench'),
    pedigree: mean('pedigree'),
    career: mean('career'),
    ovr: mean('ovr'),
  };
  const pedigreeSpread = Math.max(
    0.5,
    Math.sqrt(average(views.map((v) => (v.pedigree - means.pedigree) ** 2)))
  );

  // Everyone starts from the rosters, then leans on what they trust most
  const lean: Record<AnalystId, (v: TeamView) => number> = {
    loyalist: (v) => v.ovr + ((v.pedigree - means.pedigree) / pedigreeSpread) * 1.6,
    star: (v) => v.ovr + (v.starGap - means.starGap) * 0.45,
    historian: (v) => v.ovr * 0.6 + (v.career - means.career + means.ovr) * 0.4,
    form: (v) => v.ovr * 0.8 + means.ovr * 0.2 + v.form * 7,
    numbers: (v) => v.ovr + (v.bench - means.bench) * 0.06 + v.lead15 / 2500,
  };
  return {
    views: new Map(views.map((v) => [v.team.tid, v])),
    strengths: ANALYSTS.map((a) => new Map(views.map((v) => [v.team.tid, lean[a.id](v)]))),
  };
}

/** Each analyst's chance that blue wins, as a whole percentage. */
export function getAnalystOdds(desk: AnalystDesk, blueTid: number, redTid: number): number[] {
  return desk.strengths.map((s) => {
    const chance = estimateWinChance((s.get(blueTid) ?? 50) - (s.get(redTid) ?? 50));
    return Math.max(2, Math.min(98, Math.round(chance * 100)));
  });
}

/** The combined number shown to the user: the average of the five. */
export function combineOdds(odds: number[]): number {
  return Math.round(average(odds));
}

/** Highest combined chance that still counts as an upset when that team wins. */
export const UPSET_CHANCE = 35;

/** What analysts gave a team before a match, if they called it. */
export function getOddsFor(game: GameRecord, tid: number): number | undefined {
  if (!game.analystOdds) return undefined;
  const blue = combineOdds(game.analystOdds);
  return tid === game.blue.tid ? blue : 100 - blue;
}

export function isUpset(game: GameRecord): boolean {
  const odds = getOddsFor(game, game.winnerTid);
  return odds !== undefined && odds <= UPSET_CHANCE;
}

const joinNames = (players: Player[]) => players.map((p) => p.ign).join(' and ');

/** Why an analyst favours one team over another, or over the whole league. */
export function explainPick(
  desk: AnalystDesk,
  analyst: Analyst,
  tid: number,
  otherTid?: number
): string {
  const v = desk.views.get(tid);
  if (!v) return '';
  const others = [...desk.views.values()].filter((o) =>
    otherTid === undefined ? o.team.tid !== tid : o.team.tid === otherTid
  );
  const beats = (key: 'pedigree' | 'starGap' | 'career' | 'form') =>
    v[key] > average(others.map((o) => o[key]));
  const name = v.team.abbrev;

  if (analyst.id === 'loyalist' && beats('pedigree')) {
    if (v.titles > 0) return `${name} has won ${v.titles === 1 ? 'a title' : `${v.titles} titles`} before.`;
    return `${name} is the bigger club.`;
  }
  if (analyst.id === 'star') {
    const best = Math.max(...others.flatMap((o) => o.stars.map((p) => p.ratings.ovr)));
    if (v.stars[0] && v.stars[0].ratings.ovr >= best) {
      return `${v.stars[0].ign} is the best player ${otherTid === undefined ? 'in the league' : 'in this match'}.`;
    }
    if (beats('starGap')) return `${joinNames(v.stars)} can win games on their own.`;
  }
  if (analyst.id === 'historian' && beats('career')) {
    if (v.awards > 0) return `${name}’s starters have ${v.awards} past award${v.awards === 1 ? '' : 's'} between them.`;
    return `${name} has the more proven lineup.`;
  }
  if (analyst.id === 'form' && beats('form')) {
    if (v.recent.games >= 3) return `${name} won ${v.recent.wins} of its last ${v.recent.games}.`;
    if (v.lastRecord) return `${name} went ${v.lastRecord.wins}–${v.lastRecord.losses} last season.`;
  }
  if (analyst.id === 'numbers' && v.lead15 >= 800) {
    const lead = Math.round(v.lead15 / 100) * 100;
    return `${name} leads by ${lead.toLocaleString('en-US')} gold at 15 minutes on average.`;
  }
  const gap = v.ovr - average(others.map((o) => o.ovr));
  if (gap >= 1) {
    const field = otherTid === undefined ? 'the league average' : others[0]?.team.abbrev;
    return `${name}’s lineup is ${Math.round(gap)} OVR better than ${field}.`;
  }
  return `It’s close, but ${name} edges it.`;
}

/** Season forecasts from each analyst's view, in the order of ANALYSTS. */
export function forecastByAnalyst(
  state: LeagueState,
  desk: AnalystDesk,
  trials = 400
): Map<number, TeamForecast>[] {
  return desk.strengths.map((s) => forecastSeason(state, s, trials));
}

export function averageForecasts(forecasts: Map<number, TeamForecast>[]): Map<number, TeamForecast> {
  return new Map(
    [...forecasts[0].keys()].map((tid) => {
      const all = forecasts.map((f) => f.get(tid)!);
      return [
        tid,
        {
          playoffs: average(all.map((f) => f.playoffs)),
          title: average(all.map((f) => f.title)),
          finish: all[0].finish.map((_, i) => average(all.map((f) => f.finish[i]))),
        },
      ];
    })
  );
}

/** Mean regular-season place in a forecast, used to rank teams from first to last. */
const expectedPlace = (f: TeamForecast) => f.finish.reduce((sum, p, i) => sum + p * (i + 1), 0);

/** Every team, best first, with its combined chances. */
export function rankTeams(
  forecast: Map<number, TeamForecast>
): { tid: number; forecast: TeamForecast }[] {
  return [...forecast]
    .map(([tid, f]) => ({ tid, forecast: f }))
    .sort((a, b) => expectedPlace(a.forecast) - expectedPlace(b.forecast));
}

/** Correct match picks per analyst, from matches they gave numbers for. */
export function countRightPicks(games: GameRecord[]): { right: number[]; total: number } {
  const called = games.filter((g) => g.analystOdds);
  const right = ANALYSTS.map(
    (_, i) =>
      called.filter((g) => {
        const blue = g.analystOdds![i];
        return blue === 50 || blue > 50 === (g.winnerTid === g.blue.tid);
      }).length
  );
  return { right, total: called.length };
}

/** A player who hasn't played a regular season yet. In a league's first season, only teenagers. */
function isRookie(state: LeagueState, p: Player): boolean {
  const isFirstSeason = state.teams.every((t) => !t.history.some((h) => h.season < state.season));
  if (p.age > (isFirstSeason ? 19 : 22)) return false;
  return !p.stats.some((s) => !s.playoffs && s.season < state.season);
}

/** A stable number from 0 to 1 for a player, so a hidden rating is blurred the same way each time. */
function blurFor(pid: number): number {
  const x = Math.sin(pid * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/** Write the preseason page's picks. They are saved, and never change afterwards. */
export function buildSeasonPreview(state: LeagueState): SeasonPreview {
  const desk = openAnalystDesk(state);
  const forecasts = forecastByAnalyst(state, desk);
  const combined = averageForecasts(forecasts);
  const ranked = rankTeams(combined);
  const viewOf = (tid: number) => desk.views.get(tid)!;
  const percent = (chance: number) => Math.round(chance * 100);
  const byTitle = [...ranked].sort((a, b) => b.forecast.title - a.forecast.title);

  // Awards. Good players on good teams win them, and each analyst leans their own way
  const starters = [...desk.views.values()].flatMap((v) => v.starters.map((p) => ({ p, v })));
  const awardScore = ({ p, v }: (typeof starters)[number]) => p.ratings.ovr + v.ovr * 0.5;
  const mvpLean: Record<AnalystId, (x: (typeof starters)[number]) => number> = {
    loyalist: (x) => awardScore(x) + x.v.pedigree * 0.8,
    star: ({ p }) => p.ratings.ovr,
    historian: (x) => awardScore(x) + Math.min(6, x.p.awards.length) - (isRookie(state, x.p) ? 6 : 0),
    form: (x) =>
      awardScore(x) +
      x.v.form * 8 +
      x.p.awards.filter((a) => a.season === state.season - 1 && TROPHY_AWARDS.test(a.type)).length * 1.5,
    numbers: awardScore,
  };
  const best = <T>(items: T[], score: (x: T) => number) =>
    items.reduce((top, x) => (score(x) > score(top) ? x : top));

  const analysts = ANALYSTS.map((a, i) => {
    const champion = [...forecasts[i]].sort((x, y) => y[1].title - x[1].title)[0];
    const mvp = best(starters, mvpLean[a.id]).p;
    return {
      id: a.id,
      championTid: champion[0],
      titleChance: percent(champion[1].title),
      reason: explainPick(desk, a, champion[0]),
      mvpPid: mvp.pid,
    };
  });

  const named = (p: Player) => ({ pid: p.pid, ign: p.ign, role: p.role, tid: p.tid, ovr: p.ratings.ovr });
  const votes = (pid: number) => analysts.filter((a) => a.mvpPid === pid).length;
  const mvpFavourites = [...starters]
    .sort((a, b) => votes(b.p.pid) - votes(a.p.pid) || awardScore(b) - awardScore(a))
    .slice(0, 5)
    .map(({ p }) => ({ ...named(p), votes: votes(p.pid) }));
  const allStars = ROLES.flatMap((role) =>
    starters
      .filter(({ p }) => p.role === role)
      .sort((a, b) => awardScore(b) - awardScore(a))
      .slice(0, 2)
      .map(({ p }) => named(p))
  );

  const rookies = state.players
    .filter((p) => p.tid >= -1 && isRookie(state, p))
    .map((p) => {
      const middle = p.ratings.pot + Math.round((blurFor(p.pid) - 0.5) * 8);
      return {
        ...named(p),
        age: p.age,
        low: Math.max(p.ratings.ovr, middle - 6),
        high: Math.min(99, Math.max(p.ratings.ovr + 2, middle + 6)),
      };
    })
    .sort((a, b) => b.low + b.high + b.ovr * 0.6 - (a.low + a.high + a.ovr * 0.6))
    .slice(0, 5);

  // Teams to watch: the biggest jump on last season, or the most young talent
  const lastOvr = new Map(
    (state.historicalSnapshots ?? [])
      .filter((s) => s.season === state.season - 1)
      .map((s) => [s.tid, s.teamOvr])
  );
  const watch = [...desk.views.values()]
    .map((v) => {
      const change = Math.round(v.ovr - (lastOvr.get(v.team.tid) ?? v.ovr));
      const young = v.starters.filter((p) => p.age <= 21 && p.ratings.pot >= p.ratings.ovr + 8);
      const talent = young.reduce((sum, p) => sum + (p.ratings.pot - p.ratings.ovr) / 10, 0);
      const parts = [
        ...(change >= 1 ? [`The lineup is ${change} OVR stronger than last season`] : []),
        ...(young.length > 0
          ? [`${joinNames(young.sort((a, b) => b.ratings.pot - a.ratings.pot).slice(0, 2))} ${young.length === 1 ? 'is' : 'are'} still improving`]
          : []),
      ];
      return { tid: v.team.tid, score: change + talent, reason: parts.map((s) => `${s}.`).join(' ') };
    })
    .filter((w) => w.reason && w.tid !== byTitle[0].tid)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ tid, reason }) => ({ tid, reason }));

  const horse = byTitle.slice(4)[0];
  const fan = best(
    ANALYSTS.map((a, i) => ({ a, title: forecasts[i].get(horse.tid)!.title })),
    (x) => x.title
  );

  // The user's team: its best and worst position next to the league
  const mine = viewOf(state.userTid);
  const rolePars = ROLES.map((_, slot) =>
    average([...desk.views.values()].map((v) => v.starters[slot]?.ratings.ovr ?? 40))
  );
  const gaps = ROLES.map((role, slot) => {
    const p = mine.starters[slot];
    return { role, p, gap: Math.round((p?.ratings.ovr ?? 40) - rolePars[slot]) };
  });
  const strong = best(gaps, (g) => g.gap);
  const weak = best(gaps, (g) => -g.gap);
  const oldest = mine.starters.length > 0 ? best(mine.starters, (p) => p.age) : undefined;
  const describeGap = (g: (typeof gaps)[number]) =>
    `${g.p?.ign ?? 'An empty spot'} (${g.role}) is ${Math.abs(g.gap)} OVR ${g.gap >= 0 ? 'above' : 'below'} the league average for the role.`;

  return {
    season: state.season,
    analysts,
    teams: ranked.map((r) => ({
      tid: r.tid,
      title: percent(r.forecast.title),
      playoffs: percent(r.forecast.playoffs),
    })),
    mvpFavourites,
    allStars,
    rookies,
    watch,
    darkHorse: {
      tid: horse.tid,
      chance: percent(horse.forecast.title),
      reason: explainPick(desk, fan.a, horse.tid),
    },
    user: {
      tid: state.userTid,
      rank: ranked.findIndex((r) => r.tid === state.userTid) + 1,
      strength:
        strong.gap > 0
          ? describeGap(strong)
          : mine.bench >= 48
            ? 'The bench is good enough to cover an injury or a slump.'
            : 'Expectations are low, so there is little pressure.',
      worry:
        weak.gap < 0
          ? describeGap(weak)
          : oldest && oldest.age >= 27
            ? `${oldest.ign} is ${oldest.age}, an age where players start to decline.`
            : 'Every rival will be playing its best against you.',
    },
  };
}

/** Make the season's preview if it has none. Call before quests are offered. */
export function addSeasonPreview(state: LeagueState): void {
  if (state.seasonPreviews?.some((p) => p.season === state.season)) return;
  state.seasonPreviews = [...(state.seasonPreviews ?? []), buildSeasonPreview(state)];
}

/** Save how each analyst did, before the season's matches are cleared. */
export function gradeSeasonPreview(state: LeagueState): void {
  const graded = countRightPicks(state.games.filter((g) => g.season === state.season));
  state.seasonPreviews = state.seasonPreviews?.map((p) =>
    p.season === state.season ? { ...p, record: graded } : p
  );
}
