import { INTERNATIONAL_PRESETS, WORLDS_PLACES } from '../data/rivals';
import { AbroadNews, InternationalTeam, LeagueState, TeamIconId } from '../types';
import { withSeed } from '../utils/seededRandom';
import { clubKey } from './following';
import { tickLoanMatchDay } from './academyLoans';
import { ensureInternationalRivals } from './international';
import { getStandings } from './league';
import { estimateWinChance } from './odds';
import { avgOvr, calcTeamOvr } from './ratings';
import { hashText, rollText } from './round2/state';
import { starOf } from './worldsStory';

/**
 * The other leagues play their seasons alongside the user's: one match a club each match day, decided
 * by rating alone. Their tables settle who goes to Worlds. Results come from fixed rolls, so they never
 * change what happens in the user's league.
 */

export const HOME_LEAGUE = 'PRL';
export const ABROAD = Object.keys(WORLDS_PLACES);
/** The clubs of the user's league at Worlds: the champion and two from the qualifier. */
export const HOME_PLACES = 3;

const presetOf = (id: string) => INTERNATIONAL_PRESETS.find((p) => p.id === id);
export const leagueOfClub = (id: string): string => presetOf(id)?.league ?? HOME_LEAGUE;

/** Any club of the five leagues, as the World page shows it. */
export interface WorldClub {
  id: string;
  tid?: number;
  name: string;
  abbrev: string;
  color: string;
  secondaryColor: string;
  icon?: TeamIconId;
  league: string;
  ovr: number;
}

export function worldClub(state: LeagueState, id: string): WorldClub | undefined {
  const team = state.teams.find((t) => clubKey(t.tid) === id);
  const club = team ?? state.internationalRivals?.find((r) => r.id === id);
  if (!club) return undefined;
  const { name, abbrev, color, secondaryColor, icon } = club;
  const ovr = team ? calcTeamOvr(state.players, team.tid) : Math.round(avgOvr((club as InternationalTeam).starters));
  return { id, tid: team?.tid, name, abbrev, color, secondaryColor, icon, league: leagueOfClub(id), ovr };
}

const rivalsIn = (state: LeagueState, league: string) => (state.internationalRivals ?? []).filter((r) => leagueOfClub(r.id) === league);

export interface WorldRow {
  id: string;
  wins: number;
  losses: number;
  /** Every result so far, oldest first. */
  form: boolean[];
  /** Wins in a row, or losses below zero. */
  run: number;
}

const emptyRow = (id: string): WorldRow => ({ id, wins: 0, losses: 0, form: [], run: 0 });

function addResult(row: WorldRow, won: boolean): void {
  if (won) row.wins += 1;
  else row.losses += 1;
  row.form.push(won);
  row.run = won ? Math.max(0, row.run) + 1 : Math.min(0, row.run) - 1;
}

const resultsOf = (state: LeagueState) => (state.abroad?.season === state.season ? state.abroad.results : []);

/** The last match day the other leagues have played. */
export const abroadDay = (state: LeagueState): number => resultsOf(state).at(-1)?.[0] ?? 0;

/** A league abroad from first to last. Level clubs are split by the matches between them, then by rating. */
export function abroadTable(state: LeagueState, league: string, through = Infinity): WorldRow[] {
  const clubs = rivalsIn(state, league);
  const rows = new Map(clubs.map((c) => [c.id, emptyRow(c.id)]));
  const ovr = new Map(clubs.map((c) => [c.id, avgOvr(c.starters)]));
  const played = resultsOf(state).filter(([day, winner]) => day <= through && rows.has(winner));
  for (const [, winner, loser] of played) {
    addResult(rows.get(winner)!, true);
    addResult(rows.get(loser)!, false);
  }
  const all = [...rows.values()];
  const amongLevel = (row: WorldRow) =>
    played.filter(([, w, l]) => w === row.id && rows.get(l)!.wins === row.wins).length -
    played.filter(([, w, l]) => l === row.id && rows.get(w)!.wins === row.wins).length;
  return all.sort((a, b) => b.wins - a.wins || amongLevel(b) - amongLevel(a) || ovr.get(b.id)! - ovr.get(a.id)!);
}

/** The user's league in the same shape, for the World page. */
export function homeTable(state: LeagueState, through = Infinity): WorldRow[] {
  const order = getStandings(state).map((t) => clubKey(t.tid));
  const rows = new Map(order.map((id) => [id, emptyRow(id)]));
  for (const g of state.games) {
    if (g.season !== state.season || g.playoffs || g.day > through) continue;
    for (const box of [g.blue, g.red]) {
      const row = rows.get(clubKey(box.tid));
      if (row) addResult(row, box.tid === g.winnerTid);
    }
  }
  return [...rows.values()];
}

