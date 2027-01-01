import type { Round2 } from '../engine/round2/types';

export type Role = 'TOP' | 'JGL' | 'MID' | 'ADC' | 'SUP';

export const ROLES: Role[] = ['TOP', 'JGL', 'MID', 'ADC', 'SUP'];

export const ROLE_LABELS: Record<Role, string> = {
  TOP: 'Top',
  JGL: 'Jungle',
  MID: 'Mid',
  ADC: 'Bot',
  SUP: 'Support',
};

export type Region =
  | 'NA'
  | 'EU'
  | 'KR'
  | 'CN'
  | 'TW'
  | 'VN'
  | 'BR'
  | 'JP'
  | 'OCE'
  | 'TR'
  | 'LATAM';

export type PlayerArchetype =
  | 'exciting_newbie'
  | 'high_iq_vet'
  | 'late_bloomer'
  | 'lane_bully'
  | 'teamfight_carry'
  | 'mechanical_prodigy'
  | 'shotcaller'
  | 'mercenary';

export const ARCHETYPE_LABELS: Record<PlayerArchetype, string> = {
  exciting_newbie: 'Exciting Newbie',
  high_iq_vet: 'High-IQ Old Head',
  late_bloomer: 'Late-Career Peak',
  lane_bully: 'Lane Bully',
  teamfight_carry: 'Teamfight Carry',
  mechanical_prodigy: 'Mechanical Prodigy',
  shotcaller: 'Master Shotcaller',
  mercenary: 'Hired Mercenary',
};

export type SkillBadge = 'SC' | 'TP' | 'JC' | 'Tw' | 'CK' | 'CS' | 'Ag' | 'Ln' | 'TF';

export const SKILL_BADGE_INFO: Record<SkillBadge, { name: string; desc: string }> = {
  SC: { name: 'Shotcaller', desc: 'Elite macro awareness, leadership, and objective setups' },
  TP: { name: 'Team Player', desc: 'Elevates teammates through synergy and adaptability' },
  JC: { name: 'Jungle Control', desc: 'Dominates neutral objectives, smite fights, and pathing' },
  Tw: { name: 'Tower Siege', desc: 'Relentless map pressure and turret destruction' },
  CK: { name: 'Assassin / Killer', desc: 'High kill threat and clutch skirmish execution' },
  CS: { name: 'Farm Machine', desc: 'Clinical last-hitting and gold generation' },
  Ag: { name: 'Aggressor', desc: 'High-tempo playmaker willing to force fights' },
  Ln: { name: 'Lane Bully', desc: 'Punishes lane opponents for early CS and gold leads' },
  TF: { name: 'Teamfight God', desc: 'Takes over 5v5 fights with positioning and output' },
};

export interface PlayerRatings {
  season: number;
  // Mental
  adaptability: number;
  fortitude: number;
  consistency: number;
  teamPlayer: number;
  leadership: number;
  // Tactical
  awareness: number;
  laning: number;
  teamFighting: number;
  riskTaking: number;
  // Mechanical
  positioning: number;
  skillShots: number;
  lastHitting: number;
  summonerSpells: number;
  // Physical
  stamina: number;
  injuryResistance: number;
  // Computed
  ovr: number;
  pot: number;
}

export type RatingKey = Exclude<keyof PlayerRatings, 'season' | 'ovr' | 'pot'>;

export interface AvatarSpec {
  skinTone: string;
  hairColor: string;
  hairStyle: number; // 0..7
  eyeColor: string;
  glasses: number; // 0=none, 1=square, 2=round, 3=visor
  headset: boolean;
  expression: number; // 0..3
  facialHair: number; // 0..3
  bgPattern: number; // 0..3
}

export type ChampionClass =
  | 'Fighter'
  | 'Tank'
  | 'Mage'
  | 'Assassin'
  | 'Marksman'
  | 'Support';

export interface Champion {
  id: string;
  name: string;
  primaryRole: Role;
  roles: Role[];
  champClass: ChampionClass;
  early: number; // 1..100
  mid: number; // 1..100
  late: number; // 1..100
  damage: number; // 1..100
  toughness: number; // 1..100
  control: number; // 1..100
  mobility: number; // 1..100
  utility: number; // 1..100
}

export interface PlayerContract {
  amount: number; // in $K per year (e.g., 250 = $250K)
  exp: number; // final season year covered
  /** Paid on making All-League, winning MVP or winning the title. */
  bonus?: number;
}

export type TraitId =
  | 'playoff_riser' | 'stage_fright' | 'clutch' | 'shaky_hands' | 'quick_study' | 'easy_to_read'
  | 'comeback_king' | 'tilter' | 'closer' | 'coin_flipper' | 'early_demon' | 'slow_starter'
  | 'late_night' | 'fades_late' | 'upset_artist' | 'flat_track_bully' | 'grudge_holder' | 'overthinker'
  | 'iron_man' | 'burnout' | 'trendsetter' | 'stuck_in_past' | 'metronome' | 'streaky'
  | 'locker_room_glue' | 'diva' | 'gamer' | 'practice_hero';

export type Situation =
  | 'playoffs' | 'decider' | 'late_series' | 'behind' | 'ahead' | 'early' | 'long_game'
  | 'stronger' | 'former' | 'season_end' | 'new_style' | 'streak' | 'team' | 'always';

export interface PlayerTrait {
  id: TraitId;
  /** Matches played in the trait's situation. */
  seen: number;
  /** Set when something other than match play revealed it, such as mentoring. */
  revealed?: boolean;
}

/** A hot or cold run. Ratings never change. */
export interface PlayerStreak {
  hot: boolean;
  /** Matches left, including the next one. */
  left: number;
}

export interface PlayerStatsLine {
  season: number;
  tid: number;
  playoffs: boolean;
  gp: number;
  wins: number;
  losses: number;
  minutes: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  csAt15: number;
  csDiff15: number;
  gold: number;
  goldDiff15: number;
  damage: number;
  damageShareSum: number;
  kpSum: number;
  visionScore: number;
  wardsPlaced: number;
  wardsCleared: number;
  firstBloods: number;
  soloKills: number;
  towers: number;
  dragons: number;
  heralds: number;
  barons: number;
  mvpScoreSum: number;
  champsPlayed: Record<string, number>;
  /** Matches with an Impact score. Missing in seasons played before it existed. */
  impactGp?: number;
  impactSum?: number;
  laningSum?: number;
  fightingSum?: number;
  visionImpactSum?: number;
  /** Matches at 90 Impact or better. */
  goodGames?: number;
  /** Matches with the defensive stats below, and their minutes. Missing in seasons played before they existed. */
  defenseGp?: number;
  defenseMinutes?: number;
  damageTaken?: number;
  saves?: number;
  steals?: number;
  /** Matches played with a style, and how many times it showed. */
  styleGp?: number;
  styleMoments?: number;
}

export interface PlayerAwardEntry {
  season: number;
  type: string;
  tid?: number;
}

export type TeamStrategy = 'win_now' | 'retool_2_3y' | 'rebuild_5y' | 'balanced';

export const TEAM_STRATEGY_LABELS: Record<
  TeamStrategy,
  { label: string; short: string; color: string; desc: string }
> = {
  win_now: {
    label: 'Win Now (Contend)',
    short: 'Win Now',
    color: '#dc2626',
    desc: 'Chasing a title immediately — values proven OVR & veterans over raw prospects.',
  },
  retool_2_3y: {
    label: '2–3yr Retool',
    short: 'Retool 2–3y',
    color: '#2563eb',
    desc: 'Building around a rising core — targets 20–24yo prime starters and upside.',
  },
  rebuild_5y: {
    label: '5yr Rebuild',
    short: 'Rebuild 5y',
    color: '#059669',
    desc: 'Long-term youth overhaul — prizes high-POT prospects (≤21) and deals aging vets.',
  },
  balanced: {
    label: 'Balanced',
    short: 'Balanced',
    color: '#64748b',
    desc: 'Flexible roster construction balancing present competitiveness and future upside.',
  },
};

