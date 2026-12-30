import {
  GamePlan,
  Champion,
  GamePlayerBox,
  GameRecord,
  GameTeamBox,
  KillKind,
  PlayByPlayEvent,
  Player,
  PlaystyleId,
  Role,
  ROLES,
  Situation,
  Team,
  TraitId,
} from '../types';
import { STREAK_SIZE } from './form';
import { gameImpact } from './impact';
import { RATING_PER_EDGE } from './meta';
import { rolePoints } from './roleMeta';
import { SIGNATURE_BOOST } from './signatures';
import { TEAM_TRAIT_CAP, TRAIT_SIZE, TRAITS } from './traits';
import { duoIn } from './duos';
import { createBooth } from './story/commentary';
import { averageRampPenalty, importRampPenalty } from './imports';
import { averageBonus, veteranBonus } from './veterancy';
import { estimateLiveWinChance, LiveSnapshot } from './odds';
import {
  CARRY_ROLES,
  creditFor,
  ESCAPE_POWER,
  FINISH_POWER,
  findSaver,
  findStealer,
  frontLineWeight,
  pickAssisters,
  planSkirmish,
  playing,
  Play,
  skillEdge,
  TRADE_CHANCE,
  weightedPick,
} from './plays';
import { effectiveRating, getRoleFitMultiplier, normRating } from './ratings';
import { leanBonus, playstyleOf, ROLE_SAY } from './playstyle';

interface SimPlayerState {
  player: Player;
  role: Role;
  slot: number;
  champ: Champion;
  mastery: number; // 35..100
  fit: number;
  // effective combat metrics (safely bounded via effectiveRating)
  laningPower: number;
  fightPower: number;
  macroPower: number;
  farmPower: number;
  visionPower: number;
  carryWeight: number; // how often they get the kill
  damageWeight: number; // how much damage they deal
  survivalWeight: number;
  tankWeight: number; // how much of the enemy's damage they soak up
  visionForm: number; // how much they warded this game, usually near 1
  // live game accumulators
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  csAt15: number;
  gold: number;
  goldAt15: number;
  damage: number;
  visionScore: number;
  wardsPlaced: number;
  wardsCleared: number;
  firstBlood: boolean;
  killKinds: Partial<Record<KillKind, number>>;
  damageTaken: number;
  saves: number;
  steals: number;
  deadUntil: number;
  playstyle?: PlaystyleId;
  /** How strongly they play to their style, 0 without one. */
  strength: number;
  /** Times their style showed this game, and how many of those the booth called. */
  moments: number;
  called: number;
  /** Power before streaks and traits. */
  base: { laning: number; fight: number; macro: number; farm: number; survival: number };
  /** Rating points from a streak and any trait active right now. */
  mod: number;
  /** Rating points for suiting the season's role meta. */
  roleMod: number;
}

interface SimTeamState {
  team: Team;
  players: SimPlayerState[];
  bans: string[];
  picks: string[];
  towers: number; // 0..11 (3 outer, 3 inner, 3 inhib, 2 nexus)
  outerTowersLeft: number;
  innerTowersLeft: number;
  inhibTowersLeft: number;
  inhibitorsDown: number;
  inhibitorsDestroyed: number;
  nexusTowersLeft: number;
  dragons: number;
  heralds: number;
  barons: number;
  baronUntil: number;
  elderUntil: number;
  strength: number; // average lane, fight and macro power before the game starts
  /** Rating points each player gets from the meta. */
  metaMod?: number;
  /** Rating points the side gains in fights and sieges, not in anyone's own farm or damage, to close the gap in OVR. */
  gapMod?: number;
  /** This season's hire. Last season's no longer helps. */
  /** Situations this side has played through. */
  situations: Set<Situation>;
  /** Set once the side's duo has hit its play: everyone plays better from then on. */
  surge?: boolean;
}

/** What surrounds a match, which hidden traits react to. */
export interface MatchContext {
  /** Which game of a series this is, from 1. */
  seriesGame?: number;
  /** True when the series is decided by this game. */
  decider?: boolean;
  /** How far through the regular season the match is, from 0 to 1. */
  progress?: number;
  /** Players facing a former team or a rival. */
  foes?: Set<number>;
  /** True in a season whose strong style changed. */
  styleShift?: boolean;
  /** Each side's meta edge in win chance points, blue then red. */
  edge?: [number, number];
  /** Styles set for this series, blue then red, in place of each side's usual one. */
  plans?: [GamePlan | undefined, GamePlan | undefined];
  /** False plays without the season's role meta, for measuring. */
  roleMeta?: boolean;
  /** Champions banned or kept open by a call before the series. */
  banned?: string[];
  kept?: string[];
  /** A champion held for one player, whatever the draft would have done. */
  pocket?: { pid: number; champId: string };
  /** Sides whose duo stays quiet, because its play is called by hand. */
  noDuo?: [boolean, boolean];
  /** A line for the log when a called play suits what the other side brought. */
  playLine?: { side: 0 | 1; text: string };
  /** Styles to play in place of the ones the ratings give, by pid. For measuring balance. */
  styles?: Record<number, PlaystyleId | 'none'>;
}

/** A team counts as stronger when its starters average this much more OVR. */
const STRONGER_GAP = 3;
const BIG_LEAD = 3000;
/** Share of the gap in strength that preparation, form and luck make up for. OVR stays the biggest factor. */
const GAP_CLOSED = 0.28;

/** Rating points from an heirloom, and from a retired number's gift or flaw. */
const HEIRLOOM_SIZE = 2;
const GHOST_SIZE = 3;
/** Rating points each player gets once the duo's play lands. */
const SURGE_SIZE = 1.5;
/** Chance a duo tries its play in a big game. */
export const DUO_PLAY_CHANCE = 0.4;

/** Set every player's power for this minute from streaks and the traits now in play. */
function applyForm(ts: SimTeamState, matchSituations: Set<Situation>, minute: number, goldLead: number, foes?: Set<number>) {
  if (goldLead <= -BIG_LEAD) ts.situations.add('behind');
  if (goldLead >= BIG_LEAD) ts.situations.add('ahead');
  const bestOvr = Math.max(...ts.players.map((p) => p.player.ratings.ovr));

  const traitMods = ts.players.map((sp) => {
    const inPlay = (id: TraitId) => {
      const { situation } = TRAITS[id];
      return (
        situation === 'always' ||
        (situation === 'behind' && goldLead <= -BIG_LEAD) ||
        (situation === 'ahead' && goldLead >= BIG_LEAD) ||
        (situation === 'early' && minute < 15) ||
        (situation === 'long_game' && minute > 30) ||
        (situation === 'former' && foes?.has(sp.player.pid)) ||
        // Locker Room Glue only shortens cold spells, so of the pair only Diva acts in a match
        (id === 'diva' && bestOvr >= sp.player.ratings.ovr + 4) ||
        matchSituations.has(situation)
      );
    };
    const { heirloom, ghost } = sp.player;
    let mod = ts.surge ? SURGE_SIZE : 0;
    if (heirloom && inPlay(heirloom.trait)) mod += HEIRLOOM_SIZE;
    if (ghost && inPlay(ghost.gift)) mod += GHOST_SIZE;
    if (ghost && !ghost.atPeace && inPlay(ghost.flaw)) mod -= GHOST_SIZE;
    for (const { id } of sp.player.traits ?? []) {
      const { good } = TRAITS[id];
      const active = inPlay(id);
      if (active) mod += good ? TRAIT_SIZE : -TRAIT_SIZE;
    }
    return mod;
  });
  const total = traitMods.reduce((a, b) => a + b, 0);
  const scale = Math.abs(total) > TEAM_TRAIT_CAP ? TEAM_TRAIT_CAP / Math.abs(total) : 1;

  ts.players.forEach((sp, i) => {
    const streak = sp.player.streak ? (sp.player.streak.hot ? STREAK_SIZE : -STREAK_SIZE) : 0;
    const signature = sp.player.signature?.champ === sp.champ.name ? SIGNATURE_BOOST : 0;
    sp.mod =
      streak +
      traitMods[i] * scale +
      signature +
      veteranBonus(sp.player) +
      importRampPenalty(sp.player) +
      (ts.metaMod ?? 0) +
      sp.roleMod;
    const timing = styleTiming(sp, minute);
    sp.laningPower = Math.max(1, sp.base.laning + sp.mod + timing.lane);
    sp.fightPower = Math.max(1, sp.base.fight + sp.mod + timing.fight);
    sp.macroPower = Math.max(1, sp.base.macro + sp.mod);
    sp.farmPower = Math.max(1, sp.base.farm + sp.mod);
    sp.survivalWeight = sp.base.survival * Math.max(0.5, 1 + sp.mod / 30);
  });
}

