import { GamePlan } from '../../types';

/** Everything round 2 keeps in the save. One optional field, so older saves load unchanged. */
export interface Round2 {
  /** The three plays brought to the current series, the one set for the next game, and those spent. */
  playbook?: { season: number; seriesId: string; hand: string[]; armed?: string; spent: string[]; chosen?: boolean; running?: RunningPlay[] };
  /** Plays of retired duos, per club, for a young pair to learn. */
  legacyPlays?: { tid: number; play: string; from: string; season: number }[];
  /** Famous wins that became plays of the user's club. */
  famousPlays?: { tid: number; name: string; season: number }[];

  /** Season each player joined an academy or turned pro young. */
  classOf?: Record<number, number>;
  bet?: { season: number; analyst: string; tid: number; result?: string };
  betWins?: Record<string, number>;
  rivalGm?: { name: string; tid: number; grudge: number; refusals: number; checked?: number };
  speeches?: { pid: number; ign: string; season: number; text: string }[];
  /** Schools of play, named after the first teacher of three generations. */
  schools?: { root: number; name: string; season: number; pids: number[] }[];
  /** What losing to a dynasty has taught the user's club, by the dynasty's team id. */
  lessons?: Record<number, { count: number; pids: number[] }>;
  owner?: { since: number; name: string; reign: number };
  /** Lessons that worked, for schools of play. */
  taught?: { mentorPid: number; menteePid: number }[];
  /** Class mentions made this season. */
  classNews?: { season: number; count: number };
  crowdKid?: { name: string; since: number; moments: string[]; seen: number[] };

  scrim?: { season: number; result?: string; choose?: boolean };
  /** Wins over the ghosts, which make them stronger. */
  ghostWins?: number;
  peaceNumbers?: number[];
  tables?: { season: number; used: number };
  trip?: { season: number; stops: [PlaceId, PlaceId][]; notes: string[]; seoul?: boolean };

  nicknames?: Record<number, string>;
  nickOffer?: { pid: number; nick: string; why: string; season: number };
  prophecy?: { season: number; kind: ProphecyKind; pid?: number; result?: string };
  lastNights?: { pid: number; ign: string; season: number; lines: string[] }[];
  /** Heirlooms pushed off the shelf. */
  stored?: { id: string; name: string; season: number; carriers: string[] }[];
  /** Museum cases already filled and paid for. */
  cases?: string[];
  visitor?: VisitorClub;

  /** The last quick guess on Home, and [right, made] before it was decided. */
  call?: QuickCallState;
  callScore?: [number, number];
}

/** What a guess waits on: one match of the regular season, or a series. */
export interface CallPick {
  match?: string;
  series?: string;
}

export interface QuickCallState {
  key: string;
  season: number;
  choice: string;
  label: string;
  pick?: CallPick;
  /** The guess was how many games the series takes. */
  length?: boolean;
  /** For questions answered on the spot. */
  known?: { right: boolean; text: string };
  view: string;
  viewLabel: string;
}

export type PlaceId = 'seoul' | 'home' | 'beach' | 'mountain' | 'arena' | 'expo';
export type ProphecyKind = string;

export interface VisitorClub {
  name: string;
  abbrev: string;
  color: string;
  secondaryColor: string;
  players: { ign: string; role: string; age: number; ovr: number; number?: number }[];
  plays: string[];
}

/** A play that keeps working in later games of the series it was spent in. */
export interface RunningPlay {
  card: PlayCard;
  seriesId: string;
  points: number;
  /** Games it has left. */
  left: number;
}

export type PlayKind = 'duo' | 'signature' | 'famous' | 'deny' | 'comfort' | 'counter';

export type PlayGrade = 'common' | 'rare' | 'legendary';

export interface PlayCard {
  id: string;
  kind: PlayKind;
  grade: PlayGrade;
  name: string;
  detail: string;
  /** The style a named play is strong against. */
  beats?: GamePlan;
  style?: GamePlan;
  champ?: string;
}