export const worldTable = (state: LeagueState, league: string, through?: number): WorldRow[] =>
  league === HOME_LEAGUE ? homeTable(state, through) : abroadTable(state, league, through);

export interface RankedClub {
  club: WorldClub;
  row: WorldRow;
  rank: number;
  /** Places gained since the match day before. */
  moved: number;
}

const FORM_GAMES = 5;

/** How good a club looks: its rating, moved by results and by its last five matches. */
const standing = (club: WorldClub, row: WorldRow) =>
  club.ovr + (row.wins - row.losses) * 0.3 + row.form.slice(-FORM_GAMES).reduce((n, won) => n + (won ? 0.4 : -0.4), 0);

/** Every club of the five leagues, best first. */
export function worldRanking(state: LeagueState): RankedClub[] {
  const today = Math.max(abroadDay(state), state.phase === 'REGULAR_SEASON' ? state.day : 0);
  const clubs = new Map<string, WorldClub>();
  const order = (through: number) =>
    [HOME_LEAGUE, ...ABROAD]
      .flatMap((league) => worldTable(state, league, through))
      .map((row) => {
        if (!clubs.has(row.id)) clubs.set(row.id, worldClub(state, row.id)!);
        const club = clubs.get(row.id)!;
        return { club, row, score: standing(club, row) };
      })
      .sort((a, b) => b.score - a.score || a.club.name.localeCompare(b.club.name));
  const before = new Map(order(today - 1).map((r, i) => [r.club.id, i + 1]));
  return order(today).map(({ club, row }, i) => ({ club, row, rank: i + 1, moved: before.get(club.id)! - (i + 1) }));
}

/** The league that sends one more club to Worlds, once the Midseason Clash is won. */
export const extraPlaceLeague = (state: LeagueState): string | undefined =>
  state.clash?.season === state.season && state.clash.championId ? leagueOfClub(state.clash.championId) : undefined;

export const placesFor = (state: LeagueState, league: string): number =>
  (WORLDS_PLACES[league] ?? HOME_PLACES) + (extraPlaceLeague(state) === league ? 1 : 0);

/** The clubs from abroad that are at Worlds if the leagues ended now, by league and then by place. */
export const abroadQualified = (state: LeagueState): string[] =>
  ABROAD.flatMap((league) => abroadTable(state, league).slice(0, placesFor(state, league)).map((r) => r.id));

/** Who plays whom on a match day: everyone meets everyone, then again. */
function pairings(ids: string[], day: number): [string, string][] {
  const [first, ...rest] = ids;
  const shift = (day - 1) % rest.length;
  const around = [first, ...rest.map((_, i) => rest[(i + shift) % rest.length])];
  return around.slice(0, ids.length / 2).map((id, i) => [id, around[ids.length - 1 - i]]);
}

/** "Berlin Knights’" and "Hong Kong Harbour’s". */
const own = (name: string) => `${name}’${name.endsWith('s') ? '' : 's'}`;

/** Runs and upsets worth a line, and how early in the year the table starts to matter. */
const LONG_RUN = 5;
const RUN_WORTH_ENDING = 4;
const BAD_RUN = 4;
const UPSET_GAP = 4;
const TABLE_MATTERS = 6;

function playDay(state: LeagueState, day: number): void {
  const abroad = state.abroad!;
  const club = (id: string) => state.internationalRivals!.find((r) => r.id === id)!;
  const today: AbroadNews[] = [];
  const dayMatches: [string, string][] = [];
  const tell = (id: string, size: number, text: string, past: string, foe?: string) => today.push({ day, club: id, text, past, size, ...(foe && { foe }) });
  for (const league of ABROAD) {
    const before = abroadTable(state, league);
    const was = new Map(before.map((r) => [r.id, r]));
    const matches = pairings(rivalsIn(state, league).map((r) => r.id), day).map(([a, b]): [string, string] => {
      const chance = estimateWinChance(avgOvr(club(a).starters) - avgOvr(club(b).starters));
      // The players' names make every save's season its own
      return rollText(`${state.season}-${day}-${club(a).starters[0].ign}-${club(b).starters[0].ign}`) < chance ? [a, b] : [b, a];
    });
    for (const [winner, loser] of matches) {
      abroad.results.push([day, winner, loser]);
      dayMatches.push([winner, loser]);
    }
    const after = abroadTable(state, league);
    const now = new Map(after.map((r) => [r.id, r]));

    for (const [w, l] of matches) {
      const [winner, loser] = [club(w), club(l)];
      const gap = avgOvr(loser.starters) - avgOvr(winner.starters);
      const ended = was.get(l)!.run;
      const run = now.get(w)!.run;
      if (ended >= RUN_WORTH_ENDING) {
        tell(w, 9 + ended, `${winner.name} ended ${own(loser.name)} ${ended}-match winning run.`, `Ended ${own(loser.name)} ${ended}-match winning run`, l);
      } else if (gap >= UPSET_GAP) {
        tell(w, 5 + gap, `${winner.name} upset ${loser.name}.`, `Upset ${loser.name}`, l);
      }
      if (run >= LONG_RUN) {
        const star = winner.star && starOf(winner)?.ign;
        tell(w, 3 + run, `${winner.name} have won ${run} in a row${star ? `, with ${star} leading the way` : ''}.`, `Won ${run} in a row${star ? ` behind ${star}` : ''}`);
      }
      const slump = -now.get(l)!.run;
      if (slump >= BAD_RUN) tell(l, 3 + slump, `${loser.name} have lost ${slump} straight.`, `Lost ${slump} straight`);
    }

    const top = after[0].id;
    if (day >= TABLE_MATTERS && top !== before[0].id) tell(top, 13, `${club(top).name} go top of the ${league}.`, `Went top of the ${league}`, before[0].id);
    const places = placesFor(state, league);
    if (day >= TABLE_MATTERS && places > 1) {
      const inside = (rows: WorldRow[]) => rows.slice(0, places).map((r) => r.id);
      const [then, there] = [inside(before), inside(after)];
      const out = then.filter((id) => !there.includes(id));
      there
        .filter((id) => !then.includes(id) && id !== top)
        .forEach((id, i) => {
          // The later in the season, the more a place is worth
          tell(id, 14 + day / 4, `${club(id).name} move into a Worlds place, and ${club(out[i]).name} drop out.`, `Took a Worlds place from ${club(out[i]).name}`, out[i]);
        });
    }
  }
  abroad.news.push(...today.sort((a, b) => b.size - a.size));
  tickLoanMatchDay(state, dayMatches);
}

