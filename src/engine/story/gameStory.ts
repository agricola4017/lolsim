import { GamePlayerBox, GameRecord, GameTeamBox, LeagueState, PlayByPlayEvent, Player } from '../../types';
import { getGameVerdict } from '../gameTags';
import { comboOf } from './combos';
import { nicknameOf } from './nicknames';
import { createVoice, roll, Vars } from './text';

/** The short read on a finished match: a headline and up to three things worth knowing. */

export interface GameStory {
  headline: string;
  lines: { kind: 'hero' | 'turn' | 'plot'; text: string; pid?: number }[];
}

export const HEADLINES: Record<string, string[]> = {
  comeback: [
    '{w} rise from the dead', '{w} steal it back', 'The {l} lead that wasn’t enough', '{w} refuse to lose', 'Great escape for {w}',
    '{l} let it slip', 'From the brink', '{w} flip the script', 'Never count out {w}', '{l} will be seeing this one in their sleep',
    'The comeback is complete', '{w} find a way', 'Heartbreak for {l}', '{w} turn defeat inside out',
  ],
  stomp: [
    '{w} run riot', 'No contest', '{w} steamroll {l}', 'One-way traffic from {w}', '{l} never got started', '{w} send a message',
    'Clinical from {w}', '{w} leave no doubt', 'A long walk home for {l}', '{w} make it look easy', 'Flattened', '{w} at full power',
    '{l} run into a wall', 'Scrim-bot stuff from {w}',
  ],
  slog: [
    '{w} win the war of attrition', 'Last one standing: {w}', 'A marathon goes to {w}', '{w} outlast {l}', 'Siege broken at last',
    'The long night belongs to {w}', '{l} finally crack', 'Endurance test passed', '{w} grind it out', 'Forty minutes of nerves',
  ],
  backforth: [
    '{w} edge a see-saw classic', 'Punch for punch, {w} last', '{w} survive the swings', 'A wild one goes to {w}', 'Chaos favors {w}',
    'Neither side would let go', '{w} get the last word', 'Instant classic for {w}', '{l} blink last', 'Rollercoaster on the Rift',
  ],
  close: [
    '{w} by a whisker', '{w} squeak past {l}', 'Fine margins favor {w}', '{w} hold their nerve', 'So close for {l}', 'One play in it',
    '{w} scrape through', 'A coin flip lands {w}',
  ],
  steady: [
    '{w} take care of business', '{w} keep {l} at arm’s length', 'Composed from {w}', '{w} control the tempo', 'Professional work by {w}',
    '{w} never let go', '{w} build it brick by brick', 'A tidy one for {w}', '{w} manage it beautifully', '{l} can’t find a way in',
  ],
  decider: [
    '{w} survive the decider', 'Game five belongs to {w}', '{w} win the one that mattered', 'Season over for {l}', '{w} when it counted',
    'Silver scrapes, {w} smiles',
  ],
  upset: ['{w} shock {l}', 'Upset! {w} bring down {l}', 'Nobody told {w} they were underdogs', '{w} tear up the predictions', 'The desk did not see {w} coming'],
  sweep: ['{w} sweep {l} aside', 'Brooms out for {w}', 'Three and done: {w}', '{w} don’t drop a game'],
};

export const HERO = {
  perfect: [
    '{p} never died: {kda} on {c}.',
    'Flawless from {p}, {kda} on {c}.',
    '{p} on {c} was a ghost: {kda}.',
    'Not one death for {p} in a {kda} showing.',
  ],
  monster: [
    '{p} went {kda} on {c} and took over.',
    '{c} in {p}’s hands: {kda}. Enough said.',
    'This was {p}’s game, {kda} on {c}.',
    '{p} carried the night with {kda}.',
    '{p} was unplayable, finishing {kda}.',
    '{o} had no answer for {p}’s {c}: {kda}.',
  ],
  damage: [
    '{p} dealt {share}% of the damage.',
    '{share}% of the team’s damage came from {p}.',
    '{p} was the artillery: {share}% of damage on {c}.',
    'Point {p} at it and it died: {share}% of damage.',
  ],
  playmaker: [
    '{p} was in {kp}% of the kills from {role}.',
    '{p} made it all happen: {kp}% kill share on {c}.',
    'Everything ran through {p}, part of {kp}% of kills.',
    '{p} did the unglamorous work and it won.',
  ],
  vision: [
    '{p} lit up the map with {wards} wards.',
    '{o} could not move unseen: {wards} wards from {p}.',
    '{p} won the dark war, {wards} wards placed.',
  ],
  thief: [
    '{p} stole {steals} objective{s} out from under {o}.',
    'Sticky fingers: {steals} steal{s} by {p}.',
    '{p} won the smite that mattered.',
  ],
  steady: [
    '{p} was the best on the Rift, {kda} on {c}.',
    'Player of the game: {p}, {kda}.',
    '{p} set the standard with {kda} on {c}.',
    '{p} did a bit of everything for {w}.',
  ],
};

