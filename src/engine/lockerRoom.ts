import { GameRecord, LeagueState, Player } from '../types';
import { aggregateSeasonStats } from './awards';
import { userSeries } from './elimination';
import { summarizeImpact } from './impact';
import { moodOf } from './mood';
import { hashText } from './round2/state';

/** What your starters have to say on Home. Every line is something true, and leads to the page behind it. */

/** Where a line leads. */
export type Lead =
  | { to: 'player'; pid: number; label: string }
  | { to: 'game'; gid: number; label: string }
  | { to: 'view'; view: string; label: string };

export interface Talk {
  id: string;
  text: string;
  lead: Lead;
}

/** Most a player will say in one visit. */
const TOPICS = 3;
/** Room to grow worth talking about. */
const GROWTH = 6;
const CHAMP_GAMES = 4;
/** Impact that puts a player among the league's best. */
const AWARD_IMPACT = 112;

/** The reasons of `moodOf` in the player's own words. */
const WHY: Record<string, string> = {
  'because the team is winning': ' Winning helps.',
  'because the team is losing': ' I’m tired of losing.',
  'because they start': ' I get to play every match.',
  'because they sit on the bench': ' I didn’t come here to watch.',
  'because they just missed an award': ' That award should have been mine.',
  'because of good memories here': ' We’ve had some good times here.',
  'because of bad memories here': ' I remember how I’ve been treated.',
};

/** Things that can't wait, so they are always said first. */
const PRESSING = new Set(['out', 'deal-now']);

/** The same thought in three voices: sure of themselves, dry, and quiet. Each player keeps one. */
type Voices = [string, string, string];
const say = (p: Player, voices: Voices) => voices[hashText(`voice-${p.pid}`) % voices.length];

const FEELING: Record<string, Voices> = {
  Happy: ['Best place I’ve played', 'I’d complain, but I can’t find anything', 'I’m happy here'],
  Settled: ['I’m good', 'No complaints. Write that down', 'I’m fine here'],
  Uneasy: ['I expected more than this', 'Ask me again next week', 'I’m not sure about things'],
  Unhappy: ['This isn’t good enough', 'I’ve started counting the days', 'I’m not happy'],
};

export const starters = (state: LeagueState): Player[] =>
  state.players.filter((p) => p.tid === state.userTid && p.rosterSlot < 5).sort((a, b) => a.rosterSlot - b.rosterSlot);

const boxOf = (g: GameRecord, pid: number) => [...g.blue.players, ...g.red.players].find((b) => b.pid === pid);

/** The player in the same slot on the next opponent's side. */
function nextFoe(state: LeagueState, p: Player): Player | undefined {
  const series = userSeries(state);
  if (series) return series.them.starters.find((x) => x.role === p.role);
  if (state.phase !== 'REGULAR_SEASON') return undefined;
  const game = state.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(state.userTid));
  if (!game) return undefined;
  const foe = game.blueTid === state.userTid ? game.redTid : game.blueTid;
  return state.players.find((x) => x.tid === foe && x.rosterSlot === p.rosterSlot);
}

/** The season's games between two players, and how many the first won. */
function duels(games: GameRecord[], a: number, b: number): [number, number] {
  let won = 0;
  let played = 0;
  for (const g of games) {
    const mine = [g.blue, g.red].find((box) => box.players.some((x) => x.pid === a));
    const theirs = [g.blue, g.red].find((box) => box.players.some((x) => x.pid === b));
    if (!mine || !theirs || mine === theirs) continue;
    played += 1;
    if (mine.won) won += 1;
  }
  return [won, played];
}

