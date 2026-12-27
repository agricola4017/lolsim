import { AvatarSpec } from '../types';

function safeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '');
}

function esc(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Pure standalone SVG markup (80x80 space) with sanitized unique <defs> IDs.
 * Zero CSS variables, zero <foreignObject>, safe to embed multiple times in one poster SVG.
 */
export function renderPlayerAvatarMarkup(
  avatar: AvatarSpec,
  primaryColor = '#3b82f6',
  secondaryColor = '#1e40af',
  idPrefix = 'av'
): string {
  const { skinTone, hairColor, hairStyle, eyeColor, glasses, headset, expression, facialHair, bgPattern } = avatar;
  const patId = safeId(`${idPrefix}-bg-${skinTone}`);
  const clipId = safeId(`${idPrefix}-clip`);
  const pri = esc(primaryColor || '#3b82f6');
  const sec = esc(secondaryColor || '#1e40af');
  const skin = esc(skinTone);
  const hair = esc(hairColor);
  const eye = esc(eyeColor);

  let bgDef = '';
  if (bgPattern === 0) {
    bgDef = `<pattern id="${patId}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="12" stroke="${sec}" stroke-width="3" opacity="0.3"/></pattern>`;
  } else if (bgPattern === 1) {
    bgDef = `<pattern id="${patId}" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2" fill="${sec}" opacity="0.3"/></pattern>`;
  } else if (bgPattern === 2) {
    bgDef = `<pattern id="${patId}" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M 10 0 L 0 0 0 10" fill="none" stroke="${sec}" stroke-width="1" opacity="0.3"/></pattern>`;
  } else {
    bgDef = `<radialGradient id="${patId}" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${pri}" stop-opacity="0.6"/><stop offset="100%" stop-color="${sec}" stop-opacity="0.9"/></radialGradient>`;
  }

  let hairEl = '';
  switch (hairStyle) {
    case 0:
      hairEl = `<path d="M 26 36 C 24 22, 32 12, 40 10 C 48 12, 56 22, 54 36 C 58 32, 60 22, 54 16 C 48 8, 32 8, 26 16 C 20 22, 22 32, 26 36 Z" fill="${hair}"/>`;
      break;
    case 1:
      hairEl = `<path d="M 26 36 C 25 22, 33 13, 42 12 C 54 13, 55 24, 55 35 C 50 22, 34 18, 26 36 Z" fill="${hair}"/>`;
      break;
    case 2:
      hairEl = `<path d="M 24 30 C 22 18, 32 12, 40 12 C 48 12, 58 18, 56 30 C 58 45, 55 60, 48 68 C 44 72, 36 72, 32 68 C 25 55, 22 40, 24 30 Z" fill="${hair}"/>`;
      break;
    case 3:
      hairEl = `<path d="M 26 34 C 26 20, 32 14, 40 14 C 48 14, 54 20, 54 34 C 52 28, 48 26, 40 26 C 32 26, 28 28, 26 34 Z" fill="${hair}"/>`;
      break;
    case 4:
      hairEl = `<g fill="${hair}"><circle cx="40" cy="18" r="14"/><circle cx="28" cy="24" r="10"/><circle cx="52" cy="24" r="10"/><circle cx="24" cy="34" r="8"/><circle cx="56" cy="34" r="8"/></g>`;
      break;
    case 5:
      hairEl = `<path d="M 26 38 C 24 22, 34 12, 44 12 C 54 14, 56 26, 52 38 C 48 24, 38 20, 26 38 Z" fill="${hair}"/>`;
      break;
    case 6:
      hairEl = `<path d="M 28 32 C 27 20, 33 13, 40 13 C 47 13, 53 20, 52 32 C 48 22, 32 22, 28 32 Z" fill="${hair}"/>`;
      break;
    case 7:
      hairEl = `<g><path d="M 25 35 C 24 16, 32 10, 40 10 C 48 10, 56 16, 55 35 Z" fill="${pri}"/><ellipse cx="40" cy="10" rx="6" ry="3" fill="${sec}"/><path d="M 24 33 L 56 33 L 57 37 L 23 37 Z" fill="${sec}"/></g>`;
      break;
  }

  let mouth = `<path d="M 36 58 Q 40 61 44 58" fill="none" stroke="#222222" stroke-width="2" stroke-linecap="round"/>`;
  if (expression === 1) {
    mouth = `<path d="M 35 58 Q 40 63 46 56" fill="none" stroke="#222222" stroke-width="2.5" stroke-linecap="round"/>`;
  } else if (expression === 2) {
    mouth = `<line x1="36" y1="59" x2="44" y2="59" stroke="#222222" stroke-width="2.5" stroke-linecap="round"/>`;
  } else if (expression === 3) {
    mouth = `<ellipse cx="40" cy="59" rx="4" ry="3" fill="#331111" stroke="#222222" stroke-width="1.5"/>`;
  }

  let facialHairEl = '';
  if (facialHair === 1) facialHairEl = `<path d="M 36 60 Q 40 64 44 60 Z" fill="#111111" opacity="0.35"/>`;
  else if (facialHair === 2) facialHairEl = `<path d="M 33 52 Q 40 66 47 52 Q 44 63 40 64 Q 36 63 33 52 Z" fill="${hair}" opacity="0.8"/>`;
  else if (facialHair === 3) facialHairEl = `<path d="M 35 54 Q 40 57 45 54 Q 42 52 40 53 Q 38 52 35 54 Z" fill="${hair}"/>`;

  let glassesEl = '';
  if (glasses === 1) {
    glassesEl = `<g stroke="#111111" stroke-width="2" fill="none"><rect x="28" y="42" width="10" height="8" rx="2" fill="#ffffff" fill-opacity="0.25"/><rect x="42" y="42" width="10" height="8" rx="2" fill="#ffffff" fill-opacity="0.25"/><line x1="38" y1="45" x2="42" y2="45"/></g>`;
  } else if (glasses === 2) {
    glassesEl = `<g stroke="#111111" stroke-width="2" fill="none"><circle cx="33" cy="46" r="5" fill="#ffffff" fill-opacity="0.25"/><circle cx="47" cy="46" r="5" fill="#ffffff" fill-opacity="0.25"/><line x1="38" y1="45" x2="42" y2="45"/></g>`;
  } else if (glasses === 3) {
    glassesEl = `<path d="M 26 42 L 54 42 L 52 50 L 40 52 L 28 50 Z" fill="${pri}" opacity="0.85" stroke="#ffffff" stroke-width="1.5"/>`;
  }

  const headsetEl = headset
    ? `<g><path d="M 24 40 C 22 18, 58 18, 56 40" fill="none" stroke="#222222" stroke-width="4" stroke-linecap="round"/><path d="M 24 40 C 22 18, 58 18, 56 40" fill="none" stroke="${pri}" stroke-width="2" stroke-linecap="round"/><rect x="21" y="38" width="7" height="16" rx="3.5" fill="#222222" stroke="${sec}" stroke-width="1.5"/><rect x="52" y="38" width="7" height="16" rx="3.5" fill="#222222" stroke="${sec}" stroke-width="1.5"/><path d="M 55 52 L 50 62 L 44 64" fill="none" stroke="#333333" stroke-width="2.5" stroke-linecap="round"/><circle cx="43" cy="64" r="2.5" fill="#ef4444"/></g>`
    : '';

  const brows =
    expression === 2
      ? `<path d="M 30 39 L 36 41" stroke="#222222" stroke-width="2" stroke-linecap="round"/><path d="M 50 39 L 44 41" stroke="#222222" stroke-width="2" stroke-linecap="round"/>`
      : `<line x1="30" y1="40" x2="36" y2="40" stroke="#222222" stroke-width="1.5" stroke-linecap="round"/><line x1="44" y1="40" x2="50" y2="40" stroke="#222222" stroke-width="1.5" stroke-linecap="round"/>`;

  return `<defs>${bgDef}<clipPath id="${clipId}"><rect width="80" height="80" rx="14"/></clipPath></defs><g clip-path="url(#${clipId})"><rect width="80" height="80" fill="#1e293b"/><rect width="80" height="80" fill="url(#${patId})"/><path d="M 12 80 L 22 62 C 28 60, 34 58, 40 58 C 46 58, 52 60, 58 62 L 68 80 Z" fill="${sec}"/><path d="M 32 80 L 40 68 L 48 80 Z" fill="${pri}"/><path d="M 22 62 L 40 70 L 58 62" fill="none" stroke="#ffffff" stroke-width="1.5" opacity="0.6"/><rect x="35" y="52" width="10" height="12" fill="${skin}"/><circle cx="27" cy="46" r="5" fill="${skin}"/><circle cx="53" cy="46" r="5" fill="${skin}"/><circle cx="27" cy="46" r="2" fill="#d4a373" opacity="0.5"/><circle cx="53" cy="46" r="2" fill="#d4a373" opacity="0.5"/><ellipse cx="40" cy="44" rx="14" ry="17" fill="${skin}"/>${hairEl}<g>${brows}<circle cx="33" cy="45" r="3" fill="#ffffff"/><circle cx="33" cy="45" r="1.5" fill="${eye}"/><circle cx="47" cy="45" r="3" fill="#ffffff"/><circle cx="47" cy="45" r="1.5" fill="${eye}"/></g><path d="M 40 46 L 38 52 L 41 52" fill="none" stroke="#c48a53" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>${mouth}${facialHairEl}${glassesEl}${headsetEl}</g><rect width="80" height="80" rx="14" fill="none" stroke="#334155" stroke-opacity="0.6" stroke-width="1.5"/>`;
}
