import { LeagueState, OwnerType, Player, Team, TimelineEvent, TradeOffer } from '../../types';
import { cloneState } from '../cloneState';
import { feeling, remember, userActive } from '../memories';
import { ANALYSTS } from '../analysts';
import { LEGENDS } from '../legends';
import { hashText, r2 } from './state';

/** Small upgrades that make the older features notice each other. */

const say = (state: LeagueState, id: string, text: string, pids?: number[], type: TimelineEvent['type'] = 'league') => {
  if (state.events.some((e) => e.id === id)) return;
  const ev: TimelineEvent = { id, season: state.season, day: state.day, type, text, pids };
  state.events.push(ev);
  for (const p of state.players) if (pids?.includes(p.pid)) p.storyline.push(ev);
};

const userTeam = (state: LeagueState) => state.teams.find((t) => t.tid === state.userTid)!;

// Academy classes

/** Kids who turn up in the same year are a class for life. */
export function tagClasses(state: LeagueState): void {
  const classOf = (r2(state).classOf ??= {});
  for (const p of state.players) {
    if (p.age <= 19 && p.tid !== -2 && classOf[p.pid] === undefined) classOf[p.pid] = state.season;
  }
}

export const sameClass = (state: LeagueState, a: number, b: number) => {
  const c = state.r2?.classOf;
  return c?.[a] !== undefined && c[a] === c[b];
};

export function classmates(state: LeagueState, pid: number): Player[] {
  const year = state.r2?.classOf?.[pid];
  if (year === undefined) return [];
  return state.players.filter((p) => p.pid !== pid && state.r2!.classOf![p.pid] === year && p.peakOvr >= 55);
}

const CLASS_MENTIONS = 2;

/** Mention a class when one of the user's classmates wins something, at most twice a season. */
export function classNews(state: LeagueState, championTid: number): void {
  const classOf = state.r2?.classOf;
  if (!classOf) return;
  const mine = new Set(state.players.filter((p) => p.tid === state.userTid).map((p) => classOf[p.pid]));
  const winners = state.players.filter(
    (p) =>
      classOf[p.pid] !== undefined &&
      mine.has(classOf[p.pid]) &&
      (p.tid === championTid || p.awards.some((a) => a.season === state.season && /MVP|1st Team/.test(a.type)))
  );
  for (const p of winners.slice(0, CLASS_MENTIONS)) {
    const how = p.tid === championTid ? 'a champion' : 'a star of the season';
    say(state, `class-${state.season}-${p.pid}`, `The class of ${classOf[p.pid]} has ${how}: ${p.ign}.`, [p.pid], 'feat');
  }
}

// Analyst bets

export function placeBet(state: LeagueState, analyst: string): LeagueState {
  const preview = state.seasonPreviews?.find((p) => p.season === state.season);
  const pick = preview?.analysts.find((a) => a.id === analyst);
  if (!pick || pick.championTid === state.userTid || state.r2?.bet?.season === state.season || state.day > 0) return state;
  const next = cloneState(state);
  r2(next).bet = { season: next.season, analyst, tid: pick.championTid };
  return next;
}

/** The bet is won when your club finishes higher than the club they picked to win. */
export function settleBet(state: LeagueState, championTid: number, runnerUpTid: number, places: number[]): void {
  const bet = state.r2?.bet;
  if (!bet || bet.season !== state.season || bet.result) return;
  const who = ANALYSTS.find((a) => a.id === bet.analyst)?.name ?? 'The analyst';
  // The final decides the top two, then the table
  const rank = (tid: number) => (tid === championTid ? 0 : tid === runnerUpTid ? 1 : 2 + places.indexOf(tid));
  if (rank(state.userTid) > rank(bet.tid)) {
    bet.result = `${who} wins the bet, and will mention it.`;
    return;
  }
  const wins = (r2(state).betWins ??= {});
  wins[bet.analyst] = (wins[bet.analyst] ?? 0) + 1;
  bet.result =
    wins[bet.analyst] >= 3
      ? `${who}, on air: “I have been wrong about this club three times. I’m backing them from now on.”`
      : `${who}, on air: “Fine. I said it wouldn’t happen, and it did.”`;
  const team = userTeam(state);
  team.hype = Math.min(1, team.hype + (wins[bet.analyst] >= 3 ? 0.06 : 0.02));
  say(state, `bet-${state.season}`, bet.result);
}

