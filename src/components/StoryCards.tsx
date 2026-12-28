import React from 'react';
import { knock } from '../engine/evenings';
import { giveHeirloom } from '../engine/heirlooms';
import { fitsCap, tidyRoster } from '../engine/league';
import { answerComeback, comebackTerms } from '../engine/legacy';
import { confront, MYSTERIES, openCase } from '../engine/mystery';
import { canDare, daringAge, openGhosts, wearRetired } from '../engine/numbers';
import { TRAITS } from '../engine/traits';
import { LeagueState, ROLE_LABELS } from '../types';
import { formatMoney } from '../utils/format';
import { dueLookBack } from '../engine/draftLookBack';
import { listOtherWorlds, seenYears } from '../engine/otherWorld';
import { Fold } from './Fold';

interface Props {
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
  onSelectPlayer: (pid: number) => void;
}

const Name: React.FC<{ state: LeagueState; pid: number; onSelectPlayer: (pid: number) => void }> = ({
  state,
  pid,
  onSelectPlayer,
}) => (
  <button type="button" className="player-link" data-pid={pid} onClick={() => onSelectPlayer(pid)}>
    {state.players.find((p) => p.pid === pid)?.ign}
  </button>
);

export const EveningCard: React.FC<Props> = ({ state, onChange, onSelectPlayer }) => {
  const evening = state.evening;
  if (!evening || state.phase !== 'REGULAR_SEASON') return null;
  return (
    <div className="card">
      <div className="card-title">A free evening</div>
      {evening.result ? (
        <p style={{ margin: 0, fontSize: 13 }}>{evening.result}</p>
      ) : (
        <>
          <p style={{ margin: '0 0 8px', fontSize: 13 }}>Three lights are still on in the team house. You can knock on one door.</p>
          <ul className="preview-list">
            {evening.pids.map((pid) => (
              <li key={pid}>
                <Name state={state} pid={pid} onSelectPlayer={onSelectPlayer} />
                <button type="button" className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={() => onChange((s) => knock(s, pid))}>
                  Knock
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export const MysteryCard: React.FC<Props> = ({ state, onChange, onSelectPlayer }) => {
  const mystery = openCase(state);
  if (!mystery) return null;
  const info = MYSTERIES[mystery.kind];
  const team = state.teams.find((t) => t.tid === state.userTid);
  const teamGp = team ? team.wins + team.losses : 0;
  return (
    <div className="card">
      <div className="card-title">{info.title}</div>
      {mystery.result ? (
        <p style={{ margin: 0, fontSize: 13 }}>{mystery.result}</p>
      ) : (
        <>
          <p style={{ margin: '0 0 6px', fontSize: 13 }}>{info.opening}</p>
          <ul style={{ margin: '0 0 10px', paddingLeft: 18, fontSize: 13 }}>
            {mystery.clues.map((clue) => (
              <li key={clue}>{clue}</li>
            ))}
          </ul>
          <p className="preview-sub" style={{ margin: '0 0 4px' }}>
            {info.question} You get one conversation, and a wrong guess is remembered. Hover any name for memories &amp; stats, or click to open their profile.
          </p>
          <ul className="preview-list">
            {mystery.suspects.map((pid) => {
              const p = state.players.find((x) => x.pid === pid);
              const gp = p
                ? p.stats
                    .filter((s) => s.season === state.season && !s.playoffs)
                    .reduce((n, s) => n + s.gp, 0)
                : 0;
              const remembers = Boolean(p?.memories?.some((m) => m.tid === state.userTid));
              return (
                <li key={pid} style={{ alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                    <Name state={state} pid={pid} onSelectPlayer={onSelectPlayer} />
                    {p && (
                      <span className="preview-sub" style={{ fontSize: 11.5 }}>
                        {p.role} · {p.rosterSlot < 5 ? 'Starter' : 'Bench'} · Age {p.age} · {gp}/{teamGp} GP ·{' '}
                        {formatMoney(p.contract.amount)} to S{p.contract.exp}
                        {remembers ? ' · remembers you' : ''}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={() => onChange((s) => confront(s, pid))}
                  >
                    Talk to them
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => onChange((s) => confront(s))}>
            Let it be
          </button>
        </>
      )}
    </div>
  );
};

export const ComebackCard: React.FC<Props> = ({ state, onChange, onSelectPlayer }) => {
  const terms = comebackTerms(state);
  if (!terms) return null;
  const fits = fitsCap(state, state.userTid, terms.amount);
  return (
    <div className="card">
      <div className="card-title">Out of retirement?</div>
      <p style={{ margin: '0 0 8px', fontSize: 13 }}>
        <Name state={state} pid={terms.player.pid} onSelectPlayer={onSelectPlayer} /> has heard you are short at{' '}
        {ROLE_LABELS[terms.player.role]} and will play one more season: age {terms.age}, {terms.ovr} OVR,{' '}
        {formatMoney(terms.amount)}.
      </p>
      <div className="row-wrap">
        <button
          type="button"
          className="btn btn-sm btn-primary"
          disabled={!fits}
          title={fits ? undefined : 'No room for the salary'}
          onClick={() => onChange((s) => answerComeback(s, true, fitsCap, tidyRoster))}
        >
          Welcome them back
        </button>
        <button type="button" className="btn btn-sm" onClick={() => onChange((s) => answerComeback(s, false, fitsCap, tidyRoster))}>
          Let them rest
        </button>
      </div>
    </div>
  );
};

/** Letters opened and other timelines, each folded to a line and kept through the offseason. */
export const OffseasonNews: React.FC<Omit<Props, 'onChange'>> = ({ state, onSelectPlayer }) => {
  if (state.phase === 'REGULAR_SEASON') return null;
  // In the preseason the season that just ended is the one before
  const ended = state.phase === 'PRESEASON' ? state.season - 1 : state.season;
  const letters = (state.openedLetters ?? []).filter((l) => l.season === ended);
  const timelines = (state.timelines ?? []).flatMap((t) => t.reports.filter((r) => r.season === ended).map((r) => ({ id: t.id, ...r })));
  const world = listOtherWorlds(state)[0];
  const year = world && seenYears(state, world).find((y) => y.season === ended);
  const lookBack = dueLookBack(state);
  return (
    <>
      {year && (
        <div className="card">
          <div className="card-title">
            <span>The other world: {world.kind === 'draft' ? world.label.replace('You', 'you') : world.label}</span>
          </div>
          <p>
            There, you went {year.wins}–{year.losses}
            {year.wonWorlds
              ? ' and won Worlds.'
              : year.result === 'Champion'
                ? ' and won the league.'
                : year.result === 'Missed Playoffs'
                  ? ' and missed the playoffs.'
                  : year.result === 'Finals'
                    ? ' and lost the final.'
                    : ` and went out in the ${year.result.toLowerCase()}.`}
          </p>
          <a className="btn" href={`#/other-world?world=${encodeURIComponent(world.id)}&season=${year.season}`}>
            Visit that world
          </a>
        </div>
      )}
      {lookBack && (
        <div className="card">
          <div className="card-title">
            <span>The {lookBack.season} draft, three seasons on</span>
          </div>
          <p>{lookBack.verdict}</p>
          <a className="btn" href={`#/draft/lookback?season=${lookBack.season}`}>
            Look back
          </a>
        </div>
      )}
      {letters.length > 0 && (
        <Fold title="Letters, opened" note={letters.map((l) => state.players.find((p) => p.pid === l.pid)?.ign).join(', ')}>
          {letters.map((l) => (
            <div key={l.pid} style={{ marginBottom: 8, fontSize: 13 }}>
              <Name state={state} pid={l.pid} onSelectPlayer={onSelectPlayer} />
              <span className="preview-sub"> wrote in {l.written}:</span>
              <p style={{ margin: '2px 0', fontStyle: 'italic' }}>“{l.text}”</p>
              <p className="preview-sub" style={{ margin: 0 }}>{l.happened}</p>
            </div>
          ))}
        </Fold>
      )}
      {timelines.length > 0 && !year && (
        <Fold title="The other timeline" note={timelines[0].text}>
          {timelines.map((t) => (
            <p key={t.id} style={{ margin: '0 0 6px', fontSize: 13 }}>{t.text}</p>
          ))}
          <p className="preview-sub">An estimate from the two lineups’ strength against the same opponents.</p>
        </Fold>
      )}
    </>
  );
};

export const ShelfCard: React.FC<Props> = ({ state, onChange }) => {
  const shelf = state.heirlooms ?? [];
  const roster = state.players.filter((p) => p.tid === state.userTid).sort((a, b) => a.rosterSlot - b.rosterSlot);
  if (shelf.length === 0 || state.settings.spectatorMode) return null;
  return (
    <div className="card">
      <div className="card-title">Your shelf</div>
      <ul className="preview-list">
        {shelf.map((h) => (
          <li key={h.id}>
            <span>
              <strong>{h.name}</strong>{' '}
              <span className="preview-sub" title={TRAITS[h.trait].desc}>
                leans towards {TRAITS[h.trait].name}
                {h.carriers.length > 0 &&
                  ` · carried by ${h.carriers.map((c) => (c.titles ? `${c.ign} (${c.titles}× champion)` : c.ign)).join(', ')}`}
              </span>
            </span>
            <select
              aria-label={`Who carries ${h.name}`}
              style={{ marginLeft: 'auto' }}
              value={h.holder ?? ''}
              onChange={(e) => {
                const pid = e.target.value === '' ? undefined : Number(e.target.value);
                onChange((s) => giveHeirloom(s, h.id, pid));
              }}
            >
              <option value="">On the shelf</option>
              {roster.map((p) => (
                <option key={p.pid} value={p.pid}>
                  {p.ign}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Retired numbers that a young player could dare to wear. */
export const NumbersCard: React.FC<Props> = ({ state, onChange }) => {
  if (!canDare(state)) return null;
  const open = openGhosts(state, state.userTid);
  const young = daringAge(state);
  return (
    <div className="card">
      <div className="card-title">Retired numbers</div>
      <ul className="preview-list">
        {open.map((r) => (
          <li key={r.number}>
            <strong>#{r.number}</strong>
            <span>{r.ign}</span>
            <span className="preview-sub">
              gift: {TRAITS[r.gift].name} · flaw: {TRAITS[r.flaw].name}
            </span>
            <select
              aria-label={`Who wears number ${r.number}`}
              style={{ marginLeft: 'auto' }}
              value=""
              onChange={(e) => {
                const pid = Number(e.target.value);
                onChange((s) => wearRetired(s, pid, r.number));
              }}
            >
              <option value="">Leave it hanging</option>
              {young.map((p) => (
                <option key={p.pid} value={p.pid}>
                  Give to {p.ign}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <p className="preview-sub">Whoever wears it keeps both the gift and the flaw for as long as they stay.</p>
    </div>
  );
};
