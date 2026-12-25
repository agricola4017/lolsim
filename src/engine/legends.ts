import { Role, TraitId } from '../types';

/** The written history of 2026 to 2075. Names and arcs are first drafts, meant to be edited. */

export interface Legend {
  id: string;
  ign: string;
  role: Role;
  /** Abbreviation of the club the story puts them at. */
  club: string;
  /** Later scripted moves, by season. */
  moves?: { season: number; club: string }[];
  from: number;
  to: number;
  peak: number;
  trait: TraitId;
  /** Season from which a bad trait is gone. */
  cured?: number;
  arc: string;
}

export const LEGENDS: Legend[] = [
  { id: 'halcyon', ign: 'Halcyon', role: 'MID', club: 'SEL', from: 2026, to: 2038, peak: 79, trait: 'clutch', arc: 'Unknown teenager to face of the league' },
  { id: 'bulwark', ign: 'Bulwark', role: 'SUP', club: 'SEL', moves: [{ season: 2036, club: 'PAR' }], from: 2027, to: 2040, peak: 70, trait: 'locker_room_glue', arc: 'Leaves Seoul late and helps start the Paris dynasty' },
  { id: 'marrow', ign: 'Marrow', role: 'TOP', club: 'LAX', from: 2026, to: 2037, peak: 77, trait: 'stage_fright', cured: 2033, arc: 'Loses three finals, then finally wins one' },
  { id: 'lanterne', ign: 'Lanterne', role: 'ADC', club: 'PAR', from: 2034, to: 2047, peak: 80, trait: 'early_demon', arc: 'The best bot laner of the first 25 years' },
  { id: 'sirocco', ign: 'Sirocco', role: 'JGL', club: 'PAR', from: 2035, to: 2046, peak: 69, trait: 'tilter', arc: 'Brilliant until things go wrong' },
  { id: 'verdigris', ign: 'Verdigris', role: 'MID', club: 'BEI', from: 2043, to: 2056, peak: 78, trait: 'comeback_king', arc: 'The loyal one' },
  { id: 'undertow', ign: 'Undertow', role: 'ADC', club: 'BEI', moves: [{ season: 2048, club: 'SHZ' }], from: 2044, to: 2055, peak: 78, trait: 'grudge_holder', arc: 'The one who left' },
  { id: 'corsair', ign: 'Corsair', role: 'TOP', club: 'MEX', moves: [{ season: 2057, club: 'TYO' }, { season: 2060, club: 'LDN' }, { season: 2063, club: 'INC' }], from: 2053, to: 2066, peak: 75, trait: 'upset_artist', arc: 'A hired gun with three rings' },
  { id: 'ember', ign: 'Ember', role: 'JGL', club: 'SYD', from: 2063, to: 2075, peak: 79, trait: 'iron_man', arc: 'The academy kid who stayed' },
  { id: 'quill', ign: 'Quill', role: 'MID', club: 'SAO', from: 2070, to: 2082, peak: 84, trait: 'gamer', arc: 'Ends the last dynasty at 20' },
];

export interface Era {
  from: number;
  to: number;
  name: string;
  clubs: string[];
  story: string;
}

export const ERAS: Era[] = [
  { from: 2026, to: 2034, name: 'The Wall', clubs: ['SEL'], story: 'A patient Seoul side is building around a young mid.' },
  { from: 2035, to: 2044, name: 'Koi Renaissance', clubs: ['PAR'], story: 'Paris play fast, and the whole league is trying to keep up.' },
  { from: 2045, to: 2054, name: 'Two Crowns', clubs: ['BEI', 'SHZ'], story: 'Beijing and Shenzhen are on a collision course.' },
  { from: 2055, to: 2064, name: 'The Open Years', clubs: [], story: 'No dynasty stands. This is the chance to build one.' },
  { from: 2065, to: 2075, name: 'Last Kings', clubs: ['SYD'], story: 'An academy class in Sydney is growing up together.' },
];

export const STORY_END = 2075;

/** A legend's written rating in a season: a four-year rise, a long peak, then a slide. */
export function legendOvr(legend: Legend, season: number): number {
  const years = legend.to - legend.from;
  const t = season - legend.from;
  if (t < 4) return Math.round(legend.peak - 18 + (18 * Math.max(0, t)) / 4);
  const slideFrom = years * 0.65;
  return t <= slideFrom ? legend.peak : Math.round(legend.peak - (t - slideFrom) * 2.5);
}

export const legendAge = (legend: Legend, season: number) => 17 + season - legend.from;

export const legendClub = (legend: Legend, season: number) =>
  [...(legend.moves ?? [])].reverse().find((m) => season >= m.season)?.club ?? legend.club;
