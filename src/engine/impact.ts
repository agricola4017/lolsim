import { GamePlayerBox, PlayerStatsLine, Role } from '../types';

/**
 * Impact: how well a player played, whatever the team did. 100 is average for the role. Each match is
 * compared with what players in the same role usually do with the same result, so wins are judged
 * against wins and losses against losses.
 */
export interface GameImpact {
  impact: number;
  laning: number;
  fighting: number;
  vision: number;
}

/** [mean, spread] */
type Norm = [number, number];

export interface RoleNorms {
  gold: Norm; // gold lead at 15 over the lane opponent
  cs: Norm; // CS lead at 15
  dpm: Norm;
  takes: Norm; // kills and 0.7 assists per minute
  deaths: Norm; // per minute
  vision: Norm; // vision score per minute
}

/** Measured over simulated seasons. Run scripts in the tests to re-measure after changing the sim. */
export const IMPACT_NORMS: Record<Role, { win: RoleNorms; loss: RoleNorms }> = {
  TOP: {
    win: { gold: [418, 784], cs: [7.14, 22.5], dpm: [505, 133], takes: [0.253, 0.104], deaths: [0.0611, 0.0434], vision: [0.594, 0.0459] },
    loss: { gold: [-418, 784], cs: [-7.14, 22.5], dpm: [429, 124], takes: [0.125, 0.0777], deaths: [0.105, 0.0516], vision: [0.577, 0.0443] },
  },
  JGL: {
    win: { gold: [386, 747], cs: [4.87, 19.3], dpm: [452, 132], takes: [0.273, 0.106], deaths: [0.0624, 0.0441], vision: [0.923, 0.0543] },
    loss: { gold: [-386, 747], cs: [-4.87, 19.3], dpm: [383, 120], takes: [0.136, 0.0808], deaths: [0.105, 0.0503], vision: [0.903, 0.0502] },
  },
  MID: {
    win: { gold: [397, 802], cs: [5.56, 21.9], dpm: [579, 124], takes: [0.288, 0.109], deaths: [0.0666, 0.0443], vision: [0.642, 0.0397] },
    loss: { gold: [-397, 802], cs: [-5.56, 21.9], dpm: [490, 111], takes: [0.148, 0.086], deaths: [0.109, 0.0521], vision: [0.625, 0.0446] },
  },
  ADC: {
    win: { gold: [452, 842], cs: [8.41, 23.9], dpm: [591, 128], takes: [0.284, 0.108], deaths: [0.068, 0.0462], vision: [0.537, 0.0356] },
    loss: { gold: [-452, 842], cs: [-8.41, 23.9], dpm: [497, 113], takes: [0.146, 0.0871], deaths: [0.114, 0.0525], vision: [0.519, 0.0355] },
  },
  SUP: {
    win: { gold: [277, 552], cs: [0.631, 3.8], dpm: [137, 46.4], takes: [0.251, 0.098], deaths: [0.0629, 0.0432], vision: [2.16, 0.106] },
    loss: { gold: [-277, 552], cs: [-0.631, 3.8], dpm: [112, 37.5], takes: [0.121, 0.0758], deaths: [0.108, 0.0503], vision: [2.11, 0.115] },
  },
};

/** How much laning, fighting and vision count for each role. */
const WEIGHTS: Record<Role, [number, number, number]> = {
  TOP: [0.4, 0.5, 0.1],
  JGL: [0.3, 0.45, 0.25],
  MID: [0.4, 0.5, 0.1],
  ADC: [0.4, 0.5, 0.1],
  SUP: [0.2, 0.4, 0.4],
};

/** Points of Impact for one spread above average, set so about two players a season reach 130. */
export const IMPACT_SCALE = 50;
const VISION_SPREAD = 2.5;

const z = (value: number, [mean, spread]: Norm) =>
  Math.max(-3, Math.min(3, (value - mean) / spread));

export type ImpactInput = Pick<
  GamePlayerBox,
  'role' | 'goldDiff15' | 'csDiff15' | 'dpm' | 'kills' | 'assists' | 'deaths' | 'visionScore'
>;

export function gameImpact(box: ImpactInput, won: boolean, durationMin: number): GameImpact {
  const norms = IMPACT_NORMS[box.role][won ? 'win' : 'loss'];
  const minutes = Math.max(1, durationMin);
  const laning = (z(box.goldDiff15, norms.gold) + z(box.csDiff15, norms.cs)) / 2;
  const fighting =
    0.45 * z(box.dpm, norms.dpm) +
    0.3 * z((box.kills + 0.7 * box.assists) / minutes, norms.takes) -
    0.25 * z(box.deaths / minutes, norms.deaths);
  // Vision barely varies from match to match, so its raw spread would count ratings almost directly
  const vision = z(box.visionScore / minutes, [norms.vision[0], norms.vision[1] * VISION_SPREAD]);
  const [wl, wf, wv] = WEIGHTS[box.role];
  const score = (v: number) => Math.round((100 + IMPACT_SCALE * v) * 10) / 10;
  return {
    impact: score(wl * laning + wf * fighting + wv * vision),
    laning: score(laning),
    fighting: score(fighting),
    vision: score(vision),
  };
}

export interface ImpactSummary {
  gp: number;
  impact: number;
  laning: number;
  fighting: number;
  vision: number;
  /** Share of matches at 90 Impact or better. */
  consistency: number;
  /** Matches won over what a cheap replacement would have won. */
  winsAdded: number;
}

/** A match at this Impact or better counts as a solid one. */
export const GOOD_GAME = 90;
/** The Impact of a player who costs the minimum. */
const REPLACEMENT_IMPACT = 85;

/**
 * A season's games played and Impact. Older seasons without Impact are estimated from KDA. Leave
 * `playoffs` out to count both.
 */
export function seasonPerformance(
  stats: PlayerStatsLine[],
  season: number,
  playoffs?: boolean
): { impact: number; gp: number } {
  const lines = stats.filter((s) => s.season === season && (playoffs === undefined || s.playoffs === playoffs));
  const gp = lines.reduce((sum, s) => sum + s.gp, 0);
  const rated = summarizeImpact(lines);
  if (rated) return { impact: rated.impact, gp };
  const total = (pick: (s: PlayerStatsLine) => number) => lines.reduce((sum, s) => sum + pick(s), 0);
  const kda = Math.min(12, total((s) => s.kills + s.assists) / Math.max(1, total((s) => s.deaths)));
  return { impact: gp > 0 ? 100 + (kda - 3.2) * 6 : 0, gp };
}

/** Impact over a set of stat lines, or undefined if none of those matches were scored. */
export function summarizeImpact(lines: PlayerStatsLine[]): ImpactSummary | undefined {
  let gp = 0;
  let impact = 0;
  let laning = 0;
  let fighting = 0;
  let vision = 0;
  let good = 0;
  for (const s of lines) {
    if (!s.impactGp) continue;
    gp += s.impactGp;
    impact += s.impactSum ?? 0;
    laning += s.laningSum ?? 0;
    fighting += s.fightingSum ?? 0;
    vision += s.visionImpactSum ?? 0;
    good += s.goodGames ?? 0;
  }
  if (gp === 0) return undefined;
  const avg = (total: number) => Math.round((total / gp) * 10) / 10;
  return {
    gp,
    impact: avg(impact),
    laning: avg(laning),
    fighting: avg(fighting),
    vision: avg(vision),
    consistency: good / gp,
    winsAdded: Math.round((impact - REPLACEMENT_IMPACT * gp) * 0.004 * 10) / 10,
  };
}
