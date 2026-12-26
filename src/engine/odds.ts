/**
 * Chance that a team wins one game, from its average starter OVR minus the opponent's. The scale is
 * fitted to simulated matches, so refit it if the match engine changes.
 */
export const OVR_SCALE = 6;
export function estimateWinChance(ovrDiff: number): number {
  return 1 / (1 + Math.exp(-ovrDiff / OVR_SCALE));
}

/** What a spectator can see at one moment of a match, always blue minus red. */
export interface LiveSnapshot {
  minute: number;
  strengthDiff: number;
  goldDiff: number;
  towerDiff: number;
  dragonDiff: number;
  buffDiff: number;
  aliveDiff: number;
  baseDiff: number;
}

/**
 * How much each lead is worth as the game goes on, fitted to simulated matches: team strength
 * matters most early, towers and buffs matter most late.
 */
const LIVE_WEIGHTS: [minute: number, ...weights: number[]][] = [
  // strength (10 points), gold (1,000), tower, dragon, buff, players alive, inhibitor
  [0, 2.0, 0.26, 0, 0.42, 0, 0.07, 0.7],
  [5, 1.85, 0.26, 0, 0.42, 0, 0.07, 0.7],
  [12, 1.68, 0.18, 0.06, 0.41, 0.27, 0.07, 0.7],
  [18, 1.46, 0.148, 0.08, 0.4, 0.27, 0.06, 0.7],
  [23, 1.24, 0.096, 0.127, 0.36, 0.3, 0.07, 0.73],
  [28, 1.03, 0.062, 0.19, 0.31, 0.58, 0.21, 0.67],
  [35, 0.68, 0.022, 0.33, 0.23, 0.95, 0.27, 0.44],
];

/** Blue's chance of winning from this moment. */
export function estimateLiveWinChance(s: LiveSnapshot): number {
  const last = LIVE_WEIGHTS.length - 1;
  const after = LIVE_WEIGHTS.findIndex((w) => w[0] > s.minute);
  const hi = LIVE_WEIGHTS[after < 0 ? last : after];
  const lo = LIVE_WEIGHTS[after < 0 ? last : after - 1];
  const t = hi === lo ? 0 : (s.minute - lo[0]) / (hi[0] - lo[0]);
  const leads = [
    s.strengthDiff / 10,
    s.goldDiff / 1000,
    s.towerDiff,
    s.dragonDiff,
    s.buffDiff,
    s.aliveDiff,
    s.baseDiff,
  ];
  const x = leads.reduce((sum, v, i) => sum + v * (lo[i + 1] + (hi[i + 1] - lo[i + 1]) * t), 0);
  return 1 / (1 + Math.exp(-Math.max(-5, Math.min(5, x))));
}

/** Chance of winning at least `goal` of `games` games when each is won with chance `p`. */
export function chanceOfWins(p: number, games: number, goal: number): number {
  if (goal <= 0) return 1;
  if (goal > games) return 0;
  // chances[k] = chance of having exactly k wins so far
  let chances = [1];
  for (let g = 0; g < games; g++) {
    chances = Array.from(
      { length: chances.length + 1 },
      (_, k) => (chances[k] ?? 0) * (1 - p) + (chances[k - 1] ?? 0) * p
    );
  }
  return chances.slice(goal).reduce((sum, c) => sum + c, 0);
}