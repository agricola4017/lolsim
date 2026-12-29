import { LeagueState, Player, Storyline } from '../../types';
import { allStories, StoryKind } from './seasonStory';
import { seasonTotals } from './nicknames';

/**
 * The season's stories cut down to fit wherever a name or a match shows up: a tag beside a name, a hook
 * on an upcoming match, a line on why someone is available, and the next beat for a followed player.
 */

export type Tone = 'good' | 'bad' | 'neutral';

export interface Tag {
  label: string;
  tone: Tone;
  headline: string;
  line: string;
}

const TAGS: Record<StoryKind, [string, Tone]> = {
  winStreak: ['On a tear', 'good'],
  skid: ['Freefall', 'bad'],
  hotStart: ['Unbeaten', 'good'],
  coldStart: ['Winless', 'bad'],
  titleRace: ['Title race', 'neutral'],
  runaway: ['Running away', 'good'],
  bubble: ['On the bubble', 'neutral'],
  surprise: ['Surprise', 'good'],
  fallen: ['Wobbling', 'bad'],
  dynasty: ['Dynasty', 'good'],
  drought: ['Due a title', 'neutral'],
  rookie: ['Rookie watch', 'good'],
  veteran: ['Last dance', 'neutral'],
  mvpRace: ['MVP race', 'good'],
  runawayMvp: ['MVP form', 'good'],
  breakout: ['The leap', 'good'],
  slump: ['Slump', 'bad'],
  hotHand: ['On fire', 'good'],
  newFace: ['Great signing', 'good'],
  flop: ['Settling in', 'bad'],
  duoTear: ['Duo', 'good'],
  duoPlay: ['Duo', 'good'],
  rivalry: ['Bad blood', 'neutral'],
  giantSlayer: ['Giant killers', 'good'],
  epic: ['Comeback', 'good'],
  wall: ['Hard to kill', 'good'],
  bloodsport: ['Chaos', 'neutral'],
  thief: ['Objective thief', 'good'],
  sweep: ['Swept them', 'good'],
  reverse: ['Reverse sweep', 'good'],
  distance: ['Went five', 'neutral'],
  cinderella: ['Underdog run', 'good'],
  champion: ['Champions', 'good'],
  defending: ['Defending', 'neutral'],
  arrival: ['New face', 'neutral'],
  prospect: ['Prospect', 'good'],
  contractYear: ['Contract year', 'neutral'],
};

/** Stories about a match belong to whoever won it, not to both sides. */
const WINNER_ONLY = ['giantSlayer', 'epic', 'sweep', 'reverse', 'distance', 'cinderella', 'champion'];

export interface Tags {
  team: Map<number, Tag>;
  player: Map<number, Tag>;
}

const cache = new WeakMap<LeagueState, Tags>();

/** The one tag each team and player carries: their biggest story. */
export function storyTags(state: LeagueState): Tags {
  const known = cache.get(state);
  if (known) return known;
  const tags: Tags = { team: new Map(), player: new Map() };
  const winner = (s: Storyline) => state.games.find((g) => g.gid === s.gid)?.winnerTid ?? s.tids?.[0];
  for (const s of allStories(state)) {
    const [label, tone] = TAGS[s.kind as StoryKind];
    const tag = { label, tone, headline: s.headline, line: s.line };
    if (s.pids?.length) {
      for (const pid of s.pids) if (!tags.player.has(pid)) tags.player.set(pid, tag);
      continue;
    }
    const tids = WINNER_ONLY.includes(s.kind) ? [winner(s)!] : (s.tids ?? []);
    for (const tid of tids) if (!tags.team.has(tid)) tags.team.set(tid, tag);
  }
  cache.set(state, tags);
  return tags;
}

