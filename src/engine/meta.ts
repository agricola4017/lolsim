import { Champion, GamePlan, LeagueState, MetaState, Player, Team, TimelineEvent } from '../types';

/**
 * The yearly meta. Each season one style is strong, one weak and one neutral, and the patch before
 * free agency weakens whatever did best against expectation and boosts whatever did worst.
 */

export const STYLES: GamePlan[] = ['lane', 'fight', 'objectives'];
export const STYLE_NAMES: Record<GamePlan, string> = { lane: 'Lane', fight: 'Teamfight', objectives: 'Objectives' };

const STYLE_POINTS = 3;
const FIT_POINTS = 0.6;
const MAX_EXPERIENCE = 3;
const MAX_STUDIED = 3;
/** Rating points for each player that move a game's win chance by about one point. */
export const RATING_PER_EDGE = 0.22;
const CHAMPION_CHANGES = 3;
const CHAMPION_STEP = 4;

const mean = (values: number[]) => values.reduce((n, v) => n + v, 0) / Math.max(1, values.length);

/** Which style a player's ratings lean to. */
export function playerStyle(p: Player): GamePlan {
  const r = p.ratings;
  const scores: [GamePlan, number][] = [
    ['lane', mean([r.laning, r.lastHitting, r.skillShots])],
    ['fight', mean([r.teamFighting, r.positioning, r.fortitude])],
    ['objectives', mean([r.awareness, r.leadership, r.adaptability])],
  ];
  return scores.sort((a, b) => b[1] - a[1])[0][0];
}

const startersOf = (state: LeagueState, tid: number) =>
  state.players.filter((p) => p.tid === tid && p.rosterSlot < 5);

const fitCount = (state: LeagueState, tid: number, style: GamePlan) =>
  startersOf(state, tid).filter((p) => playerStyle(p) === style).length;

/** The style most of the starting five lean to. */
export function bestStyle(state: LeagueState, tid: number): GamePlan {
  return [...STYLES].sort((a, b) => fitCount(state, tid, b) - fitCount(state, tid, a))[0];
}

/** What a team plays: the user's chosen game plan, otherwise the club's style. */
export const styleOf = (team: Team): GamePlan => team.gamePlan ?? team.style ?? 'fight';

export interface Edge {
  style: GamePlan;
  meta: number;
  fit: number;
  experience: number;
  studied: number;
  /** Win chance points per game. */
  season: number;
  playoffs: number;
}

export function teamEdge(state: LeagueState, tid: number): Edge {
  const team = state.teams.find((t) => t.tid === tid)!;
  const style = styleOf(team);
  const meta = state.meta;
  if (!meta) return { style, meta: 0, fit: 0, experience: 0, studied: 0, season: 0, playoffs: 0 };
  const swing = style === meta.strong ? STYLE_POINTS : style === meta.weak ? -STYLE_POINTS : 0;
  const fit = Math.round(Math.min(5, fitCount(state, tid, style)) * FIT_POINTS * 10) / 10;

  const kept = team.styleRecord?.style === style;
  let experience = kept ? team.styleRecord!.seasons : 0;
  const specialist = team.specialist?.season === state.season ? team.specialist.kind : undefined;
  if (specialist === 'meta_analyst' && !kept) experience += 1;
  if (specialist === 'lane_coach' && meta.previousStrong && meta.previousStrong !== meta.strong) experience = 0;
  experience = Math.min(MAX_EXPERIENCE, experience);
  // Rivals have less on a team that has just changed how it plays
  const studied = -Math.min(MAX_STUDIED, (team.titlesStudied ?? 0) / (kept || !team.styleRecord ? 1 : 2));

  const season = Math.round((swing + fit + experience) * 10) / 10;
  return { style, meta: swing, fit, experience, studied, season, playoffs: Math.round((season + studied) * 10) / 10 };
}

/**
 * What a visiting club brings to Worlds: its players' natural style in this meta, how well they suit
 * it, and as much practice as `prepared` says.
 */
