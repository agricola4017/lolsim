import { Player, PlaystyleId, Role, Team } from '../../types';
import {
  ACE, ARCHETYPE_KILL, BARON, BASE_TOWER, DIVE, DRAGON, DUO_PLAY, ELDER, FIRST_BLOOD, FIRST_TOWER, GANK, HERALD,
  INHIBITOR, INNER_TOWER, LANE_REPORT, NEXUS_TOWER, NICKNAMED, OLD, OUTER_TOWER, PICK, PREGAME, SOLO, SOUL, SPLIT_TOWER, STEAL,
  STYLE_MOMENTS,
  TAILS, TEAMFIGHT, TURNAROUND, VICTORY, YOUNG,
} from './lines';
import { createVoice, roll, Vars } from './text';

/** A starter as the booth sees them. */
export interface Caller {
  player: Player;
  role: Role;
  champ: { name: string };
}

export interface BoothInput {
  gid: number;
  season: number;
  blueTeam: Team;
  redTeam: Team;
  blueStarters: Player[];
  redStarters: Player[];
  playoffs: boolean;
  decider: boolean;
  foes?: Set<number>;
}

/** What made one kill notable, noted when it happened. */
export interface KillNote {
  /** Kills the victim had made since last dying. */
  ended: number;
  /** The killer's kills since last dying, this one included. */
  run: number;
  /** Times the killer has now taken down this victim tonight. */
  times: number;
  payback: boolean;
}

const HOT = 108;
const COLD = 92;
const form = (p: Player) => {
  const recent = p.recentImpact ?? [];
  return recent.length >= 3 ? recent.reduce((a, b) => a + b, 0) / recent.length : 100;
};
const gold = (v: number) => (Math.abs(v) >= 1000 ? `${(Math.abs(v) / 1000).toFixed(1)}k` : `${Math.round(Math.abs(v))}`);

