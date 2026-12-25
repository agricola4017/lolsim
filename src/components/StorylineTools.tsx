import React, { useState } from 'react';
import { LEGENDS } from '../engine/legends';
import { isStory } from '../engine/storyline';
import { LeagueState } from '../types';

interface Props {
  state: LeagueState;
  onStart: () => void;
  onAddLegend: (id: string, age: number, tid: number) => void;
  onAddPowerhouse: (club: string, tid: number) => void;
  onPlayAs: (playAsPowerhouse: boolean) => void;
}

const POWERHOUSES = [
  ['SEL', 'The Wall (Seoul)'],
  ['PAR', 'Koi Renaissance (Paris)'],
  ['BEI', 'Dragons (Beijing)'],
  ['SYD', 'Last Kings (Sydney)'],
] as const;

/** God Mode's hand on the story. It shows names the story would otherwise hold back. */
export const StorylineTools: React.FC<Props> = ({ state, onStart, onAddLegend, onAddPowerhouse, onPlayAs }) => {
  const [open, setOpen] = useState(false);
  const [legend, setLegend] = useState(LEGENDS[0].id);
  const [age, setAge] = useState(20);
  const [tid, setTid] = useState(-1);
  const [club, setClub] = useState<string>(POWERHOUSES[0][0]);
  const [told, setTold] = useState('');

  return (
    <div style={{ marginTop: 14, padding: 12, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
      <div className="row-wrap" style={{ gap: 8, justifyContent: 'space-between' }}>
        <strong>Storyline</strong>
        <button type="button" className="btn btn-sm" onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'Show (spoils future legends)'}
        </button>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
          {!isStory(state) && (
            <button type="button" className="btn btn-sm" onClick={onStart}>
              Start the storyline in this league
            </button>
          )}
          <div className="row-wrap" style={{ gap: 6 }}>
            <select className="select" value={legend} onChange={(e) => setLegend(e.target.value)} aria-label="Legend">
              {LEGENDS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.ign} ({l.role}, {l.from}–{l.to})
                </option>
              ))}
            </select>
            <input
              type="number"
              className="input"
              min={16}
              max={32}
              value={age}
              onChange={(e) => setAge(Number(e.target.value))}
              aria-label="Age"
              style={{ width: 70 }}
            />
            <select className="select" value={tid} onChange={(e) => setTid(Number(e.target.value))} aria-label="Destination">
              <option value={-1}>Free agency</option>
              {state.teams.map((t) => (
                <option key={t.tid} value={t.tid}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onAddLegend(legend, age, tid);
                setTold('Legend added.');
              }}
            >
              Add legend
            </button>
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <select className="select" value={club} onChange={(e) => setClub(e.target.value)} aria-label="Powerhouse">
              {POWERHOUSES.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              disabled={tid < 0}
              title={tid < 0 ? 'Choose a team above' : undefined}
              onClick={() => {
                onAddPowerhouse(club, tid);
                setTold('Powerhouse added.');
              }}
            >
              Drop onto the team above
            </button>
          </div>
          <label className="row-wrap" style={{ gap: 6, fontSize: 12.5 }}>
            <input type="checkbox" checked={Boolean(state.playAsPowerhouse)} onChange={(e) => onPlayAs(e.target.checked)} />
            Keep the story at my club, even when it is a powerhouse
          </label>
          {told && <p className="preview-sub">{told}</p>}
        </div>
      )}
    </div>
  );
};
