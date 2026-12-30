import React from 'react';
import { Play, Tv } from 'lucide-react';
import { GameRecord, LeagueState } from '../../types';
import { TeamLogo } from '../TeamLogo';

export interface HeroProps {
  state: LeagueState;
  /** The top bar's default action, which Home's one main button also runs. */
  play: { id: string; label: string; run: () => void; /** Plays the next day and shows your match live. */ watch?: () => void };
  /** Questions waiting, shown by the button. */
  badge: number;
  onSelectPlayer: (pid: number) => void;
  onSelectGame: (gid: number) => void;
  onNavigate: (view: string, teamId?: number) => void;
}

export const teamOf = (state: LeagueState, tid: number) => state.teams.find((t) => t.tid === tid)!;

export const Logo: React.FC<{
  team: { abbrev: string; color: string; secondaryColor?: string; icon?: Parameters<typeof TeamLogo>[0]['icon'] };
  size?: number;
}> = ({ team, size = 20 }) => (
  <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={size} />
);

export type MatchupClub = Parameters<typeof Logo>[0]['team'] & { name: string; tid?: number; id?: string };

/** Two clubs with the series score between them. Tap one to look at it. */
export const Matchup: React.FC<{
  us: MatchupClub;
  them: MatchupClub;
  score: [number, number];
  onNavigate: HeroProps['onNavigate'];
}> = ({ us, them, score, onNavigate }) => {
  // A visiting club has no roster page, so it opens its own on the World page
  const open = (club: MatchupClub) => (club.tid === undefined ? onNavigate(`world/${club.id}`) : onNavigate('roster', club.tid));
  return (
    <div className="home-matchup">
      <button type="button" className="home-side" onClick={() => open(us)}>
        <Logo team={us} size={30} />
        <strong>{us.name}</strong>
      </button>
      <span className="home-score">
        {score[0]}–{score[1]}
      </span>
      <button type="button" className="home-side" onClick={() => open(them)}>
        <Logo team={them} size={30} />
        <strong>{them.name}</strong>
      </button>
    </div>
  );
};

/** What the next game of a series decides. `win` and `lose` say what follows the series. */
export function stakesLine(us: number, them: number, bestOf: number, win: string, lose: string): string {
  const need = Math.ceil(bestOf / 2);
  if (bestOf === 1) return `One game: win and ${win}, lose and ${lose}.`;
  if (them === need - 1) return us === need - 1 ? `Deciding game: win and ${win}, lose and ${lose}.` : `Lose this one and ${lose}.`;
  if (us === need - 1) return `Match point: win and ${win}.`;
  return `First to ${need}. Lose the series and ${lose}.`;
}

export const Hero: React.FC<{ title: string; sub?: string; children: React.ReactNode }> = ({ title, sub, children }) => (
  <section className="card home-now" aria-label="Now">
    <div>
      <h2>{title}</h2>
      {sub && <p className="preview-sub">{sub}</p>}
    </div>
    {children}
  </section>
);

/** The one main button. `dayLabel` names what a single day means here. */
export const PlayNow: React.FC<Pick<HeroProps, 'play' | 'badge'> & { dayLabel?: string }> = ({ play, badge, dayLabel }) => (
  <div className="home-play-row">
    <button type="button" className="btn btn-success home-play" onClick={play.run}>
      <Play size={15} fill="currentColor" />
      {play.id === 'day' && dayLabel ? dayLabel : play.label}
      {badge > 0 && (
        <span className="nav-badge" title={`${badge} waiting on you below`}>
          {badge}
        </span>
      )}
    </button>
    {play.watch && play.id !== 'live' && (
      <button type="button" className="btn btn-primary home-watch" onClick={play.watch}>
        <Tv size={15} />
        Watch
      </button>
    )}
  </div>
);

export const PlayerName: React.FC<{ pid: number; ign: string; onSelect: (pid: number) => void }> = ({ pid, ign, onSelect }) => (
  <button type="button" className="player-link" data-pid={pid} onClick={() => onSelect(pid)}>
    {ign}
  </button>
);

/** A link to the box score of your last match among `games`, if you played any. */
export const LastMatch: React.FC<{
  state: LeagueState;
  games: GameRecord[];
  onSelectGame: (gid: number) => void;
}> = ({ state, games, onSelectGame }) => {
  const game = [...games].reverse().find((g) => [g.blue.tid, g.red.tid].includes(state.userTid));
  if (!game || state.settings.spectatorMode) return null;
  return (
    <button type="button" className="player-link" onClick={() => onSelectGame(game.gid)}>
      Last match: {game.winnerTid === state.userTid ? 'won' : 'lost'}, box score
    </button>
  );
};

/** Open the Club page on the right tab and flash one of its cards. */
export function openClub(onNavigate: HeroProps['onNavigate'], id: string): void {
  const target = id === 'club-numbers' ? 'club/trophies' : 'club/office';
  onNavigate(target);
  // The page has to be drawn, and scrolled to its top, before the card can be found
  window.setTimeout(() => showCard(id), 80);
}

/** Go straight to the Academy tab inside Roster & Dev. */
export function openAcademy(onNavigate: HeroProps['onNavigate'], tid: number): void {
  onNavigate(`roster/${tid}/academy`);
}

/** Scroll to a card on this page, expanding any enclosing <details>, and light it up briefly. */
export function showCard(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  let cur: HTMLElement | null = el;
  while (cur) {
    if (cur instanceof HTMLDetailsElement) cur.open = true;
    cur = cur.parentElement;
  }
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.classList.remove('home-flash');
  void el.offsetWidth; // restart the animation
  el.classList.add('home-flash');
}

export interface ChecklistRow {
  label: string;
  detail?: string;
  status: 'matters' | 'optional' | 'done';
  open: () => void;
}

const STATUS = { matters: 'To do', optional: 'Optional', done: 'Done' };

export const Checklist: React.FC<{ rows: ChecklistRow[] }> = ({ rows }) => (
  <div>
    {rows.map((row) => (
      <button key={row.label} type="button" className="home-row" onClick={row.open}>
        <span className={`home-mark ${row.status}`}>{STATUS[row.status]}</span>
        <span className="home-row-text">
          {row.label}
          {row.detail && <span className="preview-sub"> · {row.detail}</span>}
        </span>
        <span aria-hidden="true">›</span>
      </button>
    ))}
  </div>
);
