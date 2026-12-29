import React from 'react';
import { TeamIconId } from '../types';

export interface TeamLogoProps {
  abbrev: string;
  color: string;
  secondaryColor?: string;
  icon?: TeamIconId;
  size?: number;
}

const ABBREV_TO_ICON: Record<string, TeamIconId> = {
  SEA: 'storm',
  CBK: 'storm',
  LAX: 'crown',
  ASH: 'crown',
  PAR: 'koi',
  KOI: 'koi',
  LDN: 'syndicate',
  RED: 'syndicate',
  SEL: 'warden',
  NWT: 'warden',
  INC: 'kraken',
  BWT: 'kraken',
  BEI: 'dragon',
  GFG: 'dragon',
  SHZ: 'spectre',
  V5: 'spectre',
  SAO: 'forge',
  CBX: 'forge',
  MEX: 'mirage',
  MRG: 'mirage',
  GWJ: 'zenith',
  GZN: 'zenith',
  BSN: 'viper',
  BSV: 'viper',
  SHA: 'redstar',
  SHR: 'redstar',
  BER: 'knight',
  BKN: 'knight',
  TPE: 'lotus',
  TPL: 'lotus',
  TYO: 'ronin',
  SYD: 'riptide',
  NYC: 'gryphon',
  STO: 'valkyrie',
  ULS: 'hawk',
  GZU: 'phoenix',
};

const FALLBACK_ICONS: TeamIconId[] = [
  'storm',
  'crown',
  'koi',
  'syndicate',
  'warden',
  'kraken',
  'dragon',
  'spectre',
  'forge',
  'mirage',
];

function resolveIcon(abbrev: string, explicit?: TeamIconId): TeamIconId {
  if (explicit) return explicit;
  const upper = (abbrev || '').toUpperCase();
  if (ABBREV_TO_ICON[upper]) return ABBREV_TO_ICON[upper];
  const hash = upper
    .split('')
    .reduce((acc, ch, idx) => acc + ch.charCodeAt(0) * (idx + 7), 0);
  return FALLBACK_ICONS[hash % FALLBACK_ICONS.length];
}

/**
 * Recognizable two-color city franchise crest SVG matched to each team's mascot & colors.
 */