/** Rating points a style is worth at this point of the game. */
function styleTiming(sp: SimPlayerState, minute: number): { lane: number; fight: number } {
  const s = sp.strength;
  switch (sp.playstyle) {
    case 'hypercarry':
      return minute < 20 ? { lane: -3 * s, fight: -3 * s } : { lane: 0, fight: 8 * s };
    case 'bully':
      return minute < 15 ? { lane: 6 * s, fight: 3 * s } : { lane: 0, fight: minute > 28 ? -5 * s : 0 };
    case 'mage':
      return minute < 15 ? { lane: 0, fight: 0 } : { lane: 0, fight: minute > 20 ? 8 * s : 0 };
    case 'farmer':
      return minute < 15 ? { lane: -4 * s, fight: -3 * s } : { lane: 0, fight: minute > 22 ? 5 * s : 0 };
    case 'duelist':
      return { lane: minute < 15 ? 3 * s : 0, fight: 0 };
    case 'engage':
      return { lane: 0, fight: minute >= 16 ? 4 * s : 0 };
    // Time spent on the map is time not spent on their own game
    case 'warden':
      return { lane: -6 * s, fight: -6 * s };
    case 'protector':
      return { lane: -2 * s, fight: -5 * s };
    default:
      return { lane: 0, fight: 0 };
  }
}

/** How a style shifts who gets kills, deals damage, survives and soaks. */
const STYLE_WEIGHTS: Partial<Record<PlaystyleId, { carry?: number; damage?: number; survive?: number; tank?: number; farm?: number }>> = {
  split: { survive: -0.1, farm: 0.08 },
  anchor: { carry: -0.3, damage: -0.12, survive: 0.45, tank: 0.5 },
  ganker: { farm: -0.05 },
  farmer: { carry: 0.3, farm: 0.16 },
  warden: { carry: -0.25 },
  roamer: { farm: -0.1 },
  assassin: { carry: 0.35, survive: -0.2 },
  mage: { damage: 0.06, farm: 0.04 },
  hypercarry: { damage: 0.02 },
  safe: { carry: -0.1, survive: 0.6 },
  engage: { survive: -0.25, tank: 0.3 },
  protector: { carry: -0.3 },
};