export interface RoleAdaptState {
  /** Season corresponding to `games` counts. */
  season: number;
  /** Games played in each off-role during `season` (regular season, playoffs, and Worlds). */
  games: Partial<Record<Role, number>>;
  /** Accumulated qualifying seasons (>= 12 GP) per off-role toward a full role swap. */
  seasonsByRole?: Partial<Record<Role, number>>;
}

export type AcademyMold =
  | 'lane_bully'
  | 'teamfight_carry'
  | 'macro_brain'
  | 'mechanical_prodigy'
  | 'flex_sub';

/** One part of a year's growth, paid before the offseason. */
export interface GrowthBeat {
  day: number;
  delta: number; // OVR
  why: string;
}

/**
 * A player's year, drawn once at the first checkpoint and read again at each later one, so the odds
 * can change during a season while the luck stays the same.
 */
export interface GrowthYear {
  season: number;
  kind: number; // roll for the kind of year, 0..1
  size: number; // roll for its size, 0..1
  beats: GrowthBeat[];
  /** What the checkpoints have added to each rating. */
  paid: Partial<Record<RatingKey, number>>;
  startSkills: SkillBadge[];
}

export interface Player {
  /** This season's mid-season growth. Cleared by the offseason. */
  growthYear?: GrowthYear;
  pid: number;
  firstName: string;
  lastName: string;
  ign: string;
  role: Role;
  secondaryRole?: Role;
  roleAdapt?: RoleAdaptState;
  age: number;
  bornYear: number;
  region: Region;
  country: string;
  archetype: PlayerArchetype;
  avatar: AvatarSpec;
  /** The club's one long deal: no trade or release through season `until`. */
  cornerstone?: { tid: number; until: number };
  tid: number; // >= 0 team id, -1 free agent, -2 retired, -3 academy, -4 abroad
  rosterSlot: number; // 0..4 starter slots matching ROLES, >=5 bench
  contract: PlayerContract;
  ratings: PlayerRatings;
  ratingsHistory: PlayerRatings[];
  skills: SkillBadge[];
  champMastery: Record<string, number>; // champId -> 35..100
  stats: PlayerStatsLine[];
  awards: PlayerAwardEntry[];
  storyline: TimelineEvent[];
  yearsWithTeam: number;
  yearsStarted?: number;
  peakOvr: number;
  mentorPid?: number;
  hof?: boolean;
  retiredYear?: number;
  watch?: boolean;
  locked?: boolean;
  godModeEdited?: boolean;
  happiness?: number; // 0..100
  /** Mood from kind acts that leave no memory. It fades over a few weeks. */
  moodLift?: number;
  tradeRequested?: boolean;
  /** Team the player won't sign with again after it broke a promise. */
  refusesTid?: number;
  /** Team whose academy the player is in. Their `tid` is then ACADEMY_TID. */
  academyTid?: number;
  /** Last season whose first half they spent in an academy, which is what earns its training. */
  academySeason?: number;
  /** Age at which an academy took them on. */
  joinedAcademyAge?: number;
  /** Has a professional deal, so other clubs can't take them out of the academy. */
  proDeal?: boolean;
  /** What a first professional deal pays on the roster. */
  rosterPay?: number;
  /** Club whose academy raised them, until they leave it. */
  homegrownTid?: number;
  /** Targeted training mold chosen while in the academy. */
  academyMold?: AcademyMold;
  /** Target secondary role when training under the flex_sub mold. */
  academySecondaryRole?: Role;
  /** Completed seasons spent training under the current academy mold. */
  academyMoldYears?: number;
  /** The window in which the user last spent time with this kid. */
  academyCheckIn?: string;
  /** Regular-season fatigue (0..100). */
  fatigue?: number;
  /** Manual request to rest the starter for the next regular-season game. */
  restNextGame?: boolean;
  /** The user's own call for a match day: true rests the player, false plays them whatever the coaches think. */
  restCalls?: Record<number, boolean>;
  /** Hidden until confirmed. */
  traits?: PlayerTrait[];
  /** An analyst's guess about a young player, not always right. */
  /** How much more the next contract demand asks for after last season's awards, as a share. */
  awardRaise?: number;
  /** Season whose free agency the club has this player up for buyout. */
  listedSeason?: number;
  /** Season in which the player narrowly missed an award: less happy, better odds of a good year. */
  snubbedSeason?: number;
  /** Season an All-League player on a struggling team asked for help. */
  wantsHelpSeason?: number;
  /** Club id in internationalRivals when tid === -4 (playing abroad). */
  abroadClubId?: string;
  /** Original 800_000+ rival PID when poached from an abroad club, for Worlds history lookup. */
  originRivalPid?: number;
  /** Naturalized or grandfathered residency regions. */
  residentRegions?: Region[];
  /** Active language/communications ramp-up after a cross-language move. */
  synergyRamp?: { region: Region; games: number; need: number };
  /** Active overseas academy loan. */
  loan?: AcademyLoan;
  /** Last completed or recalled overseas academy loan. */
  lastLoan?: {
    season: number;
    league: string;
    clubName: string;
    region: Region;
    matchesPlayed: number;
    wins: number;
    losses: number;
  };
  /** Origin club when recruited from an international league. */
  fromAbroad?: { clubId: string; clubName: string; league: string; season: number };
  /** Skill badges taught by a mentor, kept even when the ratings alone wouldn't give them. */
  /** Last season in which a mentoring lesson worked. */
  lessonSeason?: number;
  /** Id of the written career this player follows. */
  legend?: string;
  chapter?: CareerChapter;
  /** Games and total Impact on each champion. */
  champLog?: Record<string, [number, number]>;
  signature?: { champ: string; season: number };
  learnedSkills?: SkillBadge[];
  rumor?: TraitId;
  streak?: PlayerStreak;
  /** Things that happened between this player and the user, at most five. */
  memories?: Memory[];
  /** The last very bad match, until the player's next one. */
  roughGame?: { season: number; line: string; seriesId?: string };
  duo?: { pid: number; ign: string; play: string };
  /** A nickname the league has given this player, and why. A higher tier replaces a lower one. */
  epithet?: { name: string; why: string; season: number; tier: number };
  /** An object from the user's shelf that this player carries. */
  heirloom?: { id: string; trait: TraitId };
  letter?: PlayerLetter;
  number?: number;
  /** A retired legend's number, with what comes attached to it. */
  ghost?: { number: number; ign: string; gift: TraitId; flaw: TraitId; atPeace?: boolean };
  /** What a bench player does between matches. */
  benchJob?: BenchJob;
  /** Set for a prospect the user raised in an Origin Run. */
  origin?: PlayerOrigin;
  parentPid?: number;
  /** Season the player came out of retirement. A player comes back only once. */
  comeback?: number;
  /** Rating points from free evenings this season. */
  evening?: { season: number; gains: number; skipped: number };
  /** Impact in the last few matches, newest last. */
  recentImpact?: number[];
  /** Impact by situation as [matches, total], which is how a sharp reader spots a trait. */
  splits?: Partial<Record<Situation, [number, number]>>;
}

export interface Memory {
  id: string;
  season: number;
  day: number;
  /** 1 to 3. A heavier memory pushes out a lighter one. */
  weight: number;
  good: boolean;
  /** The club it is about. */
  tid: number;
  text: string;
  /** Shared team events, such as a title, don't mark a grudge or a debt on their own. */
  about?: number;
}

export type HopeKind = 'title' | 'title_friends' | 'allleague' | 'stay' | 'worlds' | 'starter';

export interface PlayerLetter {
  season: number;
  tid: number;
  hope: HopeKind;
  text: string;
}

export interface OpenedLetter {
  pid: number;
  ign: string;
  season: number;
  written: number;
  text: string;
  happened: string;
  granted: boolean;
}

export type OriginWish = 'beat_friend' | 'title' | 'all_league' | 'mvp' | 'worlds' | 'big_contract';