// A rival manager who remembers

const MANAGERS = ['Dana Okafor', 'Ruben Vance', 'Mei Sato', 'Ilse Brandt', 'Teo Marquez', 'Priya Nair', 'Anton Weir', 'Yuna Park'];
/** Gaining this share more value than you gave counts as winning a trade. */
const LOPSIDED = 1.15;

export function openRivalGm(state: LeagueState): void {
  if (!userActive(state)) return;
  const others = state.teams.filter((t) => t.tid !== state.userTid);
  const gm = r2(state).rivalGm;
  if (!gm) {
    const roll = hashText(`${state.name}-${state.userTid}`);
    r2(state).rivalGm = { name: MANAGERS[roll % MANAGERS.length], tid: others[roll % others.length].tid, grudge: 0, refusals: 0 };
    return;
  }
  const finish = (t: Team) => t.history.find((h) => h.season === state.season - 1)?.wins ?? 0;
  const team = others.find((t) => t.tid === gm.tid);
  const last = state.teams.every((t) => !team || finish(t) >= finish(team)) && state.season > 0 && team?.history.length;
  if (gm.checked === state.season) return;
  gm.checked = state.season;
  gm.refusals = gm.grudge;
  if (!team || last) {
    const roll = hashText(`${gm.name}-${state.season}`);
    const open = others.filter((t) => t.tid !== gm.tid);
    const next = open[roll % open.length];
    gm.tid = next.tid;
    say(state, `gm-${state.season}`, `${gm.name} was let go, and now runs ${next.name}.${gm.grudge ? ' They have not forgotten you.' : ''}`);
  }
}

/** After a trade: did the user get much the better of the rival manager? */
export function noteTrade(state: LeagueState, otherTid: number, got: number, gave: number): void {
  const gm = state.r2?.rivalGm;
  if (!gm || gm.tid !== otherTid || got < gave * LOPSIDED) return;
  gm.grudge = Math.min(3, gm.grudge + 1);
  gm.refusals += 1;
  say(state, `gm-grudge-${state.season}-${gm.grudge}`, `${gm.name} knows they lost that trade, and will be coming for your players.`);
}

/** A manager with a grudge turns down one fair trade for each time they lost. Mutates the state. */
export function gmRefuses(state: LeagueState, otherTid: number): string | undefined {
  const gm = state.r2?.rivalGm;
  if (!gm || gm.tid !== otherTid || gm.refusals <= 0) return undefined;
  gm.refusals -= 1;
  return `${gm.name} reads the offer, remembers the last one, and says no.`;
}

/** A manager with a grudge keeps calling about your best player. */
export function gmComesCalling(state: LeagueState): void {
  const gm = state.r2?.rivalGm;
  if (!gm?.grudge || !userActive(state)) return;
  const mine = state.players
    .filter((p) => p.tid === state.userTid)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  for (const want of mine.slice(0, 2)) {
    const give = state.players
      .filter((p) => p.tid === gm.tid && p.role === want.role && p.ratings.ovr >= want.ratings.ovr - 8)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
    if (!give) continue;
    const offer: TradeOffer = {
      id: `gm-${state.season}-${state.day}`,
      fromTid: gm.tid,
      gives: [give.pid],
      wants: [want.pid],
      season: state.season,
      day: state.day,
    };
    state.tradeOffers = [offer, ...(state.tradeOffers ?? []).filter((o) => !o.wants.includes(want.pid))];
    return;
  }
}

