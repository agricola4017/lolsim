import { LeagueState, Player, SeasonAwards } from '../types';
import { seasonPerformance } from './impact';

/** A bonus deal pays less up front, plus a bonus for All-League, MVP or a title. */
export const BONUS_SALARY_SHARE = 0.85;
export const BONUS_SHARE = 0.3;

const round5 = (value: number) => Math.round(value / 5) * 5;

export function bonusTerms(demand: number, minContract: number): { amount: number; bonus: number } {
  return {
    amount: Math.max(minContract, round5(demand * BONUS_SALARY_SHARE)),
    bonus: round5(demand * BONUS_SHARE),
  };
}

/** Young players and those on the way up back themselves; older players prefer safe money. */
export function likesBonus(state: LeagueState, player: Player): boolean {
  if (player.age >= 27) return false;
  if (player.age <= 22) return true;
  const last = player.stats.reduce((season, s) => (s.gp > 0 && s.season > season ? s.season : season), 0);
  const now = seasonPerformance(player.stats, last);
  const before = seasonPerformance(player.stats, last - 1);
  return last >= state.season - 1 && now.impact >= 100 && now.impact >= before.impact;
}

/** Pay the bonuses a finished season earned. */
export function payBonuses(state: LeagueState, awards: SeasonAwards): void {
  const earned = new Set(
    [...awards.allLeagueFirst, ...awards.allLeagueSecond, ...awards.allLeagueThird, awards.mvp].map((r) => r?.pid)
  );
  for (const p of state.players) {
    const bonus = p.contract.bonus;
    if (!bonus || p.tid < 0) continue;
    if (!earned.has(p.pid) && p.tid !== awards.championTid) continue;
    const team = state.teams.find((t) => t.tid === p.tid);
    if (!team) continue;
    team.cash -= bonus;
    if (p.tid !== state.userTid) continue;
    state.events.push({
      id: `bonus-${state.season}-${p.pid}`,
      season: state.season,
      day: state.day,
      type: 'signing',
      text: `${p.ign} earned a $${bonus}K contract bonus.`,
      pids: [p.pid],
      tids: [p.tid],
    });
  }
}
