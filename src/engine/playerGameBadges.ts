import { GamePlayerBox, GameRecord } from '../types';

export interface GameBadge {
  id: string;
  label: string;
  icon: string;
  desc: string;
  /** higher = more notable; used to pick which badges show inline */
  weight: number;
}

export interface PlayerGameBadges {
  pid: number;
  ign: string;
  tid: number;
  champName: string;
  badges: GameBadge[];
}

/**
 * Standout performances in a finished game. A player gets at most one badge, the most notable one.
 * The cut-offs are set so that a game has 1.5 to 2 badges on average; check them again whenever the
 * match engine changes.
 */
export function getGameBadges(game: GameRecord): Map<number, PlayerGameBadges> {
  const out = new Map<number, PlayerGameBadges>();
  const all = [game.blue, game.red].flatMap((team) => team.players.map((p) => ({ p, team })));
  const dur = Math.max(1, game.durationMin);
  const topCs = Math.max(...all.map((x) => x.p.cs));
  const [bestVision, nextVision] = all.map((x) => x.p.visionScore).sort((a, b) => b - a);

  for (const { p, team } of all) {
    const b: GameBadge[] = [];
    const csm = p.cs / dur;
    const takedowns = p.kills + p.assists;

    if (p.kills >= 10 && team.won) {
      b.push({ id: 'carry', icon: '👑', label: 'Hard Carry', desc: `${p.kills} kills in a win`, weight: 10 });
    }
    if (p.damageShare >= 0.36) {
      b.push({ id: 'dpm_god', icon: '🔥', label: 'DPM God', desc: `${Math.round(p.damageShare * 100)}% of team damage (${Math.round(p.dpm)} per minute)`, weight: 9 });
    }
    if (p.deaths === 0 && takedowns >= 13 && team.won) {
      b.push({ id: 'deathless', icon: '🛡️', label: 'Deathless', desc: `${p.kills}/0/${p.assists} in a win`, weight: 8 });
    }
    if (p.soloKills >= 2) {
      b.push({ id: 'assassin', icon: '🗡️', label: 'Solo Assassin', desc: `${p.soloKills} solo kills`, weight: 7 });
    }
    if (p.steals) {
      b.push({ id: 'thief', icon: '🥷', label: 'Objective Thief', desc: p.steals === 1 ? 'Stole a dragon or Baron' : `Stole ${p.steals} dragons or Barons`, weight: 7.5 });
    }
    if ((p.saves ?? 0) >= 3) {
      b.push({ id: 'bodyguard', icon: '🤲', label: 'Bodyguard', desc: `Saved a teammate ${p.saves} times`, weight: 6.5 });
    }
    if (p.goldDiff15 >= 1500 && p.csDiff15 >= 20) {
      b.push({ id: 'stomp_lane', icon: '💥', label: 'Stomped Lane', desc: `+${Math.round(p.goldDiff15)} gold and +${Math.round(p.csDiff15)} CS over their lane opponent at 15`, weight: 6 });
    }
    if (p.kp >= 0.85 && takedowns >= 16) {
      b.push({ id: 'tf_demon', icon: '⚔️', label: 'Teamfight Demon', desc: `Involved in ${Math.round(p.kp * 100)}% of team kills, ${takedowns} takedowns`, weight: 5 });
    }
    if (p.assists >= 17) {
      b.push({ id: 'team_player', icon: '🤝', label: 'Team Player', desc: `${p.assists} assists`, weight: 4 });
    }
    if (p.visionScore === bestVision && p.visionScore >= nextVision * 1.25) {
      b.push({ id: 'vision', icon: '👁️', label: 'Vision King', desc: `${Math.round(p.visionScore)} vision score, well clear of everyone else`, weight: 3 });
    }
    if (p.cs === topCs && csm >= 9.35) {
      b.push({ id: 'farm_god', icon: '🌾', label: 'Farm God', desc: `${p.cs} CS (${csm.toFixed(1)} per minute), the most in the game`, weight: 2 });
    }
    b.sort((x, y) => y.weight - x.weight);
    out.set(p.pid, { pid: p.pid, ign: p.ign, tid: team.tid, champName: p.champName, badges: b.slice(0, 1) });
  }
  return out;
}
