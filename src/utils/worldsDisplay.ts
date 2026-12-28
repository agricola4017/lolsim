import { getWorldsFinal } from '../engine/worldsFormat';
import { InternationalTeam, LeagueState, WorldsSeries, WorldsTournament } from '../types';

/** Displayable league & seed label for any club at Worlds (e.g. "PRL #1", "LPL #2", "VCS WC"). */
export function formatWorldsSeed(
  club: Pick<InternationalTeam, 'seedLabel' | 'tid' | 'id'>
): string {
  const raw = (club.seedLabel ?? '').trim();
  if (raw.includes('#')) return raw;
  if (raw === 'Guest') return 'Guest';
  if (raw) return `${raw} WC`;
  return club.tid !== undefined ? 'PRL' : 'Wildcard';
}

/** Numeric seed extracted from seedLabel (1, 2, 3, 4; 99 for wildcards/guests). */
export function worldsSeedNumber(club: Pick<InternationalTeam, 'seedLabel'>): number {
  const match = (club.seedLabel ?? '').match(/#(\d+)/);
  return match ? Number(match[1]) : 99;
}

/** League code ("PRL", "LCK", "LPL", "LEC", "PCS", or wildcard code). */
export function worldsLeagueCode(club: Pick<InternationalTeam, 'seedLabel' | 'tid'>): string {
  if (club.tid !== undefined) return 'PRL';
  const token = (club.seedLabel ?? '').trim().split(/\s+/)[0];
  return token || 'WC';
}

export interface WorldsKnockoutMvp {
  label: string;
  ign: string;
  club?: InternationalTeam;
  score: string;
  seriesId: string;
}

export interface WorldsKnockoutMvps {
  finals?: WorldsKnockoutMvp;
  semifinals: WorldsKnockoutMvp[];
}

const keyOf = (series: WorldsSeries) => series.id.split('-').pop() ?? '';

/** Extract Finals MVP and Semifinal MVPs directly from completed Worlds knockout series. */
export function getWorldsKnockoutMvps(worlds: WorldsTournament): WorldsKnockoutMvps {
  const byId = new Map(worlds.participants.map((p) => [p.id, p]));
  const finalSer = getWorldsFinal(worlds);
  const scoreOf = (s: WorldsSeries) =>
    `${Math.max(s.blueWins, s.redWins)}–${Math.min(s.blueWins, s.redWins)}`;

  let finals: WorldsKnockoutMvp | undefined;
  if (finalSer?.winnerId && (finalSer.mvpIgn || worlds.finalsMvpIgn)) {
    finals = {
      label: 'Finals MVP',
      ign: finalSer.mvpIgn ?? worlds.finalsMvpIgn!,
      club: byId.get(finalSer.winnerId),
      score: scoreOf(finalSer),
      seriesId: finalSer.id,
    };
  } else if (worlds.finalsMvpIgn) {
    finals = {
      label: 'Finals MVP',
      ign: worlds.finalsMvpIgn,
      club: worlds.championId ? byId.get(worlds.championId) : undefined,
      score: '',
      seriesId: finalSer?.id ?? 'final',
    };
  }

  const sfSeries = worlds.series
    .filter((s) => {
      if (!s.winnerId || !s.mvpIgn) return false;
      const k = keyOf(s);
      return (
        k === 'sf1' ||
        k === 'sf2' ||
        k === 'us1' ||
        k === 'us2' ||
        s.roundName.toLowerCase().includes('semifinal')
      );
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  const semifinals: WorldsKnockoutMvp[] = sfSeries.map((s, idx) => {
    const k = keyOf(s);
    const num = k.match(/\d$/)?.[0] ?? String(idx + 1);
    return {
      label: `Semifinal ${num} MVP`,
      ign: s.mvpIgn!,
      club: byId.get(s.winnerId!),
      score: scoreOf(s),
      seriesId: s.id,
    };
  });

  return { finals, semifinals };
}

/** Return player pid only if the player exists inside `state.players` (and is thus clickable). */
export function resolveWorldsPlayerPid(
  state: LeagueState | undefined,
  ign: string,
  club?: InternationalTeam
): number | undefined {
  if (!state) return undefined;
  const fromClub = club?.starters.find((p) => p.ign === ign)?.pid;
  if (fromClub !== undefined && state.players.some((p) => p.pid === fromClub)) {
    return fromClub;
  }
  return undefined;
}

export interface WorldsPlayerAgg {
  gp: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  minutes: number;
  goldDiff15: number;
  mvpScoreSum: number;
}

/** Aggregate live tournament stats across all played games in `worlds.games`. */
export function collectWorldsPlayersStats(worlds: WorldsTournament): Map<number, WorldsPlayerAgg> {
  const map = new Map<number, WorldsPlayerAgg>();
  for (const g of worlds.games) {
    const min = Math.max(1, g.durationMin || 30);
    for (const side of [g.blue, g.red]) {
      for (const pb of side.players) {
        const cur = map.get(pb.pid) ?? {
          gp: 0,
          wins: 0,
          kills: 0,
          deaths: 0,
          assists: 0,
          damage: 0,
          minutes: 0,
          goldDiff15: 0,
          mvpScoreSum: 0,
        };
        cur.gp += 1;
        if (side.won) cur.wins += 1;
        cur.kills += pb.kills;
        cur.deaths += pb.deaths;
        cur.assists += pb.assists;
        cur.damage += pb.damage;
        cur.minutes += min;
        cur.goldDiff15 += pb.goldDiff15;
        cur.mvpScoreSum += pb.mvpScore;
        map.set(pb.pid, cur);
      }
    }
  }
  return map;
}
