/**
 * Chapters: stories that run across seasons and stay open until something ends them. They are worked
 * out from each club's season history every time, so nothing extra is saved, older saves get their
 * curses, droughts and dynasties back, and they can't drift from the record.
 */
import { LeagueState, Team, TeamSeasonHistory } from '../../types';

export type ChapterKind = 'curse' | 'drought' | 'dynasty' | 'rivalry' | 'core';

export interface Chapter {
  id: string;
  kind: ChapterKind;
  /** One club, or two for a rivalry. */
  tids: number[];
  title: string;
  from: number;
  to: number;
  open: boolean;
  /** How it ended, once it has. */
  ending?: string;
  lines: { season: number; text: string }[];
  /** Everyone who was there for any of it. */
  pids: number[];
  /** Players who rose at a mid-season checkpoint while it was being written. */
  jumps: { pid: number; season: number; delta: number }[];
}

export const CHAPTER_RULES = {
  curseLosses: 2,
  curseWindow: 5,
  curseFade: 6,
  droughtAfter: 5,
  dynastyTitles: 2,
  dynastyWindow: 3,
  dynastyFade: 2,
  rivalryMeetings: 3,
  rivalryWindow: 5,
  rivalryFade: 3,
  // Two of five: three academy starters almost never happens
  coreSize: 2,
};

const R = CHAPTER_RULES;
const missed = (h: TeamSeasonHistory) => h.playoffResult.startsWith('Missed');
const within = (seasons: number[], season: number, window: number) => seasons.filter((s) => s > season - window);
const nth = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

/** What one club's history is in the middle of, while it is read season by season. */
interface Running {
  lostFinals: number[];
  missedRun: number[];
  titles: number[];
  curse?: Chapter;
  drought?: Chapter;
  dynasty?: Chapter;
  core?: Chapter;
  lastCore: number[];
}

