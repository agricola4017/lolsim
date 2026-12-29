import { GameRecord, LeagueState, Player, SeasonChronicle, Storyline, Team } from '../../types';
import { ordinal } from '../../utils/format';
import { comboOf, leagueDuos } from './combos';
import { nicknameOf, seasonTotals } from './nicknames';
import { fill, hashSeed, pick, roll, Vars } from './text';

/**
 * The stories a season is telling right now, read from its matches, table, players and history. Nothing
 * is stored while the season runs. When it ends, the best of them go into the chronicle.
 */

/** Each kind of story, as [headlines, lines]. */
export const STORIES = {
  winStreak: [
    ['{t} can’t stop winning', '{n} and counting for {t}', '{t} are on a tear', 'Nobody has solved {t}', '{t} catch fire', 'The {t} express'],
    ['{n} straight wins. The league is adjusting around them.', 'Winners of the last {n}, and growing louder.', '{n} in a row, and it has not looked lucky.', 'The run stands at {n}. Someone has to stop it.'],
  ],
  skid: [
    ['{t} are in freefall', 'Alarm bells at {t}', 'What happened to {t}?', '{t} can’t buy a win', 'Dark days for {t}', '{t} stuck in the mud'],
    ['{n} losses in a row and the questions are getting louder.', 'Beaten {n} times running.', 'The skid is {n} long. Changes may be coming.', 'Not a single win in {n} tries.'],
  ],
  hotStart: [
    ['{t} come out swinging', 'Perfect so far: {t}', '{t} set the pace early', 'A dream start for {t}'],
    ['{n}-0 to open the season.', 'Unbeaten after {n}.', '{n} played, {n} won.'],
  ],
  coldStart: [
    ['A nightmare start for {t}', '{t} still searching', 'Winless {t}', 'Back to the drawing board at {t}'],
    ['0-{n} to open the season.', '{n} played, none won.', 'Still waiting on win number one after {n}.'],
  ],
  titleRace: [
    ['Two-horse race: {t} and {o}', '{t} and {o} trade blows at the top', 'Nothing between {t} and {o}', 'The crown is up for grabs', '{t} feel {o} breathing down their neck'],
    ['{rec} against {rec2}, with {left} to play.', 'First and second are {gap} apart.', '{t} lead at {rec}; {o} sit at {rec2}.'],
  ],
  runaway: [
    ['{t} are running away with it', 'Everyone else is playing for second', '{t} in a league of their own', 'Daylight behind {t}'],
    ['{rec}, {gap} clear of the pack.', 'The lead is {gap}. {o} are the nearest thing to a challenger.'],
  ],
  bubble: [
    ['The last playoff seat is a knife fight', '{t} and {o} on the bubble', 'Sixth place or bust', 'One seat, two clubs'],
    ['{t} hold 6th at {rec}; {o} are right behind at {rec2}.', 'Only {gap} between 6th and 7th with {left} to play.'],
  ],
  surprise: [
    ['Where did {t} come from?', '{t} are the story of the season', 'The {t} turnaround', 'Nobody picked {t}', '{t}: from the basement to the balcony'],
    ['{last} last season, {now} now.', 'They finished {last} a year ago. Today they sit {now}.'],
  ],
  fallen: [
    ['The champions are wobbling', '{t}’s crown is slipping', 'Title hangover at {t}', 'Is the {t} window shut?'],
    ['Last season’s champions sit {now} at {rec}.', 'From the trophy to {now} place.'],
  ],
  dynasty: [
    ['{t} want another one', 'The {t} dynasty rolls on', 'Can anyone dethrone {t}?', '{t} and the weight of the crown'],
    ['{n} straight titles, and {now} in the table.', 'Champions {n} years running. Everyone’s target.'],
  ],
  drought: [
    ['Is this finally {t}’s year?', '{t} smell a first title in ages', 'The long wait might be ending', '{t} dare to dream'],
    ['No title in {n} seasons, but they sit {now}.', '{n} seasons of waiting, and now they are {now}.'],
  ],
  rookie: [
    ['{p} has arrived', 'Meet {p}', 'Rookie watch: {p}', 'The kid can play', '{p} is no ordinary rookie'],
    ['{age} years old and already carrying weight for {t}.', 'A debut season to remember: {kda} KDA at {age}.', '{t}’s newcomer is putting up {kda} KDA.'],
  ],
  veteran: [
    ['{p}’s last dance?', 'One more run for {p}', '{p} won’t go quietly', 'The twilight of {p}'],
    ['{age} and out of contract after this season.', 'At {age}, with a deal running out, every match counts.'],
  ],
  mvpRace: [
    ['MVP race: {p} vs {q}', '{p} and {q} want the same trophy', 'It’s {p} or {q}', 'The MVP conversation has two names'],
    ['{p} leads by a hair.', '{p} narrowly in front, {q} closing.', 'Separated by almost nothing.'],
  ],
  runawayMvp: [
    ['{p} is lapping the field', 'Engrave it now: {p}', '{p}, and then everyone else', 'A season for the books from {p}'],
    ['{kda} KDA and the best match scores in the league.', 'Nobody is close to {p} on match scores.'],
  ],
  breakout: [
    ['The leap: {p}', '{p} levelled up', 'Who is this {p}?', '{p} put in the work', 'Breakout year for {p}'],
    ['Up {n} overall since last season.', '+{n} OVR over the offseason, and it shows.'],
  ],
  slump: [
    ['What’s wrong with {p}?', '{p} can’t find it', 'A quiet season from {p}', 'The {p} mystery'],
    ['A {ovr} OVR star playing well below that.', 'The talent is there. The numbers are not.'],
  ],
  hotHand: [
    ['{p} is on fire', 'Don’t let {p} get going', '{p} in the zone', 'Ride the wave with {p}'],
    ['In the form of the season for {t}.', 'Playing far above their usual level right now.'],
  ],
  newFace: [
    ['{p} fits like a glove', 'The signing of the season: {p}', '{t} struck gold with {p}', '{p} has settled in just fine'],
    ['A new arrival at {t}, and already the difference.', 'First year at {t}, {kda} KDA.'],
  ],
  flop: [
    ['The {p} experiment', '{t} expected more from {p}', '{p} still settling in', 'Buyer’s remorse at {t}?'],
    ['New to {t} and not yet clicking: {kda} KDA.', 'The move has not worked so far.'],
  ],
  duoTear: [
    ['“{combo}” is real', '{a} and {b} can’t miss', 'The {a}–{b} show', 'Don’t leave {a} with {b}'],
    ['{rec} when {a} and {b} start together.', '{t}’s pair is {rec} this season.'],
  ],
  duoPlay: [
    ['{a} and {b} own the {play}', 'Fear the {play}', 'The {play}: {a} and {b}'],
    ['A signature play only they can run. {rec} together this year.', '{t}’s duo, {rec} this season.'],
  ],
  rivalry: [
    ['{t} and {o} really don’t like each other', 'Bad blood: {t} vs {o}', 'Circle the date: {t} vs {o}', '{title}'],
    ['{t} are {rec} against {o} this season, and it is heating up.', 'They have met {n} times this year. None were friendly.'],
  ],
  giantSlayer: [
    ['{t} bring down the leaders', '{o} got ambushed', 'Upset of the season? {t} over {o}', 'The desk gave {t} no chance'],
    ['The analysts had it at {pct}%. {t} didn’t care.', 'A {pct}% shot, and they took it.'],
  ],
  epic: [
    ['The comeback everyone’s talking about', '{t} did the impossible', 'From {g} down', 'Game of the year contender'],
    ['{t} were {g} gold down to {o} and still won.', '{o} led by {g}. {t} won anyway.'],
  ],
  wall: [
    ['{t}’s wall', 'You can’t kill {t}', 'The stingiest side in the league', '{t} give nothing away'],
    ['Just {v} deaths a game, fewest in the league.', 'Only {v} deaths a match.'],
  ],
  bloodsport: [
    ['{t} only know one speed', 'Watch {t} at your own risk', 'Chaos is a {t} thing', '{t} came to fight'],
    ['{v} kills a game, the most in the league.', 'Averaging {v} kills. Never dull.'],
  ],
  thief: [
    ['Lock the pit: {p} is about', '{p}, objective burglar', 'Hide your Barons from {p}'],
    ['{n} stolen objectives this season.', '{n} steals and counting.'],
  ],
  sweep: [
    ['{t} sweep {o}', 'Brooms out in the {round}', '{o} never had a chance'],
    ['3-0 in the {round}. Ruthless.', 'Not one game dropped against {o}.'],
  ],
  reverse: [
    ['REVERSE SWEEP by {t}', 'Back from the dead: {t}', '{o} will never recover from this'],
    ['0-2 down in the {round}, then three straight.', 'Down two games to none, and they still got {o}.'],
  ],
  distance: [
    ['{t} and {o} went the distance', 'Five games of nerves', 'A series for the ages'],
    ['{t} took the {round} in Game 5.', 'It needed all five. {t} got the last one.'],
  ],
  cinderella: [
    ['Cinderella {t}', '{t} weren’t supposed to be here', 'The underdog run of {t}'],
    ['The {seed} seed is in the {round}.', 'From {seed} seed to the {round}.'],
  ],
  champion: [
    ['{t} are champions', 'The year of {t}', 'Crown {t}', '{t} climb the mountain', 'It’s {t}’s world'],
    ['They beat {o} {score} in the final.', 'A {score} final against {o} sealed it.'],
  ],
  // Before a ball is kicked
  defending: [
    ['{t} carry the target now', 'Run it back? {t} think so', 'Everyone is coming for {t}', 'Title defence begins at {t}'],
    ['Reigning champions. Nothing less will do.', 'They won it last year. Now do it again.'],
  ],
  arrival: [
    ['New chapter: {p} to {t}', '{t} bet on {p}', 'All eyes on {p}', '{p} has a new home'],
    ['A {ovr} OVR {role} walks into a new locker room.', 'The {role} spot at {t} belongs to someone new.'],
  ],
  prospect: [
    ['Keep an eye on {p}', 'The next big thing?', '{p}: the scouts can’t shut up', 'A star in the making at {t}'],
    ['{age} years old with {pot} potential.', 'Only {age}, and the ceiling is {pot}.'],
  ],
  contractYear: [
    ['A contract year for {p}', '{p} is playing for their future', 'Pay day or bust for {p}'],
    ['The deal with {t} runs out after this season.', 'One season left at {t}, and everyone’s watching.'],
  ],
} satisfies Record<string, [string[], string[]]>;

