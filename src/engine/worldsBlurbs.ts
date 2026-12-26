import {
  GameRecord,
  GameTeamBox,
  InternationalTeam,
  LeagueState,
  Player,
  Role,
  ROLES,
  Team,
  TeamBlurb,
} from '../types';
import { simulateGame } from './gameSim';
import { generatePlayer, getStandings } from './league';
import { abroadTable, seasonStory } from './worldLeagues';

/** Regular-season length and rival clubs used for an international team's home season. */
const HOME_GAMES = 16;
const HOME_RIVALS = 4;
/** Fewest wins that fit a team good enough to reach Worlds. */
const HOME_WINS = 10;

const ROLE_WORD: Record<Role, string> = {
  TOP: 'top lane',
  JGL: 'the jungle',
  MID: 'mid lane',
  ADC: 'the bottom lane',
  SUP: 'support',
};

const NUMBER_WORD = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / Math.max(1, values.length);

function ordinal(n: number): string {
  const words = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  return words[n] ?? `${n}th`;
}

/** "A", "A and B", "A, B and C" */
function joinList(items: string[]): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

interface Side {
  game: GameRecord;
  own: GameTeamBox;
  other: GameTeamBox;
}

function getSides(games: GameRecord[], tid: number): Side[] {
  return games
    .filter((g) => g.blue.tid === tid || g.red.tid === tid)
    .map((game) =>
      game.blue.tid === tid
        ? { game, own: game.blue, other: game.red }
        : { game, own: game.red, other: game.blue }
    );
}

interface Style {
  lead15: number;
  dragons: number;
  kills: number; // both teams
}

function getStyle(sides: Side[]): Style {
  return {
    lead15: average(sides.map((s) => s.own.players.reduce((sum, p) => sum + p.goldDiff15, 0))),
    dragons: average(sides.map((s) => s.own.dragons)),
    kills: average(sides.map((s) => s.own.kills + s.other.kills)),
  };
}

/** What stands out most about how a team plays, next to the league's teams, and who carries it. */
function describePlaystyle(sides: Side[], leagueStyles: Style[]): string {
  if (sides.length === 0) return 'No matches on record yet.';
  const style = getStyle(sides);
  const distance = (key: keyof Style) => {
    const values = leagueStyles.map((s) => s[key]);
    const mean = average(values);
    const spread = Math.sqrt(average(values.map((v) => (v - mean) ** 2)));
    return (style[key] - mean) / Math.max(0.01, spread);
  };
  const gold = Math.abs(Math.round(style.lead15 / 50) * 50).toLocaleString('en-US');
  const traits = [
    style.lead15 >= 0
      ? {
          size: distance('lead15'),
          text: `Wins early, with an average lead of ${gold} gold at 15 minutes.`,
        }
      : {
          size: -distance('lead15'),
          text: `Starts slowly, ${gold} gold behind at 15 minutes on average, and comes back late.`,
        },
    {
      size: distance('dragons'),
      text: `Controls the dragons, taking ${style.dragons.toFixed(1)} a game.`,
    },
    {
      size: Math.abs(distance('kills')),
      text:
        distance('kills') >= 0
          ? `Plays fast and looks for fights, with ${Math.round(style.kills)} kills a game between both teams.`
          : `Plays slow, careful games, with only ${Math.round(style.kills)} kills a game between both teams.`,
    },
  ];
  const main = traits.reduce((best, t) => (t.size > best.size ? t : best));

  const shares = ROLES.map((role) => ({
    role,
    share: average(sides.map((s) => s.own.players.find((p) => p.role === role)?.damageShare ?? 0)),
  }));
  const carry = shares.reduce((best, s) => (s.share > best.share ? s : best));
  const percent = Math.round(carry.share * (carry.share <= 1 ? 100 : 1));
  return `${main.text} Most of its damage comes from ${ROLE_WORD[carry.role]} (${percent}%).`;
}

function getStars(starters: Player[], sides: Side[]): TeamBlurb['stars'] {
  return starters
    .slice(0, 5)
    .map((player) => {
      const boxes = sides.flatMap((s) => s.own.players.filter((p) => p.pid === player.pid));
      const perGame = (key: 'kills' | 'deaths' | 'assists') =>
        average(boxes.map((b) => b[key])).toFixed(1);
      return {
        pid: player.pid,
        ign: player.ign,
        role: player.role,
        ovr: player.ratings.ovr,
        // Rating counts most, so one good week doesn't make a star
        score: player.ratings.ovr + average(boxes.map((b) => b.mvpScore)) / 10,
        line:
          boxes.length > 0
            ? `${perGame('kills')} / ${perGame('deaths')} / ${perGame('assists')}, ${Math.round(average(boxes.map((b) => b.dpm)))} DPM`
            : 'No matches this season',
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ score: _score, ...star }) => star);
}