// Patches named after players

export function namePatch(state: LeagueState): void {
  // The patch lists the most weakened champion first
  const champ = state.meta?.nerfed?.[0];
  if (!champ) return;
  const record = (pid: number) => {
    let games = 0;
    let wins = 0;
    for (const g of state.games) {
      if (g.season !== state.season) continue;
      for (const box of [g.blue, g.red]) {
        if (!box.players.some((b) => b.pid === pid && b.champName === champ)) continue;
        games += 1;
        wins += box.won ? 1 : 0;
      }
    }
    return { games, wins };
  };
  const star = state.players.find((p) => {
    if (p.tid !== state.userTid || p.signature?.champ !== champ) return false;
    const { games, wins } = record(p.pid);
    return games >= 10 && wins >= games * 0.6;
  });
  if (!star) return;
  say(state, `patchname-${state.season}`, `They are calling it “The ${star.ign} Patch”. ${champ} was weakened because of one player.`, [star.pid], 'feat');
  star.happiness = Math.min(100, (star.happiness ?? 65) + 6);
  remember(state, star, { id: `patch-${state.season}`, good: true, weight: 1, text: `They named a patch after me while I played for you (${state.season}).` });
}

// Hall of Fame speeches

export function speak(state: LeagueState, p: Player): void {
  // Players only keep memories of the user's club, so only its own give speeches
  if (!p.hof || !userActive(state) || !p.stats.some((s) => s.tid === state.userTid)) return;
  const nameOf = (pid?: number) => state.players.find((x) => x.pid === pid)?.ign;
  const mentor = state.rivalryTracker?.mentorHistory?.find((m) => m.menteePid === p.pid)?.mentorPid;
  const strongest = [...(p.memories ?? [])].filter((m) => m.tid === state.userTid).sort((a, b) => b.weight - a.weight)[0];
  const lines = ['“Thank you.'];
  if (nameOf(mentor)) lines.push(`${nameOf(mentor)}, you taught me what this job is.`);
  if (p.duo) lines.push(`${p.duo.ign}, half of this is yours.`);
  if (strongest) lines.push(`And to my old manager: ${strongest.good ? 'I still think about this.' : 'I haven’t forgotten.'} ${strongest.text}`);
  const list = (r2(state).speeches ??= []);
  if (!list.some((s) => s.pid === p.pid)) list.push({ pid: p.pid, ign: p.ign, season: state.season, text: `${lines.join(' ')}”` });
  if (list.length > 40) list.shift();
}

// Schools of play

export const inSchool = (state: LeagueState, pid: number) => Boolean(state.r2?.schools?.some((s) => s.pids.includes(pid)));

/** Three generations of teacher and student become a school. */
export function openSchools(state: LeagueState): void {
  const links = state.r2?.taught ?? [];
  const students = (pid: number) => links.filter((l) => l.mentorPid === pid && l.menteePid !== pid).map((l) => l.menteePid);
  const schools = (r2(state).schools ??= []);
  for (const { mentorPid: root } of links) {
    const second = students(root);
    const third = second.flatMap(students).filter((pid) => pid !== root);
    if (third.length === 0) continue;
    const pids = [...new Set([root, ...second, ...third, ...third.flatMap(students)])];
    const known = schools.find((s) => s.root === root || s.pids.includes(root));
    if (known) {
      known.pids = [...new Set([...known.pids, ...pids])];
      continue;
    }
    const founder = state.players.find((p) => p.pid === root);
    if (!founder) continue;
    const name = `The ${founder.ign} school`;
    schools.push({ root, name, season: state.season, pids });
    say(state, `school-${root}`, `${name} is a thing now: three generations taught by one another.`, pids, 'mentor');
  }
}

/** Remember a lesson that worked. */
export function noteLesson(state: LeagueState, mentorPid: number, menteePid: number): void {
  const list = (r2(state).taught ??= []);
  if (!list.some((l) => l.mentorPid === mentorPid && l.menteePid === menteePid)) list.push({ mentorPid, menteePid });
  if (list.length > 200) list.shift();
}

