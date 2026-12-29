import { GamePlayerBox, PlaystyleId, PlayerStatsLine, Role } from '../types';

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
  takes: Norm; // kills, steals, and 0.7 for each assist or save, per minute
  deaths: Norm; // per minute
  vision: Norm; // vision score per minute
}

/** Measured over simulated seasons. Run scripts in the tests to re-measure after changing the sim. */
export const IMPACT_NORMS: Record<Role, { win: RoleNorms; loss: RoleNorms }> = {
  TOP: {
    win: { gold: [380, 800], cs: [7.12, 22.2], dpm: [525, 157], takes: [0.276, 0.123], deaths: [0.0625, 0.0461], vision: [0.596, 0.0726] },
    loss: { gold: [-380, 800], cs: [-7.12, 22.2], dpm: [430, 134], takes: [0.13, 0.0892], deaths: [0.119, 0.0593], vision: [0.579, 0.0698] },
  },
  JGL: {
    win: { gold: [389, 805], cs: [5.36, 19.2], dpm: [476, 154], takes: [0.298, 0.126], deaths: [0.0545, 0.0419], vision: [0.917, 0.107] },
    loss: { gold: [-389, 805], cs: [-5.36, 19.2], dpm: [388, 130], takes: [0.145, 0.0904], deaths: [0.108, 0.0544], vision: [0.894, 0.106] },
  },
  MID: {
    win: { gold: [359, 821], cs: [6.13, 23.8], dpm: [589, 158], takes: [0.294, 0.129], deaths: [0.0631, 0.0458], vision: [0.635, 0.0763] },
    loss: { gold: [-359, 821], cs: [-6.13, 23.8], dpm: [484, 134], takes: [0.14, 0.0941], deaths: [0.122, 0.0624], vision: [0.622, 0.0739] },
  },
  ADC: {
    win: { gold: [389, 817], cs: [7.42, 23.7], dpm: [601, 155], takes: [0.296, 0.128], deaths: [0.0625, 0.0453], vision: [0.532, 0.0633] },
    loss: { gold: [-389, 817], cs: [-7.42, 23.7], dpm: [493, 131], takes: [0.14, 0.0926], deaths: [0.12, 0.0597], vision: [0.519, 0.0623] },
  },
  SUP: {
    win: { gold: [244, 528], cs: [0.874, 3.61], dpm: [140, 52.7], takes: [0.275, 0.113], deaths: [0.0598, 0.0431], vision: [2.16, 0.239] },
    loss: { gold: [-244, 528], cs: [-0.874, 3.61], dpm: [110, 42.9], takes: [0.142, 0.0869], deaths: [0.115, 0.0581], vision: [2.12, 0.24] },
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
export const IMPACT_SCALE = 41;
const VISION_SPREAD = 2.5;

const z = (value: number, [mean, spread]: Norm) =>
  Math.max(-3, Math.min(3, (value - mean) / spread));

/**
 * How far each style's usual numbers sit from its role's, in Impact points. Taken off so that a player
 * is judged against others who play the same way. Measured over simulated matches.
 */
const STYLE_LEAN: Partial<Record<PlaystyleId, number>> = {
  duelist: 7, anchor: -3, split: 2,
  farmer: 7, warden: -5, ganker: 2,
  assassin: 8, mage: 3, roamer: -7,
  bully: 9, safe: -3,
};

export type ImpactInput = Pick<
  GamePlayerBox,
  'role' | 'saves' | 'steals' | 'goldDiff15' | 'csDiff15' | 'dpm' | 'kills' | 'assists' | 'deaths' | 'visionScore' | 'style'
>;

export function gameImpact(box: ImpactInput, won: boolean, durationMin: number): GameImpact {
  const norms = IMPACT_NORMS[box.role][won ? 'win' : 'loss'];
  const minutes = Math.max(1, durationMin);
  const laning = (z(box.goldDiff15, norms.gold) + z(box.csDiff15, norms.cs)) / 2;
  const takes = box.kills + (box.steals ?? 0) + 0.7 * (box.assists + (box.saves ?? 0));
  const fighting =
    0.45 * z(box.dpm, norms.dpm) +
    0.3 * z(takes / minutes, norms.takes) -
    0.25 * z(box.deaths / minutes, norms.deaths);
  // Vision varies less from match to match than the rest, so its raw spread would count ratings too directly
  const vision = z(box.visionScore / minutes, [norms.vision[0], norms.vision[1] * VISION_SPREAD]);
  const [wl, wf, wv] = WEIGHTS[box.role];
  const score = (v: number) => Math.round((100 + IMPACT_SCALE * v) * 10) / 10;
  const usual = (box.style && STYLE_LEAN[box.style]) || 0;
  return {
    impact: Math.round((score(wl * laning + wf * fighting + wv * vision) - usual) * 10) / 10,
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