export interface PlayerOrigin {
  season: number;
  hometown: string;
  champion: string;
  wish: OriginWish;
  friendPid?: number;
  granted?: number;
  /** One line per card, in order. */
  story: string[];
  /** Rating on the day they entered the draft. */
  debutOvr?: number;
  strength?: OriginArea;
  weakness?: OriginArea;
  /** The object they left on your shelf. */
  keepsake?: string;
  /** What you told them through their first season. */
  diary?: string[];
}

export type OriginArea = 'laning' | 'fights' | 'mechanics' | 'sense' | 'nerve';

/** What the user settles after the last card. */
export interface OriginBuild {
  ign?: string;
  role?: Role;
  /** Champion id. */
  champion?: string;
  strength?: OriginArea;
  weakness?: OriginArea;
  done?: boolean;
}

export interface Carrier {
  pid: number;
  ign: string;
  from: number;
  to?: number;
  titles: number;
}

export interface Heirloom {
  id: string;
  name: string;
  trait: TraitId;
  season: number;
  holder?: number;
  carriers: Carrier[];
  /** Season a lost final marked it, and the season a win made the mark matter. */
  scar?: number;
  healed?: number;
}

export interface EveningState {
  season: number;
  day: number;
  pids: number[];
  result?: string;
}

export interface RetiredNumber {
  number: number;
  pid: number;
  ign: string;
  season: number;
  gift: TraitId;
  flaw: TraitId;
}

export type MysteryKind = 'burnout' | 'leak' | 'rival';

/** The season's locker room case. */
export interface Mystery {
  season: number;
  kind: MysteryKind;
  culprit: number;
  suspects: number[];
  clues: string[];
  /** Set once the user has had the conversation, or passed on it. */
  result?: string;
}

/** A trade the game keeps playing out as if it had been turned down. */
export interface Timeline {
  id: string;
  season: number;
  tid: number;
  /** The players who left and arrived. */
  out: number[];
  in: number[];
  label: string;
  reports: TimelineReport[];
}

export interface TimelineReport {
  season: number;
  actualWins: number;
  otherWins: number;
  games: number;
  actualTitle: boolean;
  otherTitle: boolean;
  text: string;
}

/** Who the user wants in each role there. A role left out means their own starter, whoever that is that season. */
export type RosterPicks = Partial<Record<Role, number>>;

/** One season a picked five played in a copy of the league. */
export interface RosterSeason {
  season: number;
  tid: number;
  wins: number;
  losses: number;
  result: string;
  championTid: number;
  mvp?: { ign: string; tid: number };
  worldsChampion?: string;
  wonWorlds: boolean;
  table: { tid: number; wins: number; losses: number }[];
  /** The five who started there. `from` is the club a borrowed player came from. */
  lineup: { pid: number; ign: string; role: Role; from?: number; ovr: number; gp: number; kda: number }[];
}

export interface WhatIfRoster {
  id: number;
  /** Can be changed at any time, and counts from the next season to start. */
  picks: RosterPicks;
  /** The picks a season started with. `key` names the saved copy of the league it is played from. */
  locked?: { season: number; tid: number; key: string; picks: RosterPicks };
  seasons: RosterSeason[];
}

/** A league played on by the AI as if one of the user's choices had gone the other way. */
export interface OtherWorld {
  id: string;
  kind: 'trade' | 'let_go' | 'draft';
  /** When the choice was made, and the first season that differs. */
  season: number;
  first: number;
  tid: number;
  /** Players the user has there and not here, and the other way round. */
  out: number[];
  in: number[];
  /** Players numbered from here on are different people in the two worlds. */
  nextPid: number;
  label: string;
  /** What the user really did, as in "you traded Moss". */
  did: string;
  years: OtherYear[];
  mirrors?: MirrorMatch[];
  /** The copy was lost before its last season. */
  over?: boolean;
}

export interface OtherYear {
  season: number;
  wins: number;
  losses: number;
  result: string;
  championTid: number;
  mvp?: { ign: string; tid: number };
  worldsChampion?: string;
  wonWorlds: boolean;
  table: { tid: number; wins: number; losses: number }[];
  squad?: HistoricalRosterSnapshot;
  lives: { pid: number; tid: number; ovr: number; pot: number; gp: number; kda: number; awards: string[] }[];
}

export interface MirrorMatch {
  season: number;
  won: boolean;
  mvp: string;
  ours: { ign: string; ovr: number }[];
  theirs: { ign: string; ovr: number }[];
  games: { won: boolean; kills: number; foeKills: number; minutes: number }[];
}

export interface OriginRun {
  season: number;
  seed: number;
  cards: string[];
  picks: (0 | 1)[];
  /** The rookie it produced, once the class has been made. */
  pid?: number;
  skipped?: boolean;
  /** The one change of day has been used. */
  swapped?: boolean;
  build?: OriginBuild;
}

export type MentorLesson = 'skill' | 'flaw' | 'strength';

/** The staff's work for a season: every match now, or a few players' growth. */
export type StaffFocus = 'now' | 'grow';
/** Bold expects a club's usual style, and surprise expects anything else. */
export type SeriesPlan = 'safe' | 'bold' | 'surprise';
/** A choice that can be thanked for a player's growth. */
export type GrowthChoice = 'build' | 'grow' | 'token';

/** What a club chose for a season. */
export interface ClubChoices {
  season: number;
  staff?: StaffFocus;
  growPids?: number[];
  /** Players a growth token was used on. */
  tokenPids?: number[];
  /** True when nobody chose and the coach did. */
  byCoach?: boolean;
  /** The roster on opening day. */
  squad?: number[];
  /** Whether that roster was still together at the end of the regular season. */
  held?: boolean;
}

/** The user's choices this season and what is known of their effects. */
export interface SeasonDecisions {
  season: number;
  midseason?: 'buy' | 'sell' | 'hold';
  series: { id: string; name: string; foe: string; plan: SeriesPlan; right?: boolean }[];
  growth: { pid: number; ign: string; choice: GrowthChoice }[];
  /** How the season aim turned out. */
  aim?: { name: string; text: string; good?: boolean };
}

export interface SeasonReview {
  season: number;
  tid: number;
  lines: { choice: string; text: string; good?: boolean }[];
}

export interface MentorPair {
  /** What the pair works on this season. Left out means the likeliest lesson. */
  lesson?: MentorLesson;
  mentorPid: number;
  menteePid: number;
}

export interface TeamSeasonHistory {
  season: number;
  wins: number;
  losses: number;
  playoffResult: string;
  teamOvr: number;
  payroll: number;
  rosterPids: number[];
  /** Playoff series this season, for rivalry chapters. */
  meetings?: { tid: number; won: boolean }[];
  /** Starters at season’s end who came through this club’s academy. */
  homegrown?: number[];
  /** Players who rose at the mid-season checkpoints. */
  risers?: { pid: number; delta: number }[];
}

export type TeamIconId =
  | 'storm'
  | 'crown'
  | 'koi'
  | 'syndicate'
  | 'warden'
  | 'kraken'
  | 'dragon'
  | 'spectre'
  | 'forge'
  | 'mirage'
  | 'zenith'
  | 'viper'
  | 'redstar'
  | 'knight'
  | 'lotus'
  | 'ronin'
  | 'riptide'
  | 'sentinel'
  | 'ember'
  | 'titan'
  | 'phantom'
  | 'pagoda'
  | 'mariner'
  | 'hussar'
  | 'comet'
  | 'tide'
  | 'crane'
  | 'stag'
  | 'golem'
  | 'bull'
  | 'wolf'
  | 'harbour'
  | 'sun'
  | 'ray'
  | 'gryphon'
  | 'valkyrie'
  | 'hawk'
  | 'phoenix';