// Dynasties as boss fights

const MAX_LESSONS = 3;
const DYNASTY_MEMORY = 5;

export const isDynasty = (state: LeagueState, tid: number) =>
  Boolean(state.dynasties?.some((d) => d.tid === tid && d.season > state.season - DYNASTY_MEMORY));

/** Losing a series to a dynasty shows you something about how to beat it. */
export function learnFromLoss(state: LeagueState, winnerTid: number, loserTid: number): void {
  if (!userActive(state) || loserTid !== state.userTid || !isDynasty(state, winnerTid)) return;
  const lessons = (r2(state).lessons ??= {});
  const count = Math.min(MAX_LESSONS, (lessons[winnerTid]?.count ?? 0) + 1);
  const pids = state.players.filter((p) => p.tid === winnerTid && p.rosterSlot < 5).map((p) => p.pid);
  lessons[winnerTid] = { count, pids };
  const team = state.teams.find((t) => t.tid === winnerTid)!;
  say(state, `lesson-${state.season}-${winnerTid}-${count}`, `Losing to the ${team.mascot || team.abbrev} dynasty showed your staff a weakness. You are +${count} against them.`);
}

/** The edge learned against a dynasty: a point goes for every two starters it replaces. */
export function lessonEdge(state: LeagueState, tid: number): number {
  const lesson = state.r2?.lessons?.[tid];
  if (!lesson) return 0;
  const still = state.players.filter((p) => p.tid === tid && lesson.pids.includes(p.pid)).length;
  return Math.max(0, lesson.count - Math.floor((lesson.pids.length - still) / 2));
}

// Owners who hand the club on

const HEIRS = ['Ada', 'Bruno', 'Cleo', 'Dario', 'Esme', 'Felix', 'Greta', 'Hugo', 'Ines', 'Jonas'];
const TYPES: OwnerType[] = ['youth', 'showman', 'accountant', 'win_now'];

export function ageOwner(state: LeagueState): void {
  const owner = state.owner;
  if (!owner || !userActive(state)) return;
  const roll = hashText(`${state.name}-${state.season}`);
  const reign = (r2(state).owner ??= { since: state.season, name: 'the owner', reign: 12 + (roll % 9) });
  if (state.season - reign.since < reign.reign) return;
  const name = HEIRS[roll % HEIRS.length];
  const others = TYPES.filter((t) => t !== owner.type);
  owner.type = others[roll % others.length];
  owner.security = Math.round((owner.security + 60) / 2);
  r2(state).owner = { since: state.season, name, reign: 12 + ((roll >>> 7) % 9) };
  say(state, `heir-${state.season}`, `The owner has handed the club to ${name}, who sees things differently.`);
}

// Children remember how you treated their parent

export function childRemembers(state: LeagueState, rookiePids: number[]): void {
  if (!userActive(state)) return;
  for (const child of state.players.filter((p) => rookiePids.includes(p.pid) && p.parentPid !== undefined)) {
    const parent = state.players.find((p) => p.pid === child.parentPid);
    if (!parent) continue;
    const mood = feeling(parent, state.userTid);
    if (mood <= -3) {
      child.refusesTid = state.userTid;
      remember(state, child, { id: `raised-${child.pid}`, good: false, weight: 3, text: `${parent.ign} told me how you treated them.` });
      say(state, `refuse-${child.pid}`, `${child.ign} says they will never play for you.`, [child.pid]);
    } else if (mood >= 3) {
      remember(state, child, { id: `raised-${child.pid}`, good: true, weight: 2, text: `${parent.ign} always said you treated them right.` });
    }
  }
}

// The kid in the crowd

const KIDS = ['Pip', 'Juno', 'Nico', 'Lumi', 'Ren', 'Sunny', 'Kiko', 'Milo', 'Tavi', 'Wren'];
const KID_MOMENTS = 5;
export const KID_SEASONS = 5;

