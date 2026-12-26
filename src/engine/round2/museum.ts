import { LeagueState } from '../../types';
import { TRAITS } from '../traits';
import { userActive } from '../memories';
import { worldsPlace, worldsReward } from '../worldsFinish';
import { isSwiss } from '../worldsFormat';
import { starOf, worldsRevenge } from '../worldsStory';
import { r2 } from './state';

/** Everything the club's life has left behind, with empty cases for what hasn't happened yet. */

export interface Room {
  name: string;
  exhibits: { key: string; name: string; moment: string }[];
  cases: { id: string; label: string; filled: boolean }[];
}

/** Hype for filling a case, paid once. */
const CASE_HYPE = 0.01;

/** Each finished Worlds the club played in. */
function worldsTrips(state: LeagueState) {
  return (state.worldsHistory ?? []).flatMap((w) => {
    const me = w.participants.find((p) => p.tid === state.userTid);
    const place = me && worldsPlace(w, me.id);
    if (!me || !place) return [];
    const beaten = w.series.flatMap((s) => {
      const star = s.winnerId === me.id && w.participants.find((p) => p.star && [s.blueId, s.redId].includes(p.id));
      return star ? [`${starOf(star)?.ign} (${star.abbrev})`] : [];
    });
    const awards = w.awards?.five.filter((a) => a.clubId === me.id).map((a) => a.ign) ?? [];
    const revenge = worldsRevenge(state, w.season);
    const moment = [
      `${worldsReward(state, place, isSwiss(w)).label}.`,
      beaten.length > 0 && `Beat ${[...new Set(beaten)].join(' and ')}.`,
      awards.length > 0 && `All-Worlds: ${awards.join(', ')}.`,
      revenge && `Settled the score with ${revenge}.`,
    ];
    return [{ season: w.season, place, revenge, moment: moment.filter(Boolean).join(' ') }];
  });
}