export const TEAM_ICON_LABELS: Record<TeamIconId, string> = {
  storm: 'Storm Lightning',
  crown: 'Royal Crown',
  koi: 'Koi Crest',
  syndicate: 'Syndicate Crossblades',
  warden: 'Watchtower Bastion',
  kraken: 'Kraken Trident',
  dragon: 'Imperial Dragon',
  spectre: 'Jade Spectre',
  forge: 'Forge Anvil & Flame',
  mirage: 'Desert Sun & Crescent',
  zenith: 'Zenith Peak & Sun',
  viper: 'Viper Fangs',
  redstar: 'Crimson Five-Point Star',
  knight: 'Templar Broadsword',
  lotus: 'Blooming Lotus',
  ronin: 'Crossed Katana',
  riptide: 'Riptide Waves',
  sentinel: 'Sentinel Shield',
  ember: 'Rising Embers',
  titan: 'Titan Pillars',
  phantom: 'Phantom Mask',
  pagoda: 'Imperial Pagoda',
  mariner: 'Ship’s Anchor',
  hussar: 'Hussar Wings',
  comet: 'Falling Comet',
  tide: 'Breaking Tide',
  crane: 'Flying Crane',
  stag: 'Stag Antlers',
  golem: 'Stone Golem',
  bull: 'Bull Horns',
  wolf: 'Howling Wolf',
  harbour: 'Harbour Junk',
  sun: 'Radiant Sun',
  ray: 'Manta Ray',
  gryphon: 'Gryphon Crest',
  valkyrie: 'Valkyrie Winged Helm',
  hawk: 'Swooping Hawk',
  phoenix: 'Rising Phoenix',
};

export interface Team {
  tid: number;
  city?: string;
  mascot?: string;
  name: string;
  abbrev: string;
  region: Region;
  color: string;
  secondaryColor: string;
  icon?: TeamIconId;
  customBranded?: boolean;
  wins: number;
  losses: number;
  cash: number; // in $K
  hype: number; // 0..1
  faTrust?: number; // 0..100 free-agent trust reputation (default 75)
  scoutAdvisorSeason?: number; // season through which the paid scout advisor is active
  mentorPairs: MentorPair[];
  /** A starter looking after each of these academy players. */
  siblings?: { starterPid: number; kidPid: number }[];
  /** Who follows each of these veterans once they are gone. */
  heirs?: { veteranPid: number; heirPid: number }[];
  /** The academy player who plays the next match. */
  debut?: number;
  /** The academy against the starters, the latest last. */
  scrims?: { season: number; day: number; gap: number; won: boolean; score: string; closestPid?: number }[];
  /** Season whose salaries have been paid. */
  paidSeason?: number;
  /** True once the owner has covered a shortfall, which happens only once. */
  bailedOut?: boolean;
  /** Season in which the club used its one buyout. */
  buyoutSeason?: number;
  /** Season in which the club bought its one listed player. */
  listBuyoutSeason?: number;
  /** Season in which the club used its one cross-region winter buyout. */
  intlBuyoutSeason?: number;
  /** The style the club plays when no game plan is set. */
  style?: GamePlan;
  /** The style played last season, and for how many seasons running. */
  styleRecord?: { style: GamePlan; seasons: number };
  /** Titles rivals have studied this team through. */
  titlesStudied?: number;
  choices?: ClubChoices;
  academyLevel?: 1 | 2 | 3;
  /** Academy level the club pays for each season. The real one moves a step a year toward it. */
  academyPlan?: 1 | 2 | 3;
  /** Role the academy scouts prioritize in incoming youth classes. */
  academyScoutRole?: Role;
  /** The user's second team this season. */
  academyRecord?: { season: number; wins: number; losses: number };
  retiredNumbers?: RetiredNumber[];
  /** Matches that pairs of teammates have been through together, by "lowPid-highPid". */
  bonds?: Record<string, number>;
  strategy?: TeamStrategy;
  /** Season the current plan started. Teams keep a plan for its whole length. */
  planSince?: number;
  /** How to play matches. Unset leaves it to the coaches, who pick the roster's strongest suit. */
  gamePlan?: GamePlan;
  /** The plan the user has called lately and how many matches running, which rivals notice. */
  planLog?: { season: number; plan: GamePlan; times: number };
  /** True when the user picks substitutes themselves during a series. */
  manualBench?: boolean;
  history: TeamSeasonHistory[];
}

export interface PlayByPlayEvent {
  minute: number;
  type:
    | 'draft'
    | 'first_blood'
    | 'kill'
    | 'tower'
    | 'dragon'
    | 'herald'
    | 'baron'
    | 'inhibitor'
    | 'teamfight'
    | 'nexus'
    /** A booth note about the match or its players. */
    | 'story';
  tid: number; // -1 for neutral/draft
  text: string;
  goldDiff: number; // blue - red in gold
  score?: [number, number]; // blue and red kills at this moment
  win?: number; // blue's chance of winning at this moment, 0 to 100
  /** Kills since the previous event, as [killer, victim, ...assists]. Blue is 0-4, red is 5-9. */
  kills?: number[][];
}

/** How a kill came about. */
export type KillKind = 'solo' | 'gank' | 'dive' | 'pick' | 'teamfight';

/** How a player plays. See engine/playstyle. */
export type PlaystyleId =
  | 'split' | 'anchor' | 'duelist'
  | 'ganker' | 'farmer' | 'warden'
  | 'roamer' | 'assassin' | 'mage'
  | 'hypercarry' | 'bully' | 'safe'
  | 'engage' | 'protector' | 'rover';

export interface GamePlayerBox {
  pid: number;
  ign: string;
  role: Role;
  champId: string;
  champName: string;
  ovr: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  csAt15: number;
  csDiff15: number;
  gold: number;
  goldDiff15: number;
  damage: number;
  dpm: number;
  damageShare: number;
  kp: number;
  visionScore: number;
  wardsPlaced: number;
  wardsCleared: number;
  firstBlood: boolean;
  soloKills: number;
  mvpScore: number;
  /** Came on in place of one of the club's first-choice five. */
  sub?: boolean;
  /** The first-choice player they replaced. */
  subFor?: string;
  /** Damage from enemy players. This and the three below are missing in matches saved before they existed. */
  damageTaken?: number;
  /** Teammates pulled out of a fight they would have died in. */
  saves?: number;
  /** Dragons and Barons taken from the side that was about to get them. */
  steals?: number;
  /** Kills by how they came about. */
  killKinds?: Partial<Record<KillKind, number>>;
  /** 100 is average for the role and result. Missing in matches saved before it existed. */
  impact?: number;
  laningImpact?: number;
  fightingImpact?: number;
  visionImpact?: number;
  /** The style they played to, and how many times it showed. Missing for all-rounders and older matches. */
  style?: PlaystyleId;
  styleMoments?: number;
}

export interface GameTeamBox {
  tid: number;
  won: boolean;
  kills: number;
  deaths: number;
  assists: number;
  gold: number;
  damage: number;
  towers: number;
  inhibitors: number;
  dragons: number;
  heralds: number;
  barons: number;
  bans: string[];
  picks: string[];
  players: GamePlayerBox[];
  /** Situations this side played through, which hidden traits react to. */
  situations?: Situation[];
}

/** One Playbook card at work in a game. */
export interface CardResult {
  name: string;
  grade: 'common' | 'rare' | 'legendary';
  /** Win chance points it gave the user, below zero when it was the wrong call. */
  points: number;
  text: string;
  /** What it does in the games after this one. */
  after?: string;
}

export interface GameRecord {
  gid: number;
  season: number;
  day: number;
  playoffs: boolean;
  seriesId?: string;
  roundName?: string;
  gameNumber?: number;
  durationMin: number;
  blue: GameTeamBox;
  red: GameTeamBox;
  winnerTid: number;
  mvpPid: number;
  playByPlay: PlayByPlayEvent[];
  goldTimeline: { min: number; diff: number; win?: number }[]; // win = blue's chance, 0 to 100
  /** Each analyst's percentage for blue, fixed before the match. Missing at Worlds and in older saves. */
  analystOdds?: number[];
  /** What the user's Playbook cards did to this game. */
  cards?: CardResult[];
  /** What shaped a match of the user's before it began, largest first. */
  why?: WhyLine[];
  /** The user's place in the table before and after the match day. */
  moved?: [number, number];
}

