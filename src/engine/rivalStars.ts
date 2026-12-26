import { InternationalTeam, LeagueState, Player } from '../types';
import { avgOvr, calcOvr, calcSkills, limitRating, RATING_KEYS } from './ratings';

/** The best clubs abroad each have one player everybody knows, who stays until they retire or leave. */

export const RIVAL_STARS = 5;
/** Rating points a star stands above the average of the five, at least. */
const STAR_GAP = 6;
/** Best a star can be and still be tempted away: a better one would decide a league alone. */
const MOST_ON_MARKET = 75;
const LEAVING_AGE = 24;

const FIRST_RIVAL_PID = 800_000;
export const nextRivalPid = (rivals: InternationalTeam[]) =>
  Math.max(FIRST_RIVAL_PID - 1, ...rivals.flatMap((r) => r.starters.map((p) => p.pid))) + 1;

const starPlayer = (club: InternationalTeam) => club.starters.find((p) => p.pid === club.star?.pid);
export const isStar = (club: InternationalTeam, p: Player) => club.star?.pid === p.pid;

function move(p: Player, delta: number): void {
  for (const key of RATING_KEYS) p.ratings[key] = limitRating(p.ratings[key] + delta, false);
  p.ratings.ovr = calcOvr(p.ratings, p.role);
  p.ratings.pot = Math.max(p.ratings.ovr, p.ratings.pot);
  p.skills = [...new Set([...calcSkills(p.ratings, p.role), ...(p.learnedSkills ?? [])])];
  p.peakOvr = Math.max(p.peakOvr, p.ratings.ovr);
}

/** Lift the star clear of the rest, who give up as much, so the club is no stronger for it. */
function standOut(club: InternationalTeam): void {
  const star = starPlayer(club);
  if (!star) return;
  const short = STAR_GAP - (star.ratings.ovr - avgOvr(club.starters));
  if (short <= 0) return;
  for (const p of club.starters) move(p, p === star ? short : -short / (club.starters.length - 1));
}

/** Name a star at the strongest clubs until there are five. Mutates the clubs. */
export function nameStars(rivals: InternationalTeam[], season: number): void {
  for (const club of rivals) if (club.star && !starPlayer(club)) delete club.star;
  const open = rivals.filter((r) => !r.star).sort((a, b) => avgOvr(b.starters) - avgOvr(a.starters));
  for (let n = rivals.length - open.length; n < RIVAL_STARS && open.length > 0; n++) {
    const club = open.shift()!;
    // Someone with years ahead of them, if the club has one
    const young = club.starters.filter((p) => p.age <= 26);
    const star = [...(young.length ? young : club.starters)].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    if (star) club.star = { pid: star.pid, since: season };
  }
  for (const club of rivals) standOut(club);
}

/** A star who would come to the league: at a club past its best, or restless. */
export function restlessStar(state: LeagueState): { club: InternationalTeam; star: Player } | undefined {
  return (state.internationalRivals ?? [])
    .flatMap((club) => {
      const star = starPlayer(club);
      return star && star.age >= LEAVING_AGE && star.age < 29 && star.ratings.ovr <= MOST_ON_MARKET ? [{ club, star }] : [];
    })
    .sort((a, b) => {
      const down = (c: InternationalTeam) => Number(c.era?.phase === 'fade' || c.era?.phase === 'rebuild');
      return down(b.club) - down(a.club) || b.star.ratings.ovr - a.star.ratings.ovr;
    })[0];
}
