import React, { useMemo, useState } from 'react';
import { leagueDuos } from '../../engine/story/combos';
import { readChronicle, seasonStories } from '../../engine/story/seasonStory';
import { LeagueState } from '../../types';
import { ChaptersCard } from './Chapters';
import { StoryRow } from './Storylines';

interface Props {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onSelectGame: (gid: number) => void;
}

/** This season's storylines, the league's duos and nicknames, and every past season's chronicle. */
export const StoriesPage: React.FC<Props> = ({ state, ...on }) => {
  const stories = useMemo(() => seasonStories(state, 24), [state]);
  const chronicle = useMemo(() => readChronicle(state), [state]);
  const duos = useMemo(() => leagueDuos(state), [state]);
  const named = state.players
    .filter((p) => p.tid >= 0 && p.epithet)
    .sort((a, b) => b.epithet!.tier - a.epithet!.tier || b.ratings.ovr - a.ratings.ovr);
  const [shown, setShown] = useState(8);
  const mine = (tids?: number[]) => !state.settings.spectatorMode && Boolean(tids?.includes(state.userTid));
  const ab = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? '';
  const player = (pid: number, ign: string) => (
    <button type="button" className="player-link" data-pid={pid} onClick={() => on.onSelectPlayer(pid)}>
      {ign}
    </button>
  );

  return (
    <div className="grid-2 stories-page">
      <div className="stack">
        <div className="card">
          <div className="card-title">Season {state.season}</div>
          {stories.length === 0 ? (
            <p className="preview-sub">Stories start once matches are played.</p>
          ) : (
            <div className="story-list">
              {stories.slice(0, shown).map((s) => (
                <StoryRow key={s.id} story={s} mine={mine(s.tids)} on={on} />
              ))}
            </div>
          )}
          {stories.length > shown && (
            <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setShown(24)}>
              Show more
            </button>
          )}
        </div>
        <ChaptersCard state={state} />
        {chronicle.length > 0 && (
          <div className="card">
            <div className="card-title">Chronicle</div>
            {chronicle.map((c, i) => (
              <details key={c.season} className="chronicle" open={i === 0}>
                <summary>
                  <span className="preview-sub">S{c.season}</span> <strong>{c.title}</strong>
                </summary>
                <div className="story-list">
                  {c.entries.map((e, j) => (
                    <StoryRow key={j} story={e} mine={mine(e.tids)} on={on} />
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
      <div className="stack">
        {duos.length > 0 && (
          <div className="card">
            <div className="card-title">Signature duos</div>
            <ul className="preview-list">
              {duos.map((d) => (
                <li key={`${d.a.pid}-${d.b.pid}`}>
                  <span>
                    {player(d.a.pid, d.a.ign)} + {player(d.b.pid, d.b.ign)}{' '}
                    <span className="preview-sub">
                      {ab(d.tid)} · the {d.play} · {d.wins}-{d.games - d.wins}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {named.length > 0 && (
          <div className="card">
            <div className="card-title">Nicknames</div>
            <ul className="preview-list">
              {named.map((p) => (
                <li key={p.pid}>
                  <span>
                    {player(p.pid, p.ign)} <span className="nick">“{p.epithet!.name}”</span>{' '}
                    <span className="preview-sub">
                      {ab(p.tid)} · {p.epithet!.why}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
