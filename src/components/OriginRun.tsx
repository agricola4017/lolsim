import { originShape } from '../engine/originLife';
import { StatWheel } from './StatWheel';
import React, { useState } from 'react';
import { WISH_CARDS, WISH_TEXT } from '../data/originDeck';
import {
  chooseOrigin,
  ORIGIN_AREAS,
  ORIGIN_NAME_LIMIT,
  originCard,
  originChampions,
  originNameProblem,
  originOpen,
  originResult,
  originRoles,
  originSheet,
  setOriginBuild,
  skipOrigin,
  startOrigin,
  swapOriginCard,
  undoOrigin,
} from '../engine/origin';
import { SITUATION_LABELS, TRAITS } from '../engine/traits';
import { LeagueState, OriginArea, ROLE_LABELS, ROLES } from '../types';

interface Props {
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
}

const AGES = [12, 13, 14, 15, 16, 17];

/** What the answers so far add up to. Traits stay hidden: only when they will matter is shown. */
const Sheet: React.FC<{ state: LeagueState }> = ({ state }) => {
  const sheet = originSheet(state);
  if (!sheet || sheet.story.length === 0) return null;
  const shape = originShape(state);
  const last = sheet.story[sheet.story.length - 1];
  const gamble = / \((it paid off|it didn’t pay off)\)$/.exec(last)?.[1];
  const most = Math.max(1, ...ROLES.map((r) => sheet.roles[r] ?? 0));
  const rows: [string, string][] = [
    ['Style', sheet.champClass ?? 'Not clear yet'],
    ['Moments that will matter', sheet.traits.map((t) => SITUATION_LABELS[TRAITS[t].situation]).join(', ') || 'Not clear yet'],
    ['Grew up', sheet.region ?? 'Not settled'],
    ['Wish', sheet.wish ? WISH_TEXT[sheet.wish] : 'Still to come'],
  ];
  return (
    <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 10, fontSize: 13 }}>
      <strong>Your prospect so far</strong>
      {gamble && <p style={{ margin: '4px 0 0', color: 'var(--accent-amber)' }}>The gamble: {gamble}.</p>}
      {shape && (
        <div style={{ textAlign: 'center', margin: '6px 0' }}>
          <StatWheel wheel={shape} size={170} labels />
          <span className="preview-sub" style={{ display: 'block' }}>Taking shape. It says who they are, not how good.</span>
        </div>
      )}
      {ROLES.map((r) => (
        <div key={r} style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 3 }}>
          <span style={{ width: 56 }}>{ROLE_LABELS[r]}</span>
          <span style={{ flex: 1, height: 8, background: 'var(--bg-surface-alt)', borderRadius: 4, overflow: 'hidden' }}>
            <span
              style={{
                display: 'block',
                height: '100%',
                width: `${((sheet.roles[r] ?? 0) / most) * 100}%`,
                background: 'var(--accent-blue)',
              }}
            />
          </span>
        </div>
      ))}
      {rows.map(([label, value]) => (
        <p key={label} style={{ margin: '6px 0 0' }}>
          <span className="preview-sub">{label}: </span>
          {value}
        </p>
      ))}
    </div>
  );
};

const Choice: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button type="button" className={`btn btn-sm ${on ? 'btn-primary' : ''}`} aria-pressed={on} onClick={onClick}>
    {children}
  </button>
);