export const ARCHETYPE_HERO: Record<string, string> = {
  exciting_newbie: 'The youngster', high_iq_vet: 'The old head', late_bloomer: 'The late bloomer', lane_bully: 'The lane bully',
  teamfight_carry: 'The carry', mechanical_prodigy: 'The prodigy', shotcaller: 'The shotcaller', mercenary: 'The hired gun',
};

export const TURN: Record<string, string[]> = {
  teamfight: ['The fight at {m}m broke it open.', 'It turned on the {m}m teamfight.', '{t} won it at {m}m, in one 5v5.', 'Circle minute {m}: that fight was the game.'],
  baron: ['Baron at {m}m tipped it.', 'The {m}m Nashor was the hinge.', '{t} took Baron at {m}m and never gave it back.', 'Everything changed with the {m}m Baron.'],
  dragon: ['The dragon at {m}m swung it.', '{t}’s drake at {m}m was the pivot.', 'It tilted at the {m}m dragon pit.'],
  kill: ['A single pick at {m}m opened the door.', 'One catch at {m}m did the damage.', 'The {m}m kill started the slide.'],
  first_blood: ['First blood set the tone and it held.', '{t} never gave back what they took at {m}m.'],
  tower: ['The {m}m siege cracked it.', 'Once that turret fell at {m}m, the map was {t}’s.'],
  inhibitor: ['The {m}m inhibitor left no way back.'],
  herald: ['The Herald at {m}m got things rolling.'],
};

export const PLOT = {
  duo: [
    '{a} and {b}, “{combo}”, combined for {n} takedowns.',
    '“{combo}” clicked: {n} takedowns from {a} and {b}.',
    '{a}–{b} ran the show with {n} between them.',
  ],
  revenge: [
    '{p} beat a former team.',
    'Sweet one for {p} against an old club.',
    '{p} reminded {o} what they gave up.',
  ],
  sour: [
    '{p} lost the reunion with an old club.',
    'No homecoming joy for {p}.',
    '{o} got the better of an old friend in {p}.',
  ],
  brave: [
    '{p} deserved better: {kda} in a loss.',
    '{o} had {p} ({kda}) and not much else.',
    '{p} fought alone at {kda}.',
    'Don’t blame {p}, who went {kda}.',
  ],
  lane: [
    '{a} crushed {b} in lane, +{g} at 15.',
    'Bad night for {b}: {a} led by {g} at 15.',
    '{a} won the {role} matchup by {g} early.',
  ],
  rough: [
    'A night to forget for {p}: {kda}.',
    '{p} will want that one back ({kda}).',
    '{o} could not keep {p} alive: {kda}.',
  ],
  rookie: [
    '{age}-year-old {p} looked right at home.',
    '{p}, just {age}, passed another test.',
  ],
};

const EPITHET = (p: Player | undefined, ign: string) => (nicknameOf(p) ? `${ign} “${nicknameOf(p)}”` : ign);
const kdaOf = (p: GamePlayerBox) => `${p.kills}/${p.deaths}/${p.assists}`;

function swing(game: GameRecord): PlayByPlayEvent | undefined {
  let best: PlayByPlayEvent | undefined;
  let size = 11;
  let before = 50;
  for (const e of game.playByPlay) {
    if (e.win === undefined) continue;
    const change = (game.blue.won ? 1 : -1) * (e.win - before);
    before = e.win;
    if (e.type !== 'nexus' && e.type !== 'draft' && e.type !== 'story' && change > size) {
      size = change;
      best = e;
    }
  }
  return best;
}