/** Get the other leagues ready for this season. Their clubs are made here in a new save. Mutates. */
export function openAbroad(state: LeagueState): void {
  if (state.abroad?.season === state.season) return;
  // On its own dice, so older saves and new ones play the user's league the same way
  withSeed(hashText(`${state.name}-${state.season}-${state.players[0]?.ign}`), () => ensureInternationalRivals(state));
  state.abroad = { season: state.season, results: [], news: [] };
}

/** Play the other leagues up to a match day, catching up in a save from before they existed. Mutates. */
export function playAbroad(state: LeagueState, through: number): void {
  openAbroad(state);
  for (let day = abroadDay(state) + 1; day <= through; day++) playDay(state, day);
}

/** Match days in a season. */
export const seasonDays = (state: LeagueState): number => Math.max(0, ...state.schedule.filter((g) => !g.playoffs).map((g) => g.day));

/** The day's stories, with followed clubs first and each club at most once. */
export function worldNews(state: LeagueState, count: number): AbroadNews[] {
  const day = abroadDay(state);
  const news = state.abroad?.season === state.season ? state.abroad.news.filter((n) => n.day === day) : [];
  const followed = (n: AbroadNews) => Boolean(state.following?.some((id) => id === n.club || id === n.foe));
  const picked: AbroadNews[] = [];
  for (const n of [...news].sort((a, b) => Number(followed(b)) - Number(followed(a)) || b.size - a.size)) {
    const told = picked.flatMap((p) => [p.club, p.foe]);
    if (picked.length < count && !told.includes(n.club) && !(n.foe && told.includes(n.foe))) picked.push(n);
  }
  // A followed club always gets a line
  for (const id of state.following ?? []) {
    const match = resultsOf(state).find(([d, w, l]) => d === day && (w === id || l === id));
    if (!match || picked.some((n) => n.club === id || n.foe === id)) continue;
    const [, winner, loser] = match;
    const [us, them] = [worldClub(state, id)!, worldClub(state, winner === id ? loser : winner)!];
    const text = `${us.name} ${winner === id ? 'beat' : 'lost to'} ${them.name}.`;
    picked.unshift({ day, club: id, foe: them.id, text, past: text, size: 0 });
  }
  return picked.slice(0, count);
}

export const clubNews = (state: LeagueState, id: string): AbroadNews[] =>
  state.abroad?.season === state.season ? state.abroad.news.filter((n) => n.club === id).reverse() : [];

/** A visiting club's results this season, the latest first. */
export const clubResults = (state: LeagueState, id: string): { day: number; foe: string; won: boolean }[] =>
  resultsOf(state)
    .filter(([, winner, loser]) => winner === id || loser === id)
    .map(([day, winner, loser]) => ({ day, foe: winner === id ? loser : winner, won: winner === id }))
    .reverse();

/** "Upset Berlin Knights on day 9." The best thing a club did all season. */
export function seasonStory(state: LeagueState, id: string): string | undefined {
  const best = clubNews(state, id)
    .filter((n) => !n.past.startsWith('Lost'))
    .sort((a, b) => b.size - a.size)[0];
  return best && `${best.past} on day ${best.day}.`;
}