/** After the last card: name them and shape their game. */
const Finish: React.FC<Props> = ({ state, onChange }) => {
  const result = originResult(state)!;
  const build = state.originRun!.build ?? {};
  const [name, setName] = useState(build.ign ?? '');
  const problem = originNameProblem(state, name);
  const champions = originChampions(state);
  const champion = build.champion ?? champions[0]?.id;
  const heading = (text: string) => <p style={{ margin: '12px 0 4px', fontWeight: 700 }}>{text}</p>;
  const areas = (which: 'strength' | 'weakness') => (
    <div className="row-wrap">
      {(Object.keys(ORIGIN_AREAS) as OriginArea[]).map((a) => (
        <Choice key={a} on={build[which] === a} onClick={() => onChange((s) => setOriginBuild(s, { [which]: a }))}>
          {ORIGIN_AREAS[a].label}
        </Choice>
      ))}
    </div>
  );
  return (
    <div style={{ fontSize: 13 }}>
      <p style={{ margin: 0 }}>Childhood’s done. Finish them off before the draft. None of this changes how good they are.</p>
      {heading('Name')}
      <input
        type="text"
        value={name}
        maxLength={ORIGIN_NAME_LIMIT}
        placeholder="Leave blank for a surprise"
        aria-label="Prospect’s in-game name"
        style={{ width: '100%', maxWidth: 260, padding: '6px 8px', border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg-surface)' }}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => onChange((s) => setOriginBuild(s, { ign: name.trim() }))}
      />
      {problem && <p style={{ margin: '4px 0 0', color: 'var(--accent-red)' }}>{problem}</p>}
      {originRoles(state).length > 1 && (
        <>
          {heading('Role')}
          <div className="row-wrap">
            {originRoles(state).map((r) => (
              <Choice key={r} on={result.role === r} onClick={() => onChange((s) => setOriginBuild(s, { role: r }))}>
                {ROLE_LABELS[r]}
              </Choice>
            ))}
          </div>
        </>
      )}
      {heading('Signature champion')}
      <div className="row-wrap">
        {champions.map((c) => (
          <Choice key={c.id} on={champion === c.id} onClick={() => onChange((s) => setOriginBuild(s, { champion: c.id }))}>
            {c.name}
          </Choice>
        ))}
      </div>
      {heading('Best at')}
      {areas('strength')}
      {heading('Weakest at')}
      {areas('weakness')}
      <Sheet state={state} />
      <div className="row-wrap" style={{ marginTop: 14 }}>
        <button
          type="button"
          className="btn btn-primary"
          disabled={Boolean(problem)}
          onClick={() => onChange((s) => setOriginBuild(s, { ign: name.trim(), done: true }))}
        >
          Send them to the draft
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onChange(undoOrigin)}>
          Back a card
        </button>
      </div>
    </div>
  );
};

export const OriginRunCard: React.FC<Props> = ({ state, onChange }) => {
  const run = state.originRun?.season === state.season ? state.originRun : undefined;
  if (state.phase !== 'RESIGNING' || run?.skipped) return null;
  const card = originCard(state);
  const result = originResult(state);
  const open = originOpen(state);
  if (!open && !result) return null;
  const isWish = card && WISH_CARDS.some((c) => c.id === card.id);
  const champion = result && originChampions(state).find((c) => c.id === run?.build?.champion);

  return (
    <div className="card">
      <div className="card-title">Origin Run</div>
      {!run && (
        <>
          <p style={{ margin: '0 0 8px', fontSize: 13 }}>
            Live one prospect’s life from 12 to 17 before this year’s draft, then name them and shape their game. Your
            choices change who they are, not how good they are, and any club can take them.
          </p>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onChange(startOrigin)}>
              Begin
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onChange(skipOrigin)}>
              Skip this year
            </button>
          </div>
        </>
      )}
      {run && card && (
        <>
          <div style={{ display: 'flex', gap: 4, marginBottom: 8 }} aria-hidden="true">
            {AGES.map((age) => (
              <span
                key={age}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  fontSize: 11,
                  fontWeight: 700,
                  paddingBottom: 3,
                  borderBottom: `3px solid ${age <= card.age ? 'var(--accent-blue)' : 'var(--border)'}`,
                }}
              >
                {age}
              </span>
            ))}
          </div>
          <p className="preview-sub" style={{ margin: 0 }}>
            Card {run.picks.length + 1} of {run.cards.length} · Age {card.age}, {card.time}
          </p>
          <p style={{ margin: '6px 0 10px', fontSize: 16 }}>{card.scene}</p>
          <div className="stack" style={{ gap: 8 }}>
            {card.choices.map((choice, i) => (
              <button
                key={choice.label}
                type="button"
                className="btn"
                style={{ minHeight: 44 }}
                onClick={() => onChange((s) => chooseOrigin(s, i as 0 | 1))}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <div className="row-wrap" style={{ marginTop: 8 }}>
            {run.picks.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => onChange(undoOrigin)}>
                Undo last
              </button>
            )}
            {!run.swapped && !isWish && (
              <button type="button" className="btn btn-sm" onClick={() => onChange(swapOriginCard)}>
                A different day (once)
              </button>
            )}
          </div>
          <Sheet state={state} />
        </>
      )}
      {result && open && <Finish state={state} onChange={onChange} />}
      {result && !open && run && (
        <p style={{ margin: 0, fontSize: 13 }}>
          {run.build?.ign ? <strong>{run.build.ign}</strong> : 'Your prospect'}, a {ROLE_LABELS[result.role]} prospect
          {champion && ` who plays ${champion.name}`}, will be in this year’s draft. Their wish:{' '}
          {WISH_TEXT[result.wish].toLowerCase()}. Finish re-signing to meet them.
        </p>
      )}
    </div>
  );
};
