import { Region, TeamIconId } from '../types';

export interface RivalPreset {
  id: string;
  city: string;
  mascot: string;
  name: string;
  abbrev: string;
  region: Region;
  color: string;
  secondaryColor: string;
  icon: TeamIconId;
  /** Its home league, which gives each club its seed at Worlds. */
  league: string;
  /** Rating points above or below the usual level at Worlds, whatever era the club is in. */
  standing: number;
}

const club = (
  id: string, league: string, region: Region, city: string, mascot: string, abbrev: string,
  color: string, secondaryColor: string, icon: TeamIconId, standing: number
): RivalPreset => ({ id, league, region, city, mascot, name: `${city} ${mascot}`, abbrev, color, secondaryColor, icon, standing });

/** Every club of the other leagues. The last ten joined when those leagues began to play all season. */
export const INTERNATIONAL_PRESETS: RivalPreset[] = [
  club('intl-lck-1', 'LCK', 'KR', 'Gwangju', 'Zenith', 'GWJ', '#dc2626', '#facc15', 'zenith', 2.2),
  club('intl-lck-2', 'LCK', 'KR', 'Busan', 'Vipers', 'BSN', '#ea580c', '#fef08a', 'viper', 1.2),
  club('intl-lpl-1', 'LPL', 'CN', 'Shanghai', 'Redstars', 'SHA', '#991b1b', '#fde047', 'redstar', 2.2),
  club('intl-lec-1', 'LEC', 'EU', 'Berlin', 'Knights', 'BER', '#1d4ed8', '#e2e8f0', 'knight', 0.7),
  club('intl-pcs-1', 'PCS', 'TW', 'Taipei', 'Lotus', 'TPE', '#0e7490', '#f9a8d4', 'lotus', -0.8),
  club('intl-lck-3', 'LCK', 'KR', 'Daejeon', 'Sentinels', 'DJN', '#4d7c0f', '#ecfccb', 'sentinel', 0.7),
  club('intl-lck-4', 'LCK', 'KR', 'Daegu', 'Embers', 'DGU', '#be123c', '#fed7aa', 'ember', 0.2),
  club('intl-lpl-2', 'LPL', 'CN', 'Chengdu', 'Titans', 'CDU', '#b45309', '#fef3c7', 'titan', 1.2),
  club('intl-lpl-3', 'LPL', 'CN', 'Hangzhou', 'Phantoms', 'HGZ', '#6d28d9', '#ddd6fe', 'phantom', 0.7),
  club('intl-lpl-4', 'LPL', 'CN', 'Xi’an', 'Emperors', 'XIA', '#475569', '#fcd34d', 'pagoda', 0.2),
  club('intl-lec-2', 'LEC', 'EU', 'Lisbon', 'Mariners', 'LIS', '#047857', '#a7f3d0', 'mariner', 0.2),
  club('intl-lec-3', 'LEC', 'EU', 'Warsaw', 'Hussars', 'WAW', '#334155', '#fca5a5', 'hussar', -0.3),
  club('intl-lck-5', 'LCK', 'KR', 'Suwon', 'Comets', 'SWN', '#1e40af', '#fde68a', 'comet', -2),
  club('intl-lck-6', 'LCK', 'KR', 'Jeju', 'Tides', 'JEJ', '#0f766e', '#ecfeff', 'tide', -2.5),
  club('intl-lpl-5', 'LPL', 'CN', 'Wuhan', 'Cranes', 'WUH', '#9f1239', '#fecdd3', 'crane', -2),
  club('intl-lpl-6', 'LPL', 'CN', 'Nanjing', 'Stags', 'NAN', '#365314', '#d9f99d', 'stag', -2.5),
  club('intl-lec-4', 'LEC', 'EU', 'Prague', 'Golems', 'PRG', '#57534e', '#fed7aa', 'golem', -2),
  club('intl-lec-5', 'LEC', 'EU', 'Madrid', 'Bulls', 'MAD', '#c2410c', '#fff7ed', 'bull', -2.5),
  club('intl-lec-6', 'LEC', 'EU', 'Oslo', 'Wolves', 'OSL', '#075985', '#e0f2fe', 'wolf', -3),
  club('intl-pcs-2', 'PCS', 'TW', 'Hong Kong', 'Harbour', 'HKG', '#5b21b6', '#e9d5ff', 'harbour', -2),
  club('intl-pcs-3', 'PCS', 'TW', 'Kaohsiung', 'Suns', 'KHH', '#a16207', '#fef9c3', 'sun', -2.5),
  club('intl-pcs-4', 'PCS', 'TW', 'Taichung', 'Rays', 'TCH', '#0369a1', '#fef08a', 'ray', -3),
];

/** Clubs each league sends to Worlds. The league that wins the Midseason Clash sends one more. */
export const WORLDS_PLACES: Record<string, number> = { LCK: 4, LPL: 4, LEC: 3, PCS: 1 };
/** Clubs each league sends to the Midseason Clash. */
export const CLASH_PLACES: Record<string, number> = { PRL: 2, LCK: 2, LPL: 2, LEC: 1, PCS: 1 };
export const LEAGUE_PLACES: Record<string, string> = { PRL: 'Your league', LCK: 'Korea', LPL: 'China', LEC: 'Europe', PCS: 'Pacific' };

/** One of these comes through the last qualifier each year. */
export const WILDCARDS: RivalPreset[] = [
  club('wild-vn', 'VCS', 'VN', 'Saigon', 'Tempest', 'SGN', '#b91c1c', '#fde68a', 'storm', -2),
  club('wild-br', 'CBLOL', 'BR', 'Rio', 'Jaguars', 'RIO', '#15803d', '#fef08a', 'viper', -2),
  club('wild-jp', 'LJL', 'JP', 'Osaka', 'Foxes', 'OSK', '#c2410c', '#ffedd5', 'koi', -2),
  club('wild-tr', 'TCL', 'TR', 'Istanbul', 'Falcons', 'IST', '#0369a1', '#e0f2fe', 'mirage', -2),
  club('wild-lat', 'LLA', 'LATAM', 'Buenos Aires', 'Pumas', 'BUA', '#0284c7', '#fef9c3', 'spectre', -2),
  club('wild-oce', 'LCO', 'OCE', 'Melbourne', 'Breakers', 'MEL', '#0f766e', '#ccfbf1', 'riptide', -2),
];