export type StoryKind = keyof typeof STORIES;

interface Found {
  kind: StoryKind;
  weight: number;
  vars: Vars;
  tids?: number[];
  pids?: number[];
  gid?: number;
  /** What the story is about, so its words stay the same all season. */
  key: string | number;
}

const boxOf = (g: GameRecord, tid: number) => (g.blue.tid === tid ? g.blue : g.red);
const played = (g: GameRecord, tid: number) => g.blue.tid === tid || g.red.tid === tid;
const rec = (w: number, l: number) => `${w}-${l}`;
const k = (v: number) => `${(v / 1000).toFixed(1)}k`;

function detect(state: LeagueState): Found[] {
  const found: Found[] = [];
  const season = state.season;
  const teams = new Map(state.teams.map((t) => [t.tid, t]));
  const ab = (tid: number) => teams.get(tid)?.abbrev ?? '???';
  const games = state.games.filter((g) => g.season === season);
  const regular = games.filter((g) => !g.playoffs).sort((a, b) => a.day - b.day || a.gid - b.gid);
  const table = [...state.teams].sort((a, b) => b.wins - a.wins || a.losses - b.losses);
  const place = (tid: number) => table.findIndex((t) => t.tid === tid) + 1;
  const active = state.players.filter((p) => p.tid >= 0);
  const lastAward = state.awards.find((a) => a.season === season - 1);
  const add = (kind: StoryKind, weight: number, key: string | number, vars: Vars, more: Partial<Found> = {}) =>
    found.push({ kind, weight, key, vars, ...more });
  const person = (p: Player): Vars => ({
    p: nicknameOf(p) ? `${p.ign} “${nicknameOf(p)}”` : p.ign, t: ab(p.tid), age: p.age, ovr: p.ratings.ovr,
    pot: p.ratings.pot, role: p.role,
  });
  const about = (p: Player) => ({ pids: [p.pid], tids: [p.tid] });

  if (regular.length === 0) {
    if (lastAward && teams.has(lastAward.championTid)) {
      const t = teams.get(lastAward.championTid)!;
      add('defending', 8, t.tid, { t: t.abbrev }, { tids: [t.tid] });
    }
    const starters = active.filter((p) => p.rosterSlot < 5);
    for (const p of starters.filter((p) => p.yearsWithTeam === 0 && p.stats.some((s) => s.tid !== p.tid)).sort((a, b) => b.ratings.ovr - a.ratings.ovr).slice(0, 3)) {
      add('arrival', 6 + p.ratings.ovr / 40, p.pid, person(p), about(p));
    }
    for (const p of starters.filter((p) => p.age <= 19).sort((a, b) => b.ratings.pot - a.ratings.pot).slice(0, 2)) {
      add('prospect', 5 + p.ratings.pot / 40, p.pid, person(p), about(p));
    }
    for (const p of starters.filter((p) => p.contract.exp <= season && p.ratings.ovr >= 58).sort((a, b) => b.ratings.ovr - a.ratings.ovr).slice(0, 2)) {
      add('contractYear', 4, p.pid, person(p), about(p));
    }
    return found;
  }

  // Teams
  for (const t of state.teams) {
    const mine = regular.filter((g) => played(g, t.tid));
    if (mine.length === 0) continue;
    const results = mine.map((g) => g.winnerTid === t.tid);
    let run = 0;
    for (let i = results.length - 1; i >= 0 && results[i] === results[results.length - 1]; i--) run++;
    const tv = { t: t.abbrev };
    const more = { tids: [t.tid] };
    const perfect = mine.length >= 4 && results.every(Boolean);
    const winless = mine.length >= 4 && !results.some(Boolean);
    if (perfect) add('hotStart', 7 + run / 3, t.tid, { ...tv, n: run }, more);
    else if (winless) add('coldStart', 6 + run / 4, t.tid, { ...tv, n: run }, more);
    else if (run >= 4 && results[results.length - 1]) add('winStreak', 5 + run / 2, t.tid, { ...tv, n: run }, more);
    else if (run >= 4) add('skid', 4 + run / 2, t.tid, { ...tv, n: run }, more);

    const past = t.history.filter((h) => h.season < season).sort((a, b) => b.season - a.season);
    const now = place(t.tid);
    if (mine.length >= 8 && past[0]?.season === season - 1) {
      const lastPlace = 1 + state.teams.filter((o) => (o.history.find((h) => h.season === season - 1)?.wins ?? 0) > past[0].wins).length;
      if (lastPlace > 7 && now <= 3) add('surprise', 8, t.tid, { ...tv, last: ordinal(lastPlace), now: ordinal(now) }, more);
      if (past[0].playoffResult === 'Champion' && now > 6) {
        add('fallen', 7.5, t.tid, { ...tv, now: ordinal(now), rec: rec(t.wins, t.losses) }, more);
      }
    }
    let titles = 0;
    while (past[titles]?.playoffResult === 'Champion') titles++;
    if (titles >= 2 && now <= 4) add('dynasty', 7 + titles / 2, t.tid, { ...tv, n: titles, now: ordinal(now) }, more);
    const waited = past.findIndex((h) => h.playoffResult === 'Champion');
    const dry = waited < 0 ? past.length : waited;
    if (dry >= 5 && now <= 2 && mine.length >= 8) add('drought', 6 + dry / 5, t.tid, { ...tv, n: dry, now: ordinal(now) }, more);
  }

  // The table
  const [first, second, sixth, seventh] = [table[0], table[1], table[5], table[6]];
  const played1 = first.wins + first.losses;
  const left = state.schedule.filter((s) => !s.played && (s.blueTid === first.tid || s.redTid === first.tid)).length;
  const raceVars = (a: Team, b: Team, gap: number): Vars => ({
    t: a.abbrev, o: b.abbrev, rec: rec(a.wins, a.losses), rec2: rec(b.wins, b.losses),
    gap: gap === 0 ? 'nothing' : `${gap} win${gap === 1 ? '' : 's'}`, left: `${left} match${left === 1 ? '' : 'es'}`,
  });
  if (played1 >= 8 && left > 0) {
    const gap = first.wins - second.wins;
    if (gap <= 1) add('titleRace', 6.5, `${first.tid}-${second.tid}`, raceVars(first, second, gap), { tids: [first.tid, second.tid] });
    else if (gap >= 3) add('runaway', 6 + gap / 3, first.tid, raceVars(first, second, gap), { tids: [first.tid] });
  }
  if (sixth && seventh && played1 >= 12 && left > 0 && sixth.wins - seventh.wins <= 1) {
    add('bubble', 6.2, `${sixth.tid}-${seventh.tid}`, raceVars(sixth, seventh, sixth.wins - seventh.wins), { tids: [sixth.tid, seventh.tid] });
  }

  // Players
  const lines = new Map(
    active.map((p) => [p.pid, seasonTotals(p.stats.filter((s) => s.season === season && !s.playoffs))])
  );
  const scores = new Map<number, { sum: number; n: number }>();
  for (const g of regular) {
    for (const box of [g.blue, g.red]) {
      for (const p of box.players) {
        const s = scores.get(p.pid) ?? { sum: 0, n: 0 };
        s.sum += p.mvpScore;
        s.n++;
        scores.set(p.pid, s);
      }
    }
  }
  const kdaOf = (p: Player) => {
    const l = lines.get(p.pid)!;
    return ((l.kills + l.assists) / Math.max(1, l.deaths)).toFixed(1);
  };
  const impactOf = (p: Player) => {
    const rows = p.stats.filter((s) => s.season === season && !s.playoffs);
    const n = rows.reduce((a, s) => a + (s.impactGp ?? 0), 0);
    return n >= 6 ? rows.reduce((a, s) => a + (s.impactSum ?? 0), 0) / n : undefined;
  };
  const enough = active.filter((p) => (lines.get(p.pid)?.gp ?? 0) >= 6);

  const ranked = enough
    .map((p) => ({ p, avg: (scores.get(p.pid)?.sum ?? 0) / Math.max(1, scores.get(p.pid)?.n ?? 0) }))
    .sort((a, b) => b.avg - a.avg);
  if (ranked.length >= 2 && played1 >= 10) {
    const [a, b] = ranked;
    const vars = { ...person(a.p), q: b.p.ign, kda: kdaOf(a.p) };
    if (a.avg - b.avg < 2) add('mvpRace', 6.4, `${a.p.pid}-${b.p.pid}`, vars, { pids: [a.p.pid, b.p.pid], tids: [a.p.tid, b.p.tid] });
    else if (a.avg - b.avg > 5) add('runawayMvp', 6.6, a.p.pid, vars, about(a.p));
  }

  for (const p of enough) {
    const impact = impactOf(p);
    const vars = { ...person(p), kda: kdaOf(p) };
    const debut = p.stats.every((s) => s.season === season) && p.age <= 19;
    if (debut && impact !== undefined && impact >= 104) add('rookie', 5.5 + (impact - 100) / 10, p.pid, vars, about(p));
    if (p.age >= 29 && p.contract.exp <= season && p.rosterSlot < 5) add('veteran', 4.5 + p.ratings.ovr / 60, p.pid, vars, about(p));
    const before = p.ratingsHistory.find((r) => r.season === season - 1)?.ovr;
    const gain = before === undefined ? 0 : p.ratings.ovr - before;
    if (gain >= 6 && p.ratings.ovr >= 55) add('breakout', 5 + gain / 4, p.pid, { ...vars, n: gain }, about(p));
    if (impact !== undefined && impact <= 93 && p.ratings.ovr >= 65) add('slump', 5 + (100 - impact) / 8, p.pid, vars, about(p));
    if (p.streak?.hot && p.ratings.ovr >= 60) add('hotHand', 3.5 + p.ratings.ovr / 50, p.pid, vars, about(p));
    // Only a real move counts: in a league's first season everyone is new
    const arrived = p.yearsWithTeam === 0 && p.stats.some((s) => s.season < season && s.tid !== p.tid);
    if (arrived && impact !== undefined) {
      if (impact >= 107 && p.ratings.ovr >= 55) add('newFace', 5 + (impact - 100) / 10, p.pid, vars, about(p));
      else if (impact <= 92 && p.contract.amount >= 150) add('flop', 4.8, p.pid, vars, about(p));
    }
    const steals = lines.get(p.pid)!.steals;
    if (steals >= 3) add('thief', 3.5 + steals / 3, p.pid, { ...vars, n: steals }, about(p));
  }

  // Duos
  for (const d of leagueDuos(state)) {
    if (d.games >= 4) {
      add('duoPlay', 4.8 + d.wins / Math.max(1, d.games) * 2, `${d.a.pid}-${d.b.pid}`,
        { a: d.a.ign, b: d.b.ign, play: d.play!, rec: rec(d.wins, d.games - d.wins), t: ab(d.tid) },
        { pids: [d.a.pid, d.b.pid], tids: [d.tid] });
    }
  }
  for (const t of table.slice(0, 4)) {
    const five = state.players.filter((p) => p.tid === t.tid && p.rosterSlot < 5);
    const [adc, sup] = [five.find((p) => p.role === 'ADC'), five.find((p) => p.role === 'SUP')];
    if (!adc || !sup || adc.duo?.pid === sup.pid) continue;
    const both = regular.filter((g) => played(g, t.tid) && boxOf(g, t.tid).players.filter((b) => b.pid === adc.pid || b.pid === sup.pid).length === 2);
    const wins = both.filter((g) => g.winnerTid === t.tid).length;
    if (both.length >= 6 && wins / both.length >= 0.75) {
      add('duoTear', 4.6 + wins / both.length, `${adc.pid}-${sup.pid}`,
        { a: adc.ign, b: sup.ign, combo: comboOf(adc, sup).name, rec: rec(wins, both.length - wins), t: t.abbrev },
        { pids: [adc.pid, sup.pid], tids: [t.tid] });
    }
  }

  // Rivalries that played out this season
  for (const r of Object.values(state.rivalryTracker?.teamRivalries ?? {})) {
    if (r.heat < 45) continue;
    const met = games.filter((g) => played(g, r.tidA) && played(g, r.tidB));
    if (met.length < 2) continue;
    const a = met.filter((g) => g.winnerTid === r.tidA).length;
    add('rivalry', 4 + r.heat / 30, r.key,
      { t: ab(r.tidA), o: ab(r.tidB), rec: rec(a, met.length - a), n: met.length, title: r.title },
      { tids: [r.tidA, r.tidB] });
  }

  // Matches that stand out
  let upset: { g: GameRecord; pct: number } | undefined;
  let epic: { g: GameRecord; g_: number } | undefined;
  for (const g of games) {
    const sign = g.winnerTid === g.blue.tid ? 1 : -1;
    const behind = Math.max(0, ...g.goldTimeline.map((p) => -p.diff * sign));
    if (behind >= 5000 && (!epic || behind > epic.g_)) epic = { g, g_: behind };
    if (g.analystOdds?.length) {
      const blue = g.analystOdds.reduce((x, y) => x + y, 0) / g.analystOdds.length;
      const pct = Math.round(g.winnerTid === g.blue.tid ? blue : 100 - blue);
      if (pct <= 25 && (!upset || pct < upset.pct)) upset = { g, pct };
    }
  }
  const sides = (g: GameRecord) => ({ t: ab(g.winnerTid), o: ab(g.blue.tid === g.winnerTid ? g.red.tid : g.blue.tid) });
  if (upset) {
    add('giantSlayer', 4.4 + (25 - upset.pct) / 10, upset.g.gid, { ...sides(upset.g), pct: upset.pct },
      { gid: upset.g.gid, tids: [upset.g.blue.tid, upset.g.red.tid] });
  }
  if (epic) {
    add('epic', 4 + epic.g_ / 3000, epic.g.gid, { ...sides(epic.g), g: k(epic.g_) },
      { gid: epic.g.gid, tids: [epic.g.blue.tid, epic.g.red.tid] });
  }

  // Styles
  if (played1 >= 10) {
    const avg = state.teams.map((t) => {
      const own = regular.filter((g) => played(g, t.tid)).map((g) => boxOf(g, t.tid));
      const n = Math.max(1, own.length);
      return { t, kills: own.reduce((s, b) => s + b.kills, 0) / n, deaths: own.reduce((s, b) => s + b.deaths, 0) / n };
    });
    const wall = avg.reduce((a, b) => (b.deaths < a.deaths ? b : a));
    const blood = avg.reduce((a, b) => (b.kills > a.kills ? b : a));
    add('wall', 3, wall.t.tid, { t: wall.t.abbrev, v: wall.deaths.toFixed(1) }, { tids: [wall.t.tid] });
    add('bloodsport', 2.8, blood.t.tid, { t: blood.t.abbrev, v: blood.kills.toFixed(1) }, { tids: [blood.t.tid] });
  }

  // Playoffs
  for (const s of state.playoffs) {
    if (s.winnerTid === undefined || s.round >= 10) continue;
    const loser = s.winnerTid === s.highSeedTid ? s.lowSeedTid : s.highSeedTid;
    const vars: Vars = {
      t: ab(s.winnerTid), o: ab(loser), round: s.roundName,
      score: `${Math.max(s.highWins, s.lowWins)}-${Math.min(s.highWins, s.lowWins)}`,
      seed: ordinal(s.winnerTid === s.highSeedTid ? s.highSeed : s.lowSeed),
    };
    const more = { tids: [s.winnerTid, loser], gid: s.gids[s.gids.length - 1] };
    const order = s.gids.map((gid) => games.find((g) => g.gid === gid)?.winnerTid);
    if (s.round === 2) add('champion', 12, s.id, vars, more);
    else if ((s.winnerTid === s.highSeedTid ? s.highSeed : s.lowSeed) >= 5) add('cinderella', 8, s.winnerTid, vars, more);
    if (order.length === 5 && order[0] === loser && order[1] === loser) add('reverse', 10, s.id, vars, more);
    else if (order.length === 5) add('distance', 7, s.id, vars, more);
    else if (order.length === 3) add('sweep', 6, s.id, vars, more);
  }

  return found;
}