export interface WhyLine {
  text: string;
  /** Win chance points, above zero when it helped the user. */
  points: number;
}

export interface ScheduleGame {
  id: string;
  day: number;
  blueTid: number;
  redTid: number;
  playoffs: boolean;
  seriesId?: string;
  roundName?: string;
  gameNumber?: number;
  played: boolean;
  gid?: number;
}

export interface PlayoffSeries {
  id: string;
  round: number; // 0=Quarterfinals, 1=Semifinals, 2=Finals, 10 and up=Worlds qualifier
  roundName: string;
  bestOf: number;
  highSeedTid: number; // -1 if TBD
  lowSeedTid: number; // -1 if TBD
  highSeed: number;
  lowSeed: number;
  highWins: number;
  lowWins: number;
  winnerTid?: number;
  gids: number[];
  mvpPid?: number;
  nextSeriesId?: string;
  nextSlot?: 'high' | 'low';
}

export interface AwardRecipient {
  pid: number;
  ign: string;
  tid: number;
  role: Role;
  ovr: number;
  score: number;
  summary: string;
}

export type OwnerType = 'youth' | 'showman' | 'accountant' | 'win_now';
/** What the season is for: bring on youth, play it straight, or spend now to win now. */
export type SeasonAim = 'build' | 'compete' | 'all_in';

export interface OwnerGoal {
  kind:
    | 'playoffs'
    | 'budget'
    | 'keep_star'
    | 'beat_rank'
    | 'beat_rival'
    | 'hype'
    | 'rookie_impact'
    | 'two_allstars'
    | 'bot_lane'
    | 'grow';
  pid?: number;
  tid?: number;
  value?: number;
}

export interface OwnerMeeting {
  season: number;
  type: OwnerType;
  expectedRank: number;
  imperative: OwnerGoal;
  teamGoal: OwnerGoal;
  playerGoal: OwnerGoal;
  /** Unset until the user chooses. The season is then played as 'compete'. */
  aim?: SeasonAim;
  imperativeMet?: boolean;
}

export interface OwnerReport {
  season: number;
  tid: number;
  results: number;
  players: number;
  goals: number;
  /** Points for the season aim. Reports from before aims hold the owner promises here. */
  promises: number;
  aim?: SeasonAim;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  security: number;
  imperativeMet: boolean;
  teamMet: boolean;
  playerMet: boolean;
  fired?: boolean;
}

export interface OwnerState {
  type: OwnerType;
  security: number;
  meeting?: OwnerMeeting;
  reports: OwnerReport[];
  /** Seasons of patience left, including the tougher last one. */
  patience?: number;
  /** The last season an all-in fell short, after which the owner won't fund another at once. */
  allInFailed?: number;
  /** Clubs on offer after a firing. */
  jobOffers?: { tid: number; type: OwnerType }[];
}

export interface MetaState {
  season: number;
  strong: GamePlan;
  weak: GamePlan;
  previousStrong?: GamePlan;
  /** Champions changed by this season's patch, by name. */
  buffed?: string[];
  nerfed?: string[];
}

export type DynastyTier = 'champion' | 'repeat' | 'dynasty' | 'reign';
export type CareerChapter = 'prospect' | 'breakout' | 'star' | 'icon' | 'twilight';

export type WorldKind = 'random' | 'storyline' | 'fixed';

export interface AwardBallot {
  analyst: 'numbers' | 'star' | 'form' | 'historian' | 'loyalist';
  /** Player ids, first place first. */
  picks: number[];
}

/** The All-Stars and MVP race as they stood halfway through a season. */
export interface MidseasonAwards {
  season: number;
  allStarBlue: AwardRecipient[];
  allStarRed: AwardRecipient[];
  mvpRace: AwardRecipient[];
}

export interface SeasonAwards {
  /** Highest Impact of the season, with no vote. */
  outstanding?: AwardRecipient;
  mvpBallots?: AwardBallot[];
  /** Set when the MVP vote was won by 3 points or fewer. */
  controversial?: boolean;
  season: number;
  championTid: number;
  runnerUpTid: number;
  mvp?: AwardRecipient;
  finalsMvp?: AwardRecipient;
  semifinalsMvps: AwardRecipient[];
  roy?: AwardRecipient;
  mip?: AwardRecipient;
  /** The best player off a bench. */
  sixthMan?: AwardRecipient;
  allLeagueFirst: AwardRecipient[];
  allLeagueSecond: AwardRecipient[];
  allLeagueThird: AwardRecipient[];
  allStarBlue: AwardRecipient[];
  allStarRed: AwardRecipient[];
}

/** The regular season's awards, fixed when it ends so playoff games can't change them. */
export interface RegularAwards
  extends Pick<
    SeasonAwards,
    | 'season' | 'mvp' | 'outstanding' | 'mvpBallots' | 'controversial' | 'roy' | 'mip' | 'sixthMan'
    | 'allLeagueFirst' | 'allLeagueSecond' | 'allLeagueThird' | 'allStarBlue' | 'allStarRed'
  > {
  mvpRace: AwardRecipient[];
  /** Players who feel they were passed over. */
  snubbed: number[];
}

export type BenchJob = 'scout' | 'scrim' | 'voice';

export interface TimelineEvent {
  id: string;
  season: number;
  day: number;
  type:
    | 'debut'
    | 'award'
    | 'championship'
    | 'trade'
    | 'signing'
    | 'release'
    | 'breakout'
    | 'mentor'
    | 'feat'
    | 'retirement'
    | 'playoffs'
    | 'league';
  text: string;
  pids?: number[];
  tids?: number[];
  gid?: number;
}

export interface ProgressionReportEntry {
  pid: number;
  ign: string;
  tid: number;
  role: Role;
  age: number;
  archetype: PlayerArchetype;
  oldOvr: number;
  newOvr: number;
  oldPot: number;
  newPot: number;
  breakthrough: boolean;
  mentorBoost: boolean;
  mentorIgn?: string;
  performanceCushion: boolean;
  yearKind?: 'leap' | 'growth' | 'stall' | 'regress';
  potEvent?: string; // named event that let POT rise early
  focusBoost?: boolean;
  playingTimeGp?: number;
  topGains?: { label: string; delta: number }[];
  topDrops?: { label: string; delta: number }[];
  newSkill?: SkillBadge;
  evolvedArchetype?: PlayerArchetype;
  note: string;
}

export interface GodModeSettings {
  /** Pay part of each year's growth during the season. On unless set to false. */
  midSeasonGrowth?: boolean;
  enabled: boolean;
  godModeInPast: boolean;
  salaryCap: number; // in $K, e.g. 2500 = $2.5M
  capType: 'soft' | 'hard' | 'none';
  minContract: number; // $K
  maxContract: number; // $K
  disableFiring: boolean;
  /** Salaries are paid from cash. Off in leagues from before budgets until they accept it. */
  realBudget?: boolean;
  /** Competitive rules: rivals price trades properly and answer signings. Unset in leagues from before them. */
  toughRivals?: boolean;
  /** Max imports allowed in starting 5 (0..4, 5 = unlimited). */
  importLimit?: number;
  /** Toggle cross-language comms/synergy ramp-up. */
  languageRamp?: boolean;
  forceTrades: boolean;
  noReleasePenalty: boolean;
  progressionMultiplier: number; // 0.5..2.0
  regressionCushionMultiplier: number; // 0.5..2.0
  breakthroughRate: number; // 0..3.0 multiplier
  spectatorMode: boolean;
}

