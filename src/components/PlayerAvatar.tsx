import { AvatarSpec, Role, PlayerStatsLine, ROLE_LABELS } from '../types';

/**
 * Deterministic PRNG from seed producing varied avatar specs.
 */
export function generateAvatarSpec(seed: number): AvatarSpec {
  // Simple LCG PRNG
  let s = Math.abs(seed) | 0;
  const nextRandom = () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };

  const skinTones = ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#3d2314'];
  const hairColors = ['#111111', '#2c1608', '#4a3525', '#b55239', '#e6c875', '#888888', '#2563eb', '#db2777', '#059669'];
  const eyeColors = ['#222222', '#2563eb', '#059669', '#b45309', '#7c3aed', '#dc2626'];

  const skinTone = skinTones[Math.floor(nextRandom() * skinTones.length)];
  const hairColor = hairColors[Math.floor(nextRandom() * hairColors.length)];
  const eyeColor = eyeColors[Math.floor(nextRandom() * eyeColors.length)];
  const hairStyle = Math.floor(nextRandom() * 8); // 0..7
  const glasses = nextRandom() < 0.35 ? Math.floor(1 + nextRandom() * 3) : 0; // 0..3 (0=none, 1=square, 2=round, 3=visor)
  const headset = nextRandom() < 0.75;
  const expression = Math.floor(nextRandom() * 4); // 0..3
  const facialHair = nextRandom() < 0.4 ? Math.floor(1 + nextRandom() * 3) : 0; // 0..3
  const bgPattern = Math.floor(nextRandom() * 4); // 0..3

  return {
    skinTone,
    hairColor,
    hairStyle,
    eyeColor,
    glasses,
    headset,
    expression,
    facialHair,
    bgPattern,
  };
}

interface PlayerAvatarProps {
  avatar: AvatarSpec;
  primaryColor?: string;
  secondaryColor?: string;
  size?: number;
  className?: string;
}

/**
 * React component rendering a crisp, distinctive inline SVG portrait (viewBox 0 0 80 80).
 */
