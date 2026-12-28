import { LeagueState, Player, PlayerStatsLine, Role, TimelineEvent } from '../../types';
import { hashSeed, pick } from './text';

/**
 * League-wide nicknames. A player earns one for something they actually did, keeps it, and can trade up
 * for a grander one. No two active players share a name, and only a slice of the league has one.
 */

/** Matches in a season before its numbers say anything. */
const MIN_GAMES = 14;
/** New names handed out at one time, and the most active players who may hold one, per club. */
const NEW_AT_ONCE = 2;
const PER_CLUB = 1;
const ANNOUNCED = 2;

interface Season {
  gp: number;
  wins: number;
  minutes: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  goldDiff15: number;
  damageShare: number;
  kp: number;
  wards: number;
  firstBloods: number;
  soloKills: number;
  saves: number;
  steals: number;
  champs: Record<string, number>;
}

export function seasonTotals(lines: PlayerStatsLine[]): Season {
  const t: Season = {
    gp: 0, wins: 0, minutes: 0, kills: 0, deaths: 0, assists: 0, cs: 0, goldDiff15: 0, damageShare: 0, kp: 0,
    wards: 0, firstBloods: 0, soloKills: 0, saves: 0, steals: 0, champs: {},
  };
  for (const s of lines) {
    t.gp += s.gp;
    t.wins += s.wins;
    t.minutes += s.minutes;
    t.kills += s.kills;
    t.deaths += s.deaths;
    t.assists += s.assists;
    t.cs += s.cs;
    t.goldDiff15 += s.goldDiff15;
    t.damageShare += s.damageShareSum;
    t.kp += s.kpSum;
    t.wards += s.wardsPlaced;
    t.firstBloods += s.firstBloods;
    t.soloKills += s.soloKills;
    t.saves += s.saves ?? 0;
    t.steals += s.steals ?? 0;
    for (const [champ, n] of Object.entries(s.champsPlayed ?? {})) t.champs[champ] = (t.champs[champ] ?? 0) + n;
  }
  return t;
}

interface Deed {
  id: string;
  tier: number;
  /** How far past the bar, above 0 when earned. */
  score: (p: Player, s: Season) => number;
  why: (p: Player, s: Season, season: number) => string;
  names: string[] | ((p: Player, s: Season) => string[]);
}

const over = (value: number, bar: number) => (value >= bar ? (value - bar) / Math.abs(bar || 1) + 0.01 : 0);
const stat = (s: Season, value: number) => (s.gp >= MIN_GAMES ? value / s.gp : 0);
const count = (p: Player, type: string) => p.awards.filter((a) => a.type === type).length;
const clubs = (p: Player) => new Set(p.stats.map((s) => s.tid).filter((t) => t >= 0)).size;
const topChamp = (s: Season) => Object.entries(s.champs).sort((a, b) => b[1] - a[1])[0];

const only = (role: Role, names: string[], fallback: string[]) => (p: Player) => (p.role === role ? names : fallback);