export interface InternationalTeam {
  id: string; // e.g. 'reg-0' or 'intl-lck-1'
  tid?: number; // present if regional league team
  city?: string;
  mascot?: string;
  name: string;
  abbrev: string;
  region: Region;
  color: string;
  secondaryColor: string;
  icon?: TeamIconId;
  seedLabel: string; // e.g. 'PRL #1', 'LCK #1', 'LPL #1'
  starters: Player[];
  /** Everyone on the roster when Worlds began (regional teams only; missing in older saves) */
  rosterPids?: number[];
  worldsTitles: number;
  /** Where a visiting club is in its rise and fall, and the seasons left in it. */
  era?: { phase: RivalPhase; left: number };
  /** The player the club is known for. Only the best few have one. */
  star?: { pid: number; since: number };
  /** What last winter changed: the rating before it, and who came and went. */
  year?: { season: number; was: number; joined: { ign: string; club?: string }[]; left: { ign: string; club?: string }[] };
  /** Introduction written when Worlds starts (missing in older saves) */
  blurb?: TeamBlurb;
}

/** News from another league, told on the day it happened. */
export interface AbroadNews {
  day: number;
  /** The club it is about, and the one it beat or passed. */
  club: string;
  foe?: string;
  text: string;
  /** How it reads once the season is over. */
  past: string;
  /** The bigger, the more worth telling. */
  size: number;
}

export interface AbroadSeason {
  season: number;
  /** Day, winner and loser of every match, oldest first. */
  results: [number, string, string][];
  news: AbroadNews[];
}

/** How the user approached a Clash series: with their best plans, or hiding them from the clubs at Worlds. */
export type ClashPlan = 'best' | 'hidden';

/** One academy player in an Academy Worlds side. */
export interface AcademyWorldsPick {
  pid: number;
  ign: string;
  /** The role they played, which is not their own when `offRole`. */
  role: Role;
  offRole: boolean;
  /** OVR going in. */
  ovr: number;
  /** OVR the finish was worth. */
  gain: number;
  clubTid: number;
  /** Their place in the draft. */
  pick: number;
}

export interface AcademyWorldsMatch {
  round: 'Group' | 'Semifinal' | 'Third place' | 'Final';
  /** Positions in `sides`. */
  a: number;
  b: number;
  aWins: number;
  bWins: number;
}

/** The latest tournament of mixed academy sides. */
export interface AcademyWorlds {
  season: number;
  sides: { name: string; strength: number; picks: AcademyWorldsPick[] }[];
  matches: AcademyWorldsMatch[];
  /** Positions in `sides`, from the champions down. */
  order: number[];
}

/** Eight clubs from five leagues meet halfway through the season. */
export interface Clash {
  season: number;
  /** Clubs in the order they were seeded, by their id at Worlds. */
  clubs: string[];
  series: WorldsSeries[];
  /** The user's choice for each series they played. */
  plans: Record<string, ClashPlan>;
  championId?: string;
  /** The user's matches. The others are settled by rating alone. */
  games: GameRecord[];
}

/** What is kept of a Clash once the season is over. */
export interface ClashRecord {
  season: number;
  championId: string;
  champion: string;
  league: string;
  /** The user's series. */
  mine: { foe: string; round: string; won: boolean; score: string }[];
}

export type RivalPhase = 'rise' | 'peak' | 'fade' | 'rebuild';

export interface TeamBlurb {
  record: string;
  placing: string;
  journey: string;
  stars: { pid: number; ign: string; role: Role; ovr: number; line: string }[];
  playstyle: string;
}

export interface WorldsSeries {
  id: string;
  round: number; // play order. In the 16-club format 0 to 4 are the Swiss rounds and 5 to 7 the knockout
  roundName: string;
  bestOf: number;
  blueId: string; // '' if TBD
  redId: string;
  blueWins: number;
  redWins: number;
  winnerId?: string;
  mvpIgn?: string;
  gids: number[];
  nextSeriesId?: string;
  nextSlot?: 'blue' | 'red';
  /** Where the loser drops to. Missing in the lower bracket, the final and older single-elimination saves. */
  loserSeriesId?: string;
  loserSlot?: 'blue' | 'red';
  /** Decides Worlds. Older saves mark it only by having no nextSeriesId. */
  final?: boolean;
}

export interface WorldsAward {
  pid: number;
  ign: string;
  role: Role;
  clubId: string;
  abbrev: string;
  /** Kills, deaths and assists a game. */
  line: string;
}

export interface WorldsAwards {
  mvp: WorldsAward;
  /** The best in each role. */
  five: WorldsAward[];
  breakout?: WorldsAward;
}

export interface WorldsTournament {
  season: number;
  /** Sixteen clubs, Swiss rounds and then a knockout. Missing in the older eight-club brackets. */
  format?: 'swiss';
  participants: InternationalTeam[];
  series: WorldsSeries[];
  championId?: string;
  championName?: string;
  finalsMvpIgn?: string;
  /** Given after the final. Missing in Worlds from before there were awards. */
  awards?: WorldsAwards;
  completed: boolean;
  games: GameRecord[];
  /** The Midseason Clash winner, whose first match is against one of the weakest clubs here. */
  topSeed?: string;
  /** How the league's second and third clubs got here. Missing in Worlds from before the qualifier. */
  qualifier?: Qualifier;
}

/** The series between the playoffs and Worlds. The champion skips it, and two of the next seven go through. */
export interface Qualifier {
  season: number;
  /** Clubs from champion to eighth, by how the playoffs ended and then by the table. */
  places: number[];
  series: PlayoffSeries[];
  /** The league won a fourth place at the Midseason Clash, for the club that loses the last match. */
  extraPlace?: boolean;
}

/** A player's extra rating for Worlds, kept so exactly that much can be taken back. */
export interface CampPick {
  pid: number;
  tid: number;
  gain: number;
  deltas: Partial<Record<RatingKey, number>>;
}

/** What clubs did in the window between the playoffs and the Worlds qualifier. */
export interface WorldsPrep {
  season: number;
  /** Clubs from champion to last. */
  places: number[];
  signed: { pid: number; tid: number; fee: number; started?: string; benched?: string }[];
  camp: CampPick[];
  /** How each style did all season, saved before clubs could change theirs. */
  styles: { style: GamePlan; games: number; wins: number; expected: number }[];
  /** The meta the season was played in, before the patch arrived. */
  meta?: { strong: GamePlan; weak: GamePlan };
  closed?: boolean;
}

export type LeaguePhase =
  | 'PRESEASON'
  | 'REGULAR_SEASON'
  | 'PLAYOFFS'
  | 'WORLDS_PREP'
  | 'WORLDS_QUALIFIER'
  | 'WORLDS'
  | 'RESIGNING'
  | 'FREE_AGENCY';

export const PHASE_LABELS: Record<LeaguePhase, string> = {
  PRESEASON: 'Preseason',
  REGULAR_SEASON: 'Regular Season',
  PLAYOFFS: 'Playoffs',
  WORLDS_PREP: 'Roster Window',
  WORLDS_QUALIFIER: 'Worlds Qualifier',
  WORLDS: 'Worlds Championship',
  RESIGNING: 'Re-Signing',
  FREE_AGENCY: 'Free Agency',
};

export type QuestType =
  | 'nemesis_player'
  | 'bogey_team'
  | 'playoff_revenge'
  | 'youth_breakthrough'
  | 'giant_slayer'
  | 'sign_rookie'
  | 'sign_veteran'
  | 'pass_torch'
  | 'bench_depth'
  | 'shutdown_star'
  | 'prove_wrong';

export interface QuestReward {
  cashK: number;
  hype: number;
  badge: string;
  /** Pays a growth token. Only the harder quests do. */
  token?: boolean;
}

export interface RivalryQuest {
  id: string;
  type: QuestType;
  title: string;
  description: string;
  seasonCreated: number;
  targetTid?: number;
  targetPid?: number;
  progress: number;
  goal: number;
  chance?: number; // estimated chance of finishing it this season, fixed when offered
  basePids?: number[]; // the usual starting five, for bench quests
  completed: boolean;
  completedSeason?: number;
  claimed: boolean;
  reward: QuestReward;
  /** Regular-season place to reach, for the analyst quest */
  targetPlace?: number;
}