function longestWinStreak(results: boolean[]): number {
  let best = 0;
  let run = 0;
  for (const won of results) {
    run = won ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

function describeLeagueJourney(state: LeagueState, team: Team, sides: Side[]): string {
  const standings = getStandings(state);
  const rank = standings.findIndex((t) => t.tid === team.tid) + 1;
  const nameOf = (tid: number) => state.teams.find((t) => t.tid === tid)?.name ?? 'their opponent';
  const text = [`Finished ${ordinal(rank)} in the regular season at ${team.wins}–${team.losses}.`];

  const streak = longestWinStreak(sides.map((s) => s.own.won));
  if (streak >= 4) text.push(`Its longest winning streak was ${streak} games.`);

  const beaten = new Set(sides.filter((s) => s.own.won).map((s) => s.other.tid));
  const upset = standings.slice(0, Math.max(0, rank - 1)).find((t) => beaten.has(t.tid));
  if (rank >= 3 && upset) text.push(`It beat ${upset.name} (${upset.wins}–${upset.losses}) along the way.`);

  const path = state.playoffs
    .filter((s) => s.winnerTid !== undefined && [s.highSeedTid, s.lowSeedTid].includes(team.tid))
    .sort((a, b) => a.round - b.round);
  const score = (s: (typeof path)[number]) =>
    `${Math.max(s.highWins, s.lowWins)}–${Math.min(s.highWins, s.lowWins)}`;
  const won = path.filter((s) => s.winnerTid === team.tid);
  const lost = path.find((s) => s.winnerTid !== team.tid);
  const parts: string[] = [];
  if (won.length > 0) {
    const wins = won.map((s) => {
      const other = s.highSeedTid === team.tid ? s.lowSeedTid : s.highSeedTid;
      return `${nameOf(other)} ${score(s)}`;
    });
    parts.push(`beat ${joinList(wins)}`);
  }
  if (lost) {
    parts.push(
      `lost the ${lost.round === 2 ? 'final' : lost.round === 1 ? 'semifinal' : 'quarterfinal'} to ${nameOf(lost.winnerTid!)} ${score(lost)}`
    );
  }
  if (parts.length > 0) {
    text.push(`In the playoffs it ${parts.join(', then ')}${lost ? '' : ' to win the title'}.`);
  }

  const qualifying = (state.qualifier?.series ?? []).filter((s) => s.winnerTid === team.tid);
  if (qualifying.length > 0) {
    const wins = qualifying.map((s) => `${nameOf(s.highSeedTid === team.tid ? s.lowSeedTid : s.highSeedTid)} ${score(s)}`);
    text.push(`It came through the qualifier, beating ${joinList(wins)}.`);
  }

  const awards = state.awards.find((a) => a.season === state.season);
  const honours = (
    [
      ['season MVP', awards?.mvp],
      ['Finals MVP', awards?.finalsMvp],
      ['Rookie of the Year', awards?.roy],
      ['Most Improved Player', awards?.mip],
    ] as const
  ).flatMap(([title, winner]) => (winner?.tid === team.tid ? [`${winner.ign} is ${title}`] : []));
  if (honours.length > 0) text.push(`${joinList(honours)}.`);
  return text.join(' ');
}

/** A short season at home for an international team. Only the summary is kept, not the matches. */
function simHomeSeason(state: LeagueState, rival: InternationalTeam): Side[] {
  // These teams qualified, so a losing season is played again
  let sides = simHomeMatches(state, rival);
  for (let i = 0; i < 4 && sides.filter((s) => s.own.won).length < HOME_WINS; i++) {
    sides = simHomeMatches(state, rival);
  }
  return sides;
}

function simHomeMatches(state: LeagueState, rival: InternationalTeam): Side[] {
  const strength = average(rival.starters.map((p) => p.ratings.ovr));
  const usedIgns = new Set(rival.starters.map((p) => p.ign.toLowerCase()));
  const makeTeam = (tid: number, abbrev: string): Team => ({
    tid,
    name: abbrev,
    abbrev,
    region: rival.region,
    color: rival.color,
    secondaryColor: rival.secondaryColor,
    wins: 0,
    losses: 0,
    cash: 0,
    hype: 0.5,
    mentorPairs: [],
    history: [],
  });
  const opponents = Array.from({ length: HOME_RIVALS }, (_, i) => ({
    team: makeTeam(i + 1, `H${i + 1}`),
    starters: ROLES.map((role, slot) =>
      generatePlayer({
        pid: 900_000 + i * 5 + slot,
        season: state.season,
        role,
        region: rival.region,
        age: 22,
        targetOvr: Math.round(strength - 2 - i * 2),
        tid: i + 1,
        rosterSlot: slot,
        champions: state.champions,
        settings: state.settings,
        usedIgns,
      })
    ),
  }));
  const home = makeTeam(0, rival.abbrev);
  const games = Array.from({ length: HOME_GAMES }, (_, i) => {
    const opponent = opponents[i % HOME_RIVALS];
    const isBlue = Math.floor(i / HOME_RIVALS) % 2 === 0;
    return simulateGame({
      gid: i,
      season: state.season,
      day: i + 1,
      blueTeam: isBlue ? home : opponent.team,
      redTeam: isBlue ? opponent.team : home,
      blueStarters: isBlue ? rival.starters : opponent.starters,
      redStarters: isBlue ? opponent.starters : rival.starters,
      champions: state.champions,
    });
  });
  return getSides(games, 0);
}

function describeWorldsPast(state: LeagueState, team: InternationalTeam): string | undefined {
  const last = state.worldsHistory?.[state.worldsHistory.length - 1];
  if (last?.season === state.season - 1 && last.championId === team.id) {
    return 'It is the defending Worlds champion.';
  }
  if (team.worldsTitles === 0) return undefined;
  const count = NUMBER_WORD[team.worldsTitles]?.toLowerCase() ?? String(team.worldsTitles);
  return `It has won Worlds ${team.worldsTitles === 1 ? 'once' : `${count} times`}.`;
}

/** Write each team's introduction. Called once as Worlds starts, so the text never changes midway. */
export function addWorldsBlurbs(state: LeagueState, participants: InternationalTeam[]): void {
  const season = state.games.filter((g) => g.season === state.season && !g.playoffs);
  const leagueStyles = state.teams
    .map((t) => getSides(season, t.tid))
    .filter((sides) => sides.length > 0)
    .map(getStyle);
  const placings = ['League champion', 'League’s second seed', 'League’s third seed', 'League’s fourth seed'];

  for (const p of participants) {
    const team = state.teams.find((t) => t.tid === p.tid);
    const past = describeWorldsPast(state, p);
    const seed = Number(p.seedLabel.split('#')[1]) || 1;
    if (team) {
      const sides = getSides(season, team.tid);
      p.blurb = {
        record: `${team.wins}–${team.losses}`,
        placing: placings[seed - 1] ?? placings[2],
        journey: [describeLeagueJourney(state, team, sides), past].filter(Boolean).join(' '),
        stars: getStars(p.starters, sides),
        playstyle: describePlaystyle(sides, leagueStyles),
      };
      continue;
    }
    const sides = simHomeSeason(state, p);
    const league = p.seedLabel.split(' ')[0];
    // The wildcard's league isn't played, so its season is the one simulated here
    const row = abroadTable(state, league).find((r) => r.id === p.id);
    const wins = row?.wins ?? sides.filter((s) => s.own.won).length;
    const losses = row?.losses ?? sides.length - wins;
    const streak = longestWinStreak(row ? row.form : sides.map((s) => s.own.won));
    const journey = [
      row ? `Finished ${ordinal(seed)} in the ${league} at ${wins}–${losses}.` : `Went ${wins}–${losses} in the ${league}, then came through the last qualifier.`,
      streak >= 4 ? `Its longest winning streak was ${streak} games.` : undefined,
      seasonStory(state, p.id),
      past,
    ];
    p.blurb = {
      record: `${wins}–${losses}`,
      placing: !row ? `${league}, wildcard` : seed === 1 ? `${league} champion` : `${league}, ${ordinal(seed)} place`,
      journey: journey.filter(Boolean).join(' '),
      stars: getStars(p.starters, sides),
      playstyle: describePlaystyle(sides, leagueStyles.length > 0 ? leagueStyles : [getStyle(sides)]),
    };
  }
}
