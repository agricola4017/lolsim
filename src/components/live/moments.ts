import { GameRecord, PlayByPlayEvent } from '../../types';

/** How a play is billed while a match is watched. */
export interface Moment {
  label: string;
  /** Big moments get the banner, a flash and more time on screen. */
  big: boolean;
}

const LABELS: Record<PlayByPlayEvent['type'], string> = {
  draft: 'Draft',
  first_blood: 'First blood',
  kill: 'Kill',
  teamfight: 'Teamfight',
  dragon: 'Dragon',
  herald: 'Herald',
  baron: 'Baron',
  tower: 'Tower',
  inhibitor: 'Inhibitor',
  nexus: 'Victory',
  story: 'From the booth',
};

export function momentOf(e: PlayByPlayEvent): Moment {
  if (e.type === 'baron' || e.type === 'dragon') {
    if (/steals it/i.test(e.text)) return { label: 'Stolen!', big: true };
    if (/ELDER DRAGON/i.test(e.text)) return { label: 'Elder dragon', big: true };
    if (/DRAGON SOUL/i.test(e.text)) return { label: 'Dragon soul', big: true };
  }
  if (e.text.startsWith('ACE!')) return { label: 'Ace!', big: true };
  return { label: LABELS[e.type], big: e.type === 'first_blood' || e.type === 'baron' || e.type === 'nexus' };
}

/** How far a play moved blue's chance of winning, if the match recorded it. */
export function swingOf(game: GameRecord, idx: number): number {
  const now = game.playByPlay[idx]?.win;
  if (now === undefined) return 0;
  for (let i = idx - 1; i >= 0; i--) {
    const before = game.playByPlay[i].win;
    if (before !== undefined) return now - before;
  }
  return 0;
}