export const TeamLogo: React.FC<TeamLogoProps> = ({
  abbrev,
  color,
  secondaryColor = '#ffffff',
  icon,
  size = 20,
}) => {
  const resolved = resolveIcon(abbrev, icon);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
      aria-label={`${abbrev} crest`}
    >
      {/* Two-Tone Heraldic Esports Shield */}
      <path
        d="M14 1.8 L24.2 5.6 L23.2 15.8 C22.6 21.1 18.6 24.8 14 26.6 C9.4 24.8 5.4 21.1 4.8 15.8 L3.8 5.6 Z"
        fill={color}
        stroke={secondaryColor}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Subtle right-half shading for crisp 2-color depth */}
      <path
        d="M14 2.7 L23.2 6.1 L22.3 15.6 C21.8 20.3 18.2 23.7 14 25.4 Z"
        fill="#000000"
        fillOpacity="0.14"
      />

      {/* Custom Mascot Emblem in Secondary Color */}
      {resolved === 'storm' && (
        // Seattle Stormbreakers — Sharp Lightning Bolt + Rain Slash
        <path
          d="M16.2 6.6 L9.6 15.2 H14.1 L12 21.8 L19.2 12.8 H14.7 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'crown' && (
        // Los Angeles Monarchs — Three-Spire Royal Crown + Base Band
        <>
          <path
            d="M8.2 17.2 L9.2 10.6 L12.2 13.6 L14 9 L15.8 13.6 L18.8 10.6 L19.8 17.2 Z"
            fill={secondaryColor}
          />
          <rect x="8.5" y="18.2" width="11" height="1.9" rx="0.8" fill={secondaryColor} />
        </>
      )}

      {resolved === 'koi' && (
        // Paris Koi — Curved Jumping Koi Silhouette & Tail Fin
        <>
          <path
            d="M17.8 8.4 C13.2 8.2 9.6 11.4 10.2 15.8 C10.6 18.4 12.8 20 15.6 20.6 L13.4 18 C12.5 16.8 12.4 14.8 13.6 13.2 C14.7 11.8 16.4 11.3 18.4 11.6 C19 10.3 18.7 9.1 17.8 8.4 Z"
            fill={secondaryColor}
          />
          <circle cx="16.2" cy="10.2" r="0.9" fill={color} />
        </>
      )}

      {resolved === 'syndicate' && (
        // London Syndicate — Crossed Daggers + Center Gem
        <>
          <path
            d="M9.2 9.2 L18.8 18.8 M18.8 9.2 L9.2 18.8"
            stroke={secondaryColor}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <polygon points="14,11.6 16.4,14 14,16.4 11.6,14" fill={secondaryColor} />
        </>
      )}

      {resolved === 'warden' && (
        // Seoul Wardens — Crenellated Watchtower Bastion
        <path
          d="M9 20 V10 H11.4 V12.2 H12.8 V10 H15.2 V12.2 H16.6 V10 H19 V20 H15.4 V16.4 H12.6 V20 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'kraken' && (
        // Incheon Kraken — Sea Trident
        <path
          d="M14 7.4 V20.8 M10 9.6 V13.2 C10 14.9 11.6 15.8 14 15.8 C16.4 15.8 18 14.9 18 13.2 V9.6 M14 7.4 L12.4 9.4 M14 7.4 L15.6 9.4"
          fill="none"
          stroke={secondaryColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {resolved === 'dragon' && (
        // Beijing Dragons — Horned Imperial Dragon Crest
        <path
          d="M9.5 10.2 L12.2 8 L14 10.4 L15.8 8 L18.5 10.2 L17.4 15.2 L14 20.4 L10.6 15.2 Z M11.8 13.4 L13.2 14.2 M16.2 13.4 L14.8 14.2"
          fill={secondaryColor}
        />
      )}

      {resolved === 'spectre' && (
        // Shenzhen Spectres — Hooded Wraith Visor & Glowing Eyes
        <>
          <path
            d="M14 7.6 C10.4 7.6 8.6 10.6 8.8 14.8 L10.4 19.8 L12.6 17.8 L14 20.2 L15.4 17.8 L17.6 19.8 L19.2 14.8 C19.4 10.6 17.6 7.6 14 7.6 Z"
            fill={secondaryColor}
          />
          <path
            d="M11 13.4 L13.1 14.2 L11.4 14.9 Z M17 13.4 L14.9 14.2 L16.6 14.9 Z"
            fill={color}
          />
        </>
      )}

      {resolved === 'forge' && (
        // São Paulo Forge — Blacksmith Anvil & Spark Flame
        <>
          <path
            d="M8.4 15.2 H18.8 L20.4 16.6 L18.2 18 H15.8 L16.8 20.2 H10.8 L11.8 18 H9.4 Z"
            fill={secondaryColor}
          />
          <path
            d="M14 7.8 C15.8 9.8 16.5 11.4 15.8 13 C15.3 14 14.7 14.4 14 14.4 C13.3 14.4 12.7 14 12.2 13 C11.5 11.4 12.2 9.8 14 7.8 Z"
            fill={secondaryColor}
          />
        </>
      )}

      {resolved === 'mirage' && (
        // Mexico City Mirage — Desert Crescent & Sun Star
        <>
          <path
            d="M16.2 8.8 A5.6 5.6 0 1 0 16.8 19.4 A4.3 4.3 0 1 1 16.2 8.8 Z"
            fill={secondaryColor}
          />
          <circle cx="16.8" cy="14" r="2.1" fill={secondaryColor} />
        </>
      )}

      {resolved === 'zenith' && (
        // Gwangju Zenith — Twin Mountain Peak & Rising Apex Halo
        <>
          <circle cx="14" cy="9.4" r="2.1" fill={secondaryColor} />
          <path
            d="M8.2 19.4 L12.4 12.6 L14.4 15.6 L16.2 13.2 L19.8 19.4 Z"
            fill={secondaryColor}
          />
        </>
      )}

      {resolved === 'viper' && (
        // Busan Vipers — Twin Strike Fangs
        <path
          d="M9.6 8.8 L12.6 10.4 L11.8 19.6 L9.4 14.6 Z M18.4 8.8 L15.4 10.4 L16.2 19.6 L18.6 14.6 Z M12.2 12.2 H15.8 L14 15 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'redstar' && (
        // Shanghai Redstars — Crisp Five-Point Championship Star
        <polygon
          points="14,7.2 15.9,11.8 20.8,12.2 17,15.4 18.2,20.2 14,17.6 9.8,20.2 11,15.4 7.2,12.2 12.1,11.8"
          fill={secondaryColor}
        />
      )}

      {resolved === 'knight' && (
        // Berlin Knights — Vertical Broadsword
        <path
          d="M14 6.8 L15.4 8.8 V15.6 H18.2 V17.4 H15.2 V20.8 H12.8 V17.4 H9.8 V15.6 H12.6 V8.8 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'lotus' && (
        // Taipei Lotus — Three-Petal Blooming Lotus
        <>
          <path
            d="M14 8 C16 11 16 15.2 14 18.6 C12 15.2 12 11 14 8 Z"
            fill={secondaryColor}
          />
          <path
            d="M13.2 18.6 C9.8 17.6 8.2 14.8 8.6 11.4 C10.8 12.4 12.4 15 13.2 18.6 Z M14.8 18.6 C18.2 17.6 19.8 14.8 19.4 11.4 C17.2 12.4 15.6 15 14.8 18.6 Z"
            fill={secondaryColor}
          />
        </>
      )}

      {resolved === 'ronin' && (
        // Tokyo Ronin — Rising Sun behind a Katana
        <>
          <circle cx="14" cy="13.6" r="5.6" fill={secondaryColor} />
          <path
            d="M8.4 20.4 L18.8 7.6"
            stroke={color}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            d="M8.4 20.4 L18.8 7.6 M9 16.8 L12 19.2"
            stroke={secondaryColor}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      )}

      {resolved === 'riptide' && (
        // Sydney Riptide — Three Breaking Waves
        <path
          d="M8 11 Q10 8.4 12 11 T16 11 T20 11 M7.6 15 Q9.8 12.4 12 15 T16.2 15 T20.4 15 M9.6 19 Q11.2 16.8 12.8 19 T16 19 T18.6 18.6"
          fill="none"
          stroke={secondaryColor}
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      )}

      {resolved === 'sentinel' && (
        // Daejeon Sentinels — Shield with an Open Eye
        <path
          d="M14 7.4 L19.4 9.4 V13.6 C19.4 17 17.2 19.4 14 20.8 C10.8 19.4 8.6 17 8.6 13.6 V9.4 Z M10.4 13.4 Q14 17.4 17.6 13.4 Q14 9.6 10.4 13.4 Z M14 12.1 A1.4 1.4 0 1 0 14 14.9 A1.4 1.4 0 1 0 14 12.1 Z"
          fill={secondaryColor}
          fillRule="evenodd"
        />
      )}

      {resolved === 'ember' && (
        // Daegu Embers — Three Rising Sparks
        <path
          d="M14 7.2 L16.4 12.6 L14 18 L11.6 12.6 Z M9.4 13.4 L10.9 16.8 L9.4 20.2 L7.9 16.8 Z M18.6 13.4 L20.1 16.8 L18.6 20.2 L17.1 16.8 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'titan' && (
        // Chengdu Titans — Pillared Hall
        <path
          d="M7.8 11.4 L14 7.6 L20.2 11.4 V12.6 H7.8 Z M9 13.6 H11.2 V18 H9 Z M12.9 13.6 H15.1 V18 H12.9 Z M16.8 13.6 H19 V18 H16.8 Z M7.8 18.8 H20.2 V20.4 H7.8 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'phantom' && (
        // Hangzhou Phantoms — Theatre Mask
        <path
          d="M8.4 9 Q14 6.8 19.6 9 C20 14.6 17.8 18.6 14 20.8 C10.2 18.6 8 14.6 8.4 9 Z M9.9 12 L12.9 13.2 L10.7 14.4 Z M18.1 12 L15.1 13.2 L17.3 14.4 Z"
          fill={secondaryColor}
          fillRule="evenodd"
        />
      )}

      {resolved === 'pagoda' && (
        // Xi’an Emperors — Three-Tiered Pagoda
        <path
          d="M14 6.8 L17.4 10.4 H10.6 Z M12.2 10.4 H15.8 V11.6 L18.8 14.4 H9.2 L12.2 11.6 Z M11.4 14.4 H16.6 V15.6 L20.2 18.4 H7.8 L11.4 15.6 Z M10.6 18.4 H17.4 V20.6 H10.6 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'mariner' && (
        // Lisbon Mariners — Anchor
        <path
          d="M14 10.6 V20 M11.2 12.6 H16.8 M8.4 15.4 C8.8 18.4 11 20 14 20 C17 20 19.2 18.4 19.6 15.4 M14 10.6 A1.7 1.7 0 1 1 14 7.2 A1.7 1.7 0 1 1 14 10.6"
          fill="none"
          stroke={secondaryColor}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {resolved === 'hussar' && (
        // Warsaw Hussars — Twin Feathered Wings
        <path
          d="M12.6 20.2 C12.8 14.6 11.4 10.4 8.4 7.8 M12.2 12.8 L8.2 11.6 M12.6 16 L8.6 15.2 M15.4 20.2 C15.2 14.6 16.6 10.4 19.6 7.8 M15.8 12.8 L19.8 11.6 M15.4 16 L19.4 15.2"
          fill="none"
          stroke={secondaryColor}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {resolved === 'comet' && (
        // Suwon Comets — Comet with a Three-Line Tail
        <>
          <circle cx="10.8" cy="17.6" r="3.2" fill={secondaryColor} />
          <path d="M13 13.4 L18.6 7.8 M14.6 16 L20.2 10.6 M10 12.4 L13.6 8.4" fill="none" stroke={secondaryColor} strokeWidth="1.8" strokeLinecap="round" />
        </>
      )}

      {resolved === 'tide' && (
        // Jeju Tides — One Breaking Wave
        <path
          d="M7.6 19.4 C8 13 11.4 8.6 16.2 8.8 C19 9 20.4 11 19.8 13.2 C18.6 11.8 16.6 12 16 13.6 C15.2 15.8 17 18 20.4 18.2 V20 H7.6 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'crane' && (
        // Wuhan Cranes — Crane in Flight
        <path
          d="M13.2 19.6 L12.8 14.8 L7.6 9.6 L13.8 12 L15.4 7.4 L16.2 12.4 L20.4 10.2 L18.6 12.8 L15.6 15.2 L14.8 19.6 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'stag' && (
        // Nanjing Stags — Antlers over a Narrow Head
        <>
          <path
            d="M12.4 14 C10 13 8.6 11 8.4 7.6 M9.2 11 L6.9 10 M15.6 14 C18 13 19.4 11 19.6 7.6 M18.8 11 L21.1 10"
            fill="none"
            stroke={secondaryColor}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M11.4 13.4 H16.6 L15.4 20.4 H12.6 Z" fill={secondaryColor} />
        </>
      )}

      {resolved === 'golem' && (
        // Prague Golems — Stone Face
        <>
          <path d="M9.6 8.4 H18.4 L19.6 12.6 L18 19.8 H10 L8.4 12.6 Z" fill={secondaryColor} />
          <path d="M10.8 12.4 H12.8 M15.2 12.4 H17.2 M12 16.8 H16" fill="none" stroke={color} strokeWidth="1.7" />
        </>
      )}

      {resolved === 'bull' && (
        // Madrid Bulls — Horned Head
        <path
          d="M7.2 8 C7.6 11 9 12.2 11 12.2 H17 C19 12.2 20.4 11 20.8 8 C22 12 20.6 14.6 17.8 15 L15.8 20.4 H12.2 L10.2 15 C7.4 14.6 6 12 7.2 8 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'wolf' && (
        // Oslo Wolves — Pointed Wolf Face
        <>
          <path d="M8.6 7.4 L12.2 10.6 H15.8 L19.4 7.4 L19.2 14.4 L14 20.8 L8.8 14.4 Z" fill={secondaryColor} />
          <path d="M11 13.4 L12.9 14.4 M17 13.4 L15.1 14.4" fill="none" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}

      {resolved === 'harbour' && (
        // Hong Kong Harbour — Junk under Sail
        <path
          d="M13.4 7 C17 8.6 19 11.6 19 15.4 H13.4 Z M12 9.4 V15.4 H8.4 C8.8 12.8 10 10.8 12 9.4 Z M7.4 16.8 H20.6 L18.4 20.2 H9.6 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'sun' && (
        // Kaohsiung Suns — Eight-Rayed Sun
        <>
          <circle cx="14" cy="13.8" r="3.3" fill={secondaryColor} />
          <path
            d="M14 6.8 V8.6 M14 19 V20.8 M7 13.8 H8.8 M19.2 13.8 H21 M9.1 8.9 L10.3 10.1 M17.7 17.5 L18.9 18.7 M18.9 8.9 L17.7 10.1 M10.3 17.5 L9.1 18.7"
            fill="none"
            stroke={secondaryColor}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}

      {resolved === 'ray' && (
        // Taichung Rays — Manta Ray
        <path
          d="M14 7.4 C16.4 9.6 18.8 11.2 21 12.4 C18.6 13 16.6 14.2 15.2 16 L14.4 21 L13.6 21 L12.8 16 C11.4 14.2 9.4 13 7 12.4 C9.2 11.2 11.6 9.6 14 7.4 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'gryphon' && (
        // New York Gryphons — Winged Gryphon Crest
        <>
          <path
            d="M14 6.8 L19.8 10 L18.4 16.8 L14 20.6 L9.6 16.8 L8.2 10 Z"
            fill="none"
            stroke={secondaryColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M10.4 12.2 L14 9 L17.6 12.2 L15.4 13.8 L14 18 L12.6 13.8 Z"
            fill={secondaryColor}
          />
        </>
      )}

      {resolved === 'valkyrie' && (
        // Stockholm Valkyries — Winged Helm
        <>
          <path
            d="M14 7.2 L16.8 11.8 V18.8 L14 20.8 L11.2 18.8 V11.8 Z"
            fill={secondaryColor}
          />
          <path
            d="M11 13.2 L6.8 9.2 L7.6 14 L11 15.6 Z M17 13.2 L21.2 9.2 L20.4 14 L17 15.6 Z"
            fill={secondaryColor}
          />
        </>
      )}

      {resolved === 'hawk' && (
        // Ulsan Hawks — Swooping Hawk Wings
        <path
          d="M14 11.4 L19.6 7.8 L21.2 10.6 L16.2 14.6 L18 19.6 L14 16.8 L10 19.6 L11.8 14.6 L6.8 10.6 L8.4 7.8 Z"
          fill={secondaryColor}
        />
      )}

      {resolved === 'phoenix' && (
        // Guangzhou Phoenix — Rising Flame Bird
        <path
          d="M14 6.6 C15.2 8.8 15.8 10.4 14.8 12.2 C17 10.6 19.2 9.2 21 8.8 C20.4 12.2 18.6 14.8 15.8 15.8 L17.4 20.6 L14 18.2 L10.6 20.6 L12.2 15.8 C9.4 14.8 7.6 12.2 7 8.8 C8.8 9.2 11 10.6 13.2 12.2 C12.2 10.4 12.8 8.8 14 6.6 Z"
          fill={secondaryColor}
        />
      )}
    </svg>
  );
};