export const DEEDS: Deed[] = [
  // What a career adds up to
  {
    id: 'dynasty', tier: 4, score: (p) => over(count(p, 'Champion'), 3),
    why: (p) => `${count(p, 'Champion')} titles`,
    names: ['The Dynasty', 'Ringbearer', 'The Trophy Cabinet', 'Old Silverware', 'The Sovereign', 'Banner Raiser', 'The Crown', 'Title Deed'],
  },
  {
    id: 'mvps', tier: 4, score: (p) => over(count(p, 'Regular Season MVP'), 2),
    why: (p) => `${count(p, 'Regular Season MVP')} MVP awards`,
    names: ['The Standard', 'The Franchise', 'Perennial', 'The Benchmark', 'The Sun', 'Apex', 'The Measuring Stick', 'First Ballot'],
  },
  {
    id: 'finals', tier: 3, score: (p) => over(count(p, 'Finals MVP'), 1),
    why: () => 'a Finals MVP',
    names: ['Big Stage', 'The Closer', 'Clutch Gene', 'Never Blinks', 'The Final Boss', 'Spotlight', 'Curtain Call', 'Ice Water'],
  },
  {
    id: 'mvp', tier: 3, score: (p) => over(count(p, 'Regular Season MVP'), 1),
    why: () => 'a league MVP season',
    names: ['The Headliner', 'Main Event', 'The Chosen One', 'Marquee', 'The Phenomenon', 'Box Office', 'The Answer', 'North Star'],
  },
  {
    id: 'ring', tier: 2, score: (p) => over(count(p, 'Champion'), 2),
    why: () => 'two titles',
    names: ['Back to Back', 'Double Gold', 'The Repeater', 'Lucky Charm', 'Two Rings', 'The Good Omen'],
  },
  {
    id: 'nomad', tier: 2, score: (p) => over(clubs(p), 4),
    why: (p) => `${clubs(p)} clubs and counting`,
    names: ['The Nomad', 'Suitcase', 'The Drifter', 'Passport', 'Hired Gun', 'Tumbleweed', 'The Wanderer', 'Boarding Pass'],
  },
  {
    id: 'lifer', tier: 2, score: (p) => over(p.yearsWithTeam, 6),
    why: (p) => `${p.yearsWithTeam} years at one club`,
    names: ['The Cornerstone', 'Old Faithful', 'The Lifer', 'Homegrown Heart', 'The Landmark', 'The Fixture', 'Anchor', 'The Evergreen'],
  },
  // What one season looked like (strict bars so nicknames stay rare and memorable)
  {
    id: 'deathless', tier: 1, score: (_, s) => (s.gp >= MIN_GAMES ? over(1.4, s.deaths / s.gp) : 0),
    why: (_, s, n) => `only ${(s.deaths / s.gp).toFixed(1)} deaths a game in S${n}`,
    names: ['Untouchable', 'The Ghost', 'Smoke', 'The Cockroach', 'Vanishing Act', 'Teflon', 'The Escape Artist', 'Still Standing', 'Nine Lives', 'Mirage'],
  },
  {
    id: 'blood', tier: 1, score: (_, s) => over(stat(s, s.firstBloods), 0.42),
    why: (_, s, n) => `${s.firstBloods} first bloods in S${n}`,
    names: ['First Blood', 'The Alarm Clock', 'Early Bird', 'Jumpstart', 'The Opening Bell', 'Quickdraw', 'Spark Plug', 'Level Two'],
  },
  {
    id: 'solo', tier: 1, score: (_, s) => over(stat(s, s.soloKills), 1.15),
    why: (_, s, n) => `${s.soloKills} solo kills in S${n}`,
    names: ['No Help Needed', 'The Duelist', 'One Versus One', 'Lone Wolf', 'Island King', 'The Gladiator', 'Matchup Nightmare', 'Sidelane Menace', 'En Garde'],
  },
  {
    id: 'kills', tier: 1, score: (_, s) => over(stat(s, s.kills), 6.8),
    why: (_, s, n) => `${s.kills} kills in S${n}`,
    names: ['The Executioner', 'Headhunter', 'Red Mist', 'The Reaper', 'Finisher', 'Bounty Collector', 'The Butcher’s Bill', 'Cleanup Crew', 'Shark'],
  },
  {
    id: 'damage', tier: 1, score: (_, s) => over(stat(s, s.damageShare), 0.34),
    why: (_, s, n) => `${Math.round((s.damageShare / s.gp) * 100)}% of the team’s damage in S${n}`,
    names: ['The Cannon', 'Artillery', 'Wrecking Ball', 'The Furnace', 'Heavy Weather', 'One Man Barrage', 'Siege Engine', 'Overload', 'Thunderhead'],
  },
  {
    id: 'farm', tier: 1, score: (_, s) => (s.gp >= MIN_GAMES ? over(s.cs / Math.max(1, s.minutes), 9.8) : 0),
    why: (_, s, n) => `${(s.cs / Math.max(1, s.minutes)).toFixed(1)} CS a minute in S${n}`,
    names: ['The Harvester', 'Combine', 'The Accountant', 'Golden Sickle', 'Every Last Minion', 'The Banker', 'Green Thumb', 'Tax Collector'],
  },
  {
    id: 'lane', tier: 1, score: (_, s) => over(stat(s, s.goldDiff15), 750),
    why: (_, s, n) => `+${Math.round(s.goldDiff15 / s.gp)} gold at 15 in S${n}`,
    names: ['The Bully', 'Steamroller', 'Lane Tyrant', 'The Landlord', 'Pressure Cooker', 'The Vice', 'Bulldozer', 'Fifteen Minute Fame', 'The Eviction Notice'],
  },
  {
    id: 'glue', tier: 1, score: (_, s) => over(stat(s, s.kp), 0.8),
    why: (_, s, n) => `in ${Math.round((s.kp / s.gp) * 100)}% of the kills in S${n}`,
    names: ['Everywhere', 'The Glue', 'Omnipresent', 'The Connector', 'Third Man', 'Always There', 'The Switchboard', 'Clockwork'],
  },
  {
    id: 'vision', tier: 1, score: (p, s) => (p.role === 'SUP' ? over(stat(s, s.wards), 52) : 0),
    why: (_, s, n) => `${Math.round(s.wards / s.gp)} wards a game in S${n}`,
    names: ['Lighthouse', 'The Watchtower', 'All Seeing', 'Night Vision', 'The Cartographer', 'Lantern Bearer', 'Big Brother', 'The Oracle'],
  },
  {
    id: 'steals', tier: 1, score: (_, s) => (s.gp >= MIN_GAMES ? over(s.steals, 5) : 0),
    why: (_, s, n) => `${s.steals} stolen objectives in S${n}`,
    names: ['The Thief', 'Sticky Fingers', 'The Pickpocket', 'Smite Club', 'Grand Larceny', 'The Burglar', 'Cat Burglar', 'Yoink'],
  },
  {
    id: 'saves', tier: 1, score: (_, s) => over(stat(s, s.saves), 1.8),
    why: (_, s, n) => `${s.saves} teammates saved in S${n}`,
    names: ['Guardian Angel', 'The Lifeguard', 'The Shield', 'Safety Net', 'The Medic', 'Bodyguard', 'The Parachute', 'Not Today'],
  },
  {
    id: 'onetrick', tier: 1, score: (_, s) => (s.gp >= MIN_GAMES ? over((topChamp(s)?.[1] ?? 0) / s.gp, 0.68) : 0),
    why: (_, s, n) => `${topChamp(s)![1]} games on ${topChamp(s)![0]} in S${n}`,
    names: (_, s) => {
      const champ = topChamp(s)![0];
      return [`The ${champ} Whisperer`, `${champ} Incarnate`, `Professor ${champ}`, `The ${champ} Tax`, `${champ} or Bust`, `Mx. ${champ}`];
    },
  },
  {
    id: 'winner', tier: 1, score: (p, s) => (p.ratings.ovr >= 64 ? over(stat(s, s.wins), 0.86) : 0),
    why: (_, s, n) => `won ${s.wins} of ${s.gp} in S${n}`,
    names: ['The Winner', 'Victory Lap', 'Good Vibes', 'The Talisman', 'Green Light', 'Sure Thing', 'The Rabbit’s Foot'],
  },
  {
    id: 'prodigy', tier: 1, score: (p, s) => (p.age <= 18 && s.gp >= MIN_GAMES ? over(p.ratings.ovr, 60) : 0),
    why: (p) => `already this good at ${p.age}`,
    names: ['The Kid', 'Wunderkind', 'Homework Due', 'The Sprout', 'Past Curfew', 'Rookie Wonder', 'The Future', 'Babyface'],
  },
  {
    id: 'elder', tier: 1, score: (p, s) => (p.age >= 30 && s.gp >= MIN_GAMES ? over(p.ratings.ovr, 60) : 0),
    why: (p) => `still starting at ${p.age}`,
    names: only('SUP', ['Grandparent Gank', 'The Old Lantern', 'The Sage', 'Elder Statesperson'], [
      'The Old Guard', 'Vintage', 'The Sage', 'Antique Roadshow', 'Silverback', 'The Professor', 'Fine Wine',
    ]),
  },
];

