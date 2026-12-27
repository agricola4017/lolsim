import React, { useState } from 'react';
import { exportClub, parseClub, setVisitor } from '../engine/round2/extras';
import { museumRooms } from '../engine/round2/museum';
import { historyCompare } from '../engine/round2/upgrades';
import { isStory } from '../engine/storyline';
import { LeagueState } from '../types';

/** The Museum tab of Team History: the club's life in rooms, with empty cases for what is still to come. */
export const MuseumView: React.FC<{
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
  onShareDynasty?: () => void;
}> = ({ state, onChange, onShareDynasty }) => {
  const [open, setOpen] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const visitor = state.r2?.visitor;

  return (
    <>
      {onShareDynasty && (
        <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-sm btn-primary" onClick={onShareDynasty}>
            Share Dynasty Poster
          </button>
        </div>
      )}
      {museumRooms(state).map((room) => (
        <div className="card" key={room.name}>
          <div className="card-title">{room.name}</div>
          <div className="row-wrap">
            {room.exhibits.map((e) => (
              <button
                key={e.key}
                type="button"
                className={`btn btn-sm ${open === e.key ? 'btn-primary' : ''}`}
                aria-expanded={open === e.key}
                onClick={() => setOpen(open === e.key ? null : e.key)}
              >
                {e.name}
              </button>
            ))}
            {room.cases
              .filter((c) => !c.filled)
              .map((c) => (
                <span key={c.id} className="preview-sub" style={{ border: '1px dashed currentColor', borderRadius: 6, padding: '4px 8px' }}>
                  Empty case: {c.label}
                </span>
              ))}
          </div>
          {room.exhibits
            .filter((e) => e.key === open)
            .map((e) => (
              <p key={e.key} style={{ fontSize: 13, margin: '8px 0 0' }}>
                {e.moment}
              </p>
            ))}
        </div>
      ))}

      {isStory(state) && (
        <div className="card">
          <div className="card-title">What was written, and what happened</div>
          {historyCompare(state).map((row) => (
            <div key={row.season} className="grid-2" style={{ marginBottom: 8, fontSize: 13 }}>
              <div>
                <strong>{row.season}</strong>
                {row.written.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </div>
              <div className="preview-sub">
                {row.happened.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="card-title">A friend’s club</div>
        <p style={{ margin: '0 0 8px', fontSize: 13 }}>
          Copy your club’s code and send it to a friend. Paste theirs, and their team turns up at your next Worlds.
        </p>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const text = exportClub(state);
              setCode(text);
              setMessage('Select the code and copy it.');
              navigator.clipboard?.writeText(text).then(() => setMessage('Copied.'));
            }}
          >
            Copy my club
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              const club = parseClub(code);
              if (!club) return setMessage('That code doesn’t hold a club.');
              onChange((s) => setVisitor(s, club));
              setMessage(`${club.name} will visit.`);
            }}
          >
            Invite this club
          </button>
          {visitor && (
            <button type="button" className="btn btn-sm" onClick={() => onChange((s) => setVisitor(s))}>
              Uninvite {visitor.name}
            </button>
          )}
        </div>
        <textarea
          aria-label="Club code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          rows={3}
          style={{ width: '100%', marginTop: 8 }}
        />
        {message && <p className="preview-sub">{message}</p>}
        {visitor && visitor.plays.length > 0 && <p className="preview-sub">Their plays: {visitor.plays.join(', ')}</p>}
      </div>
    </>
  );
};