export function visitorEdge(state: LeagueState, starters: Player[], prepared: number): { style: GamePlan; edge: number } {
  const count = (style: GamePlan) => starters.filter((p) => playerStyle(p) === style).length;
  const style = [...STYLES].sort((a, b) => count(b) - count(a))[0];
  if (!state.meta) return { style, edge: 0 };
  const swing = style === state.meta.strong ? STYLE_POINTS : style === state.meta.weak ? -STYLE_POINTS : 0;
  return { style, edge: swing + Math.min(5, count(style)) * FIT_POINTS + prepared };
}

const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}`;

/** The edge that counts in the playoffs and at Worlds, in words. */
export const bigStageLine = (edge: Edge) => `${STYLE_NAMES[edge.style]} style, ${signed(edge.playoffs)} win chance points a game`;

export function edgeLine(edge: Edge): string {
  return `${STYLE_NAMES[edge.style]}: ${signed(edge.season)} this season, ${signed(edge.playoffs)} in playoffs`;
}

function starterStrength(state: LeagueState, tid: number): number {
  return mean(startersOf(state, tid).map((p) => p.ratings.ovr));
}

export interface StyleRow {
  style: GamePlan;
  games: number;
  wins: number;
  /** Wins the sides' strength alone would have given. */
  expected: number;
}

/** How each style has done against expectation this season, across every team. */
export function styleTable(state: LeagueState): StyleRow[] {
  const rows = STYLES.map((style) => ({ style, games: 0, wins: 0, expected: 0 }));
  const teams = new Map(
    state.teams.map((t) => [t.tid, { style: styleOf(t), strength: starterStrength(state, t.tid) }])
  );
  for (const g of state.games) {
    if (g.season !== state.season) continue;
    for (const [own, other] of [
      [g.blue.tid, g.red.tid],
      [g.red.tid, g.blue.tid],
    ]) {
      const a = teams.get(own);
      const b = teams.get(other);
      if (!a || !b) continue;
      const row = rows.find((r) => r.style === a.style)!;
      row.games += 1;
      row.wins += g.winnerTid === own ? 1 : 0;
      row.expected += 1 / (1 + 10 ** ((b.strength - a.strength) / 20));
    }
  }
  return rows;
}

/** Next season's strong and weak styles. Neither can repeat. */
export function nextStyles(meta: MetaState, table: StyleRow[]): { strong: GamePlan; weak: GamePlan } {
  const over = (s: GamePlan) => {
    const row = table.find((r) => r.style === s)!;
    return row.games > 0 ? (row.wins - row.expected) / row.games : 0;
  };
  const worstFirst = [...STYLES].sort((a, b) => over(a) - over(b));
  const strong = worstFirst.find((s) => s !== meta.strong)!;
  const weak = [...worstFirst].reverse().find((s) => s !== meta.weak && s !== strong) ?? STYLES.find((s) => s !== strong)!;
  return { strong, weak };
}

/** Champions that won or were fought over more than usual get weaker, and the reverse. */
export function balanceChampions(state: LeagueState): { buffed: string[]; nerfed: string[] } {
  const seen = new Map<string, { picks: number; wins: number; bans: number }>();
  const of = (name: string) => {
    let entry = seen.get(name);
    if (!entry) seen.set(name, (entry = { picks: 0, wins: 0, bans: 0 }));
    return entry;
  };
  let games = 0;
  for (const g of state.games) {
    if (g.season !== state.season) continue;
    games += 1;
    for (const box of [g.blue, g.red]) {
      for (const p of box.players) {
        of(p.champName).picks += 1;
        if (box.won) of(p.champName).wins += 1;
      }
      for (const ban of box.bans) of(ban).bans += 1;
    }
  }
  if (games === 0) return { buffed: [], nerfed: [] };
  const presence = (c: Champion) => ((seen.get(c.name)?.picks ?? 0) + (seen.get(c.name)?.bans ?? 0)) / games;
  const usual = mean(state.champions.map(presence));
  const score = (c: Champion) => {
    const s = seen.get(c.name);
    // Ten even games are added, so a small sample counts for little
    const winRate = ((s?.wins ?? 0) + 5) / ((s?.picks ?? 0) + 10);
    return winRate - 0.5 + 0.2 * (presence(c) - usual);
  };
  const ranked = [...state.champions].sort((a, b) => score(b) - score(a));
  const nerfed = ranked.slice(0, CHAMPION_CHANGES).filter((c) => score(c) > 0.03);
  const buffed = ranked.slice(-CHAMPION_CHANGES).filter((c) => score(c) < -0.03);
  const shift = (c: Champion, by: number) => {
    for (const key of ['early', 'mid', 'late'] as const) c[key] = Math.max(1, Math.min(100, c[key] + by));
  };
  nerfed.forEach((c) => shift(c, -CHAMPION_STEP));
  buffed.forEach((c) => shift(c, CHAMPION_STEP));
  return { buffed: buffed.map((c) => c.name), nerfed: nerfed.map((c) => c.name) };
}

/** Give a league its first meta and every club a style. Mutates the state. */
export function openMeta(state: LeagueState): void {
  for (const team of state.teams) team.style ??= bestStyle(state, team.tid);
  state.meta ??= {
    season: state.season,
    strong: STYLES[state.season % 3],
    weak: STYLES[(state.season + 1) % 3],
  };
}

/**
 * The patch, before free agency: record who played what, move the strong and weak styles, adjust
 * champions and let clubs react. Mutates the state.
 */
export function patchMeta(state: LeagueState): void {
  const meta = state.meta;
  if (!meta || meta.season > state.season) return;
  const championTid = state.awards.find((a) => a.season === state.season)?.championTid;
  for (const team of state.teams) {
    const style = styleOf(team);
    const kept = team.styleRecord?.style === style;
    if (team.styleRecord && !kept) team.titlesStudied = (team.titlesStudied ?? 0) / 2;
    team.styleRecord = { style, seasons: kept ? team.styleRecord!.seasons + 1 : 1 };
    if (team.tid === championTid) team.titlesStudied = (team.titlesStudied ?? 0) + 1;
  }

  // The styles moved early, for Worlds. Work them out from the season itself so they come out the same
  const early = state.prep?.season === state.season ? state.prep : undefined;
  const before = { ...meta, ...early?.meta };
  const { strong, weak } = nextStyles(before, early?.styles ?? styleTable(state));
  const champions = balanceChampions(state);
  state.meta = { season: state.season + 1, strong, weak, previousStrong: before.strong, ...champions };

  // A club moves to the strong style only when more of its starters already suit it
  for (const team of state.teams) {
    if (team.tid === state.userTid && !state.settings.spectatorMode) continue;
    const current = team.style ?? bestStyle(state, team.tid);
    if (team.strategy === 'rebuild_5y') continue;
    // Win-now clubs move as soon as the strong style suits them as well as their own
    const margin = team.strategy === 'win_now' ? 0 : 1;
    team.style = fitCount(state, team.tid, strong) >= fitCount(state, team.tid, current) + margin ? strong : current;
  }

  const moves = [
    champions.buffed.length > 0 ? `Stronger: ${champions.buffed.join(', ')}.` : '',
    champions.nerfed.length > 0 ? `Weaker: ${champions.nerfed.join(', ')}.` : '',
  ];
  const ev: TimelineEvent = {
    id: `patch-${state.season}`,
    season: state.season,
    day: state.day,
    type: 'league',
    text: [`Season ${state.season + 1} patch: ${STYLE_NAMES[strong]} is strong and ${STYLE_NAMES[weak]} is weak.`, ...moves]
      .filter(Boolean)
      .join(' '),
  };
  state.events.push(ev);
}
