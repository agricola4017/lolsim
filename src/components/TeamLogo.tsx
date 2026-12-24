import React from 'react';

export interface TeamLogoProps {
  abbrev: string;
  color: string;
  secondaryColor?: string;
  size?: number;
}

/**
 * Crisp, instantly recognizable SVG team crest icon per franchise abbreviation.
 */
export const TeamLogo: React.FC<TeamLogoProps> = ({
  abbrev,
  color,
  secondaryColor = '#ffffff',
  size = 20,
}) => {
  const hash = abbrev
    .split('')
    .reduce((acc, ch, idx) => acc + ch.charCodeAt(0) * (idx + 7), 0);
  const emblem = hash % 10;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      style={{ flexShrink: 0, display: 'inline-block', verticalAlign: 'middle' }}
      aria-label={`${abbrev} logo`}
    >
      {/* Shield / Crest Base */}
      <path
        d="M14 2 L24 6 L23 16 C22.5 21 18.5 24.5 14 26.5 C9.5 24.5 5.5 21 5 16 L4 6 Z"
        fill={color}
        stroke={secondaryColor}
        strokeWidth="1.6"
      />

      {/* Distinct Center Emblem per Team */}
      {emblem === 0 && (
        // Crown
        <path
          d="M8.5 18 L9.5 11.5 L12.2 14 L14 10 L15.8 14 L18.5 11.5 L19.5 18 Z"
          fill={secondaryColor}
        />
      )}
      {emblem === 1 && (
        // Lightning Bolt
        <path
          d="M15.5 7.5 L10 15 H14 L12.5 21 L18.5 13 H14.5 Z"
          fill={secondaryColor}
        />
      )}
      {emblem === 2 && (
        // Twin Wings / Skyline Chevrons
        <path
          d="M8.5 17 L14 11 L19.5 17 M10 20 L14 15.8 L18 20"
          fill="none"
          stroke={secondaryColor}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {emblem === 3 && (
        // Four-Point Nova Star
        <path
          d="M14 7.5 L15.8 12.2 L20.5 14 L15.8 15.8 L14 20.5 L12.2 15.8 L7.5 14 L12.2 12.2 Z"
          fill={secondaryColor}
        />
      )}
      {emblem === 4 && (
        // Crossed Blades / X
        <path
          d="M9.5 10 L18.5 19 M18.5 10 L9.5 19"
          stroke={secondaryColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}
      {emblem === 5 && (
        // Diamond / Prism
        <polygon points="14,7.5 19.5,14 14,20.5 8.5,14" fill={secondaryColor} />
      )}
      {emblem === 6 && (
        // Flame / Phoenix
        <path
          d="M14 8 C17 11.5 18.5 14 17.5 17.5 C16.8 19.5 15.5 20.5 14 20.5 C12.5 20.5 11.2 19.5 10.5 17.5 C9.5 14 11 11.5 14 8 Z"
          fill={secondaryColor}
        />
      )}
      {emblem === 7 && (
        // Sun / Solstice
        <>
          <circle cx="14" cy="14" r="3.6" fill={secondaryColor} />
          <path
            d="M14 7.5 V9.5 M14 18.5 V20.5 M7.5 14 H9.5 M18.5 14 H20.5"
            stroke={secondaryColor}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}
      {emblem === 8 && (
        // Castle / Ironclad Bastion
        <path
          d="M9.5 19 V11 H11.8 V13 H13 V11 H15 V13 H16.2 V11 H18.5 V19 Z"
          fill={secondaryColor}
        />
      )}
      {emblem === 9 && (
        // Crescent / Tempest Wave
        <path
          d="M16.5 9.2 A5.5 5.5 0 1 0 16.5 18.8 A4.2 4.2 0 1 1 16.5 9.2 Z"
          fill={secondaryColor}
        />
      )}
    </svg>
  );
};
