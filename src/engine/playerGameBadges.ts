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

/** Derive per-player highlight badges from a finished game's box score. */
export function getGameBadges(game: GameRecord): Map<number, PlayerGameBadges> {
  const out = new Map<number, PlayerGameBadges>();
  const all: { p: GamePlayerBox; tid: number; team: GameRecord['blue']; opp: GameRecord['blue'] }[] = [
    ...game.blue.players.map((p) => ({ p, tid: game.blue.tid, team: game.blue, opp: game.red })),
    ...game.red.players.map((p) => ({ p, tid: game.red.tid, team: game.red, opp: game.blue })),
  ];
  const dur = Math.max(1, game.durationMin);
  const maxDpm = Math.max(...all.map((x) => x.p.dpm));
  const vis = [...all].sort((a, b) => b.p.visionScore - a.p.visionScore);
  const visTop = vis[0];
  const visSecond = vis[1]?.p.visionScore ?? 0;
  const topCs = Math.max(...all.map((x) => x.p.cs));

  for (const { p, tid, team } of all) {
    const b: GameBadge[] = [];
    const csm = p.cs / dur;
    const teamKills = Math.max(1, team.kills);
    const kpPct = p.kp <= 1.5 ? p.kp : p.kp / 100;

    if (p.goldDiff15 >= 600 && p.csDiff15 >= 8) {
      b.push({ id: 'stomp_lane', icon: '💥', label: 'Stomped Lane', desc: `+${Math.round(p.goldDiff15)} gold and +${Math.round(p.csDiff15)} CS over their lane opponent at 15`, weight: 8 });
    }
    if (p.role !== 'SUP' && p.cs === topCs && csm >= 8.5) {
      b.push({ id: 'farm_god', icon: '🌾', label: 'Farm God', desc: `${p.cs} CS (${csm.toFixed(1)}/min) — most in the game`, weight: 7 });
    }
    if (p.dpm === maxDpm && p.damageShare >= 0.3) {
      b.push({ id: 'dpm_god', icon: '🔥', label: 'DPM God', desc: `${Math.round(p.dpm)} DPM — highest in the game, ${Math.round(p.damageShare * (p.damageShare <= 1 ? 100 : 1))}% of team damage`, weight: 9 });
    }
    if (kpPct >= 0.78 && p.kills + p.assists >= 12) {
      b.push({ id: 'tf_demon', icon: '⚔️', label: 'Teamfight Demon', desc: `${Math.round(kpPct * 100)}% kill participation, ${p.kills + p.assists} takedowns`, weight: 8 });
    }
    if (p.assists >= 12 && p.assists >= p.kills * 2 && p.deaths <= 4) {
      b.push({ id: 'team_player', icon: '🤝', label: 'Team Player', desc: `${p.assists} assists to ${p.kills} kills`, weight: 6 });
    }
    if (p.deaths === 0 && p.kills + p.assists >= 8) {
      b.push({ id: 'deathless', icon: '🛡️', label: 'Deathless', desc: `${p.kills}/${p.deaths}/${p.assists} — never died`, weight: 8 });
    }
    if (p.soloKills >= 3) {
      b.push({ id: 'assassin', icon: '🗡️', label: 'Solo Assassin', desc: `${p.soloKills} solo kills`, weight: 7 });
    }
    if (p.kills >= 10 || (p.kills >= 8 && p.kills / teamKills >= 0.5)) {
      b.push({ id: 'carry', icon: '👑', label: 'Hard Carry', desc: `${p.kills} kills (${Math.round((p.kills / teamKills) * 100)}% of team kills)`, weight: 8 });
    }
    if (visTop && visTop.p.pid === p.pid && p.visionScore >= visSecond * 1.13 && p.visionScore > 0) {
      b.push({ id: 'vision', icon: '👁️', label: 'Vision King', desc: `${Math.round(p.visionScore)} vision score — well clear of everyone else`, weight: 5 });
    }
    if (p.firstBlood) {
      b.push({ id: 'fb', icon: '🩸', label: 'First Blood', desc: 'Drew first blood', weight: 2 });
    }
    if (p.deaths >= 9 && p.deaths > p.kills + p.assists) {
      b.push({ id: 'feeder', icon: '💀', label: 'Rough Game', desc: `${p.kills}/${p.deaths}/${p.assists}`, weight: 1 });
    }
    b.sort((x, y) => y.weight - x.weight);
    out.set(p.pid, { pid: p.pid, ign: p.ign, tid, champName: p.champName, badges: b });
  }
  return out;
}