/** The commentary for one match. It reads the players and never changes anything. */
export function createBooth(input: BoothInput) {
  const { gid, season, blueTeam, redTeam, blueStarters, redStarters, playoffs, decider, foes } = input;
  const say = createVoice(season, gid);
  const chance = (p: number, ...key: (string | number)[]) => roll(season, gid, ...key) < p;
  const streak = new Map<number, number>();
  const duels = new Map<string, number>();
  const used: Record<string, number> = {};
  const allow = (kind: string, max = 1) => {
    if ((used[kind] ?? 0) >= max) return false;
    used[kind] = (used[kind] ?? 0) + 1;
    return true;
  };

  const abbrevOf = (p: Player) => (blueStarters.includes(p) ? blueTeam : redTeam).abbrev;
  const otherAbbrev = (tid: number) => (tid === blueTeam.tid ? redTeam : blueTeam).abbrev;

  function record(killer: Caller, victim: Caller): KillNote {
    const k = killer.player.pid;
    const v = victim.player.pid;
    const ended = streak.get(v) ?? 0;
    streak.set(v, 0);
    const run = (streak.get(k) ?? 0) + 1;
    streak.set(k, run);
    const times = (duels.get(`${k}>${v}`) ?? 0) + 1;
    duels.set(`${k}>${v}`, times);
    return { ended, run, times, payback: times === 1 && duels.has(`${v}>${k}`) };
  }

  /** At most one extra sentence, for the most notable thing about a kill. */
  function tail(
    note: KillNote,
    killer: Caller,
    victim: Caller,
    helpers: Caller[],
    tid: number,
    behind: number,
    minute: number
  ): string {
    const k = killer.player;
    const v = victim.player;
    const vars: Vars = {
      k: k.ign, v: v.ign, kc: killer.champ.name, t: abbrevOf(k), o: otherAbbrev(tid), age: k.age,
    };
    const line = (pool: string[], extra: Vars = {}) => ` ${say(pool, { ...vars, ...extra })}`;
    const key = [minute, k.pid, v.pid];

    if (note.ended >= 3 && allow('shutdown', 2)) return line(TAILS.shutdown, { n: note.ended });
    if (note.times >= 3 && allow(`nemesis-${k.pid}`)) return line(TAILS.nemesis, { n: note.times });
    if (note.run === 5 && allow(`spree5-${k.pid}`)) return line(TAILS.spree5, { n: note.run });
    if (note.run === 3 && allow(`spree3-${k.pid}`)) return line(TAILS.spree3);
    const partner = helpers.find((h) => k.duo?.pid === h.player.pid);
    if (partner && chance(0.55, 'duo', ...key) && allow('duo', 2)) {
      return line(TAILS.duo, { h: partner.player.ign });
    }
    if (behind >= 3000 && minute >= 14 && chance(0.4, 'back', ...key) && allow('comeback', 2)) return line(TAILS.comeback);
    if (foes?.has(k.pid) && chance(0.7, 'foe', ...key) && allow(`foe-${k.pid}`)) return line(TAILS.foe);
    if (k.epithet && chance(0.6, 'nick', ...key) && allow(`nick-${k.pid}`)) return line(NICKNAMED, { nick: k.epithet.name });
    if (v.ratings.ovr - k.ratings.ovr >= 10 && chance(0.5, 'upset', ...key) && allow('upset')) return line(TAILS.upset);
    if (k.signature?.champ === killer.champ.name && chance(0.5, 'sig', ...key) && allow(`sig-${k.pid}`)) {
      return line(TAILS.signature);
    }
    if (note.payback && chance(0.35, 'payback', ...key) && allow('payback', 2)) return line(TAILS.payback);
    if (k.age <= 18 && chance(0.4, 'young', ...key) && allow('young')) return line(YOUNG);
    if (k.age >= 28 && chance(0.4, 'old', ...key) && allow('old')) return line(OLD);
    if (chance(0.28, 'arch', ...key) && allow('arch', 4) && allow(`arch-${k.pid}`)) {
      return line(ARCHETYPE_KILL[k.archetype] ?? ARCHETYPE_KILL.mercenary);
    }
    return '';
  }

  return {
    record,
    tail,

    firstBlood(kind: keyof typeof FIRST_BLOOD, killer: Caller, victim: Caller, tid: number): string {
      return `FIRST BLOOD! ${say(FIRST_BLOOD[kind], {
        k: killer.player.ign, v: victim.player.ign, kc: killer.champ.name, vc: victim.champ.name,
        t: abbrevOf(killer.player), o: otherAbbrev(tid),
      })}`;
    },

    /** A kill that isn't first blood: a solo, or a gank, dive or pick. */
    kill(kind: string, killer: Caller, victim: Caller, jungler: Caller | undefined): string {
      const vars: Vars = {
        k: killer.player.ign, v: victim.player.ign, kc: killer.champ.name, vc: victim.champ.name,
        t: abbrevOf(killer.player), j: jungler?.player.ign ?? '',
      };
      if (kind === 'solo') return `Solo kill! ${say(SOLO, vars)}`;
      const gank = kind === 'gank' && jungler;
      const pool = gank ? GANK : kind === 'dive' ? DIVE : PICK;
      // A jungler who took the kill can't also be the one who set it up
      return say(gank && jungler === killer ? GANK.filter((l) => !l.includes('{j}')) : pool, vars);
    },

    teamfight(tid: number, killer: Caller, killed: number, traded: number, ace: boolean): string {
      return say(ace ? ACE : TEAMFIGHT, {
        t: abbrevOf(killer.player), o: otherAbbrev(tid), k: killer.player.ign, kc: killer.champ.name,
        score: `${killed}-${traded}`,
      });
    },

    herald: (team: Team, jungler: Caller | undefined) =>
      say(jungler ? HERALD : HERALD.filter((l) => !l.includes('{j}')), {
        t: team.abbrev, o: otherAbbrev(team.tid), j: jungler?.player.ign ?? '',
      }),

    dragon(team: Team, jungler: Caller | undefined, n: number): string {
      const pool = n >= 5 ? ELDER : n === 4 ? SOUL : DRAGON;
      return say(jungler ? pool : pool.filter((l) => !l.includes('{j}')), {
        t: team.abbrev, o: otherAbbrev(team.tid), j: jungler?.player.ign ?? '', n,
      });
    },

    baron: (team: Team, jungler: Caller | undefined) =>
      say(jungler ? BARON : BARON.filter((l) => !l.includes('{j}')), {
        t: team.abbrev, o: otherAbbrev(team.tid), j: jungler?.player.ign ?? '',
      }),

    steal: (thief: Caller, from: Team) => say(STEAL, { thief: thief.player.ign, c: thief.champ.name, t: from.abbrev }),

    tower(team: Team, kind: 'first' | 'outer' | 'inner' | 'base' | 'inhibitor' | 'nexus', towers: number): string {
      const pool = {
        first: FIRST_TOWER, outer: OUTER_TOWER, inner: INNER_TOWER, base: BASE_TOWER, inhibitor: INHIBITOR, nexus: NEXUS_TOWER,
      }[kind];
      return say(pool, { t: team.abbrev, o: otherAbbrev(team.tid), n: towers });
    },

    /** The first time a player's style shows in a match. `other` is the teammate they saved. */
    style: (id: PlaystyleId, who: Caller, team: Team, other?: Caller) =>
      say(STYLE_MOMENTS[id], {
        p: who.player.ign, c: who.champ.name, t: team.abbrev, o: otherAbbrev(team.tid), m: other?.player.ign ?? '',
      }),

    split: (who: Caller, team: Team) =>
      say(SPLIT_TOWER, { p: who.player.ign, c: who.champ.name, t: team.abbrev, o: otherAbbrev(team.tid) }),

    duoPlay: (team: Team, a: Player, b: Player) =>
      say(DUO_PLAY, { a: a.ign, b: b.ign, play: a.duo!.play, t: team.abbrev, o: otherAbbrev(team.tid) }),

    /** `behind` is the most gold the winners ever trailed by. */
    victory(team: Team, minute: number, behind: number): string {
      const pool =
        behind >= 3000 ? VICTORY.comeback : minute <= 30 && behind <= 1500 ? VICTORY.stomp : minute >= 36 ? VICTORY.long : VICTORY.even;
      return say(pool, { team: team.name, m: minute });
    },

    /** One line about what is at stake before the match starts. */
    pregame(): string {
      const options: { weight: number; pool: string[]; vars: Vars }[] = [];
      const base: Vars = { t: blueTeam.abbrev, o: redTeam.abbrev };
      const add = (weight: number, pool: string[], vars: Vars = {}) => options.push({ weight, pool, vars: { ...base, ...vars } });
      if (decider) add(20, PREGAME.decider);
      else if (playoffs) add(3, PREGAME.playoff);

      const duoOf = (five: Player[]) => {
        for (const a of five) {
          const b = a.duo && five.find((p) => p.pid === a.duo!.pid);
          if (b) return [a, b] as const;
        }
        return undefined;
      };
      const [blueDuo, redDuo] = [duoOf(blueStarters), duoOf(redStarters)];
      if (blueDuo && redDuo) {
        add(6, PREGAME.duoBoth, {
          a: blueDuo[0].ign, b: blueDuo[1].ign, c: redDuo[0].ign, d: redDuo[1].ign,
        });
      } else if (blueDuo || redDuo) {
        const duo = (blueDuo ?? redDuo)!;
        const mine = blueDuo ? blueTeam : redTeam;
        add(3, PREGAME.duo, { a: duo[0].ign, b: duo[1].ign, t: mine.abbrev, o: otherAbbrev(mine.tid) });
      }

      const everyone = [...blueStarters, ...redStarters];
      const returning = everyone.find((p) => foes?.has(p.pid));
      if (returning) {
        add(4, PREGAME.revenge, { a: returning.ign, o: blueStarters.includes(returning) ? redTeam.abbrev : blueTeam.abbrev });
      }
      for (let i = 0; i < 5; i++) {
        const [a, b] = [blueStarters[i], redStarters[i]];
        if (!a || !b) continue;
        if (a.ratings.ovr >= 62 && b.ratings.ovr >= 62) add(3, PREGAME.stars, { a: a.ign, b: b.ign, role: a.role });
        else if (a.age <= 19 && b.age <= 19) add(1, PREGAME.kids, { a: a.ign, b: b.ign, role: a.role });
      }
      const hottest = [...everyone].sort((a, b) => form(b) - form(a))[0];
      if (hottest && form(hottest) >= HOT) add(2, PREGAME.hot, { a: hottest.ign });
      const coldest = [...everyone].sort((a, b) => form(a) - form(b))[0];
      if (coldest && form(coldest) <= COLD) add(1, PREGAME.cold, { a: coldest.ign });
      add(2, PREGAME.plain);

      let at = roll(season, gid, 'pregame') * options.reduce((n, o) => n + o.weight, 0);
      const chosen = options.find((o) => (at -= o.weight) < 0) ?? options[options.length - 1];
      return say(chosen.pool, chosen.vars);
    },

    /** The lanes at 15 minutes, told about half the time. `diffs` is blue minus red, top to support. */
    laneReport(diffs: number[]): { text: string; blue: boolean } | { text: string; blue?: undefined } | undefined {
      if (!chance(0.55, 'lanes')) return undefined;
      let best = 0;
      for (let i = 1; i < 5; i++) if (Math.abs(diffs[i]) > Math.abs(diffs[best])) best = i;
      if (Math.abs(diffs[best]) < 350) return { text: say(LANE_REPORT.even) };
      if (Math.abs(diffs[best]) < 900) return undefined;
      const blue = diffs[best] > 0;
      const [a, b] = blue ? [blueStarters[best], redStarters[best]] : [redStarters[best], blueStarters[best]];
      return { text: say(LANE_REPORT.lead, { a: a.ign, b: b.ign, g: gold(diffs[best]) }), blue };
    },

    turnaround: (team: Team, deficit: number) =>
      say(TURNAROUND, { t: team.abbrev, o: otherAbbrev(team.tid), g: gold(deficit) }),
  };
}
