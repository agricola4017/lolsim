import React, { useState } from 'react';
import { GameRecord, LeagueState, TimelineEvent } from '../../types';
import { formatDuration } from '../../utils/format';
import { Fold } from '../Fold';
import { GameTags } from '../GameTags';
import { HeroProps, Logo, PlayerName, teamOf } from './shared';

const GAMES = 3;
const NEWS = 3;
const NEWS_KEPT = 12;
const RISERS = 6;

/** The latest stories, your club's before the rest of the league's. */
export function recapNews(state: LeagueState): TimelineEvent[] {
  const mine = new Set(state.players.filter((p) => p.tid === state.userTid).map((p) => p.pid));
  const ours = (e: TimelineEvent) => Boolean(e.tids?.includes(state.userTid) || e.pids?.some((pid) => mine.has(pid)));
  // One performance line a match day for other clubs, or they crowd everything else out
  const told = new Set<string>();
  const latest = state.events
    .slice(-NEWS_KEPT * 3)
    .reverse()
    .filter((e) => {
      if (e.type !== 'feat' || ours(e)) return true;
      const day = `${e.season}-${e.day}`;
      if (told.has(day)) return false;
      told.add(day);
      return true;
    })
    .slice(0, NEWS_KEPT);
  return [...latest.filter(ours), ...latest.filter((e) => !ours(e))];
}

const ResultRow: React.FC<{ state: LeagueState; game: GameRecord; onOpen: () => void }> = ({ state, game, onOpen }) => {
  const [us, them] = game.blue.tid === state.userTid ? [game.blue, game.red] : [game.red, game.blue];
  const foe = teamOf(state, them.tid);
  const won = game.winnerTid === state.userTid;
  return (
    <button type="button" className="home-row" onClick={onOpen}>
      <strong style={{ width: 14, color: won ? 'var(--accent-green)' : 'var(--accent-red)' }}>{won ? 'W' : 'L'}</strong>
      {foe && <Logo team={foe} />}
      <span className="home-row-text">
        <span title={foe?.name}>{foe?.abbrev ?? `Team ${them.tid}`}</span>{' '}
        <span className="preview-sub">{game.playoffs ? game.roundName ?? 'Playoffs' : `Day ${game.day}`}</span>
      </span>
      <span className="preview-sub">
        {us.kills}-{them.kills} · {formatDuration(game.durationMin)} <GameTags game={game} />
      </span>
      <span aria-hidden="true">›</span>
    </button>
  );
};

/** Latest club and league stories, expandable in place. */
export const NewsCard: React.FC<Pick<HeroProps, 'state' | 'onSelectPlayer' | 'onSelectGame'>> = ({
  state,
  onSelectPlayer,
  onSelectGame,
}) => {
  const [all, setAll] = useState(false);
  const news = recapNews(state);
  if (news.length === 0) return null;
  const open = (e: TimelineEvent) =>
    e.gid !== undefined ? () => onSelectGame(e.gid!) : e.pids?.length ? () => onSelectPlayer(e.pids![0]) : undefined;

  return (
    <div className="card home-lines">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <strong style={{ fontSize: 13 }}>News</strong>
        {news.length > NEWS && (
          <button type="button" className="player-link" onClick={() => setAll(!all)}>
            {all ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
      {(all ? news : news.slice(0, NEWS)).map((e) => {
        const run = open(e);
        const text = (
          <span className="home-row-text">
            <span className={all ? undefined : 'home-news'}>
              <span className="preview-sub">{e.season === state.season ? `Day ${e.day}` : `S${e.season}`}: </span>
              {e.text}
            </span>
          </span>
        );
        return run ? (
          <button key={e.id} type="button" className="home-row" onClick={run}>
            {text}
            <span aria-hidden="true">›</span>
          </button>
        ) : (
          <div key={e.id} className="home-row">
            {text}
          </div>
        );
      })}
    </div>
  );
};

/** Your last results and optionally the news. */
export const Recap: React.FC<
  Pick<HeroProps, 'state' | 'onSelectPlayer' | 'onSelectGame' | 'onNavigate'> & { showNews?: boolean }
> = ({
  state,
  onSelectPlayer,
  onSelectGame,
  onNavigate,
  showNews = true,
}) => {
  const games = state.games
    .filter((g) => g.season === state.season && [g.blue.tid, g.red.tid].includes(state.userTid))
    .slice(-GAMES)
    .reverse();

  return (
    <>
      {games.length > 0 && (
        <div className="card home-lines">
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: 13 }}>Your last results</strong>
            <button type="button" className="player-link" onClick={() => onNavigate('schedule')}>
              All games
            </button>
          </div>
          {games.map((g) => (
            <ResultRow key={g.gid} state={state} game={g} onOpen={() => onSelectGame(g.gid)} />
          ))}
        </div>
      )}
      <Risers state={state} onSelectPlayer={onSelectPlayer} onNavigate={onNavigate} />
      {showNews && <NewsCard state={state} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} />}
    </>
  );
};

/** Who improved most over the offseason, folded to a line. */
const Risers: React.FC<Pick<HeroProps, 'state' | 'onSelectPlayer' | 'onNavigate'>> = ({ state, onSelectPlayer, onNavigate }) => {
  if (state.phase !== 'PRESEASON') return null;
  const gain = (r: (typeof state.lastProgressionReport)[number]) => r.newOvr - r.oldOvr;
  const risers = state.lastProgressionReport
    .filter((r) => gain(r) > 0 || r.breakthrough)
    .sort((a, b) => Number(b.breakthrough) - Number(a.breakthrough) || gain(b) - gain(a) || b.newOvr - a.newOvr)
    .slice(0, RISERS);
  if (risers.length === 0) return null;
  return (
    <Fold title="Offseason risers" note={risers.map((r) => r.ign).join(', ')}>
      <ul className="preview-list">
        {risers.map((r) => (
          <li key={r.pid} className={r.tid === state.userTid ? 'mine' : undefined}>
            <PlayerName pid={r.pid} ign={r.ign} onSelect={onSelectPlayer} />
            <span className="preview-sub">
              {r.role} · {state.teams.find((t) => t.tid === r.tid)?.abbrev ?? 'FA'} · {r.age}
              {r.breakthrough && ' · breakthrough'}
              {r.mentorBoost && ' · mentored'}
            </span>
            <strong style={{ marginLeft: 'auto', color: 'var(--accent-green)' }}>
              {r.oldOvr} → {r.newOvr}
            </strong>
            {r.note && <span className="preview-sub" style={{ flexBasis: '100%' }}>{r.note}</span>}
          </li>
        ))}
      </ul>
      <button type="button" className="player-link" style={{ marginTop: 6 }} onClick={() => onNavigate('awards')}>
        Awards and progression
      </button>
    </Fold>
  );
};
