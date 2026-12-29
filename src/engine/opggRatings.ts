import { GamePlayerBox, GameRecord, SeasonPlayerLine } from '../types';
import { ordinal } from '../utils/format';
import { gameImpact } from './impact';

export type OpggBadge = 'mvp' | 'ace' | 'rank';

export type OpScoreTone = 'gold' | 'blue' | 'green' | 'muted' | 'red';

export interface PlayerOpggRating {
  pid: number;
  won: boolean;
  score: number; // 1.0..10.0 rounded to 1 decimal
  rank: number; // 1..10 across all players in the match
  rankLabel: string; // 'MVP' | 'ACE' | '2nd' | '3rd' | ... | '10th'
  badge: OpggBadge;
  struggled: boolean;
  unlucky: boolean; // losing ACE with score >= 6.8
  breakdown: { laning: number; fighting: number; vision: number; impact: number };
}

interface RatedEntry {
  player: GamePlayerBox;
  won: boolean;
  score: number;
  kda: number;
  breakdown: { laning: number; fighting: number; vision: number; impact: number };
  rank: number;
  badge: OpggBadge;
  struggled: boolean;
  unlucky: boolean;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const round1 = (value: number) => Math.round(value * 10) / 10;

export function opScoreTone(score: number): OpScoreTone {
  if (score >= 8.5) return 'gold';
  if (score >= 7.0) return 'blue';
  if (score >= 6.0) return 'green';
  if (score >= 4.5) return 'muted';
  return 'red';
}

/**
 * OP score (1.0–10.0) for an aggregated SeasonPlayerLine.
 * Uses the saved `op` average when present, falling back to a deterministic estimate for legacy summaries.
 */
export function playerLineOp(line: SeasonPlayerLine): number {
  if (line.op !== undefined && Number.isFinite(line.op)) return line.op;
  const winRate = line.wins / Math.max(1, line.gp);
  return round1(clamp(4.7 + winRate * 2.2 + ((line.mvp - 50) / 35) * 1.4, 1.0, 10.0));
}

/**
 * Pure, deterministic OP.GG-style per-match ratings (1.0–10.0) computed from any GameRecord.
 * Zero save schema changes; falls back to gameImpact() for legacy records missing p.impact.
 */
export function computeGameOpggRatings(game: GameRecord): Map<number, PlayerOpggRating> {
  const allPlayers: { player: GamePlayerBox; won: boolean }[] = [
    ...game.blue.players.map((player) => ({ player, won: game.blue.won })),
    ...game.red.players.map((player) => ({ player, won: game.red.won })),
  ];
  if (allPlayers.length === 0) return new Map();

  const avgMvp = allPlayers.reduce((sum, x) => sum + (Number.isFinite(x.player.mvpScore) ? x.player.mvpScore : 0), 0) / allPlayers.length;

  const entries: RatedEntry[] = allPlayers.map(({ player: p, won }) => {
    const imp =
      p.impact !== undefined && Number.isFinite(p.impact)
        ? {
            impact: p.impact,
            laning: p.laningImpact ?? p.impact,
            fighting: p.fightingImpact ?? p.impact,
            vision: p.visionImpact ?? p.impact,
          }
        : gameImpact(p, won, game.durationMin);

    const kda = (p.kills + p.assists) / Math.max(1, p.deaths);
    const impZ = clamp((imp.impact - 100) / 36, -2.5, 2.8);
    const mvpVal = Number.isFinite(p.mvpScore) ? p.mvpScore : avgMvp;
    const mvpNudge = 0.25 * clamp((mvpVal - avgMvp) / 22, -1.5, 1.8);
    const feedPen = p.deaths >= 7 && kda < 1.2 ? -0.45 : p.deaths >= 6 && kda < 1.0 ? -0.3 : 0;
    const base = won ? 6.9 : 4.7;
    const score = round1(clamp(base + impZ * 1.45 + mvpNudge + feedPen, 1.0, 10.0));

    return {
      player: p,
      won,
      score,
      kda,
      breakdown: imp,
      rank: 0,
      badge: 'rank',
      struggled: false,
      unlucky: false,
    };
  });

  // Align MVP with game.mvpPid on the winning team (fallback to highest-scoring winner).
  const winners = entries.filter((e) => e.won);
  const officialMvp = winners.find((e) => e.player.pid === game.mvpPid);
  const resolvedMvp =
    officialMvp ??
    [...winners].sort(
      (a, b) =>
        b.score - a.score ||
        b.player.mvpScore - a.player.mvpScore ||
        b.breakdown.impact - a.breakdown.impact ||
        a.player.pid - b.player.pid
    )[0];

  if (resolvedMvp) {
    const maxWinnerScore = winners.reduce((m, e) => Math.max(m, e.score), resolvedMvp.score);
    if (resolvedMvp.score < maxWinnerScore) {
      resolvedMvp.score = round1(clamp(maxWinnerScore, 1.0, 10.0));
    }
  }

  const resolvedMvpPid = resolvedMvp?.player.pid;

  entries.sort(
    (a, b) =>
      b.score - a.score ||
      (b.player.pid === resolvedMvpPid ? 1 : 0) - (a.player.pid === resolvedMvpPid ? 1 : 0) ||
      (b.won ? 1 : 0) - (a.won ? 1 : 0) ||
      b.player.mvpScore - a.player.mvpScore ||
      b.breakdown.impact - a.breakdown.impact ||
      a.player.pid - b.player.pid
  );

  entries.forEach((e, idx) => {
    e.rank = idx + 1;
  });

  if (resolvedMvp) {
    resolvedMvp.badge = 'mvp';
  }
  const aceEntry = entries.find((e) => !e.won);
  if (aceEntry) {
    aceEntry.badge = 'ace';
    aceEntry.unlucky = aceEntry.score >= 6.8;
  }

  const struggledCandidates = entries
    .filter((e) => {
      if (e.badge === 'mvp') return false;
      if (e.badge === 'ace' && e.score >= 4.2) return false;
      return (
        e.score <= 3.8 ||
        (e.rank >= 9 && e.score <= 4.5) ||
        (e.breakdown.impact <= 74 && e.player.deaths >= 5 && e.kda < 1.3)
      );
    })
    .sort((a, b) => a.score - b.score || a.breakdown.impact - b.breakdown.impact || a.player.pid - b.player.pid)
    .slice(0, 3);

  for (const c of struggledCandidates) {
    c.struggled = true;
  }

  const out = new Map<number, PlayerOpggRating>();
  for (const e of entries) {
    out.set(e.player.pid, {
      pid: e.player.pid,
      won: e.won,
      score: e.score,
      rank: e.rank,
      rankLabel: e.badge === 'mvp' ? 'MVP' : e.badge === 'ace' ? 'ACE' : ordinal(e.rank),
      badge: e.badge,
      struggled: e.struggled,
      unlucky: e.unlucky,
      breakdown: e.breakdown,
    });
  }
  return out;
}

export function getGameAce(
  game: GameRecord
): { player: GamePlayerBox; rating: PlayerOpggRating } | undefined {
  const ratings = computeGameOpggRatings(game);
  for (const p of [...game.blue.players, ...game.red.players]) {
    const rating = ratings.get(p.pid);
    if (rating?.badge === 'ace') return { player: p, rating };
  }
  return undefined;
}