/** A big moment of the user's: the kid is there. A kid first appears at a final. */
export function kidSees(state: LeagueState, moment: string, isFinal = false): void {
  if (!userActive(state)) return;
  let kid = r2(state).crowdKid;
  if (!kid) {
    if (!isFinal) return;
    const name = KIDS[hashText(`${state.name}-${state.season}`) % KIDS.length];
    kid = r2(state).crowdKid = { name, since: state.season, moments: [], seen: [] };
  }
  if (kid.moments.length >= KID_MOMENTS || kid.seen.includes(state.season)) return;
  kid.seen.push(state.season);
  kid.moments.push(`${state.season}: ${moment}`);
}

export const kidReady = (state: LeagueState) => {
  const kid = state.r2?.crowdKid;
  return kid && state.season - kid.since >= KID_SEASONS ? kid : undefined;
};

/** Once the Origin Run has made its prospect, it was the kid all along. Mutates the state. */
export function kidGrowsUp(state: LeagueState): void {
  const kid = kidReady(state);
  const p = state.players.find((x) => x.pid === state.originRun?.pid);
  if (!kid || !p?.origin || p.origin.season !== state.season) return;
  // A name the user chose wins over the one from the crowd
  if (!state.originRun!.build?.ign?.trim() && !state.players.some((x) => x.ign === kid.name)) p.ign = kid.name;
  p.origin.story = [...kid.moments.map((m) => `In the crowd, ${m}`), ...p.origin.story];
  say(state, `kid-${p.pid}`, `The kid who was always in your crowd is in this draft: ${p.ign}.`, [p.pid], 'feat');
  delete r2(state).crowdKid;
}

// Heirlooms that have been through it

export function scarHeirlooms(state: LeagueState, championTid: number, runnerUpTid: number): void {
  if (!userActive(state)) return;
  for (const h of state.heirlooms ?? []) {
    if (h.holder === undefined) continue;
    if (runnerUpTid === state.userTid && !h.scar) {
      h.scar = state.season;
      say(state, `scar-${h.id}`, `${h.name} came out of that lost final with a scar.`);
    } else if (championTid === state.userTid && h.scar && !h.healed) {
      h.healed = state.season;
      say(state, `healed-${h.id}`, `${h.name}: the scar from ${h.scar} is now the best part of its story.`, undefined, 'feat');
    }
  }
}

// Written history beside yours

export interface SeasonRow {
  season: number;
  written: string[];
  happened: string[];
}

/** Season by season: what was written, and what happened. */
export function historyCompare(state: LeagueState): SeasonRow[] {
  const rows: SeasonRow[] = [];
  const first = Math.min(...LEGENDS.map((l) => l.from));
  for (let season = first; season <= state.season; season++) {
    const written = [
      ...LEGENDS.filter((l) => l.from === season).map((l) => `${l.ign} arrives at ${l.club}. ${l.arc}.`),
      ...LEGENDS.flatMap((l) => (l.moves ?? []).filter((m) => m.season === season).map((m) => `${l.ign} moves to ${m.club}.`)),
    ];
    const champion = state.teams.find((t) => t.tid === state.awards.find((a) => a.season === season)?.championTid);
    const happened = champion ? [`${champion.abbrev} won the title.`] : [];
    for (const l of LEGENDS) {
      if (l.from !== season && !l.moves?.some((m) => m.season === season)) continue;
      const p = state.players.find((x) => x.legend === l.id);
      const tid = p?.stats.find((s) => s.season === season)?.tid ?? (season === state.season ? p?.tid : undefined);
      const team = state.teams.find((t) => t.tid === tid);
      happened.push(team ? `${l.ign} played for ${team.abbrev}.` : `${l.ign} did not play.`);
    }
    if (written.length || happened.length) rows.push({ season, written, happened });
  }
  return rows;
}