export function getGameStory(state: LeagueState, game: GameRecord, teamName: (box: GameTeamBox) => string): GameStory {
  const say = createVoice('story', game.season, game.gid);
  const [won, lost] = game.blue.won ? [game.blue, game.red] : [game.red, game.blue];
  const [w, l] = [teamName(won), teamName(lost)];
  const base: Vars = { w, l, t: w, o: l };
  const players = new Map(state.players.map((p) => [p.pid, p]));

  const series = game.seriesId
    ? state.games.filter((g) => g.season === game.season && g.seriesId === game.seriesId && (g.gameNumber ?? 0) <= (game.gameNumber ?? 0))
    : [];
  const winsFor = series.filter((g) => g.winnerTid === game.winnerTid).length;
  const odds = game.analystOdds?.length
    ? game.analystOdds.reduce((a, b) => a + b, 0) / game.analystOdds.length
    : undefined;
  const winnerOdds = odds === undefined ? undefined : game.blue.won ? odds : 100 - odds;
  const verdict = getGameVerdict(game);
  const kind =
    game.playoffs && (game.gameNumber ?? 0) >= 5
      ? 'decider'
      : game.playoffs && winsFor === 3 && series.length === 3
        ? 'sweep'
        : winnerOdds !== undefined && winnerOdds <= 32
          ? 'upset'
          : verdict.id;
  const headline = say(HEADLINES[kind], base);

  const lines: GameStory['lines'] = [];
  const mvp = [...won.players, ...lost.players].find((p) => p.pid === game.mvpPid) ?? won.players[0];
  const mvpPlayer = players.get(mvp.pid);
  const heroVars: Vars = {
    ...base, p: EPITHET(mvpPlayer, mvp.ign), c: mvp.champName, kda: kdaOf(mvp), share: Math.round(mvp.damageShare * 100),
    kp: Math.round(mvp.kp * 100), role: mvp.role, wards: mvp.wardsPlaced, steals: mvp.steals ?? 0,
    s: (mvp.steals ?? 0) === 1 ? '' : 's',
  };
  const heroPool =
    mvp.deaths === 0
      ? HERO.perfect
      : (mvp.steals ?? 0) >= 2
        ? HERO.thief
        : mvp.kills >= 9
          ? HERO.monster
          : mvp.damageShare >= 0.34
            ? HERO.damage
            : mvp.role === 'SUP' && mvp.wardsPlaced >= 55
              ? HERO.vision
              : mvp.kp >= 0.8
                ? HERO.playmaker
                : HERO.steady;
  lines.push({ kind: 'hero', pid: mvp.pid, text: say(heroPool, heroVars) });

  const turn = swing(game);
  if (turn && TURN[turn.type]) {
    const t = turn.tid === game.blue.tid ? teamName(game.blue) : teamName(game.red);
    lines.push({ kind: 'turn', text: say(TURN[turn.type], { ...base, m: turn.minute, t }) });
  }

  const plots: { weight: number; text: () => string; pid?: number }[] = [];
  const former = state.rivalryTracker?.formerTeamMap ?? {};
  for (const [box, other] of [[won, lost], [lost, won]]) {
    for (const p of box.players) {
      if (!former[p.pid]?.includes(other.tid)) continue;
      plots.push({
        weight: 6, pid: p.pid,
        text: () => say(box === won ? PLOT.revenge : PLOT.sour, { ...base, p: p.ign, o: teamName(other) }),
      });
    }
  }
  const pairs = won.players.flatMap((a, i) => won.players.slice(i + 1).map((b) => [a, b] as const));
  const duo = pairs.find(([a, b]) => players.get(a.pid)?.duo?.pid === b.pid)
    ?? pairs.find(([a, b]) => a.role === 'ADC' && b.role === 'SUP');
  if (duo) {
    const [a, b] = duo;
    const n = a.kills + a.assists + b.kills + b.assists;
    const [pa, pb] = [players.get(a.pid), players.get(b.pid)];
    if (pa && pb && n >= 16) {
      plots.push({ weight: pa.duo?.pid === b.pid ? 5 : 3, text: () => say(PLOT.duo, { a: a.ign, b: b.ign, n, combo: comboOf(pa, pb).name }) });
    }
  }
  const brave = [...lost.players].sort((a, b) => b.mvpScore - a.mvpScore)[0];
  if (brave.kills + brave.assists >= 3 * Math.max(1, brave.deaths)) {
    plots.push({ weight: 4, pid: brave.pid, text: () => say(PLOT.brave, { p: brave.ign, kda: kdaOf(brave), o: l }) });
  }
  const gap = won.players.reduce((best, p) => (p.goldDiff15 > best.goldDiff15 ? p : best));
  if (gap.goldDiff15 >= 900) {
    const foe = lost.players.find((p) => p.role === gap.role);
    if (foe) {
      plots.push({
        weight: 2, pid: gap.pid,
        text: () => say(PLOT.lane, { a: gap.ign, b: foe.ign, role: gap.role, g: `${(gap.goldDiff15 / 1000).toFixed(1)}k` }),
      });
    }
  }
  const rough = lost.players.find((p) => p.deaths >= 7 && p.kills + p.assists <= 3);
  if (rough) plots.push({ weight: 1, pid: rough.pid, text: () => say(PLOT.rough, { p: rough.ign, kda: kdaOf(rough), o: l }) });
  const kid = won.players.find((p) => p.pid !== mvp.pid && (players.get(p.pid)?.age ?? 99) <= 18);
  if (kid) plots.push({ weight: 1.5, pid: kid.pid, text: () => say(PLOT.rookie, { p: kid.ign, age: players.get(kid.pid)!.age }) });

  plots.sort((a, b) => b.weight + roll(game.gid, b.pid ?? 0) * 3 - (a.weight + roll(game.gid, a.pid ?? 0) * 3));
  if (plots[0]) lines.push({ kind: 'plot', pid: plots[0].pid, text: plots[0].text() });
  return { headline, lines: lines.slice(0, 3) };
}