const namesOf = (deed: Deed, p: Player, s: Season) => (typeof deed.names === 'function' ? deed.names(p, s) : deed.names);

/** The player's nickname, if the league or their fans have given one. */
export const nicknameOf = (p: Player | undefined) => p?.epithet?.name;

/**
 * Hand out and upgrade nicknames from a season's numbers and careers. Mutates the state.
 * `quiet` skips the news, for leagues that already had a history before nicknames existed.
 */
export function awardEpithets(state: LeagueState, season = state.season, quiet = false): void {
  const active = state.players.filter((p) => p.tid >= 0);
  const taken = new Set(state.players.flatMap((p) => (p.epithet && p.tid !== -2 ? [p.epithet.name] : [])));
  const cap = Math.max(6, Math.round(state.teams.length * 0.65));
  let held = active.filter((p) => p.epithet).length;

  const found = active.flatMap((p) => {
    const totals = seasonTotals(p.stats.filter((s) => s.season === season));
    const best = DEEDS.filter((d) => d.tier > (p.epithet?.tier ?? 0))
      .map((deed) => ({ deed, score: deed.score(p, totals) }))
      .filter((d) => d.score > 0)
      .sort((a, b) => b.deed.tier - a.deed.tier || b.score - a.score)[0];
    return best ? [{ p, totals, ...best }] : [];
  });
  found.sort((a, b) => b.deed.tier - a.deed.tier || b.score - a.score || b.p.ratings.ovr - a.p.ratings.ovr);

  let fresh = 0;
  const news: { p: Player; event: TimelineEvent }[] = [];
  for (const { p, totals, deed } of found) {
    if (!p.epithet) {
      if (held >= cap || fresh >= NEW_AT_ONCE) continue;
      if (deed.tier < 2 && p.ratings.ovr < 58) continue;
      const clubHeld = active.filter((x) => x.tid === p.tid && x.epithet).length;
      if (clubHeld >= (deed.tier >= 2 ? 2 : PER_CLUB)) continue;
    }
    const free = namesOf(deed, p, totals).filter((n) => !taken.has(n));
    if (free.length === 0) continue;
    const name = pick(free, 'nick', p.pid, deed.id);
    const why = deed.why(p, totals, season);
    if (!p.epithet) {
      held++;
      fresh++;
    } else taken.delete(p.epithet.name);
    taken.add(name);
    const old = p.epithet?.name;
    p.epithet = { name, why, season, tier: deed.tier };
    if (quiet) continue;
    const opener = old
      ? `“${old}” is old news: ${p.ign} is “${name}” now`
      : pick(
          [
            `The desk has started calling ${p.ign} “${name}”`,
            `A nickname sticks: ${p.ign} is “${name}”`,
            `Fans have a name for ${p.ign}: “${name}”`,
            `Say hello to “${name}”, also known as ${p.ign}`,
            `“${name}” is on the banners, and it means ${p.ign}`,
          ],
          'announce', p.pid, season
        );
    const event: TimelineEvent = {
      id: `epithet-${season}-${p.pid}-${hashSeed(name)}`,
      season: state.season,
      day: state.day,
      type: 'feat',
      text: `${opener} (${why}).`,
      pids: [p.pid],
      tids: [p.tid],
    };
    p.storyline.push(event);
    news.push({ p, event });
  }
  // The user's own players make the news first, and the league feed is never flooded with names
  news.sort((a, b) => Number(b.p.tid === state.userTid) - Number(a.p.tid === state.userTid));
  state.events.push(...news.slice(0, ANNOUNCED).map((n) => n.event));
}
