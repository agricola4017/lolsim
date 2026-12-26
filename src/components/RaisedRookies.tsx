import React from 'react';
import { WISH_TEXT } from '../data/originDeck';
import { isUnseenProspect, ORIGIN_AREAS } from '../engine/origin';
import { potText } from '../engine/scouting';
import { LeagueState, Player, ROLE_LABELS } from '../types';
import { getRatingColor } from '../utils/format';
import { useShowMore } from './ShowMore';

const raised = (state: LeagueState) =>
  state.players.filter((p) => p.origin).sort((a, b) => b.origin!.season - a.origin!.season);

/** A star after the name of every player you raised, wherever it links to a profile. */
export const RaisedMarker: React.FC<{ state: LeagueState }> = ({ state }) => {
  const names = raised(state)
    .map((p) => `[data-pid="${p.pid}"]::after`)
    .join(',');
  if (!names) return null;
  return <style>{`${names} { content: " ★"; color: var(--accent-amber); }`}</style>;
};

function whereNow(state: LeagueState, p: Player): string {
  if (p.tid === -2) return 'Retired';
  if (p.academyTid !== undefined) return `${state.teams.find((t) => t.tid === p.academyTid)?.abbrev} academy`;
  if (p.tid === -1) return isUnseenProspect(state, p) ? 'In this draft' : 'Free agent';
  const team = state.teams.find((t) => t.tid === p.tid);
  const spot = p.rosterSlot < 5 ? 'starter' : 'bench';
  return p.tid === state.userTid ? `Your ${spot}` : `${team?.name} ${spot}`;
}

/** This season's games, or the last season they played. */
function form(p: Player): string | undefined {
  const lines = p.stats.filter((s) => !s.playoffs && s.gp > 0);
  const season = Math.max(...lines.map((s) => s.season));
  const own = lines.filter((s) => s.season === season);
  if (own.length === 0) return undefined;
  const sum = (key: 'wins' | 'losses' | 'kills' | 'deaths' | 'assists') => own.reduce((n, s) => n + s[key], 0);
  const kda = (sum('kills') + sum('assists')) / Math.max(1, sum('deaths'));
  return `Season ${season}: ${sum('wins')}-${sum('losses')}, ${kda.toFixed(1)} KDA`;
}

/** Where everyone you raised has got to. */
export const RaisedRookies: React.FC<{
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  /** Only the one going into this draft. */
  thisSeasonOnly?: boolean;
}> = ({ state, onSelectPlayer, thisSeasonOnly }) => {
  const all = raised(state).filter((p) => !thisSeasonOnly || p.origin!.season === state.season);
  const { shown, more } = useShowMore(all, 3, (p) => p.tid === state.userTid);
  if (all.length === 0 || state.settings.spectatorMode) return null;

  return (
    <div className="card">
      <div className="card-title">{thisSeasonOnly ? 'Your prospect' : 'Players you raised'}</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {shown.map((p) => {
          const origin = p.origin!;
          const unseen = isUnseenProspect(state, p);
          const since = origin.debutOvr === undefined ? 0 : p.ratings.ovr - origin.debutOvr;
          const titles = p.awards.length;
          const shape = [
            origin.strength && `best at ${ORIGIN_AREAS[origin.strength].label.toLowerCase()}`,
            origin.weakness && `weakest at ${ORIGIN_AREAS[origin.weakness].label.toLowerCase()}`,
          ].filter(Boolean);
          return (
            <li key={p.pid} style={{ padding: '8px 0', borderTop: '1px solid var(--border)', fontSize: 13 }}>
              <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                {p.ign}
              </button>{' '}
              <span className="preview-sub">
                {ROLE_LABELS[p.role]} · age {p.age} · {whereNow(state, p)}
              </span>
              <div>
                {unseen ? (
                  'Ratings unseen until a club takes them.'
                ) : (
                  <>
                    <span className={getRatingColor(p.ratings.ovr)}>{p.ratings.ovr} OVR</span>
                    {since !== 0 && ` (${since > 0 ? '+' : ''}${since} since the draft)`} · {potText(state, p)} POT
                    {form(p) && ` · ${form(p)}`}
                    {titles > 0 && ` · ${titles} ${titles === 1 ? 'award' : 'awards'}`}
                  </>
                )}
              </div>
              <div className="preview-sub">
                Wish: {WISH_TEXT[origin.wish].toLowerCase()}
                {origin.granted !== undefined ? ` · came true in ${origin.granted}` : ' · not yet'}
                {shape.length > 0 && ` · ${shape.join(', ')}`}
              </div>
            </li>
          );
        })}
      </ul>
      {more}
    </div>
  );
};