/** Why an upcoming match is worth watching, if there is a reason. */
export function matchHook(state: LeagueState, aTid: number, bTid: number): string | undefined {
  const ab = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? '???';
  const key = `${Math.min(aTid, bTid)}-${Math.max(aTid, bTid)}`;
  const rivalry = state.rivalryTracker?.teamRivalries?.[key];
  if (rivalry && rivalry.heat >= 45) return `${rivalry.title}: there is bad blood here`;

  const met = state.games
    .filter((g) => [g.blue.tid, g.red.tid].includes(aTid) && [g.blue.tid, g.red.tid].includes(bTid))
    .sort((x, y) => x.season - y.season || x.day - y.day || x.gid - y.gid);
  const last = met[met.length - 1]?.winnerTid;
  let run = 0;
  while (run < met.length && met[met.length - 1 - run].winnerTid === last) run++;
  if (last !== undefined && run >= 3) {
    return `${ab(last === aTid ? bTid : aTid)} have lost ${run} straight to ${ab(last)}`;
  }

  const former = state.rivalryTracker?.formerTeamMap ?? {};
  const returning = state.players
    .filter(
      (p) =>
        p.rosterSlot < 5 &&
        ((p.tid === aTid && former[p.pid]?.includes(bTid)) || (p.tid === bTid && former[p.pid]?.includes(aTid)))
    )
    .sort((x, y) => y.ratings.ovr - x.ratings.ovr)[0];
  if (returning) return `${returning.ign} faces their old club`;
  return undefined;
}

/** One line of a player's past, for someone weighing up whether to bring them in. */
export function marketLine(state: LeagueState, p: Player): string {
  const ab = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? 'a club abroad';
  if (p.tid >= 0) {
    if (p.tradeRequested) return 'Has asked for a trade.';
    if (p.rosterSlot >= 5) {
      const starter = state.players.find((x) => x.tid === p.tid && x.role === p.role && x.rosterSlot < 5);
      if (starter) return `On the bench behind ${starter.ign}.`;
    }
    if (p.contract.exp <= state.season) return `In the last year of the deal at ${ab(p.tid)}.`;
  }
  if (p.stats.length === 0) return `${p.age} years old and yet to play a pro match.`;
  const season = Math.max(...p.stats.map((s) => s.season));
  const rows = p.stats.filter((s) => s.season === season);
  const club = ab([...rows].sort((a, b) => b.gp - a.gp)[0].tid);
  const year = season === state.season ? 'this season' : `in season ${season}`;
  const t = seasonTotals(rows);
  const kda = (t.kills + t.assists) / Math.max(1, t.deaths);
  if (p.awards.some((a) => a.season === season && a.type === 'Champion')) return `Won the title with ${club} ${year}.`;
  if (t.gp < 6) return `Played only ${t.gp} match${t.gp === 1 ? '' : 'es'} for ${club} ${year}.`;
  if (kda < 1.8) return `A hard time at ${club} ${year}: ${kda.toFixed(1)} KDA.`;
  if (kda >= 4) return `Flying at ${club} ${year}: ${kda.toFixed(1)} KDA.`;
  return `At ${club} ${year}: ${kda.toFixed(1)} KDA over ${t.gp} matches.`;
}

export interface Beat {
  gid?: number;
  text: string;
}

/** What happened to a player last time out, and how it fits their run. */
export function nextBeat(state: LeagueState, p: Player): Beat {
  if (p.tid === -2) return { text: 'Retired.' };
  const games = state.games
    .filter((g) => g.season === state.season)
    .sort((a, b) => a.day - b.day || a.gid - b.gid);
  const mine = games.flatMap((g) => {
    for (const box of [g.blue, g.red]) {
      const line = box.players.find((x) => x.pid === p.pid);
      if (line) return [{ g, line, box }];
    }
    return [];
  });
  const latest = mine[mine.length - 1];
  if (!latest) return { text: p.tid === -1 ? marketLine(state, p) : 'Yet to play this season.' };
  const teamLatest = [...games].reverse().find((g) => g.blue.tid === p.tid || g.red.tid === p.tid);
  if (teamLatest && !mine.some((m) => m.g.gid === teamLatest.gid)) {
    return { gid: teamLatest.gid, text: 'Sat out the last match.' };
  }
  const { g, line, box } = latest;
  const foe = state.teams.find((t) => t.tid === (box === g.blue ? g.red.tid : g.blue.tid))?.abbrev ?? '???';
  const won = g.winnerTid === box.tid;
  const average = mine.reduce((a, m) => a + m.line.mvpScore, 0) / mine.length;
  const big = (i: number) => mine[i].line.mvpScore >= average;
  let run = 1;
  while (run < mine.length && big(mine.length - 1 - run) === big(mine.length - 1)) run++;
  const trend = mine.length < 3 || run < 2 ? '' : big(mine.length - 1) ? ` ${run} big games in a row.` : ` ${run} quiet ones in a row.`;
  return {
    gid: g.gid,
    text: `${line.champName} ${line.kills}/${line.deaths}/${line.assists} in a ${won ? 'win over' : 'loss to'} ${foe}.${trend}`,
  };
}
