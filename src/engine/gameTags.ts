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
  } else if (
    final >= 10000 ||
    (minLead >= -1500 && maxLead >= 10000) ||
    (minLead >= -1500 && maxLead >= 7500 && dur <= 29)
  ) {
    tags.push({
      id: 'stomp',
      label: 'Stomp',
      desc:
        final >= 10000
          ? `Finished ${(final / 1000).toFixed(1)}k gold ahead`
          : 'One team controlled the game from start to finish',
      tone: 'red',
    });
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

export interface GameVerdict {
  id: 'comeback' | 'stomp' | 'slog' | 'backforth' | 'close' | 'steady';
  label: string;
  desc: string;
  tone: GameTag['tone'];
}

/** What kind of game it was. Every finished match gets exactly one. */
export function getGameVerdict(g: GameRecord): GameVerdict {
  const sign = g.winnerTid === g.blue.tid ? 1 : -1;
  const lead = g.goldTimeline.map((p) => p.diff * sign);
  const behind = Math.max(0, -Math.min(0, ...lead));
  const peak = Math.max(0, ...lead);
  const final = lead[lead.length - 1] ?? 0;
  const minutes = Math.round(g.durationMin);
  const k = (v: number) => `${(v / 1000).toFixed(1)}k`;
  let swings = 0;
  let side = 0;
  for (const l of lead) {
    if (Math.abs(l) < 800) continue;
    if (side !== 0 && Math.sign(l) !== side) swings++;
    side = Math.sign(l);
  }
  if (behind >= 3000) return { id: 'comeback', label: 'Comeback', desc: `The winners were ${k(behind)} gold down and turned it around`, tone: 'purple' };
  if (
    final >= 10000 ||
    (behind <= 1500 && peak >= 10000) ||
    (behind <= 1500 && peak >= 8000 && g.durationMin <= 29)
  ) {
    const desc =
      behind <= 1500 && g.durationMin <= 31
        ? `One-way traffic: never really behind, and over in ${minutes} minutes`
        : final >= 10000
          ? `One-way traffic: finished ${k(final)} gold ahead`
          : `One-way traffic: built a ${k(peak)} gold lead and never looked back`;
    return { id: 'stomp', label: 'Stomp', desc, tone: 'red' };
  }
  if (g.durationMin >= 36) return { id: 'slog', label: 'Slog', desc: `A long grind of ${minutes} minutes`, tone: 'amber' };
  if (swings >= 2) return { id: 'backforth', label: 'Back and forth', desc: `The gold lead changed hands ${swings} times`, tone: 'blue' };
  if (final <= 4000) return { id: 'close', label: 'Close game', desc: `Only ${k(Math.abs(final))} gold in it at the end`, tone: 'green' };
  return { id: 'steady', label: 'Controlled win', desc: `The winners built a lead up to ${k(peak)} and held it`, tone: 'muted' };
}