function toStoryline(state: LeagueState, f: Found, used: Set<string>): Storyline {
  const [headlines, lines] = STORIES[f.kind];
  // Two stories of a kind never share a headline
  const start = hashSeed(state.season, f.kind, f.key) % headlines.length;
  const headline = headlines.map((_, i) => headlines[(start + i) % headlines.length]).find((h) => !used.has(h)) ?? headlines[start];
  used.add(headline);
  return {
    id: `${state.season}-${f.kind}-${f.key}`,
    kind: f.kind,
    headline: fill(headline, f.vars),
    line: fill(pick(lines, f.kind, f.key, state.season, 'line'), f.vars),
    tids: f.tids,
    pids: f.pids,
    gid: f.gid,
  };
}

/** Every story running right now, the biggest first, with none held back to make room for others. */
export function allStories(state: LeagueState): Storyline[] {
  const used = new Set<string>();
  return detect(state)
    .sort((a, b) => b.weight - a.weight)
    .map((f) => toStoryline(state, f, used));
}

/** How often one club or player may lead the list, so one story doesn't crowd out the rest. */
const PER_SUBJECT = 2;

/** This season's stories, the biggest first. Yours count for a little more. */
export function seasonStories(state: LeagueState, limit = 12): Storyline[] {
  const mine = state.settings.spectatorMode ? -99 : state.userTid;
  const seen = new Map<string, number>();
  const kinds = new Map<string, number>();
  const out: Storyline[] = [];
  const used = new Set<string>();
  const ordered = detect(state)
    .map((f) => ({ f, at: f.weight + (f.tids?.includes(mine) ? 2 : 0) + roll(state.season, f.kind, f.key) }))
    .sort((a, b) => b.at - a.at);
  for (const { f } of ordered) {
    const subjects = f.pids?.length ? f.pids.map((p) => `p${p}`) : (f.tids ?? []).map((t) => `t${t}`);
    if (subjects.some((s) => (seen.get(s) ?? 0) >= PER_SUBJECT) || (kinds.get(f.kind) ?? 0) >= 2) continue;
    for (const s of subjects) seen.set(s, (seen.get(s) ?? 0) + 1);
    kinds.set(f.kind, (kinds.get(f.kind) ?? 0) + 1);
    out.push(toStoryline(state, f, used));
    if (out.length >= limit) break;
  }
  return out;
}