/** Every chapter the league has lived, oldest first. */
export function buildChapters(state: LeagueState): Chapter[] {
  const chapters: Chapter[] = [];
  const clubs = new Map<number, Running>(
    state.teams.map((t) => [t.tid, { lostFinals: [], missedRun: [], titles: [], lastCore: [] }])
  );
  const names = new Map(state.players.map((p) => [p.pid, p.ign]));
  const team = new Map<number, Team>(state.teams.map((t) => [t.tid, t]));
  const ab = (tid: number) => team.get(tid)?.abbrev ?? '???';
  const rivalries = new Map<string, { met: number[]; chapter?: Chapter }>();
  const seasons = [...new Set(state.teams.flatMap((t) => t.history.map((h) => h.season)))].sort((a, b) => a - b);

  const open = (kind: ChapterKind, tids: number[], title: string, from: number): Chapter => {
    const chapter: Chapter = {
      id: `${kind}-${tids.join('-')}-${from}`,
      kind,
      tids,
      title,
      from,
      to: from,
      open: true,
      lines: [],
      pids: [],
      jumps: [],
    };
    chapters.push(chapter);
    return chapter;
  };
  /** Add a season to a chapter, noting who was there and who rose during it. */
  const note = (chapter: Chapter, season: number, entries: TeamSeasonHistory[], pids?: number[]) => {
    const there = pids ?? entries.flatMap((h) => h.rosterPids);
    chapter.pids = [...new Set([...chapter.pids, ...there])];
    const rose = entries
      .flatMap((h) => h.risers ?? [])
      .filter((r) => there.includes(r.pid))
      .sort((a, b) => b.delta - a.delta);
    chapter.jumps.push(...rose.map((r) => ({ ...r, season })));
    chapter.to = season;
    return rose;
  };
  /** The same, with a line for the season. */
  const write = (chapter: Chapter, season: number, text: string, entries: TeamSeasonHistory[], pids?: number[]) => {
    const rose = note(chapter, season, entries, pids);
    const best = rose[0] && names.has(rose[0].pid) ? ` ${names.get(rose[0].pid)} rose ${rose[0].delta} OVR during the season.` : '';
    chapter.lines.push({ season, text: text + best });
  };
  const close = (chapter: Chapter, ending: string) => {
    chapter.open = false;
    chapter.ending = ending;
  };

  for (const season of seasons) {
    const entries = new Map<number, TeamSeasonHistory>();
    for (const t of state.teams) {
      const h = t.history.find((x) => x.season === season);
      if (h) entries.set(t.tid, h);
    }

    for (const [tid, h] of entries) {
      const club = clubs.get(tid)!;
      const name = team.get(tid)!.name;
      const me = ab(tid);
      const champion = h.playoffResult === 'Champion';
      /** The roster of an earlier season, for lines written once a chapter opens. */
      const then = (s: number) => team.get(tid)!.history.filter((x) => x.season === s);

      // Lost finals curse
      if (champion) {
        if (club.curse) {
          write(club.curse, season, `${me} are champions at last.`, [h]);
          close(club.curse, 'Broken');
          club.curse = undefined;
        }
        club.lostFinals = [];
      } else if (h.playoffResult === 'Finals') {
        club.lostFinals.push(season);
        const recent = within(club.lostFinals, season, R.curseWindow);
        if (club.curse) {
          write(club.curse, season, `A ${nth(club.lostFinals.length)} lost final.`, [h]);
        } else if (recent.length >= R.curseLosses) {
          club.curse = open('curse', [tid], `The ${name} finals curse`, recent[0]);
          recent.forEach((s, i) => write(club.curse!, s, i === 0 ? `${me} lost the final.` : 'And lost it again.', then(s)));
          club.lostFinals = recent;
        }
      } else if (club.curse && season - club.lostFinals[club.lostFinals.length - 1] >= R.curseFade) {
        write(club.curse, season, `${R.curseFade} seasons without a final. The talk fades.`, [h]);
        close(club.curse, 'Faded');
        club.curse = undefined;
        club.lostFinals = [];
      }

      // Drought
      if (missed(h)) {
        club.missedRun.push(season);
        if (club.drought) {
          // A long wait only needs a line every so often
          if (club.missedRun.length % R.droughtAfter === 0) {
            write(club.drought, season, `Still waiting after ${club.missedRun.length} seasons.`, [h]);
          } else note(club.drought, season, [h]);
        } else if (club.missedRun.length >= R.droughtAfter) {
          club.drought = open('drought', [tid], `The long wait at ${name}`, club.missedRun[0]);
          write(club.drought, season, `${me} missed the playoffs for a ${nth(club.missedRun.length)} season running.`, [h]);
        }
      } else {
        if (club.drought) {
          write(club.drought, season, `${me} are back in the playoffs.`, [h]);
          close(club.drought, 'Over');
          club.drought = undefined;
        }
        club.missedRun = [];
      }

      // Dynasty
      if (champion) {
        club.titles.push(season);
        const recent = within(club.titles, season, R.dynastyWindow);
        if (club.dynasty) {
          write(club.dynasty, season, `Title number ${club.titles.length} of the run.`, [h]);
        } else if (recent.length >= R.dynastyTitles) {
          club.dynasty = open('dynasty', [tid], `The ${name} dynasty`, recent[0]);
          recent.forEach((s, i) => write(club.dynasty!, s, i === 0 ? `${me} won the title.` : 'And won another.', then(s)));
          club.titles = recent;
        }
      } else if (club.dynasty && season - club.titles[club.titles.length - 1] >= R.dynastyFade) {
        write(club.dynasty, season, `${R.dynastyFade} seasons without a title. The run is over.`, [h]);
        close(club.dynasty, 'Over');
        club.dynasty = undefined;
        club.titles = [];
      }

      // Homegrown core
      const grown = h.homegrown ?? [];
      if (club.core) {
        const left = club.core.pids.filter((pid) => h.rosterPids.includes(pid));
        if (left.length <= 1) {
          write(club.core, season, 'The group has broken up.', [h], left);
          close(club.core, 'Broken up');
          club.core = undefined;
        } else {
          write(club.core, season, `${left.length} of them still together. ${me}: ${h.playoffResult}.`, [h], left);
        }
      } else {
        const together = grown.filter((pid) => club.lastCore.includes(pid));
        if (together.length >= R.coreSize) {
          club.core = open('core', [tid], `The ${name} homegrown core`, season - 1);
          write(club.core, season, `${together.length} players from ${me}’s own academy started two seasons running.`, [h], together);
        }
      }
      club.lastCore = grown;
    }

    // Rivalries: each pair once, from the side with the lower id
    for (const [tid, h] of entries) {
      for (const meeting of h.meetings ?? []) {
        const other = entries.get(meeting.tid);
        if (!other || meeting.tid < tid) continue;
        const key = `${tid}-${meeting.tid}`;
        const feud = rivalries.get(key) ?? { met: [] };
        rivalries.set(key, feud);
        feud.met.push(season);
        const [winner, loser] = meeting.won ? [tid, meeting.tid] : [meeting.tid, tid];
        const text = `${ab(winner)} put ${ab(loser)} out of the playoffs.`;
        if (feud.chapter?.open) {
          write(feud.chapter, season, text, [h, other]);
        } else if (within(feud.met, season, R.rivalryWindow).length >= R.rivalryMeetings) {
          const since = within(feud.met, season, R.rivalryWindow)[0];
          feud.chapter = open('rivalry', [tid, meeting.tid], `${team.get(tid)!.name} against ${team.get(meeting.tid)!.name}`, since);
          write(feud.chapter, season, `A ${nth(R.rivalryMeetings)} playoff meeting in ${R.rivalryWindow} seasons. ${text}`, [h, other]);
        }
      }
    }
    for (const feud of rivalries.values()) {
      if (feud.chapter?.open && season - feud.met[feud.met.length - 1] >= R.rivalryFade) {
        write(feud.chapter, season, `No playoff meeting in ${R.rivalryFade} seasons.`, []);
        close(feud.chapter, 'Cooled');
        feud.met = [];
      }
    }
  }
  return chapters;
}

