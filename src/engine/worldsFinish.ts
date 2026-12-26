import { InternationalTeam, LeagueState, WorldsSeries, WorldsTournament } from '../types';
import { hasBudget } from './budget';
import { isSwiss, isSwissRound, SWISS_TARGET, swissRecord } from './worldsFormat';

/** What a club takes home from Worlds, by the place it finished in. */

interface Reward {
  /** The lowest place this covers. */
  to: number;
  label: string;
  prize: number;
  hype: number;
}

const REWARDS: Reward[] = [
  { to: 1, label: 'World champions', prize: 400, hype: 0.1 },
  { to: 2, label: 'Lost the Worlds final', prize: 250, hype: 0.07 },
  { to: 4, label: 'Top 4 at Worlds', prize: 150, hype: 0.05 },
  { to: 6, label: 'Top 6 at Worlds', prize: 75, hype: 0.03 },
  { to: Infinity, label: 'Played at Worlds', prize: 40, hype: 0.02 },
];

/** Leagues without the real budget have smaller prizes everywhere. */
const OLD_ECONOMY = 0.6;

const prizeId = (season: number) => `worlds-prize-${season}`;

const involves = (s: WorldsSeries, id: string) => s.blueId === id || s.redId === id;

/** Where a club finished: 1 for the champion, and shared by clubs that went out in the same round. */
export function worldsPlace(worlds: WorldsTournament, id: string): number | undefined {
  if (!worlds.championId || !worlds.participants.some((p) => p.id === id)) return undefined;
  /** The round a club was knocked out in. */
  const exit = (club: string) => {
    if (club === worlds.championId) return Infinity;
    if (isSwiss(worlds) && swissRecord(worlds, club).losses >= SWISS_TARGET) return -1;
    const lost = worlds.series.find(
      (s) => s.winnerId && s.winnerId !== club && involves(s, club) && !s.loserSeriesId && !isSwissRound(worlds, s)
    );
    return lost?.round ?? -1;
  };
  const mine = exit(id);
  return 1 + worlds.participants.filter((p) => exit(p.id) > mine).length;
}

export function worldsReward(state: LeagueState, place: number, swiss = true): Omit<Reward, 'to'> {
  const { to, label, prize, hype } = REWARDS.find((r) => place <= r.to)!;
  // Clubs that go out in the quarterfinals all share fifth
  return { label: swiss && to === 6 ? 'Top 8 at Worlds' : label, prize: hasBudget(state) ? prize : Math.round(prize * OLD_ECONOMY), hype };
}

/** Pay every league club that went. Call once, as the final is decided. */
export function payWorlds(state: LeagueState, worlds: WorldsTournament): void {
  for (const club of worlds.participants) {
    const team = state.teams.find((t) => t.tid === club.tid);
    const place = worldsPlace(worlds, club.id);
    if (!team || place === undefined) continue;
    const { label, prize, hype } = worldsReward(state, place, isSwiss(worlds));
    team.cash += prize;
    team.hype = Math.min(1, Math.round((team.hype + hype) * 100) / 100);
    if (team.tid !== state.userTid) continue;
    state.events.push({
      id: prizeId(worlds.season),
      season: worlds.season,
      day: state.day,
      type: 'league',
      text: `${label}: $${prize}K prize money, and more fans.`,
      tids: [team.tid],
    });
  }
}

export interface WorldsRun {
  club: InternationalTeam;
  place: number;
  label: string;
  /** What was paid, in $K. */
  prize: number;
  /** The club's series in the order they were played. */
  series: { id: string; name: string; foe: string; won: boolean; score: string }[];
}

/** The user's finished Worlds this season, if they were there. */
export function userWorldsRun(state: LeagueState): WorldsRun | undefined {
  const worlds = state.worlds;
  if (!worlds?.completed || worlds.season !== state.season || state.settings.spectatorMode) return undefined;
  const club = worlds.participants.find((p) => p.tid === state.userTid);
  const place = club && worldsPlace(worlds, club.id);
  if (!club || place === undefined) return undefined;
  const names = new Map(worlds.participants.map((p) => [p.id, p.name]));
  const series = worlds.series
    .filter((s) => s.winnerId && involves(s, club.id))
    .sort((a, b) => a.round - b.round)
    .map((s) => {
      const blue = s.blueId === club.id;
      return {
        id: s.id,
        name: s.roundName.replace(/^Worlds /, ''),
        foe: names.get(blue ? s.redId : s.blueId) ?? '',
        won: s.winnerId === club.id,
        score: blue ? `${s.blueWins}–${s.redWins}` : `${s.redWins}–${s.blueWins}`,
      };
    });
  const { label, prize } = worldsReward(state, place, isSwiss(worlds));
  // A Worlds that ended before there was prize money paid nothing
  const paid = state.events.some((e) => e.id === prizeId(worlds.season));
  return { club, place, label, prize: paid ? prize : 0, series };
}

export const wonWorlds = (state: LeagueState): boolean => userWorldsRun(state)?.place === 1;