export function PlayerAvatar({
  avatar,
  primaryColor = '#3b82f6',
  secondaryColor = '#1e40af',
  size = 48,
  className = '',
}: PlayerAvatarProps) {
  const {
    skinTone,
    hairColor,
    hairStyle,
    eyeColor,
    glasses,
    headset,
    expression,
    facialHair,
    bgPattern,
  } = avatar;

  // Background pattern SVG elements
  let bgElements = null;
  if (bgPattern === 0) {
    // Diagonal stripes
    bgElements = (
      <pattern id={`bg-pat-${skinTone}`} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="12" stroke={secondaryColor} strokeWidth="3" opacity="0.3" />
      </pattern>
    );
  } else if (bgPattern === 1) {
    // Dots
    bgElements = (
      <pattern id={`bg-pat-${skinTone}`} width="10" height="10" patternUnits="userSpaceOnUse">
        <circle cx="5" cy="5" r="2" fill={secondaryColor} opacity="0.3" />
      </pattern>
    );
  } else if (bgPattern === 2) {
    // Grid
    bgElements = (
      <pattern id={`bg-pat-${skinTone}`} width="10" height="10" patternUnits="userSpaceOnUse">
        <path d="M 10 0 L 0 0 0 10" fill="none" stroke={secondaryColor} strokeWidth="1" opacity="0.3" />
      </pattern>
    );
  } else {
    // Chevron / Zigzag simulation via triangles or subtle radial
    bgElements = (
      <radialGradient id={`bg-pat-${skinTone}`} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor={primaryColor} stopOpacity="0.6" />
        <stop offset="100%" stopColor={secondaryColor} stopOpacity="0.9" />
      </radialGradient>
    );
  }

  // Mouth rendering based on expression (0..3)
  let mouth = <path d="M 36 58 Q 40 61 44 58" fill="none" stroke="#222" strokeWidth="2" strokeLinecap="round" />; // neutral/slight smile
  if (expression === 1) {
    // Confident grin / smirk
    mouth = <path d="M 35 58 Q 40 63 46 56" fill="none" stroke="#222" strokeWidth="2.5" strokeLinecap="round" />;
  } else if (expression === 2) {
    // Intense / stern line
    mouth = <line x1="36" y1="59" x2="44" y2="59" stroke="#222" strokeWidth="2.5" strokeLinecap="round" />;
  } else if (expression === 3) {
    // Hype / shouting / open mouth
    mouth = <ellipse cx="40" cy="59" rx="4" ry="3" fill="#331111" stroke="#222" strokeWidth="1.5" />;
  }

  // Facial hair rendering (0..3)
  let facialHairEl = null;
  if (facialHair === 1) {
    // Light stubble / goatee
    facialHairEl = <path d="M 36 60 Q 40 64 44 60 Z" fill="#111" opacity="0.35" />;
  } else if (facialHair === 2) {
    // Neat beard / chin strap
    facialHairEl = <path d="M 33 52 Q 40 66 47 52 Q 44 63 40 64 Q 36 63 33 52 Z" fill={hairColor} opacity="0.8" />;
  } else if (facialHair === 3) {
    // Mustache
    facialHairEl = <path d="M 35 54 Q 40 57 45 54 Q 42 52 40 53 Q 38 52 35 54 Z" fill={hairColor} />;
  }

  // Hair styles (0..7)
  let hairEl = null;
  switch (hairStyle) {
    case 0: // Spiky anime / esports pro
      hairEl = (
        <path
          d="M 26 36 C 24 22, 32 12, 40 10 C 48 12, 56 22, 54 36 C 58 32, 60 22, 54 16 C 48 8, 32 8, 26 16 C 20 22, 22 32, 26 36 Z"
          fill={hairColor}
        />
      );
      break;
    case 1: // Side part / clean sweep
      hairEl = (
        <path
          d="M 26 36 C 25 22, 33 13, 42 12 C 54 13, 55 24, 55 35 C 50 22, 34 18, 26 36 Z"
          fill={hairColor}
        />
      );
      break;
    case 2: // Long flow / hair out back
      hairEl = (
        <g>
          <path d="M 24 30 C 22 18, 32 12, 40 12 C 48 12, 58 18, 56 30 C 58 45, 55 60, 48 68 C 44 72, 36 72, 32 68 C 25 55, 22 40, 24 30 Z" fill={hairColor} />
        </g>
      );
      break;
    case 3: // Buzz cut / short crop
      hairEl = (
        <path
          d="M 26 34 C 26 20, 32 14, 40 14 C 48 14, 54 20, 54 34 C 52 28, 48 26, 40 26 C 32 26, 28 28, 26 34 Z"
          fill={hairColor}
        />
      );
      break;
    case 4: // Curly afro / textured
      hairEl = (
        <g fill={hairColor}>
          <circle cx="40" cy="18" r="14" />
          <circle cx="28" cy="24" r="10" />
          <circle cx="52" cy="24" r="10" />
          <circle cx="24" cy="34" r="8" />
          <circle cx="56" cy="34" r="8" />
        </g>
      );
      break;
    case 5: // Swoop / modern fringe
      hairEl = (
        <path
          d="M 26 38 C 24 22, 34 12, 44 12 C 54 14, 56 26, 52 38 C 48 24, 38 20, 26 38 Z"
          fill={hairColor}
        />
      );
      break;
    case 6: // Undercut / shaved sides
      hairEl = (
        <path
          d="M 28 32 C 27 20, 33 13, 40 13 C 47 13, 53 20, 52 32 C 48 22, 32 22, 28 32 Z"
          fill={hairColor}
        />
      );
      break;
    case 7: // Beanie / gamer cap
      hairEl = (
        <g>
          <path d="M 25 35 C 24 16, 32 10, 40 10 C 48 10, 56 16, 55 35 Z" fill={primaryColor} />
          <ellipse cx="40" cy="10" rx="6" ry="3" fill={secondaryColor} />
          <path d="M 24 33 L 56 33 L 57 37 L 23 37 Z" fill={secondaryColor} />
        </g>
      );
      break;
  }

  // Glasses / Visor (0..3)
  let glassesEl = null;
  if (glasses === 1) {
    // Square gaming glasses
    glassesEl = (
      <g stroke="#111" strokeWidth="2" fill="none">
        <rect x="28" y="42" width="10" height="8" rx="2" fill="#fff" fillOpacity="0.25" />
        <rect x="42" y="42" width="10" height="8" rx="2" fill="#fff" fillOpacity="0.25" />
        <line x1="38" y1="45" x2="42" y2="45" />
      </g>
    );
  } else if (glasses === 2) {
    // Round stylish glasses
    glassesEl = (
      <g stroke="#111" strokeWidth="2" fill="none">
        <circle cx="33" cy="46" r="5" fill="#fff" fillOpacity="0.25" />
        <circle cx="47" cy="46" r="5" fill="#fff" fillOpacity="0.25" />
        <line x1="38" y1="45" x2="42" y2="45" />
      </g>
    );
  } else if (glasses === 3) {
    // Cyberpunk esports visor
    glassesEl = (
      <g>
        <path d="M 26 42 L 54 42 L 52 50 L 40 52 L 28 50 Z" fill={primaryColor} opacity="0.85" stroke="#fff" strokeWidth="1.5" />
      </g>
    );
  }

  // Headset rendering
  let headsetEl = null;
  if (headset) {
    headsetEl = (
      <g>
        {/* Headband arch */}
        <path d="M 24 40 C 22 18, 58 18, 56 40" fill="none" stroke="#222" strokeWidth="4" strokeLinecap="round" />
        <path d="M 24 40 C 22 18, 58 18, 56 40" fill="none" stroke={primaryColor} strokeWidth="2" strokeLinecap="round" />
        {/* Earcups */}
        <rect x="21" y="38" width="7" height="16" rx="3.5" fill="#222" stroke={secondaryColor} strokeWidth="1.5" />
        <rect x="52" y="38" width="7" height="16" rx="3.5" fill="#222" stroke={secondaryColor} strokeWidth="1.5" />
        {/* Mic boom */}
        <path d="M 55 52 L 50 62 L 44 64" fill="none" stroke="#333" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="43" cy="64" r="2.5" fill="#ef4444" />
      </g>
    );
  }

  return (
    <svg
      viewBox="0 0 80 80"
      width={size}
      height={size}
      className={`rounded-xl overflow-hidden shrink-0 shadow-sm border border-slate-700/40 bg-slate-900 ${className}`}
      style={{ flexShrink: 0, backgroundColor: primaryColor ? `${primaryColor}22` : '#0f172a' }}
    >
      {/* Background fill & pattern */}
      <rect width="80" height="80" fill={primaryColor ? `${primaryColor}33` : '#1e293b'} />
      <rect width="80" height="80" fill={`url(#bg-pat-${skinTone})`} />

      {/* Jersey / Collar / Shoulders */}
      <g>
        {/* Shoulders base */}
        <path d="M 12 80 L 22 62 C 28 60, 34 58, 40 58 C 46 58, 52 60, 58 62 L 68 80 Z" fill={secondaryColor} />
        {/* Inner jersey V-neck */}
        <path d="M 32 80 L 40 68 L 48 80 Z" fill={primaryColor} />
        {/* Team color piping */}
        <path d="M 22 62 L 40 70 L 58 62" fill="none" stroke="#ffffff" strokeWidth="1.5" opacity="0.6" />
      </g>

      {/* Neck */}
      <rect x="35" y="52" width="10" height="12" fill={skinTone} />

      {/* Ears */}
      <circle cx="27" cy="46" r="5" fill={skinTone} />
      <circle cx="53" cy="46" r="5" fill={skinTone} />
      <circle cx="27" cy="46" r="2" fill="#d4a373" opacity="0.5" />
      <circle cx="53" cy="46" r="2" fill="#d4a373" opacity="0.5" />

      {/* Head base */}
      <ellipse cx="40" cy="44" rx="14" ry="17" fill={skinTone} />

      {/* Hair (back/under) */}
      {hairEl}

      {/* Eyes & Brows */}
      <g>
        {/* Eyebrows */}
        {expression === 2 ? (
          // Stern angled brows
          <>
            <path d="M 30 39 L 36 41" stroke="#222" strokeWidth="2" strokeLinecap="round" />
            <path d="M 50 39 L 44 41" stroke="#222" strokeWidth="2" strokeLinecap="round" />
          </>
        ) : (
          <>
            <line x1="30" y1="40" x2="36" y2="40" stroke="#222" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="44" y1="40" x2="50" y2="40" stroke="#222" strokeWidth="1.5" strokeLinecap="round" />
          </>
        )}

        {/* Eyes */}
        <circle cx="33" cy="45" r="3" fill="#ffffff" />
        <circle cx="33" cy="45" r="1.5" fill={eyeColor} />
        <circle cx="47" cy="45" r="3" fill="#ffffff" />
        <circle cx="47" cy="45" r="1.5" fill={eyeColor} />
      </g>

      {/* Nose */}
      <path d="M 40 46 L 38 52 L 41 52" fill="none" stroke="#c48a53" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

      {/* Mouth & Expression */}
      {mouth}

      {/* Facial Hair */}
      {facialHairEl}

      {/* Glasses / Visor */}
      {glassesEl}

      {/* Headset (over hair/ears) */}
      {headsetEl}
    </svg>
  );
}