/** Open chapters first, then the most recent. The user's club leads each group. */
export function sortedChapters(state: LeagueState, chapters = buildChapters(state)): Chapter[] {
  const mine = (c: Chapter) => (!state.settings.spectatorMode && c.tids.includes(state.userTid) ? 1 : 0);
  return [...chapters].sort((a, b) => Number(b.open) - Number(a.open) || mine(b) - mine(a) || b.to - a.to || b.from - a.from);
}

/** What is on the line when these two clubs meet in a final. */
export function finalStakes(state: LeagueState, pair: [number, number], chapters = buildChapters(state)): string[] {
  const team = (tid: number) => state.teams.find((t) => t.tid === tid);
  const ab = (tid: number) => team(tid)?.abbrev ?? '???';
  const lines: string[] = [];
  for (const c of chapters) {
    if (!c.open || !c.tids.every((tid) => pair.includes(tid))) continue;
    const tid = c.tids[0];
    const since = (team(tid)?.history ?? []).filter((h) => h.season >= c.from && h.season < state.season);
    if (c.kind === 'curse') {
      const lost = since.filter((h) => h.playoffResult === 'Finals').length;
      lines.push(`${ab(tid)} have lost ${lost} finals since S${c.from} without a title.`);
    } else if (c.kind === 'dynasty') {
      const won = since.filter((h) => h.playoffResult === 'Champion').length;
      lines.push(`${ab(tid)} are playing for title number ${won + 1} of their run.`);
    } else if (c.kind === 'drought') {
      lines.push(`${ab(tid)} are in a final after ${since.filter(missed).length} seasons outside the playoffs.`);
    } else if (c.kind === 'rivalry') {
      lines.push(`${ab(c.tids[0])} and ${ab(c.tids[1])} have history: playoff meetings since S${c.from}.`);
    }
  }
  return lines;
}