const CHRONICLE_TITLES = {
  nick: ['The Year of “{v}”', '“{v}” Season', 'When “{v}” Ruled'],
  player: ['The Year of {v}', '{v}’s Season', 'The {v} Show'],
  repeat: ['{v} Do It Again', 'The {v} Dynasty Grows', 'Long Live {v}', '{v}, Still'],
  drought: ['{v} End the Wait', 'At Last, {v}', 'The {v} Breakthrough'],
  first: ['The Rise of {v}', '{v} Arrive', 'A New Name: {v}', '{v} Take the Throne', 'The {v} Summer'],
};

/** Stories worth remembering once the season is over. */
const KEPT: StoryKind[] = [
  'champion', 'reverse', 'cinderella', 'runawayMvp', 'mvpRace', 'rookie', 'breakout', 'duoPlay', 'duoTear', 'epic',
  'giantSlayer', 'surprise', 'fallen', 'slump', 'distance', 'rivalry', 'newFace',
];
const ENTRIES = 7;

function titleFor(state: LeagueState, season: number): string {
  const award = state.awards.find((a) => a.season === season);
  const champ = state.teams.find((t) => t.tid === award?.championTid);
  const mvp = state.players.find((p) => p.pid === award?.mvp?.pid);
  const earlier = champ?.history.filter((h) => h.season < season) ?? [];
  const last = earlier.find((h) => h.season === season - 1);
  const lastTitle = Math.max(0, ...earlier.filter((h) => h.playoffResult === 'Champion').map((h) => h.season));
  const [kind, v] =
    champ && last?.playoffResult === 'Champion'
      ? (['repeat', champ.name] as const)
      : champ && lastTitle > 0 && season - lastTitle >= 5
        ? (['drought', champ.name] as const)
        : mvp && roll(season, 'title') < 0.45
          ? nicknameOf(mvp)
            ? (['nick', nicknameOf(mvp)!] as const)
            : (['player', mvp.ign] as const)
          : (['first', champ?.name ?? 'a New Champion'] as const);
  return fill(pick(CHRONICLE_TITLES[kind], season, 'chronicle'), { v });
}