/** What a player would talk about today: what can’t wait, then the rest in turn. */
export function talksOf(state: LeagueState, p: Player): Talk[] {
  const out: Talk[] = [];
  const team = state.teams.find((t) => t.tid === p.tid);
  const player = (label: string): Lead => ({ to: 'player', pid: p.pid, label });
  const games = [...state.games, ...(state.worlds?.games ?? [])].filter((g) => g.season === state.season);
  const worlds = state.phase === 'WORLDS';

  if (p.tradeRequested) {
    out.push({ id: 'out', text: say(p, ['I asked for a trade and I meant it.', 'My bags are packed. Just so you know.', 'I’d still like to leave. Sorry.']), lead: { to: 'view', view: 'trade', label: 'Trade Machine' } });
  }

  const foe = nextFoe(state, p);
  if (foe) {
    const [won, played] = duels(games, p.pid, foe.pid);
    const gap = p.ratings.ovr - foe.ratings.ovr;
    const past = played > 0 ? ` I’m ${won}–${played - won} against them this season.` : '';
    const view =
      gap >= 4
        ? say(p, ['They should be worried.', 'I almost feel bad for them.', 'I think I can win that.'])
        : gap <= -4
          ? say(p, ['Everyone says they’re better. Good.', 'They’re better than me on paper. I don’t play on paper.', 'They’re really good. I’ll need help early.'])
          : say(p, ['It’s even, so I’ll be the difference.', 'Could go either way. Bring snacks.', 'It’s close. I’ve been watching their games.']);
    const known = state.players.some((x) => x.pid === foe.pid);
    out.push({
      id: 'foe',
      text: `${say(p, [`${foe.ign} is next for me.`, `So, ${foe.ign} next.`, `I’m up against ${foe.ign} next.`])}${past} ${view}`,
      // Visiting clubs' players have no page of their own outside the Worlds one
      lead: known ? { to: 'player', pid: foe.pid, label: `Look at ${foe.ign}` } : { to: 'view', view: 'playoffs', label: 'Meet the Worlds clubs' },
    });
  }

  const last = [...games].reverse().find((g) => boxOf(g, p.pid));
  const box = last && boxOf(last, p.pid);
  if (last && box) {
    const line = `${box.kills}/${box.deaths}/${box.assists} on ${box.champName}`;
    const mvp = last.mvpPid === p.pid;
    const won = [last.blue, last.red].some((b) => b.won && b.players.includes(box));
    const text = mvp
      ? say(p, [`${line}. Best on the map, and you know it.`, `${line}. I’ll be signing autographs.`, `${line}, and they gave me best player. I didn’t expect that.`])
      : won
        ? say(p, [`We won and I went ${line}. Next.`, `${line} and a win. I’ll take it.`, `I went ${line}. I’m just glad we won.`])
        : say(p, [`${line} and we lost. That won’t happen again.`, `${line}. Let’s never speak of it. Or watch it, if you must.`, `${line} and we lost. I’ve watched it back twice.`]);
    out.push({ id: 'last', text, lead: { to: 'game', gid: last.gid, label: 'Open that match' } });
  }

  if (p.contract.exp <= state.season) {
    out.push({
      id: state.phase === 'RESIGNING' ? 'deal-now' : 'deal',
      text: say(p, ['My deal is up after this season. You know what I’m worth.', 'My contract is nearly over. I noticed. Did you?', 'My deal ends after this season. Have we got a plan?']),
      lead: player('See the contract'),
    });
  }

  const pair = team?.mentorPairs.find((m) => m.mentorPid === p.pid || m.menteePid === p.pid);
  const partner = pair && state.players.find((x) => x.pid === (pair.mentorPid === p.pid ? pair.menteePid : pair.mentorPid));
  if (pair && partner) {
    out.push({
      id: 'mentor',
      text: pair.mentorPid === p.pid ? `${partner.ign} listens. Most days.` : `${partner.ign} has been teaching me things you can’t learn alone.`,
      lead: { to: 'view', view: 'development', label: 'See who is learning' },
    });
  }

  const champs = new Map<string, [number, number]>();
  for (const g of games) {
    for (const side of [g.blue, g.red]) {
      const mine = side.players.find((x) => x.pid === p.pid);
      if (!mine) continue;
      const [w, n] = champs.get(mine.champName) ?? [0, 0];
      champs.set(mine.champName, [w + (side.won ? 1 : 0), n + 1]);
    }
  }
  const best = [...champs].filter(([, [, n]]) => n >= CHAMP_GAMES).sort(([, a], [, b]) => b[0] / b[1] - a[0] / a[1])[0];
  if (best && best[1][0] * 2 > best[1][1]) {
    out.push({ id: 'champ', text: `I’m ${best[1][0]}–${best[1][1] - best[1][0]} on ${best[0]} this year. ${say(p, ['Give it to me every time.', 'I’m starting to think it likes me.', 'I feel safe on it.'])}`, lead: player('See my champions') });
  }

  const season = aggregateSeasonStats(p.stats, state.season, false, p.tid);
  const impact = season && season.gp >= 5 ? summarizeImpact([season])?.impact : undefined;
  if (state.phase === 'REGULAR_SEASON' && impact !== undefined && impact >= AWARD_IMPACT) {
    out.push({ id: 'race', text: say(p, ['The awards should have my name on them by now.', 'People say my name when awards come up. I’m not checking. Are you?', 'Someone said I’m in the award races. Is that true?']), lead: { to: 'view', view: 'awards', label: 'Award races' } });
  }

  if (p.age <= 23 && p.ratings.pot - p.ratings.ovr >= GROWTH) {
    out.push({ id: 'grow', text: say(p, ['This isn’t my ceiling. Not even close.', 'I’m only getting better. Terrifying, really.', 'I can still get a lot better, if someone works with me.']), lead: { to: 'view', view: 'development', label: 'See who can grow' } });
  }

  const rings = p.awards.filter((a) => a.type === 'Champion').length;
  if (worlds || state.phase === 'PLAYOFFS') {
    out.push({
      id: 'rings',
      text: rings > 0 ? `I’ve got ${rings} ${rings === 1 ? 'title' : 'titles'} already. It never gets old.` : 'I’ve never won one of these. I think about it a lot.',
      lead: worlds ? { to: 'view', view: 'playoffs', label: 'See the bracket' } : { to: 'view', view: 'team_history', label: 'The club’s past seasons' },
    });
  }

  const memory = (p.memories ?? []).filter((m) => m.tid === state.userTid).at(-1);
  if (memory) {
    out.push({ id: 'memory', text: `${memory.text} ${memory.good ? 'I haven’t forgotten.' : 'I haven’t forgotten that either.'}`, lead: player('What they remember') });
  }

  const mood = moodOf(state, p);
  out.push({ id: 'mood', text: `${say(p, FEELING[mood?.word ?? 'Settled'])}.${WHY[mood?.reason ?? ''] ?? ''}`, lead: player('My page') });
  // Different players open with different things, and with something new each day
  const turn = hashText(`${p.pid}`) + state.day;
  const first = out.filter((t) => PRESSING.has(t.id));
  const rest = out.filter((t) => !PRESSING.has(t.id));
  return [...first, ...rest.map((_, i) => rest[(i + turn) % rest.length])].slice(0, TOPICS);
}