/** Chance a player gets themselves out of a play that would have killed them. */
function escapeChance(victim: SimPlayerState, kind: KillKind): number {
  const dived = kind === 'gank' || kind === 'dive';
  const anchor = dived ? 0.75 : kind === 'teamfight' || kind === 'pick' ? 0.15 : 0;
  const safe = dived || kind === 'pick' ? 0.5 : kind === 'teamfight' ? 0.14 : 0;
  return anchor * playing(victim, 'anchor') + safe * playing(victim, 'safe');
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function logistic(diff: number, scale = 25): number {
  // Strictly bounded (0.04, 0.96) even for massive God Mode diffs!
  const x = clamp(diff / scale, -6, 6);
  const p = 1 / (1 + Math.exp(-x));
  return clamp(p, 0.04, 0.96);
}

function buildDraft(
  blueStarters: Player[],
  redStarters: Player[],
  champions: Champion[],
  banned: string[] = [],
  kept: string[] = [],
  pocket?: { pid: number; champId: string }
): {
  blueBans: string[];
  redBans: string[];
  bluePicks: Champion[];
  redPicks: Champion[];
} {
  const taken = new Set<string>();
  const champById = new Map(champions.map((c) => [c.id, c]));

  // The pocket pick is set aside before anybody else can ban or take it
  const held = pocket && [...blueStarters, ...redStarters].some((p) => p.pid === pocket.pid)
    ? champById.get(pocket.champId)
    : undefined;
  if (held) taken.add(held.id);

  const scoreChampForPlayer = (p: Player, c: Champion, role: Role): number => {
    const roleMatch = c.primaryRole === role ? 1.0 : c.roles.includes(role) ? 0.85 : 0.25;
    const mastery = p.champMastery[c.id] ?? 55;
    const metaPower = (c.early + c.mid + c.late) / 3;
    const own = p.signature?.champ === c.name || kept.includes(c.name) ? 15 : 0;
    return roleMatch * (mastery * 0.65 + metaPower * 0.35) + own + Math.random() * 14;
  };

  const pickBan = (opponents: Player[]): Champion => {
    let best: Champion | null = null;
    let bestScore = -1;
    // Scan opponent top mastery champs
    for (const opp of opponents) {
      for (const c of champions) {
        if (taken.has(c.id) || kept.includes(c.name)) continue;
        if (!c.roles.includes(opp.role)) continue;
        // Rivals go after signature champions
        const s = (opp.champMastery[c.id] ?? 50) + Math.random() * 25 + (opp.signature?.champ === c.name ? 20 : 0);
        if (s > bestScore) {
          bestScore = s;
          best = c;
        }
      }
    }
    const chosen = best ?? champions.find((c) => !taken.has(c.id)) ?? champions[0];
    taken.add(chosen.id);
    return chosen;
  };

  // 3 bans each (alternating)
  const blueBans: string[] = [];
  const redBans: string[] = [];
  for (const c of champions.filter((x) => banned.includes(x.name))) {
    taken.add(c.id);
    blueBans.push(c.name);
  }
  for (let i = blueBans.length; i < 3; i++) {
    blueBans.push(pickBan(redStarters).name);
    redBans.push(pickBan(blueStarters).name);
  }

  const pickForSlot = (p: Player, role: Role): Champion => {
    if (held && p.pid === pocket!.pid) return held;
    const candidates = champions.filter((c) => !taken.has(c.id) && c.roles.includes(role));
    const pool = candidates.length > 0 ? candidates : champions.filter((c) => !taken.has(c.id));
    let best = pool[0] ?? champions[0];
    let bestScore = -1;
    for (const c of pool) {
      const s = scoreChampForPlayer(p, c, role);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    taken.add(best.id);
    return champById.get(best.id) ?? best;
  };

  const bluePicks: Champion[] = ROLES.map((role, i) => pickForSlot(blueStarters[i], role));
  const redPicks: Champion[] = ROLES.map((role, i) => pickForSlot(redStarters[i], role));

  return { blueBans, redBans, bluePicks, redPicks };
}

// Share of team damage by role. Any carry can lead a game, not only the ADC.
const ROLE_DAMAGE: Record<Role, number> = { TOP: 1.15, JGL: 1.03, MID: 1.26, ADC: 1.31, SUP: 0.33 };
// How much a role's damage varies between games. Tops and junglers range from tanks to carries.
const ROLE_DAMAGE_SPREAD: Record<Role, number> = {
  TOP: 0.195,
  JGL: 0.23,
  MID: 0.13,
  ADC: 0.125,
  SUP: 0.25,
};

const gaussian = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

/** One player's damage form for a game: usually near 1, and very rarely a monster game. */
function rollDamageForm(role: Role): number {
  const form = Math.exp(gaussian() * ROLE_DAMAGE_SPREAD[role]);
  return Math.random() < 0.0018 ? form * (1.6 + Math.random() * 1.0) : form;
}

/** Each plan is a little better at one thing and a little worse at another. */
const PLAN_EFFECTS: Record<GamePlan, { laningPower: number; fightPower: number; macroPower: number }> = {
  lane: { laningPower: 1.03, fightPower: 0.985, macroPower: 1 },
  fight: { laningPower: 1, fightPower: 1.03, macroPower: 0.985 },
  objectives: { laningPower: 0.985, fightPower: 1, macroPower: 1.03 },
};

function applyGamePlan(chosen: GamePlan | undefined, players: SimPlayerState[]): void {
  const total = (key: 'laningPower' | 'fightPower' | 'macroPower') =>
    players.reduce((sum, p) => sum + p[key], 0);
  // Left to themselves, coaches play to the roster's strongest suit
  const best = (
    [
      ['lane', total('laningPower')],
      ['fight', total('fightPower')],
      ['objectives', total('macroPower')],
    ] as [GamePlan, number][]
  ).sort((a, b) => b[1] - a[1])[0][0];
  const effect = PLAN_EFFECTS[chosen ?? best];
  for (const p of players) {
    p.laningPower *= effect.laningPower;
    p.fightPower *= effect.fightPower;
    p.macroPower *= effect.macroPower;
  }
}

function createTeamState(
  team: Team,
  starters: Player[],
  picks: Champion[],
  bans: string[],
  plan?: GamePlan,
  styles?: MatchContext['styles']
): SimTeamState {
  const simPlayers: SimPlayerState[] = starters.map((p, slot) => {
    const role = ROLES[slot];
    const champ = picks[slot];
    const fit = getRoleFitMultiplier(p, role);
    const mastery = clamp(p.champMastery[champ.id] ?? 60, 30, 100);
    const r = p.ratings;

    const forced = styles?.[p.pid];
    const read = forced ? undefined : playstyleOf(p, role);
    const playstyle = forced === 'none' ? undefined : (forced ?? read?.style.id);
    const strength = forced ? (playstyle ? 0.75 : 0) : (read?.strength ?? 0);
    const tilt = (playstyle && STYLE_WEIGHTS[playstyle]) || {};
    const by = (share = 0) => 1 + share * strength;
    const lean = leanBonus(p, role);

    const laningPower =
      (effectiveRating(r.laning) * 0.36 +
        effectiveRating(r.lastHitting) * 0.22 +
        effectiveRating(r.skillShots) * 0.22 +
        effectiveRating(r.riskTaking) * 0.1 +
        effectiveRating(r.consistency) * 0.1) *
      fit *
      (0.88 + mastery * 0.002);

    const fightPower =
      (effectiveRating(r.teamFighting) * 0.32 +
        effectiveRating(r.positioning) * 0.24 +
        effectiveRating(r.skillShots) * 0.18 +
        effectiveRating(r.fortitude) * 0.14 +
        effectiveRating(r.teamPlayer) * 0.12) *
      fit *
      (0.88 + mastery * 0.002);

    const macroPower =
      (effectiveRating(r.awareness) * 0.34 +
        effectiveRating(r.leadership) * 0.26 +
        effectiveRating(r.adaptability) * 0.2 +
        effectiveRating(r.summonerSpells) * 0.2) *
      fit;

    const farmPower =
      (effectiveRating(r.lastHitting) * 0.45 +
        effectiveRating(r.laning) * 0.3 +
        effectiveRating(r.consistency) * 0.25) *
      fit;

    const visionPower =
      (effectiveRating(r.awareness) * 0.55 +
        effectiveRating(r.teamPlayer) * 0.25 +
        effectiveRating(r.adaptability) * 0.2) *
      fit;

    const carryWeight =
      CARRY_ROLES[role] *
      (0.65 + (champ.damage / 100) * 0.5) *
      skillEdge({ player: p, fit }, 'finish', FINISH_POWER);

    const damageWeight =
      ROLE_DAMAGE[role] *
      (0.72 + (champ.damage / 100) * 0.4) *
      0.93 *
      skillEdge({ player: p, fit }, 'damage', 0.5) *
      rollDamageForm(role);

    const survivalWeight =
      // Junglers start most fights, so they are caught more often than their champion suggests
      (role === 'JGL' ? 0.88 : 1) *
      (0.65 + (champ.toughness / 100) * 0.45 + (champ.mobility / 100) * 0.25) *
      skillEdge({ player: p, fit }, 'escape', ESCAPE_POWER);

    return {
      player: p,
      role,
      slot,
      champ,
      mastery,
      fit,
      laningPower: laningPower + lean,
      fightPower: fightPower + lean,
      macroPower: macroPower + lean,
      farmPower,
      visionPower,
      carryWeight: carryWeight * by(tilt.carry),
      damageWeight: damageWeight * by(tilt.damage),
      survivalWeight: survivalWeight * by(tilt.survive),
      tankWeight: frontLineWeight({ player: p, role, slot, champ, fit }) * by(tilt.tank),
      playstyle,
      strength,
      moments: 0,
      called: 0,
      visionForm: Math.exp(gaussian() * 0.1),
      kills: 0,
      deaths: 0,
      assists: 0,
      cs: 0,
      csAt15: 0,
      gold: 500,
      goldAt15: 500,
      damage: 0,
      visionScore: 0,
      wardsPlaced: 0,
      wardsCleared: 0,
      firstBlood: false,
      killKinds: {},
      damageTaken: 0,
      saves: 0,
      steals: 0,
      deadUntil: 0,
      base: { laning: 0, fight: 0, macro: 0, farm: 0, survival: 0 },
      mod: 0,
      roleMod: 0,
    };
  });

  applyGamePlan(plan ?? team.gamePlan ?? team.style, simPlayers);
  for (const p of simPlayers) {
    p.base = {
      laning: p.laningPower,
      fight: p.fightPower,
      macro: p.macroPower,
      farm: p.farmPower,
      survival: p.survivalWeight,
    };
  }

  return {
    team,
    players: simPlayers,
    bans,
    picks: picks.map((c) => c.name),
    towers: 0,
    outerTowersLeft: 3,
    innerTowersLeft: 3,
    inhibTowersLeft: 3,
    inhibitorsDown: 0,
    inhibitorsDestroyed: 0,
    nexusTowersLeft: 2,
    dragons: 0,
    heralds: 0,
    barons: 0,
    baronUntil: 0,
    elderUntil: 0,
    situations: new Set<Situation>(),
    strength:
      simPlayers.reduce((sum, p) => sum + p.laningPower + p.fightPower + p.macroPower, 0) / 15 +
      averageBonus(starters) +
      averageRampPenalty(starters),
  };
}

function teamStagePower(ts: SimTeamState, minute: number, mode: 'lane' | 'fight' | 'macro'): number {
  let sum = 0;
  let weight = 0;
  let aliveCount = 0;
  for (const sp of ts.players) {
    if (sp.deadUntil > minute) continue;
    aliveCount++;
    const champStage =
      minute < 15
        ? sp.champ.early
        : minute < 26
          ? sp.champ.mid
          : sp.champ.late;
    const base =
      mode === 'lane'
        ? sp.laningPower
        : mode === 'fight'
          ? sp.fightPower
          : sp.macroPower;
    // Gold advantage gives smooth combat multiplier (clamped so never runaway)
    const goldFactor = clamp(sp.gold / Math.max(800, 500 + minute * 355), 0.8, 1.27);
    const say = ROLE_SAY[mode][sp.role];
    // A split pusher is often somewhere else when the fight starts
    const away = mode === 'fight' ? 1 - 0.2 * playing(sp, 'split') : 1;
    sum += ((base + (ts.gapMod ?? 0)) * 0.85 + champStage * 0.15) * goldFactor * say * away;
    weight += say;
  }
  if (aliveCount === 0) return 5;
  const buffMult =
    (1 + ts.dragons * 0.03) *
    (ts.baronUntil > minute ? 1.15 : 1.0) *
    (ts.elderUntil > minute ? 1.22 : 1.0);
  // Missing teammates hurt heavily in skirmishes/fights
  const manAdvantage = aliveCount / 5;
  return (sum / weight) * (0.45 + 0.55 * manAdvantage) * buffMult;
}

function getTeamGold(ts: SimTeamState): number {
  return ts.players.reduce((s, p) => s + p.gold, 0);
}

function teamKills(ts: SimTeamState): number {
  return ts.players.reduce((s, p) => s + p.kills, 0);
}

function liveSnapshot(blue: SimTeamState, red: SimTeamState, minute: number): LiveSnapshot {
  const alive = (ts: SimTeamState) => ts.players.filter((p) => p.deadUntil <= minute).length;
  const buffs = (ts: SimTeamState) =>
    (ts.baronUntil > minute ? 1 : 0) + (ts.elderUntil > minute ? 1 : 0);
  return {
    minute,
    strengthDiff: (blue.strength - red.strength) * (1 - GAP_CLOSED),
    goldDiff: getTeamGold(blue) - getTeamGold(red),
    towerDiff: blue.towers - red.towers,
    dragonDiff: blue.dragons - red.dragons,
    buffDiff: buffs(blue) - buffs(red),
    aliveDiff: alive(blue) - alive(red),
    baseDiff: blue.inhibitorsDestroyed - red.inhibitorsDestroyed,
  };
}

/** Deal damage to the other side. Some lands on one target, the rest on whoever is in front. */
function dealDamage(attacker: SimPlayerState, amount: number, foes: SimPlayerState[], target?: SimPlayerState): void {
  attacker.damage += amount;
  const aimed = target ? amount * 0.45 : 0;
  if (target) target.damageTaken += aimed;
  const front = foes.reduce((sum, p) => sum + p.tankWeight, 0);
  for (const p of foes) p.damageTaken += ((amount - aimed) * p.tankWeight) / front;
}

/**
 * Gold for a kill. Killing someone who is ahead pays a bounty and killing someone far behind pays
 * less, as in the real game, which keeps leads from running away.
 */
function killGold(killer: SimPlayerState, victim: SimPlayerState, side: number, opp: number): number {
  const victimLead = clamp((victim.gold - killer.gold) / 2000, -0.4, 1);
  const teamBehind = clamp((opp - side) / 12000, -0.4, 0.8);
  return 300 * clamp(1 + victimLead * 0.45 + teamBehind * 0.6, 0.45, 2);
}

/**
 * Pure, stateless League of Legends match simulator.
 * Safe for arbitrarily high God Mode player ratings (>100 -> 999999).
 */
export function simulateGame(params: {
  gid: number;
  season: number;
  day: number;
  blueTeam: Team;
  redTeam: Team;
  blueStarters: Player[];
  redStarters: Player[];
  champions: Champion[];
  playoffs?: boolean;
  seriesId?: string;
  roundName?: string;
  gameNumber?: number;
  context?: MatchContext;
}): GameRecord {
  const {
    gid,
    season,
    day,
    blueTeam,
    redTeam,
    blueStarters,
    redStarters,
    champions,
    playoffs = false,
    seriesId,
    roundName,
    gameNumber,
    context = {},
  } = params;

  const draft = buildDraft(blueStarters, redStarters, champions, context.banned, context.kept, context.pocket);
  const blue = createTeamState(blueTeam, blueStarters, draft.bluePicks, draft.blueBans, context.plans?.[0], context.styles);
  const red = createTeamState(redTeam, redStarters, draft.redPicks, draft.redBans, context.plans?.[1], context.styles);

  const average = (list: Player[]) => list.reduce((sum, p) => sum + effectiveRating(p.ratings.ovr), 0) / list.length;
  const closed = ((average(blueStarters) - average(redStarters)) * GAP_CLOSED) / 2;
  blue.metaMod = (context.edge?.[0] ?? 0) * RATING_PER_EDGE;
  blue.gapMod = -closed;
  red.metaMod = (context.edge?.[1] ?? 0) * RATING_PER_EDGE;
  red.gapMod = closed;
  if (context.roleMeta !== false) {
    for (const sp of [...blue.players, ...red.players]) sp.roleMod = rolePoints(sp.player, sp.role, season);
  }

  const matchSituations = (own: Player[], opponents: Player[]) => {
    const set = new Set<Situation>();
    if (playoffs) set.add('playoffs');
    if (context.decider) set.add('decider');
    if ((context.seriesGame ?? 0) >= 3) set.add('late_series');
    if (average(opponents) - average(own) >= STRONGER_GAP) set.add('stronger');
    if (!playoffs && (context.progress ?? 0) > 0.75) set.add('season_end');
    if (context.styleShift) set.add('new_style');
    return set;
  };
  const blueSituations = matchSituations(blueStarters, redStarters);
  const redSituations = matchSituations(redStarters, blueStarters);
  for (const s of blueSituations) blue.situations.add(s);
  for (const s of redSituations) red.situations.add(s);
  blue.situations.add('early');
  red.situations.add('early');

  // In a big game, a duo may try the play only they can do
  const duoPlays = [blue, red].flatMap((side, i) => {
    const pair = duoIn(i === 0 ? blueStarters : redStarters);
    if (!pair || context.noDuo?.[i] || !(playoffs || context.decider) || Math.random() >= DUO_PLAY_CHANCE) return [];
    return [{ side, pair, at: 14 + Math.floor(Math.random() * 12) }];
  });
  let calledPlay = context.playLine;

  let minute = 0;
  const playByPlay: PlayByPlayEvent[] = [
    {
      minute: 0,
      type: 'draft',
      tid: -1,
      text: `Draft — ${blueTeam.abbrev}: ${blue.picks.join(', ')} | ${redTeam.abbrev}: ${red.picks.join(', ')}`,
      goldDiff: 0,
    },
  ];
  const goldTimeline: GameRecord['goldTimeline'] = [];
  const booth = createBooth({
    gid, season, blueTeam, redTeam, blueStarters, redStarters, playoffs, decider: Boolean(context.decider), foes: context.foes,
  });

  const goldDiff = () => Math.round(getTeamGold(blue) - getTeamGold(red));
  const winChance = () => Math.round(100 * estimateLiveWinChance(liveSnapshot(blue, red, minute)));
  let newKills: number[][] = [];
  const noteKill = (...who: SimPlayerState[]) =>
    newKills.push(who.map((p) => (blue.players.includes(p) ? p.slot : p.slot + 5)));
  /** Add a play-by-play entry with the score at that moment, so a live view never shows the end. */
  const log = (type: PlayByPlayEvent['type'], tid: number, text: string) => {
    playByPlay.push({
      minute: Math.min(55, minute),
      type,
      tid,
      text,
      goldDiff: goldDiff(),
      score: [teamKills(blue), teamKills(red)],
      win: type === 'nexus' ? (tid === blueTeam.tid ? 100 : 0) : winChance(),
      ...(newKills.length > 0 ? { kills: newKills } : {}),
    });
    newKills = [];
  };

  /** Count a moment that shows a player's style, and call the first one of the game. */
  const show = (sp: SimPlayerState, side: SimTeamState, other?: SimPlayerState) => {
    sp.moments += 1;
    if (sp.called > 0 || !sp.playstyle) return;
    sp.called += 1;
    log('story', side.team.tid, booth.style(sp.playstyle, sp, side.team, other));
  };
  /** Kills that show a style. The line is called after the kill's own. */
  const pending: [SimPlayerState, SimTeamState][] = [];
  const creditStyles = (kind: KillKind, killer: SimPlayerState, victim: SimPlayerState, helpers: SimPlayerState[], side: SimTeamState) => {
    const early = minute < 15;
    const visit = kind === 'gank' || kind === 'dive';
    const shows: Partial<Record<PlaystyleId, boolean>> = {
      duelist: kind === 'solo',
      assassin: kind === 'solo' || kind === 'pick',
      farmer: minute > 25,
      mage: kind === 'teamfight',
      hypercarry: kind === 'teamfight' && minute >= 20,
      bully: early,
    };
    if (killer.playstyle && shows[killer.playstyle]) pending.push([killer, side]);
    for (const p of [killer, ...helpers]) {
      if (playing(p, 'ganker') && early && visit) pending.push([p, side]);
      // A roam is a play away from their own lane
      const home = p.role === 'MID' ? 'MID' : 'ADC';
      const away = home === 'MID' ? victim.role !== 'MID' : victim.role !== 'ADC' && victim.role !== 'SUP';
      if ((playing(p, 'roamer') || playing(p, 'rover')) && early && away && kind !== 'teamfight') pending.push([p, side]);
    }
  };
  const callPending = () => {
    for (const [sp, side] of pending.splice(0)) show(sp, side);
  };

  goldTimeline.push({ min: 0, diff: 0, win: winChance() });
  log('story', -1, booth.pregame());
  /** The deepest each side has trailed, blue then red, for comebacks. */
  const trailed = [0, 0];
  let turnaroundTold = false;
  const jungler = (side: SimTeamState) => side.players.find((p) => p.role === 'JGL');

  let firstBloodTaken = false;
  let firstTowerTaken = false;
  let nextDragonMin = 5;
  let nextHeraldMin = 10;
  let heraldsSpawned = 0;
  let nextBaronMin = 21;
  let winner: 'blue' | 'red' | null = null;
  const ROLE_CS_PER_MIN: Record<Role, number> = {
    TOP: 7.4,
    JGL: 5.8,
    MID: 8.1,
    ADC: 8.6,
    SUP: 1.2,
  };

  const ROLE_WARD_RATE: Record<Role, number> = {
    TOP: 0.42,
    JGL: 0.65,
    MID: 0.45,
    ADC: 0.38,
    SUP: 1.55,
  };

  // Simulate minute-by-minute (1..55 hard cap guarantees zero stall bugs)
  for (minute = 1; minute <= 55; minute++) {
    const deathDuration = minute < 15 ? 0.6 : minute < 25 ? 0.9 : 1.3;
    if (calledPlay && minute >= 14) {
      log('teamfight', (calledPlay.side === 0 ? blue : red).team.tid, calledPlay.text);
      calledPlay = undefined;
    }
    for (const { side, pair, at } of duoPlays) {
      if (side.surge || minute < at) continue;
      // Both halves have to be alive to pull it off
      const both = side.players.filter((sp) => pair.some((p) => p.pid === sp.player.pid));
      if (both.some((sp) => sp.deadUntil > minute)) continue;
      side.surge = true;
      for (const sp of both) sp.gold += 300;
      log('teamfight', side.team.tid, booth.duoPlay(side.team, pair[0], pair[1]));
    }

    const blueLead = getTeamGold(blue) - getTeamGold(red);
    applyForm(blue, blueSituations, minute, blueLead, context.foes);
    applyForm(red, redSituations, minute, -blueLead, context.foes);
    if (minute > 30) {
      blue.situations.add('long_game');
      red.situations.add('long_game');
    }

    // 1. Passive gold, CS, poke damage, and vision every minute
    for (let slot = 0; slot < 5; slot++) {
      const bp = blue.players[slot];
      const rp = red.players[slot];
      const role = ROLES[slot];

      const laneDiff = bp.laningPower - rp.laningPower;
      const laneEdgeBlue = clamp(laneDiff / 120, -0.28, 0.28);

      const bAlive = bp.deadUntil <= minute;
      const rAlive = rp.deadUntil <= minute;

      // CS & Gold (calibrated so 50s average pro = authentic pro CS/m, 70s-80s stars = elite)
      const bCsRate =
        ROLE_CS_PER_MIN[role] *
        (1 + (STYLE_WEIGHTS[bp.playstyle!]?.farm ?? 0) * bp.strength) *
        (0.84 + normRating(bp.farmPower) * 0.28 + laneEdgeBlue * (minute <= 15 ? 0.5 : 0.35)) *
        (bAlive ? 1 : 0.15) *
        (!rAlive ? 1.15 : 1);
      const rCsRate =
        ROLE_CS_PER_MIN[role] *
        (1 + (STYLE_WEIGHTS[rp.playstyle!]?.farm ?? 0) * rp.strength) *
        (0.84 + normRating(rp.farmPower) * 0.28 - laneEdgeBlue * (minute <= 15 ? 0.5 : 0.35)) *
        (rAlive ? 1 : 0.15) *
        (!bAlive ? 1.15 : 1);

      const bCsGain = Math.max(0, bCsRate * (0.88 + Math.random() * 0.24));
      const rCsGain = Math.max(0, rCsRate * (0.88 + Math.random() * 0.24));

      bp.cs += bCsGain;
      rp.cs += rCsGain;

      // Passive gold + CS gold (+ support quest gold)
      const supPassive = role === 'SUP' ? 85 : 0;
      bp.gold += 133 + supPassive + bCsGain * 20.5;
      rp.gold += 133 + supPassive + rCsGain * 20.5;

      // Lane trading and poke damage. Most players end a game between 300 and 800 DPM.
      const stageScale = minute < 15 ? 145 : minute < 26 ? 255 : 345;
      if (bAlive) {
        const dealt =
          stageScale *
          bp.damageWeight *
          // The role meta helps win the fight without also inflating damage numbers
          (1 + (bp.mod - bp.roleMod) / 50) *
          (0.76 + normRating(bp.laningPower) * 0.24) *
          (0.78 + Math.random() * 0.44);
        dealDamage(bp, dealt, red.players, rAlive ? rp : undefined);
      }
      if (rAlive) {
        const dealt =
          stageScale *
          rp.damageWeight *
          (1 + (rp.mod - rp.roleMod) / 50) *
          (0.76 + normRating(rp.laningPower) * 0.24) *
          (0.78 + Math.random() * 0.44);
        dealDamage(rp, dealt, blue.players, bAlive ? bp : undefined);
      }

      // Vision
      const bWard = ROLE_WARD_RATE[role] * (0.7 + normRating(bp.visionPower) * 0.45) * bp.visionForm;
      const rWard = ROLE_WARD_RATE[role] * (0.7 + normRating(rp.visionPower) * 0.45) * rp.visionForm;
      bp.wardsPlaced += bWard * (0.7 + Math.random() * 0.6);
      rp.wardsPlaced += rWard * (0.7 + Math.random() * 0.6);
      bp.wardsCleared += bWard * 0.32 * (0.5 + Math.random());
      rp.wardsCleared += rWard * 0.32 * (0.5 + Math.random());
      bp.visionScore += bWard * 1.45;
      rp.visionScore += rWard * 1.45;
    }

    // Snapshot exact @15 laning stats
    if (minute === 15) {
      for (let slot = 0; slot < 5; slot++) {
        blue.players[slot].csAt15 = Math.round(blue.players[slot].cs);
        red.players[slot].csAt15 = Math.round(red.players[slot].cs);
        blue.players[slot].goldAt15 = Math.round(blue.players[slot].gold);
        red.players[slot].goldAt15 = Math.round(red.players[slot].gold);
      }
      const report = booth.laneReport(blue.players.map((p, i) => p.goldAt15 - red.players[i].goldAt15));
      if (report) {
        const tid = report.blue === undefined ? -1 : report.blue ? blueTeam.tid : redTeam.tid;
        log('story', tid, report.text);
      }
    }

    /** A fight the winning side turns into kills. `gank` sends the jungler into a lane. */
    const skirmish = (winSide: SimTeamState, loseSide: SimTeamState, isTeamfight: boolean, gank?: { roamer?: SimPlayerState }) => {
      const winAlive = winSide.players.filter((p) => p.deadUntil <= minute);
      const loseAlive = loseSide.players.filter((p) => p.deadUntil <= minute);

      if (winAlive.length > 0 && loseAlive.length > 0) {
        const play: Play<SimPlayerState> = isTeamfight
          ? { kind: 'teamfight', attackers: winAlive, targets: loseAlive }
          : planSkirmish(winAlive, loseAlive, minute, (p) => 1 / Math.max(0.1, p.survivalWeight), gank);
        const { kind, attackers } = play;
        // Some who are caught get saved, so there are more tries than kills
        const tries = isTeamfight ? Math.min(loseAlive.length, 3 + Math.floor(Math.random() * 3)) : 1;
        const wantsTrade = winAlive.length > 1 && Math.random() < TRADE_CHANCE[kind];
        const tradeBack = !wantsTrade ? 0 : isTeamfight ? Math.min(winAlive.length - 1, 1 + Math.floor(Math.random() * 2)) : 1;

        /** One player kills another: the score, the gold and the damage. */
        const score = (
          killer: SimPlayerState,
          victim: SimPlayerState,
          helpers: SimPlayerState[],
          own: SimTeamState,
          other: SimTeamState
        ) => {
          const first = !firstBloodTaken;
          killer.kills += 1;
          killer.killKinds[kind] = (killer.killKinds[kind] ?? 0) + 1;
          victim.deaths += 1;
          victim.deadUntil = minute + deathDuration;
          if (first) {
            firstBloodTaken = true;
            killer.firstBlood = true;
          }
          const earned = first ? 400 : killGold(killer, victim, getTeamGold(own), getTeamGold(other));
          killer.gold += earned;
          const assistPool = Math.min(150, earned * 0.5);
          for (const helper of helpers) {
            helper.assists += 1;
            helper.gold += assistPool / helpers.length;
          }
          noteKill(killer, victim, ...helpers);
          creditStyles(kind, killer, victim, helpers, own);
          return { first, note: booth.record(killer, victim) };
        };

        let leadKiller: SimPlayerState | null = null;
        let killed = 0;
        const safe = new Set<SimPlayerState>();

        for (let k = 0; k < tries; k++) {
          const catchable = play.targets.filter((p) => p.deadUntil <= minute && !safe.has(p));
          if (catchable.length === 0) break;
          const victim = weightedPick(catchable, catchable.map((p) => 1 / Math.max(0.1, p.survivalWeight)));
          const burst = (330 + minute * 30) * (0.82 + Math.random() * 0.36);
          const friends = kind === 'solo' ? [] : loseAlive.filter((p) => p !== victim && p.deadUntil <= minute);
          const saver = findSaver(friends);
          const slips = escapeChance(victim, kind);
          if (!saver && slips > 0 && Math.random() < slips) {
            safe.add(victim);
            show(victim, loseSide);
            continue;
          }
          if (saver) {
            if (playing(saver, 'protector')) show(saver, loseSide, victim);
            saver.saves += 1;
            safe.add(victim);
            for (const p of attackers) dealDamage(p, burst * 0.3 * p.damageWeight, loseAlive, victim);
            continue;
          }
          const killer = weightedPick(
            attackers,
            attackers.map((p) => p.carryWeight * (0.7 + normRating(p.fightPower) * 0.5))
          );
          const pool = attackers.filter((p) => p !== killer);
          const helpers = pickAssisters(
            pool,
            isTeamfight ? 2 + Math.floor(Math.random() * 3) : kind === 'gank' ? pool.length : 1 + Math.floor(Math.random() * 2)
          );
          const { first: isFirstBlood, note } = score(killer, victim, helpers, winSide, loseSide);
          killed += 1;
          leadKiller ??= killer;

          dealDamage(killer, burst, loseAlive, victim);
          for (const ally of attackers) {
            if (ally !== killer) dealDamage(ally, burst * 0.3 * ally.damageWeight, loseAlive, victim);
          }
          for (const foe of kind === 'solo' ? [victim] : loseAlive) {
            dealDamage(foe, burst * 0.26 * foe.damageWeight, attackers);
          }

          const lead = getTeamGold(winSide) - getTeamGold(loseSide);
          const extra = () => booth.tail(note, killer, victim, helpers, winSide.team.tid, -lead, minute);
          if (isFirstBlood) {
            log('first_blood', winSide.team.tid, booth.firstBlood(kind, killer, victim, winSide.team.tid));
          } else if (kind === 'solo') {
            log('kill', winSide.team.tid, booth.kill(kind, killer, victim, undefined) + extra());
          } else if (!isTeamfight && Math.random() < 0.35) {
            const caller = attackers.find((p) => p.role === 'JGL');
            log('kill', winSide.team.tid, booth.kill(kind, killer, victim, caller) + extra());
          }
        }

        // The losing side's own kills
        const fighting = kind === 'solo' || kind === 'gank' ? play.targets : loseAlive;
        for (let t = 0; t < tradeBack && killed > 0; t++) {
          const targets = attackers.filter((p) => p.deadUntil <= minute);
          if (targets.length === 0) break;
          const killer = weightedPick(fighting, fighting.map((p) => p.carryWeight));
          const victim = weightedPick(targets, targets.map((p) => 1 / Math.max(0.1, p.survivalWeight)));
          const helpers = pickAssisters(fighting.filter((p) => p !== killer), 1);
          score(killer, victim, helpers, loseSide, winSide);
        }

        if (killed > 0) {
          for (const p of attackers) if (playing(p, 'engage') && isTeamfight) show(p, winSide);
        }

        if (isTeamfight && leadKiller && killed >= 2) {
          const isAce = loseSide.players.every((p) => p.deadUntil > minute);
          log('teamfight', winSide.team.tid, booth.teamfight(winSide.team.tid, leadKiller, killed, tradeBack, isAce));
        }
        callPending();
      }
    };

    // 2. Skirmishes, Solo Kills, or Teamfights
    const engaging = [...blue.players, ...red.players].reduce((n, p) => n + playing(p, 'engage'), 0);
    const fightChance = (minute < 4 ? 0.14 : minute < 15 ? 0.38 : minute < 25 ? 0.5 : 0.6) + 0.04 * engaging;
    if (Math.random() < fightChance) {
      const isTeamfight = minute >= 16 && Math.random() < (minute >= 24 ? 0.58 : 0.35);
      const bluePower = teamStagePower(blue, minute, isTeamfight ? 'fight' : 'lane');
      const redPower = teamStagePower(red, minute, isTeamfight ? 'fight' : 'lane');
      const blueWinProb = logistic(bluePower - redPower, isTeamfight ? 16 : 20);
      const blueWinsFight = Math.random() < blueWinProb;
      const winSide = blueWinsFight ? blue : red;
      const loseSide = blueWinsFight ? red : blue;

      skirmish(winSide, loseSide, isTeamfight);
    }

    // Gankers and roamers make plays of their own early on
    if (minute >= 3 && minute < 15) {
      for (const [own, other] of [[blue, red], [red, blue]]) {
        const alive = own.players.filter((p) => p.deadUntil <= minute);
        const hunter = jungler(own);
        if (!hunter || hunter.deadUntil > minute) continue;
        const attempt = (roamer?: SimPlayerState) => {
          // A ganker picks the moment, so their visits land more often
          const edge = teamStagePower(own, minute, 'lane') - teamStagePower(other, minute, 'lane') + 8 * playing(hunter, 'ganker');
          if (Math.random() < logistic(edge, 20)) skirmish(own, other, false, { roamer });
        };
        if (Math.random() < 0.22 * playing(hunter, 'ganker')) attempt();
        const wanderer = alive.find((p) => playing(p, 'roamer') || playing(p, 'rover'));
        if (wanderer && Math.random() < 0.1 * (playing(wanderer, 'roamer') + playing(wanderer, 'rover'))) attempt(wanderer);
      }
    }

    // 3. Neutral Objectives (Rift Herald, Dragons, Baron)
    const blueMacro = teamStagePower(blue, minute, 'macro');
    const redMacro = teamStagePower(red, minute, 'macro');
    const wardens = (ts: SimTeamState) => ts.players.filter((p) => p.deadUntil <= minute && playing(p, 'warden'));
    const setUp = (ts: SimTeamState) => wardens(ts).reduce((n, p) => n + p.strength, 0);
    const blueObjProb = logistic(blueMacro - redMacro + 0.5 * (setUp(blue) - setUp(red)), 17);

    /** Which side gets a dragon or Baron, and who stole it if it was going the other way. */
    const contest = () => {
      const [side, other] = Math.random() < blueObjProb ? [blue, red] : [red, blue];
      const alive = (ts: SimTeamState) => ts.players.filter((p) => p.deadUntil <= minute);
      const thief = findStealer(alive(other), alive(side));
      if (!thief) return { side, stolen: '' };
      thief.steals += 1;
      return { side: other, stolen: booth.steal(thief, side.team) };
    };

    // Rift Herald (10..19 min, max 2)
    if (minute >= nextHeraldMin && minute <= 19 && heraldsSpawned < 2 && Math.random() < 0.45) {
      heraldsSpawned += 1;
      nextHeraldMin = minute + 6;
      const side = Math.random() < blueObjProb ? blue : red;
      side.heralds += 1;
      for (const p of side.players) p.gold += 50;
      for (const p of wardens(side)) p.moments += 1;
      log('herald', side.team.tid, booth.herald(side.team, jungler(side)));
    }

    // Dragon (5+ min, 5-min respawn)
    if (minute >= nextDragonMin && Math.random() < 0.5) {
      nextDragonMin = minute + 5;
      const { side, stolen } = contest();
      side.dragons += 1;
      for (const p of side.players) p.gold += 25;
      for (const p of wardens(side)) show(p, side);
      const isElder = side.dragons >= 5;
      if (isElder) side.elderUntil = minute + 3;
      log('dragon', side.team.tid, booth.dragon(side.team, jungler(side), side.dragons) + stolen);
    }

    // Baron Nashor (spawns at 20:00, 6-min respawn + setup; no 2nd Baron before 30:00)
    const baronChance = minute < 23 ? 0.08 : minute < 28 ? 0.22 : 0.32;
    if (minute >= nextBaronMin && Math.random() < baronChance) {
      nextBaronMin = Math.max(minute + 7, 30);
      const { side, stolen } = contest();
      side.barons += 1;
      side.baronUntil = minute + 3;
      for (const p of side.players) p.gold += 300;
      for (const p of wardens(side)) show(p, side);
      log('baron', side.team.tid, booth.baron(side.team, jungler(side)) + stolen);
    }

    // A split pusher takes a side tower while the rest are busy
    if (minute >= 14) {
      for (const [own, other] of [[blue, red], [red, blue]]) {
        const pusher = own.players.find((p) => p.deadUntil <= minute && playing(p, 'split'));
        if (!pusher || Math.random() >= 0.06 * pusher.strength) continue;
        if (other.outerTowersLeft > 0) other.outerTowersLeft -= 1;
        else if (other.innerTowersLeft > 0) other.innerTowersLeft -= 1;
        else if (other.inhibTowersLeft > 0) other.inhibTowersLeft -= 1;
        else continue;
        own.towers += 1;
        pusher.gold += 180;
        for (const p of own.players) p.gold += 40;
        pusher.moments += 1;
        log('tower', own.team.tid, booth.split(pusher, own.team));
      }
    }

    // 4. Structure Progression (Outer -> Inner -> Inhib Tower -> Inhibitor -> Nexus Towers -> Nexus)
    const siegeChance =
      minute < 9
        ? 0.04
        : minute < 16
          ? 0.3
          : minute < 25
            ? 0.58
            : minute < 34
              ? 0.86
              : 0.95; // escalating late-game siege prevents infinite stalls

    if (Math.random() < siegeChance) {
      const bSiege = teamStagePower(blue, minute, 'macro') * (blue.baronUntil > minute ? 1.25 : 1);
      const rSiege = teamStagePower(red, minute, 'macro') * (red.baronUntil > minute ? 1.25 : 1);
      const bluePush = Math.random() < logistic(bSiege - rSiege, 16);
      const atk = bluePush ? blue : red;
      const def = bluePush ? red : blue;

      // Herald accelerates outer/inner towers
      const bonusPush = atk.heralds > 0 && def.outerTowersLeft > 0 ? 1 : 0;
      const pushes = 1 + (atk.baronUntil > minute && minute >= 24 ? 1 : 0) + (minute >= 38 ? 1 : 0) + bonusPush;

      for (let step = 0; step < pushes; step++) {
        if (def.outerTowersLeft > 0) {
          def.outerTowersLeft -= 1;
          atk.towers += 1;
          for (const p of atk.players) p.gold += 120;
          if (!firstTowerTaken) {
            firstTowerTaken = true;
            for (const p of atk.players) p.gold += 50;
            log('tower', atk.team.tid, booth.tower(atk.team, 'first', atk.towers));
          } else {
            log('tower', atk.team.tid, booth.tower(atk.team, 'outer', atk.towers));
          }
        } else if (def.innerTowersLeft > 0) {
          def.innerTowersLeft -= 1;
          atk.towers += 1;
          for (const p of atk.players) p.gold += 125;
          log('tower', atk.team.tid, booth.tower(atk.team, 'inner', atk.towers));
        } else if (def.inhibTowersLeft > 0) {
          def.inhibTowersLeft -= 1;
          atk.towers += 1;
          for (const p of atk.players) p.gold += 85;
          log('tower', atk.team.tid, booth.tower(atk.team, 'base', atk.towers));
        } else if (def.inhibitorsDown === 0) {
          def.inhibitorsDown += 1;
          atk.inhibitorsDestroyed += 1;
          for (const p of atk.players) p.gold += 15;
          log('inhibitor', atk.team.tid, booth.tower(atk.team, 'inhibitor', atk.towers));
        } else if (def.nexusTowersLeft > 0) {
          def.nexusTowersLeft -= 1;
          atk.towers += 1;
          for (const p of atk.players) p.gold += 25;
          log('tower', atk.team.tid, booth.tower(atk.team, 'nexus', atk.towers));
        } else {
          // NEXUS DESTROYED!
          winner = bluePush ? 'blue' : 'red';
          log('nexus', atk.team.tid, booth.victory(atk.team, minute, trailed[bluePush ? 0 : 1]));
          break;
        }
      }
      if (winner) break;
    }

    const diffNow = goldDiff();
    trailed[0] = Math.max(trailed[0], -diffNow);
    trailed[1] = Math.max(trailed[1], diffNow);
    const turned = diffNow >= 0 && trailed[0] >= 4000 ? 0 : diffNow <= 0 && trailed[1] >= 4000 ? 1 : -1;
    if (turned >= 0 && !turnaroundTold) {
      turnaroundTold = true;
      const side = turned === 0 ? blue : red;
      log('story', side.team.tid, booth.turnaround(side.team, trailed[turned]));
    }

    if (minute % 2 === 0) {
      goldTimeline.push({ min: minute, diff: goldDiff(), win: winChance() });
    }
  }

  // Hard termination safeguard at minute 55 (if somehow neither nexus fell)
  const finalMin = Math.min(55, minute);
  if (!winner) {
    const bGold = getTeamGold(blue);
    const rGold = getTeamGold(red);
    winner = bGold >= rGold ? 'blue' : 'red';
    const atk = winner === 'blue' ? blue : red;
    log('nexus', atk.team.tid, booth.victory(atk.team, finalMin, trailed[winner === 'blue' ? 0 : 1]));
  }

  goldTimeline.push({ min: finalMin, diff: goldDiff(), win: winner === 'blue' ? 100 : 0 });

  // Backfill @15 if game ended before 15 (rare God Mode stomp)
  if (finalMin < 15) {
    for (let slot = 0; slot < 5; slot++) {
      blue.players[slot].csAt15 = Math.round(blue.players[slot].cs);
      red.players[slot].csAt15 = Math.round(red.players[slot].cs);
      blue.players[slot].goldAt15 = Math.round(blue.players[slot].gold);
      red.players[slot].goldAt15 = Math.round(red.players[slot].gold);
    }
  }

  // Finalize Box Scores
  const buildTeamBox = (side: SimTeamState, opp: SimTeamState, won: boolean): GameTeamBox => {
    const totalKills = side.players.reduce((s, p) => s + p.kills, 0);
    const totalDeaths = side.players.reduce((s, p) => s + p.deaths, 0);
    const totalAssists = side.players.reduce((s, p) => s + p.assists, 0);
    const totalGold = Math.round(side.players.reduce((s, p) => s + p.gold, 0));
    const totalDamage = Math.round(side.players.reduce((s, p) => s + p.damage, 0));

    const boxes: GamePlayerBox[] = side.players.map((sp, idx) => {
      const oppLane = opp.players[idx];
      const dmg = Math.round(sp.damage);
      const dpm = Math.round(dmg / Math.max(1, finalMin));
      const damageShare = totalDamage > 0 ? dmg / totalDamage : 0.2;
      const kp = totalKills > 0 ? Math.min(1, (sp.kills + sp.assists) / totalKills) : 0;
      const csDiff15 = sp.csAt15 - oppLane.csAt15;
      const goldDiff15 = sp.goldAt15 - oppLane.goldAt15;

      // Balanced per-game MVP score (0..120+)
      const kdaTerm = Math.min(14, (sp.kills * 1.2 + sp.assists * 0.7) / Math.max(1, sp.deaths + 0.5));
      const mvpScore =
        Math.round(
          (kdaTerm * 5.2 +
            damageShare * 45 +
            kp * 22 +
            clamp(goldDiff15 / 150, -10, 14) +
            (sp.role === 'SUP' ? sp.visionScore * 0.2 : sp.visionScore * 0.12) +
            (won ? 12 : 0)) *
            10
        ) / 10;

      const credit = creditFor(sp, side.players);
      const rated = gameImpact(
        {
          role: sp.role,
          goldDiff15,
          csDiff15,
          dpm,
          kills: sp.kills * credit.kills,
          assists: sp.assists,
          deaths: sp.deaths * credit.deaths,
          visionScore: Math.round(sp.visionScore),
          saves: sp.saves,
          steals: sp.steals + (sp.playstyle === 'split' ? sp.moments : 0),
          style: sp.playstyle,
        },
        won,
        finalMin
      );

      return {
        impact: rated.impact,
        laningImpact: rated.laning,
        fightingImpact: rated.fighting,
        visionImpact: rated.vision,
        pid: sp.player.pid,
        ign: sp.player.ign,
        role: sp.role,
        champId: sp.champ.id,
        champName: sp.champ.name,
        ovr: sp.player.ratings.ovr,
        kills: sp.kills,
        deaths: sp.deaths,
        assists: sp.assists,
        cs: Math.round(sp.cs),
        csAt15: sp.csAt15,
        csDiff15,
        gold: Math.round(sp.gold),
        goldDiff15,
        damage: dmg,
        dpm,
        damageShare,
        kp,
        visionScore: Math.round(sp.visionScore),
        wardsPlaced: Math.round(sp.wardsPlaced),
        wardsCleared: Math.round(sp.wardsCleared),
        firstBlood: sp.firstBlood,
        soloKills: sp.killKinds.solo ?? 0,
        damageTaken: Math.round(sp.damageTaken),
        saves: sp.saves,
        steals: sp.steals,
        killKinds: sp.killKinds,
        ...(sp.playstyle && { style: sp.playstyle, styleMoments: sp.moments }),
        mvpScore,
      };
    });

    return {
      tid: side.team.tid,
      won,
      kills: totalKills,
      deaths: totalDeaths,
      assists: totalAssists,
      gold: totalGold,
      damage: totalDamage,
      towers: side.towers,
      inhibitors: side.inhibitorsDestroyed,
      dragons: side.dragons,
      heralds: side.heralds,
      barons: side.barons,
      bans: side.bans,
      picks: side.picks,
      players: boxes,
      situations: [...side.situations],
    };
  };

  const blueBox = buildTeamBox(blue, red, winner === 'blue');
  const redBox = buildTeamBox(red, blue, winner === 'red');
  const winnerBox = winner === 'blue' ? blueBox : redBox;
  const mvpPlayer = [...winnerBox.players].sort((a, b) => b.mvpScore - a.mvpScore)[0];

  return {
    gid,
    season,
    day,
    playoffs,
    seriesId,
    roundName,
    gameNumber,
    durationMin: finalMin,
    blue: blueBox,
    red: redBox,
    winnerTid: winner === 'blue' ? blueTeam.tid : redTeam.tid,
    mvpPid: mvpPlayer.pid,
    playByPlay,
    goldTimeline,
  };
}
