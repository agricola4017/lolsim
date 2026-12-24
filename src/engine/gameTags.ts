import { GameRecord } from '../types';

export interface GameTag {
  id: string;
  label: string;
  desc: string;
  tone: 'red' | 'green' | 'amber' | 'blue' | 'purple' | 'muted';
}

/** Derive up to 2 narrative tags from a finished game's gold curve, length and kills. */
export function getGameTags(g: GameRecord): GameTag[] {
  const tl = g.goldTimeline ?? [];
  const sign = g.winnerTid === g.blue.tid ? 1 : -1; // winner-perspective lead
  const lead = tl.map((p) => p.diff * sign);
  const final = lead.length ? lead[lead.length - 1] : 0;
  const minLead = lead.length ? Math.min(...lead) : 0;
  const maxLead = lead.length ? Math.max(...lead) : 0;
  const totalKills = g.blue.kills + g.red.kills;
  const dur = g.durationMin;

  let swings = 0;
  let prev = 0;
  for (const l of lead) {
    const s = Math.abs(l) < 800 ? 0 : l > 0 ? 1 : -1;
    if (s !== 0) {
      if (prev !== 0 && s !== prev) swings++;
      prev = s;
    }
  }

  const tags: GameTag[] = [];
  if (minLead <= -4500 && final > 0) {
    tags.push({ id: 'comeback', label: 'Comeback', desc: `Winner trailed by ${Math.round(-minLead / 100) / 10}k gold`, tone: 'purple' });
  } else if (minLead >= -1500 && maxLead >= 7000 && dur <= 29) {
    tags.push({ id: 'stomp', label: 'Stomp', desc: 'One team controlled the game from start to finish', tone: 'red' });
  } else if (swings >= 3) {
    tags.push({ id: 'backforth', label: 'Back & Forth', desc: `The lead changed hands ${swings} times`, tone: 'amber' });
  }
  if (dur >= 38) tags.push({ id: 'slog', label: 'Slog', desc: 'A long grind past 38 minutes', tone: 'muted' });
  else if (totalKills >= 45) tags.push({ id: 'bloodbath', label: 'Bloodbath', desc: `${totalKills} total kills`, tone: 'red' });
  else if (totalKills <= 12 && dur >= 28) tags.push({ id: 'macro', label: 'Macro Game', desc: 'Low-skirmish, objective-driven game', tone: 'blue' });
  if (tags.length === 0 && Math.abs(final) <= 3000 && dur >= 30) {
    tags.push({ id: 'close', label: 'Nail-Biter', desc: 'Decided by a narrow margin late', tone: 'green' });
  }
  return tags.slice(0, 2);
}