export function museumRooms(state: LeagueState): Room[] {
  const tid = state.userTid;
  const team = state.teams.find((t) => t.tid === tid)!;
  const player = (pid: number) => state.players.find((p) => p.pid === pid);
  const mine = (pid: number) => player(pid)?.tid === tid || Boolean(player(pid)?.stats.some((s) => s.tid === tid));
  const shelf = state.heirlooms ?? [];
  const stored = state.r2?.stored ?? [];
  const letters = state.openedLetters ?? [];
  const banners = (state.dynasties ?? []).filter((d) => d.tid === tid);
  const numbers = team.retiredNumbers ?? [];
  const families = state.players.filter((p) => p.parentPid !== undefined && (mine(p.pid) || mine(p.parentPid!)));
  const titles = state.awards.filter((a) => a.championTid === tid);
  const speeches = (state.r2?.speeches ?? []).filter((s) => mine(s.pid));
  const schools = (state.r2?.schools ?? []).filter((s) => s.pids.some(mine));
  const famous = (state.r2?.famousPlays ?? []).filter((f) => f.tid === tid);
  const legacy = (state.r2?.legacyPlays ?? []).filter((l) => l.tid === tid);
  const roles = new Set(numbers.map((r) => player(r.pid)?.role)).size;
  const trips = worldsTrips(state);
  const box = (id: string, label: string, filled: boolean) => ({ id, label, filled });

  return [
    {
      name: 'Trophy room',
      exhibits: [
        ...titles.map((a) => ({ key: `t${a.season}`, name: `The ${a.season} trophy`, moment: `Champions in ${a.season}.` })),
        ...banners.map((b) => ({ key: `b${b.season}${b.tier}`, name: b.name, moment: `Raised in ${b.season}.` })),
      ],
      cases: [
        box('title', 'A first title', titles.length > 0),
        box('titles3', 'Three trophies', titles.length >= 3),
        box('repeat', 'Back-to-back trophies', titles.some((a) => titles.some((b) => b.season === a.season - 1))),
        box('banner', 'A dynasty banner', banners.length > 0),
      ],
    },
    {
      name: 'Worlds',
      exhibits: trips.map((t) => ({ key: `w${t.season}`, name: `Worlds ${t.season}`, moment: t.moment })),
      cases: [
        box('worlds', 'A first trip to Worlds', trips.length > 0),
        box('worldsLast8', 'A place in the last eight', trips.some((t) => t.place <= 8)),
        box('worldsFinal', 'A Worlds final', trips.some((t) => t.place <= 2)),
        box('worldsTitle', 'A Worlds title', trips.some((t) => t.place === 1)),
        box('worldsRevenge', 'The end of a club that once ended you', trips.some((t) => t.revenge)),
      ],
    },
    {
      name: 'Heirlooms',
      exhibits: [
        ...shelf.map((h) => ({
          key: h.id,
          name: h.name,
          moment: `Since ${h.season}. Carries ${TRAITS[h.trait].name}.${
            h.carriers.length ? ` Held by ${h.carriers.map((c) => c.ign).join(', ')}.` : ''
          }${h.scar ? ` Scarred in ${h.scar}.` : ''}${h.healed ? ` Made good in ${h.healed}.` : ''}`,
        })),
        ...stored.map((h) => ({
          key: h.id,
          name: h.name,
          moment: `Since ${h.season}, now behind glass.${h.carriers.length ? ` Held by ${h.carriers.join(', ')}.` : ''}`,
        })),
      ],
      cases: [
        box('heirloom', 'A first keepsake', shelf.length + stored.length > 0),
        box('passed', 'Something carried by three people', shelf.some((h) => h.carriers.length >= 3)),
        box('scar', 'Something that survived a lost final', shelf.some((h) => h.scar)),
        box('healed', 'A scar that became the best part', shelf.some((h) => h.healed)),
      ],
    },
    {
      name: 'Retired numbers',
      exhibits: numbers.map((r) => ({
        key: `n${r.number}`,
        name: `#${r.number} ${r.ign}`,
        moment: `Retired in ${r.season}.${state.r2?.peaceNumbers?.includes(r.number) ? ' The ghost is at rest.' : ''}`,
      })),
      cases: [
        box('number', 'A first retired number', numbers.length > 0),
        box('five', 'A number in every role', roles === 5),
        box('peace', 'A ghost at rest', Boolean(state.r2?.peaceNumbers?.length)),
      ],
    },
    {
      name: 'Letters and speeches',
      exhibits: [
        ...letters.map((l) => ({ key: `l${l.pid}-${l.season}`, name: `${l.ign}’s letter`, moment: `“${l.text}” Written ${l.written}. ${l.happened}` })),
        ...speeches.map((s) => ({ key: `s${s.pid}`, name: `${s.ign}’s speech, ${s.season}`, moment: s.text })),
      ],
      cases: [
        box('letter', 'A first opened letter', letters.length > 0),
        box('granted', 'A letter that came true', letters.some((l) => l.granted)),
        box('speech', 'A speech from the Hall of Fame', speeches.length > 0),
      ],
    },
    {
      name: 'Families and schools',
      exhibits: [
        ...families.map((c) => ({ key: `f${c.pid}`, name: `${player(c.parentPid!)?.ign} and ${c.ign}`, moment: 'Parent and child.' })),
        ...schools.map((s) => ({ key: `sc${s.root}`, name: s.name, moment: s.pids.map((id) => player(id)?.ign).filter(Boolean).join(', ') })),
      ],
      cases: [
        box('family', 'A parent and child who both wore your shirt', families.some((c) => mine(c.pid) && mine(c.parentPid!))),
        box('school', 'Three generations of one school', schools.length > 0),
        box('raised', 'A player you raised from twelve', state.players.some((p) => p.origin && mine(p.pid))),
      ],
    },
    {
      name: 'Plays',
      exhibits: [
        ...famous.map((f) => ({ key: `p${f.name}`, name: f.name, moment: `A play since ${f.season}.` })),
        ...legacy.map((l) => ({ key: `d${l.play}`, name: `The ${l.play}`, moment: `First run by ${l.from}, kept since ${l.season}.` })),
      ],
      cases: [
        box('duo', 'A duo of your own', state.players.some((p) => p.tid === tid && p.duo)),
        box('famous', 'A famous win', famous.length > 0),
        box('legacy', 'A play that outlived its players', legacy.length > 0),
      ],
    },
  ];
}

/** Pay a little hype for each case filled for the first time. Mutates the state. */
export function payCases(state: LeagueState): void {
  if (!userActive(state)) return;
  const paid = (r2(state).cases ??= []);
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  for (const c of museumRooms(state).flatMap((room) => room.cases)) {
    if (!c.filled || paid.includes(c.id)) continue;
    paid.push(c.id);
    team.hype = Math.min(1, team.hype + CASE_HYPE);
  }
}
