import { ARCHETYPE_LABELS, LeagueState, Player } from '../../types';
import { seasonTotals } from './nicknames';
import { createVoice, fill, pick, Vars } from './text';

/** A player's career told in a title and one line a season. Built from their record, never stored. */

export const ARCS = {
  debut: ['Page One', 'Just Getting Started', 'The Blank Canvas', 'Opening Chapter', 'Unwritten'],
  prodigy: ['The Wonder Kid', 'Too Good Too Soon', 'Meteoric', 'The Prodigy’s Path', 'Born Ready'],
  rising: ['On the Way Up', 'The Climb', 'Momentum', 'Arrow Pointing Up', 'Next in Line'],
  champion: ['Proven Winner', 'Ring Collector', 'The Winner’s Road', 'Silverware Story', 'Built for Finals'],
  star: ['The Superstar Years', 'In Full Bloom', 'The Main Character', 'Peak Powers', 'Headline Act'],
  nomad: ['Have Keyboard, Will Travel', 'The Long Road', 'A Jersey for Every Season', 'Restless'],
  loyal: ['One Club, One Heart', 'Part of the Furniture', 'The Loyalist', 'Home for Good'],
  fading: ['The Twilight Chapter', 'Fighting Time', 'The Last Stretch', 'Still Swinging'],
  bench: ['Waiting for a Shot', 'The Understudy', 'In the Wings', 'Biding Time'],
  legend: ['A Legend Remembered', 'The Stuff of Banners', 'Gone, Not Forgotten', 'Hall Talk'],
  journey: ['The Grind', 'A Working Pro', 'Steady as She Goes', 'The Honest Career', 'Earning It'],
};

export const CHAPTERS = {
  debut: ['Broke in with {t}.', 'First pro season, at {t}.', 'The story starts at {t}.', 'Debuted for {t}.'],
  champion: ['Lifted the trophy with {t}.', 'A title season at {t}.', 'Champions with {t}.', 'Went all the way with {t}.'],
  mvp: ['League MVP at {t}. The season everything clicked.', 'Ran the league from {t}: MVP.', 'An MVP year in {t} colors.'],
  moved: ['New colors: joined {t}.', 'Packed up for {t}.', 'A fresh start at {t}.', 'Turned the page at {t}.', 'Changed banners to {t}.'],
  great: ['A big year: {kda} KDA.', 'Flying at {t}, {kda} KDA.', 'One of the good ones: {kda} KDA.', 'Career form, {kda} KDA.'],
  rough: ['A hard season, {kda} KDA.', 'Struggled at {t}.', 'One to forget at {t}.', 'Searching for form all year.'],
  bench: ['Mostly watched from the bench at {t}.', '{gp} appearances for {t}.', 'Waited for minutes at {t}.'],
  steady: ['Held down the {role} spot at {t}.', 'Another solid year at {t}.', 'Put in the work at {t}: {kda} KDA.', 'Kept {t} ticking.'],
  away: ['Away from the league.', 'A season off the map.', 'Out of the spotlight.'],
};

export interface Chapter {
  season: number;
  text: string;
}

export function careerStory(state: LeagueState, p: Player): { title: string; summary: string; chapters: Chapter[] } {
  const seasons = [...new Set(p.stats.map((s) => s.season))].sort((a, b) => a - b);
  const titles = p.awards.filter((a) => a.type === 'Champion').length;
  const clubs = new Set(p.stats.map((s) => s.tid).filter((t) => t >= 0)).size;
  const current = seasonTotals(p.stats.filter((s) => s.season === state.season));
  const shape: keyof typeof ARCS =
    p.tid === -2
      ? p.hof ? 'legend' : 'journey'
      : seasons.length <= 1 && p.age <= 20
        ? p.ratings.ovr >= 60 ? 'prodigy' : 'debut'
        : titles >= 2
          ? 'champion'
          : p.ratings.ovr >= 70
            ? 'star'
            : p.age >= 28 && p.ratings.ovr < p.peakOvr - 3
              ? 'fading'
              : p.age <= 22 && p.ratings.pot - p.ratings.ovr >= 8
                ? 'rising'
                : clubs >= 4
                  ? 'nomad'
                  : p.yearsWithTeam >= 5
                    ? 'loyal'
                    : p.rosterSlot >= 5 && current.gp < 4
                      ? 'bench'
                      : 'journey';
  const title = pick(ARCS[shape], 'arc', p.pid, shape);

  const say = createVoice('career', p.pid);
  let lastTid: number | undefined;
  const chapters = seasons.map((season): Chapter => {
    const rows = p.stats.filter((s) => s.season === season);
    const t = seasonTotals(rows);
    const tid = [...rows].sort((a, b) => b.gp - a.gp)[0].tid;
    const club = state.teams.find((x) => x.tid === tid);
    const awards = p.awards.filter((a) => a.season === season).map((a) => a.type);
    const kda = (t.kills + t.assists) / Math.max(1, t.deaths);
    const vars: Vars = { t: club?.abbrev ?? 'a club abroad', kda: kda.toFixed(1), gp: t.gp, role: p.role };
    const moved = lastTid !== undefined && tid !== lastTid;
    lastTid = tid;
    const key: keyof typeof CHAPTERS = awards.includes('Champion')
      ? 'champion'
      : awards.includes('Regular Season MVP')
        ? 'mvp'
        : season === seasons[0]
          ? 'debut'
          : t.gp < 6 && season !== state.season
            ? 'bench'
            : moved
              ? 'moved'
              : t.gp >= 6 && kda >= 4
                ? 'great'
                : t.gp >= 6 && kda < 1.8
                  ? 'rough'
                  : 'steady';
    const extra = awards.filter((a) => !['Champion', 'Regular Season MVP', 'All-Star'].includes(a));
    return { season, text: say(CHAPTERS[key], vars) + (extra.length ? ` ${extra[0]}.` : '') };
  });

  const n = seasons.length;
  const summary = fill('{a}, {n} season{s} in{ring}.', {
    a: ARCHETYPE_LABELS[p.archetype], n, s: n === 1 ? '' : 's',
    ring: titles > 0 ? `, ${titles} title${titles === 1 ? '' : 's'}` : '',
  });
  return { title, summary, chapters };
}