export type RivalryTier = 'none' | 'spark' | 'heated' | 'bitter_feud' | 'dynasty_clash';

export interface TeamRivalry {
  key: string; // `${minTid}-${maxTid}`
  tidA: number;
  tidB: number;
  heat: number; // 0..100
  tier: RivalryTier;
  title: string;
  winsA: number;
  winsB: number;
  playoffSeriesA: number;
  playoffSeriesB: number;
  classicGid?: number;
  lastReason?: string;
}

export interface PlayerRivalry {
  key: string; // `${minPid}-${maxPid}`
  pidA: number;
  pidB: number;
  role: Role;
  heat: number; // 0..100
  games: number;
  winsA: number;
  winsB: number;
  avgGd15A: number; // cumulative gd15 / games
  soloKillsA: number;
  soloKillsB: number;
  isMasterApprentice?: boolean;
}

export interface RivalryTracker {
  teamWinsVs: Record<number, number>;
  teamLossesTo: Record<number, number>;
  playerLossesTo: Record<number, number>;
  lastPlayoffEliminatorTid?: number;
  lastPlayoffEliminatedSeason?: number;
  teamRivalries?: Record<string, TeamRivalry>;
  playerRivalries?: Record<string, PlayerRivalry>;
  formerTeamMap?: Record<number, number[]>; // pid -> list of previous tids for Revenge Games!
  mentorHistory?: { mentorPid: number; menteePid: number }[];
}

export interface LoreProgress {
  points: number;
  solvedPuzzleIds: string[];
  triviaCorrect: number;
  triviaAttempted: number;
  streak: number;
}

export interface HistoricalRosterSnapshot {
  season: number;
  tid: number;
  teamName: string;
  abbrev: string;
  color: string;
  secondaryColor: string;
  icon?: TeamIconId;
  wins: number;
  losses: number;
  playoffResult: string;
  teamOvr: number;
  dominanceScore: number;
  starters: Player[];
}

export interface PreviewPlayer {
  pid: number;
  ign: string;
  role: Role;
  tid: number;
  ovr: number;
}

/** The five analysts' picks for one series, made before its first game. */
export interface SeriesCall {
  season: number;
  id: string;
  stage: 'playoffs' | 'qualifier' | 'worlds';
  roundName: string;
  bestOf: number;
  /** The two sides: a tid in the league, a club id at Worlds. */
  sides: { key: number | string; abbrev: string }[];
  /** In the order of ANALYSTS: the side they pick, the games it drops and why. */
  picks: { side: number; lost: number; why: string }[];
  result?: { side: number; lost: number };
}

/** What the analysts predicted before a season. Saved once, so it can be graded at the end. */
export interface SeasonPreview {
  season: number;
  analysts: {
    id: string;
    championTid: number;
    titleChance: number;
    reason: string;
    mvpPid: number;
  }[];
  /** Every team from first to last, with combined percentages. */
  teams: { tid: number; title: number; playoffs: number }[];
  mvpFavourites: (PreviewPlayer & { votes: number })[];
  allStars: PreviewPlayer[];
  rookies: (PreviewPlayer & { age: number; low: number; high: number })[];
  watch: { tid: number; reason: string }[];
  darkHorse: { tid: number; chance: number; reason: string };
  user: { tid: number; rank: number; strength: string; worry: string };
  /** Correct match picks per analyst, saved when the season ends. */
  record?: { right: number[]; total: number };
}

export interface SeasonPlayerLine {
  pid: number;
  ign: string;
  role: Role;
  team: string;
  tid: number; // -1 for international teams
  gp: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
  dpm: number;
  csm: number;
  gd15: number;
  mvp: number;
  op?: number;
  kp: number; // 0 to 1
}

export interface SeasonTeamLine {
  tid: number;
  name: string;
  abbrev: string;
  color: string;
  wins: number;
  losses: number;
  blueWins: number;
  blueGames: number;
  redWins: number;
  redGames: number;
  gold15: number;
  dragons: number;
  heralds: number;
  barons: number;
  towers: number;
  minutes: number;
  finish: string;
}

export interface SeasonSummary {
  season: number;
  userTid: number;
  champion?: string;
  worldsChampion?: string;
  worldsResult?: string;
  userFinish?: { place: number; wins: number; losses: number; playoffs: string };
  awards: { label: string; pid: number; ign: string; team: string }[];
  picks?: { name: string; champion: string; championRight?: boolean; matchPct?: number }[];
  teams: SeasonTeamLine[];
  players: { regular: SeasonPlayerLine[]; playoffs: SeasonPlayerLine[]; worlds: SeasonPlayerLine[] };
  records: {
    label: string;
    value: number;
    pid: number;
    ign: string;
    team: string;
    opponent: string;
    gid: number;
  }[];
  upsets: { gid: number; chance: number; winner: string; loser: string; stage: string }[];
}

export interface DraftPick {
  tid: number;
  round: number;
  pid?: number;
  /** The rookie refused to sign and is a free agent. */
  heldOut?: boolean;
}

export interface DraftState {
  season: number;
  pool: number[]; // this class of rookies
  picks: DraftPick[];
  next: number; // index of the pick being made
}

export interface TradeOffer {
  id: string;
  fromTid: number;
  gives: number[]; // their players
  wants: number[]; // the user's players
  season: number;
  day: number;
}

export type GamePlan = 'lane' | 'fight' | 'objectives';

export interface StarPromise {
  pid: number;
  tid: number;
  kind: 'starter' | 'playoffs' | 'growth_team' | 'combo_sign';
  season: number; // the season it is judged in
  salary: number;
  partnerPid?: number;
  partnerIgn?: string;
}

export interface FreeAgencyPromise {
  pid: number;
  dayMade: number;
}

export interface FreeAgencyState {
  season: number;
  /** 1..totalDays */
  day: number;
  totalDays: number;
  /** True once the user uses their 1 daily signing during this FA day. */
  signedToday: boolean;
  /** Active verbal promises asking FAs to hold out for the user's club. */
  promises: FreeAgencyPromise[];
  /** Pids who declined offers today due to low FA trust (can retry next FA day). */
  declinedToday?: number[];
  /** Daily feed of FA events (holds, rival poaches, broken promises). */
  dailyLog?: string[];
}

/** One story of a season, ready to read. */
export interface Storyline {
  id: string;
  kind: string;
  headline: string;
  line: string;
  tids?: number[];
  pids?: number[];
  gid?: number;
}

/** A finished season's stories, kept for good. */
export interface SeasonChronicle {
  season: number;
  title: string;
  entries: Pick<Storyline, 'kind' | 'headline' | 'line' | 'tids' | 'pids'>[];
}

/** What the scouts are sent to look for. */
export type ScoutBrief = 'ready' | 'big_games' | 'lane' | 'fight' | 'macro' | 'raw' | 'bargain';

export interface ScoutTrip {
  brief: ScoutBrief;
  role: Role | 'ANY';
  pids: number[];
}