/** Set the season's story down for good. Call before the calendar turns. Mutates the state. */
export function writeChronicle(state: LeagueState): void {
  const all = seasonStories(state, 60);
  const entries = all
    .filter((s) => KEPT.includes(s.kind as StoryKind))
    .sort((a, b) => KEPT.indexOf(a.kind as StoryKind) - KEPT.indexOf(b.kind as StoryKind))
    .slice(0, ENTRIES)
    .map(({ kind, headline, line, tids, pids }) => ({ kind, headline, line, tids, pids }));
  state.chronicle = [
    ...(state.chronicle ?? []).filter((c) => c.season !== state.season),
    { season: state.season, title: titleFor(state, state.season), entries },
  ];
}

/** Every finished season, newest first. Seasons from before the chronicle are told from their awards. */
export function readChronicle(state: LeagueState): SeasonChronicle[] {
  const written = new Map((state.chronicle ?? []).map((c) => [c.season, c]));
  for (const a of state.awards) {
    if (written.has(a.season) || a.season >= state.season) continue;
    const ab = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? '???';
    const entries: SeasonChronicle['entries'] = [];
    const add = (kind: string, headline: string, line: string, pids?: number[], tids?: number[]) =>
      entries.push({ kind, headline, line, pids, tids });
    add('champion', `${ab(a.championTid)} are champions`, `They beat ${ab(a.runnerUpTid)} in the final.`, undefined, [a.championTid]);
    if (a.mvp) add('runawayMvp', `${a.mvp.ign} takes MVP`, a.mvp.summary, [a.mvp.pid]);
    if (a.finalsMvp) add('hotHand', `${a.finalsMvp.ign} owns the final`, a.finalsMvp.summary, [a.finalsMvp.pid]);
    if (a.roy) add('rookie', `Rookie of the year: ${a.roy.ign}`, a.roy.summary, [a.roy.pid]);
    if (a.mip) add('breakout', `Most improved: ${a.mip.ign}`, a.mip.summary, [a.mip.pid]);
    written.set(a.season, { season: a.season, title: titleFor(state, a.season), entries });
  }
  return [...written.values()].sort((a, b) => b.season - a.season);
}
