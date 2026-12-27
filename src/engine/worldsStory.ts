import { InternationalTeam, LeagueState, Player, WorldsSeries, WorldsTournament } from '../types';
import { SWISS_TARGET, isSwissRound, swissRecord } from './worldsFormat';

/** What your club and the clubs you meet at Worlds have been through, read from past Worlds. */

export interface Meeting {
  season: number;
  round: string;
  won: boolean;
  score: string;
  /** The loser went home. */
  final: boolean;
}

const ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];

/** Whether losing this series ended the loser's Worlds. */
function endedRun(worlds: WorldsTournament, s: WorldsSeries): boolean {
  if (!isSwissRound(worlds, s)) return !s.loserSeriesId;
  const loser = s.winnerId === s.blueId ? s.redId : s.blueId;
  return swissRecord(worlds, loser, s.round + 1).losses >= SWISS_TARGET;
}

/** Every finished Worlds, with the one in progress last. */
function allWorlds(state: LeagueState): WorldsTournament[] {
  const past = state.worldsHistory ?? [];
  const now = state.worlds;
  return now && !past.some((w) => w.season === now.season) ? [...past, now] : past;
}

/** Finished series between the user's club and another at Worlds, oldest first. */
export function pastMeetings(state: LeagueState, foeId: string): Meeting[] {
  const me = `reg-${state.userTid}`;
  return allWorlds(state).flatMap((w) =>
    w.series
      .filter((s) => s.winnerId && [s.blueId, s.redId].includes(me) && [s.blueId, s.redId].includes(foeId))
      .sort((a, b) => a.round - b.round)
      .map((s) => {
        const [us, them] = s.blueId === me ? [s.blueWins, s.redWins] : [s.redWins, s.blueWins];
        return { season: w.season, round: s.roundName.replace(/^Worlds /, ''), won: s.winnerId === me, score: `${us}–${them}`, final: endedRun(w, s) };
      })
  );
}

/** The last thing one of the two did to the other that mattered. */
const lastEnding = (meetings: Meeting[]) => [...meetings].reverse().find((m) => m.final);

/** A club the user sent home this season after being sent home by it before. */
export function worldsRevenge(state: LeagueState, season: number): string | undefined {
  const worlds = allWorlds(state).find((w) => w.season === season);
  return worlds?.participants.find((p) => {
    const meetings = pastMeetings(state, p.id);
    const won = meetings.find((m) => m.season === season && m.won && m.final);
    return won && lastEnding(meetings.slice(0, meetings.indexOf(won)))?.won === false;
  })?.name;
}

/**
 * "Third meeting at Worlds. They ended your 2029 run." Nothing for clubs you have never met.
 * `past` counts the meetings so far instead of the one about to be played.
 */
export function grudgeLine(state: LeagueState, foeId: string, tense: 'next' | 'past' = 'next'): string | undefined {
  const meetings = pastMeetings(state, foeId);
  const met = meetings.length;
  if (met === 0) return undefined;
  const nth = ORDINALS[met] ? `${ORDINALS[met]} meeting at Worlds.` : `Meeting ${met + 1} at Worlds.`;
  const wins = `You have won ${meetings.filter((m) => m.won).length} of ${met} ${met === 1 ? 'meeting' : 'meetings'}${tense === 'past' ? ' at Worlds' : ''}.`;
  const ending = lastEnding(meetings);
  const last = ending && (ending.won ? `You ended their ${ending.season} run.` : `They ended your ${ending.season} run.`);
  return (tense === 'past' ? [wins, last] : [nth, last ?? wins]).filter(Boolean).join(' ');
}

/** The player a club is known for: its named star, or its best. */
export function starOf(club: InternationalTeam): Player | undefined {
  return club.starters.find((p) => p.pid === club.star?.pid) ?? [...club.starters].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
}

/** What a player has won at past Worlds, such as "World champion 2028, Worlds MVP 2028". */
export function worldsHonours(state: LeagueState, pid: number): string {
  const origin = state.players.find((p) => p.pid === pid)?.originRivalPid;
  const matches = (otherPid: number) =>
    otherPid === pid || (origin !== undefined && otherPid === origin);
  return (state.worldsHistory ?? [])
    .flatMap((w) => {
      const champion = w.participants.find((p) => p.id === w.championId);
      return [
        champion?.starters.some((p) => matches(p.pid)) ? `world champion ${w.season}` : '',
        w.awards?.mvp && matches(w.awards.mvp.pid) ? `Worlds MVP ${w.season}` : '',
      ];
    })
    .filter(Boolean)
    .join(', ');
}

/** "Their star is Vertex, MID, 74 OVR, Worlds MVP 2028." */
export function starLine(state: LeagueState, club: InternationalTeam): string | undefined {
  const star = club.star && starOf(club);
  if (!star || star.pid !== club.star!.pid) return undefined;
  const honours = worldsHonours(state, star.pid);
  return `Their star is ${star.ign}, ${star.role}, ${star.ratings.ovr} OVR${honours && `, ${honours}`}.`;
}

/** A club's way to the final: who it beat, round by round in the knockout. */
export function pathTo(worlds: WorldsTournament, id: string): string {
  const { wins, losses } = swissRecord(worlds, id);
  const beaten = worlds.series
    .filter((s) => s.winnerId === id && !isSwissRound(worlds, s))
    .sort((a, b) => a.round - b.round)
    .map((s) => {
      const foe = worlds.participants.find((p) => p.id === (s.blueId === id ? s.redId : s.blueId));
      const [us, them] = s.blueId === id ? [s.blueWins, s.redWins] : [s.redWins, s.blueWins];
      return `${foe?.abbrev} ${us}–${them}`;
    });
  return [`${wins}–${losses} in the Swiss rounds`, ...(beaten.length ? [`beat ${beaten.join(' and ')}`] : [])].join(', ');
}

/** The visiting club that went furthest among those the user met in the last knockout. */
export function nemesisOf(state: LeagueState): string | undefined {
  const last = state.worldsHistory?.[state.worldsHistory.length - 1];
  if (!last || last.season !== state.season) return undefined;
  const me = `reg-${state.userTid}`;
  return [...last.series]
    .filter((s) => s.winnerId && !isSwissRound(last, s) && [s.blueId, s.redId].includes(me))
    .sort((a, b) => b.round - a.round)
    .map((s) => (s.blueId === me ? s.redId : s.blueId))
    .find((id) => id.startsWith('intl-'));
}

/** What a visiting club did last winter, such as "New: Vertex from Busan Vipers. Gone: Helix." */
export function yearLines(club: InternationalTeam): string[] {
  const { year } = club;
  if (!year) return [];
  const list = (moves: { ign: string; club?: string }[], word: string) => moves.map((m) => (m.club ? `${m.ign} ${word} ${m.club}` : m.ign)).join(', ');
  return [
    ...(year.joined.length ? [`New: ${list(year.joined, 'from')}.`] : []),
    ...(year.left.length ? [`Gone: ${list(year.left, 'to')}.`] : []),
  ];
}