export interface LeagueState {
  chronicle?: SeasonChronicle[];
  /** Set once a league from before nicknames has had them handed out. */
  epithetsSeeded?: boolean;
  version: number;
  name: string;
  season: number;
  day: number;
  phase: LeaguePhase;
  userTid: number;
  teams: Team[];
  players: Player[];
  champions: Champion[];
  /** A substitute called for one playoff game. */
  benchCall?: { season: number; seriesId: string; gameNumber: number; kind: 'swap' | 'pocket'; pid: number; forPid: number; champId?: string };
  /** Series that have had their pocket pick. */
  pocketSpent?: string[];
  schedule: ScheduleGame[];
  games: GameRecord[];
  playoffs: PlayoffSeries[];
  awards: SeasonAwards[];
  regularAwards?: RegularAwards;
  /** Set for new leagues, or at an older save's next season start: heavy minutes now cost skill in the playoffs. */
  restRule?: boolean;
  /** The user's players who went into each season's playoffs worn. */
  wornLog?: { season: number; pid: number; ign: string; played: number; total: number; percent: number }[];
  events: TimelineEvent[];
  nextPid: number;
  nextGid: number;
  settings: GodModeSettings;
  lastProgressionReport: ProgressionReportEntry[];
  progressionHistory?: Record<number, ProgressionReportEntry[]>;
  quests?: RivalryQuest[];
  rivalryTracker?: RivalryTracker;
  expansionDeclinedSeason?: number; // the coming season the user turned down adding clubs for
  rebalanceOffer?: boolean; // an older, inflated league still has a one-time rebalance on offer
  /** Growth tokens the user holds. */
  growthTokens?: number;
  devTokenPieces?: number; // quarter tokens in saves from before the season choices
  devMomentumTokens?: number; // whole tokens in saves from before version 4
  decisions?: SeasonDecisions;
  seasonReviews?: SeasonReview[];
  historicalSnapshots?: HistoricalRosterSnapshot[];
  playoffHistory?: Record<number, PlayoffSeries[]>;
  loreProgress?: LoreProgress;
  prevPowerRanks?: Record<number, number>;
  prevStandingsRanks?: Record<number, number>;
  homeHighlights?: HomeHighlightsState;
  seasonPreviews?: SeasonPreview[];
  /** The analysts' winner and score for each of this season's series. */
  seriesCalls?: SeriesCall[];
  /** One per finished season, so past seasons stay readable. */
  seasonSummaries?: SeasonSummary[];
  /** The long read on each finished Worlds, kept when the season ends while every match is still saved. */
  worldsReports?: import('../engine/worldsReport').WorldsReport[];
  /** This offseason's rookie draft. */
  draft?: DraftState;
  /** Trades other teams are proposing to the user. They lapse after a match day. */
  tradeOffers?: TradeOffer[];
  promises?: StarPromise[];
  freeAgency?: FreeAgencyState;
  midseason?: MidseasonAwards;
  /** An older league has still to answer the offer of a real budget. */
  budgetOffer?: boolean;
  /** An older league has still to answer the offer of the Competitive rules. */
  rivalsOffer?: boolean;
  /** A club that wants to sign one of the user's academy players. */
  kidOffer?: { season: number; pid: number; tid: number };
  /** Players the user has bought a scouting report on. */
  scouted?: number[];
  /** Scouting trips sent in the latest window, with the players each turned up. */
  scoutTrips?: { window: string; trips: ScoutTrip[] };
  owner?: OwnerState;
  meta?: MetaState;
  heirlooms?: Heirloom[];
  openedLetters?: OpenedLetter[];
  evening?: EveningState;
  mystery?: Mystery;
  originRun?: OriginRun;
  seasonEvents?: import('../engine/events/common').SeasonEventsState;
  timelines?: Timeline[];
  otherWorlds?: OtherWorld[];
  /** Fives the user picked to see play in a copy of the league. */
  whatIfRosters?: WhatIfRoster[];
  /** Past drafts, oldest first, to look back on. */
  draftLog?: DraftState[];
  /** A retired player offering to come back to the user's club. */
  comebackOffer?: { pid: number; season: number };
  world?: WorldKind;
  /** Story news already told. */
  storySeen?: string[];
  /** Keep the story at the user's club instead of moving it to a backup. */
  playAsPowerhouse?: boolean;
  /** Permanent banners for dynasties and reigns. */
  dynasties?: { tid: number; season: number; tier: DynastyTier; name: string }[];
  /** A career question waiting on the user. */
  chapterQuestion?: { pid: number; chapter: CareerChapter };
  /** Another club's bid for one of the user's players. */
  buyoutBid?: { pid: number; tid: number; fee: number };
  /** Season of the newest academy prospects. */
  prospectSeason?: number;
  /** Set when the roster window opens, and kept until the camp's gains are taken back. */
  prep?: WorldsPrep;
  qualifier?: Qualifier;
  worlds?: WorldsTournament;
  r2?: Round2;
  worldsHistory?: WorldsTournament[];
  internationalRivals?: InternationalTeam[];
  /** The other leagues' season, played alongside this one. */
  abroad?: AbroadSeason;
  /** This season's Midseason Clash. */
  clash?: Clash;
  /** The last Academy Worlds that was played. */
  academyWorlds?: AcademyWorlds;
  /** One row for each finished Clash. */
  clashHistory?: ClashRecord[];
  /** Up to two clubs the user follows, by their id at Worlds. */
  following?: string[];
  /** Rating of the league's best club other than the user's, newest last. Visitors at Worlds are measured against it. */
  leagueBests?: number[];
  /** Incoming cross-region bid for one of the user's players. */
  intlBid?: IntlTransferOffer;
  /** Log of cross-region transfers and overseas academy loans (capped at 40). */
  transferLog?: TransferRecord[];
  /** Players who turned down a winter cross-region buyout this season. */
  intlDeclined?: { season: number; clubId: string; pid: number }[];
  /** Last season whose winter transfer market was opened. */
  winterMarketSeason?: number;
  /** Post-match press desk state and narrative ripples. */
  press?: PressState;
}

export type PressTrigger =
  | 'worlds_title'
  | 'worlds_knockout_exit'
  | 'worlds_knockout_win'
  | 'reverse_sweep'
  | 'league_finals'
  | 'game5_decider'
  | 'big_upset'
  | 'rivalry_clash';

export type PressChoiceId =
  | 'back_player'
  | 'call_out_rival'
  | 'take_blame'
  | 'credit_star'
  | 'stay_humble';

export interface PressChoice {
  id: PressChoiceId;
  label: string;
  quote: string;
  gives: string;
  costs?: string;
}

export interface PressPrompt {
  gid: number;
  season: number;
  day: number;
  phase: LeaguePhase;
  trigger: PressTrigger;
  won: boolean;
  foeTid?: number; // Real league tid; undefined for Worlds international visitors
  foeId?: string; // Worlds club id when foeTid is undefined
  foeName: string;
  foeAbbrev: string;
  targetPid?: number;
  mvpPid?: number;
  promptLine: string;
  choices: PressChoice[];
}

export interface PressReaction {
  gid: number;
  season: number;
  day: number;
  expiresDay: number;
  trigger: PressTrigger;
  choiceId: PressChoiceId;
  quote: string;
  headline: string;
  rippleSummary: string;
  analystId: 'loyalist' | 'star' | 'historian' | 'form' | 'numbers';
  analystTake: string;
}

export interface PressEdge {
  season: number;
  tid: number;
  vsTid?: number;
  vsFoeId?: string;
  pid?: number;
  value: number;
  text: string;
}

export interface PressState {
  season: number;
  regAnswered: number;
  postAnswered: number;
  lastRegDay?: number;
  pending?: PressPrompt;
  latest?: PressReaction;
  edges: PressEdge[];
  log: PressReaction[]; // Capped at last 12 entries
}

export interface AcademyLoan {
  clubId: string;
  clubName: string;
  league: string;
  region: Region;
  season: number;
  fee: number; // >0 user paid host ($K), <0 host paid user ($K)
  matchesPlayed: number;
  wins: number;
  losses: number;
  recalled?: boolean;
}

export interface IntlTransferOffer {
  season: number;
  pid: number;
  clubId: string;
  league: string;
  fee: number;
  reason: string;
}

export interface TransferRecord {
  id: string;
  season: number;
  pid: number;
  ign: string;
  role: Role;
  ovr: number;
  from: string;
  to: string;
  direction: 'in' | 'out' | 'loan';
  fee: number;
}

export interface HomeHighlight {
  id: string;
  day: number;
  source: 'Stats' | 'Awards' | 'Scouting' | 'Academy' | 'Rankings' | 'Roster';
  text: string;
  target: string;
  pid?: number;
}

export interface HomeHighlightsState {
  season: number;
  seen: string[];
  prevStatRanks?: Record<string, number>;
  items: HomeHighlight[];
}
