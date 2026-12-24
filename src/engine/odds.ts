/** Chance that a team wins one game, from its average starter OVR minus the opponent's. */
export function estimateWinChance(ovrDiff: number): number {
  return 1 / (1 + Math.exp(-ovrDiff / 6));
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