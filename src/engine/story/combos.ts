import { LeagueState, Player, PlayerArchetype, Role, ROLES } from '../../types';
import { bondKey, DUO_BOND } from '../duos';
import { pick } from './text';

/**
 * Duo combos. Any two teammates make a kind of pairing from their archetypes, with a name of its own,
 * a record together and, in time, a signature play.
 */

type Pairing = `${PlayerArchetype}+${PlayerArchetype}`;

const NAMES: Record<string, [string[], string]> = {
  'exciting_newbie+exciting_newbie': [['Sugar Rush', 'The Recess Bell', 'Double Trouble'], 'Two kids, no brakes.'],
  'exciting_newbie+high_iq_vet': [['Teacher and Pet', 'The Apprenticeship', 'Old Map, New Legs'], 'One knows the way, one runs it.'],
  'exciting_newbie+late_bloomer': [['Growing Pains', 'The Upswing', 'Spring Cleaning'], 'Both still on the way up.'],
  'exciting_newbie+lane_bully': [['Gasoline and Match', 'Smash and Grab', 'The Ambush'], 'Every lane is on fire early.'],
  'exciting_newbie+teamfight_carry': [['Spark and Powder', 'The Setup Crew', 'Bait and Blast'], 'One starts it, one ends it.'],
  'exciting_newbie+mechanical_prodigy': [['Highlight Reel', 'Fast Hands Club', 'The Montage'], 'Pure hands, pure chaos.'],
  'exciting_newbie+shotcaller': [['The Voice and the Blade', 'Point and Shoot', 'On Command'], 'Told where to strike, and striking.'],
  'exciting_newbie+mercenary': [['Odd Couple', 'The Internship', 'Cash and Candy'], 'A pro shows a rookie the job.'],
  'high_iq_vet+high_iq_vet': [['The Book Club', 'Chess Night', 'The Council'], 'Nothing surprises these two.'],
  'high_iq_vet+late_bloomer': [['The Long Game', 'Slow Burn', 'Patience Inc.'], 'They only get better as it drags on.'],
  'high_iq_vet+lane_bully': [['Muscle and Memory', 'The Enforcers', 'Brains and Bruises'], 'Pressure with a plan behind it.'],
  'high_iq_vet+teamfight_carry': [['The Safe House', 'Vault and Key', 'Front Row Seats'], 'The carry is never alone.'],
  'high_iq_vet+mechanical_prodigy': [['Sensei', 'The Scalpel', 'Wisdom and Wrists'], 'Old reads, new hands.'],
  'high_iq_vet+shotcaller': [['Mission Control', 'The War Room', 'Two Generals'], 'The map belongs to them.'],
  'high_iq_vet+mercenary': [['Night Shift', 'The Professionals', 'Union Rules'], 'No drama, clean work.'],
  'late_bloomer+late_bloomer': [['Second Wind', 'The Overdue', 'Better Late'], 'Nobody saw either one coming.'],
  'late_bloomer+lane_bully': [['The Slow Fuse', 'Rough Diamonds', 'Heavy Lifting'], 'Win lane, then keep growing.'],
  'late_bloomer+teamfight_carry': [['The Fourth Quarter', 'Closing Time', 'Deep Water'], 'Scary after thirty minutes.'],
  'late_bloomer+mechanical_prodigy': [['Grit and Gift', 'The Balance', 'Sweat Equity'], 'One earned it, one was born with it.'],
  'late_bloomer+shotcaller': [['The Project', 'Steady Hands', 'Slow Cooking'], 'A leader who waited for them.'],
  'late_bloomer+mercenary': [['Day Laborers', 'The Grinders', 'Clock Punchers'], 'Unglamorous and effective.'],
  'lane_bully+lane_bully': [['The Wrecking Crew', 'Bad Neighbours', 'The Demolition'], 'Nobody farms in peace.'],
  'lane_bully+teamfight_carry': [['Hammer and Anvil', 'The One-Two', 'Early and Often'], 'Ahead early, unstoppable late.'],
  'lane_bully+mechanical_prodigy': [['The Blitz', 'Knife Fight', 'No Safe Lane'], 'Kills from the first minute.'],
  'lane_bully+shotcaller': [['Leash and Hound', 'The Spearhead', 'Attack Orders'], 'Aggression, aimed.'],
  'lane_bully+mercenary': [['The Repo Team', 'Collectors', 'Hard Bargain'], 'They take what they want.'],
  'teamfight_carry+teamfight_carry': [['Twin Turrets', 'The Firing Line', 'Double Barrel'], 'Lose a 5v5 to these two.'],
  'teamfight_carry+mechanical_prodigy': [['Fireworks Factory', 'The Outplay Office', 'Shock and Awe'], 'Fights end suddenly.'],
  'teamfight_carry+shotcaller': [['Conductor and Orchestra', 'The Crown Guard', 'Peel and Deal'], 'Every fight set up for the carry.'],
  'teamfight_carry+mercenary': [['The Payday', 'Firepower Inc.', 'Big Guns for Hire'], 'Bought to win fights.'],
  'mechanical_prodigy+mechanical_prodigy': [['The Mirror', 'Twin Lightning', 'Frame Perfect'], 'The clips make themselves.'],
  'mechanical_prodigy+shotcaller': [['The Mind and the Hands', 'Director’s Cut', 'Remote Control'], 'The best call, perfectly played.'],
  'mechanical_prodigy+mercenary': [['Talent for Hire', 'The Showcase', 'Premium Package'], 'Expensive, and it shows.'],
  'shotcaller+shotcaller': [['Too Many Cooks', 'The Debate Club', 'Stereo Sound'], 'Two voices, one plan, usually.'],
  'shotcaller+mercenary': [['The Contract', 'Orders Received', 'Business Partners'], 'Point, pay, win.'],
  'mercenary+mercenary': [['The Heist Crew', 'Free Agents Anonymous', 'Rent a Win'], 'Here to win and move on.'],
};

const ORDER: PlayerArchetype[] = [
  'exciting_newbie', 'high_iq_vet', 'late_bloomer', 'lane_bully', 'teamfight_carry', 'mechanical_prodigy', 'shotcaller', 'mercenary',
];

export function comboOf(a: Player, b: Player): { name: string; line: string } {
  const [x, y] = [a.archetype, b.archetype].sort((m, n) => ORDER.indexOf(m) - ORDER.indexOf(n));
  const [names, line] = NAMES[`${x}+${y}` as Pairing] ?? [['The Pair'], 'Teammates.'];
  return { name: pick(names, 'combo', Math.min(a.pid, b.pid), Math.max(a.pid, b.pid)), line };
}

const LANES: Partial<Record<string, string>> = {
  'ADC+SUP': 'Bot lane', 'JGL+MID': 'Mid and jungle', 'TOP+JGL': 'Top side', 'JGL+SUP': 'Roaming pair',
  'MID+ADC': 'Carry pair', 'TOP+MID': 'Solo lanes',
};

export const pairLabel = (a: Role, b: Role) => {
  const [x, y] = [a, b].sort((m, n) => ROLES.indexOf(m) - ROLES.indexOf(n));
  return LANES[`${x}+${y}`] ?? `${x} and ${y}`;
};

export interface Duo {
  a: Player;
  b: Player;
  /** Matches started together this season and how many were won. */
  games: number;
  wins: number;
  /** Shared history towards a signature play, up to 1. */
  bond: number;
  play?: string;
  name: string;
  line: string;
  label: string;
}

/** A club's starting pairs worth talking about: a signature duo first, then the closest and the classic lanes. */
export function teamDuos(state: LeagueState, tid: number, count = 3): Duo[] {
  const team = state.teams.find((t) => t.tid === tid);
  const starters = state.players
    .filter((p) => p.tid === tid && p.rosterSlot < 5)
    .sort((a, b) => a.rosterSlot - b.rosterSlot);
  if (!team || starters.length < 2) return [];

  const season = state.games.filter((g) => g.season === state.season);
  const together = (a: Player, b: Player) => {
    let games = 0;
    let wins = 0;
    for (const g of season) {
      for (const box of [g.blue, g.red]) {
        if (box.players.some((p) => p.pid === a.pid) && box.players.some((p) => p.pid === b.pid)) {
          games++;
          if (box.won) wins++;
        }
      }
    }
    return { games, wins };
  };

  const pairs: (Duo & { rank: number })[] = [];
  for (let i = 0; i < starters.length; i++) {
    for (let j = i + 1; j < starters.length; j++) {
      const [a, b] = [starters[i], starters[j]];
      const bond = Math.min(1, (team.bonds?.[bondKey(a.pid, b.pid)] ?? 0) / DUO_BOND);
      const play = a.duo?.pid === b.pid ? a.duo.play : undefined;
      const label = pairLabel(a.role, b.role);
      const classic = a.role === 'ADC' && b.role === 'SUP' ? 2 : (a.role === 'JGL' && b.role === 'MID') ? 1 : 0;
      pairs.push({
        a, b, ...together(a, b), ...comboOf(a, b), bond, play, label,
        rank: (play ? 100 : 0) + classic * 4 + bond * 3 + (a.ratings.ovr + b.ratings.ovr) / 100,
      });
    }
  }
  // Each player appears once, so the list shows the whole five
  const seen = new Set<number>();
  return pairs
    .sort((x, y) => y.rank - x.rank)
    .filter((d) => {
      if (seen.has(d.a.pid) || seen.has(d.b.pid)) return false;
      seen.add(d.a.pid);
      seen.add(d.b.pid);
      return true;
    })
    .slice(0, count)
    .map(({ rank: _rank, ...duo }) => duo);
}

/** The league's signature duos, best record first. */
export function leagueDuos(state: LeagueState): (Duo & { tid: number })[] {
  return state.teams
    .flatMap((t) => teamDuos(state, t.tid, 1).filter((d) => d.play).map((d) => ({ ...d, tid: t.tid })))
    .sort((a, b) => b.wins / Math.max(1, b.games) - a.wins / Math.max(1, a.games) || b.wins - a.wins);
}
