import React, { useState } from 'react';
import { bonusTerms } from '../../engine/contracts';
import {
  abroadTableFor,
  ConcessionId,
  CounterOffer,
  defaultTableOffer,
  evaluateTableOffer,
  NegotiationEvaluation,
  NegotiationOffer,
  submitTableOffer,
  tableFor,
} from '../../engine/round2/features';
import { LeagueState } from '../../types';
import { formatMoney } from '../../utils/format';

const VERDICT_LABEL: Record<NegotiationEvaluation['verdict'], string> = {
  lock: 'Ready to sign',
  likely: 'Likely yes',
  coinflip: 'Coin flip',
  longshot: 'Longshot',
  insult: 'Insulting offer',
};

const VERDICT_COLOR: Record<NegotiationEvaluation['verdict'], string> = {
  lock: 'var(--accent-green)',
  likely: 'var(--accent-green)',
  coinflip: 'var(--accent-amber)',
  longshot: 'var(--accent-red)',
  insult: 'var(--accent-red)',
};

const clampAmt = (val: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(val / 5) * 5));

/** Multi-lever, two-round contract negotiation modal for big signings & overseas buyouts. */
export const KitchenTable: React.FC<{
  state: LeagueState;
  pid: number;
  abroad?: { clubId: string; fee: number };
  initialOffer?: { amount?: number; years?: number; withBonus?: boolean };
  onResult: (state: LeagueState) => void;
  onClose: () => void;
  /** Sign or buy them the usual way, at today's price. */
  onSkip: () => void;
}> = ({ state, pid, abroad, initialOffer, onResult, onClose, onSkip }) => {
  const [table] = useState(() =>
    abroad ? abroadTableFor(state, abroad.clubId, pid) : tableFor(state, pid)
  );
  const [offer, setOffer] = useState<NegotiationOffer>(() =>
    table
      ? defaultTableOffer(table, initialOffer)
      : { amount: 100, years: 2, withBonus: false, concessions: [] }
  );
  const [round, setRound] = useState<1 | 2>(1);
  const [counter, setCounter] = useState<CounterOffer | null>(null);
  const [outcome, setOutcome] = useState<{ status: 'accepted' | 'walked' | 'error'; message: string } | null>(null);

  if (!table) return null;
  const { player, rival } = table;
  const ev = evaluateTableOffer(state, table, offer);
  const pctVsAsk = Math.round(((offer.amount - table.asking.amount) / Math.max(1, table.asking.amount)) * 100);
  const bonus = bonusTerms(offer.amount, state.settings.minContract);
  const gaugeColor = VERDICT_COLOR[ev.verdict];

  const adjustAmount = (next: number) =>
    setOffer((prev) => ({ ...prev, amount: clampAmt(next, table.minAmount, table.maxAmount) }));

  const toggleConcession = (id: ConcessionId) => {
    setOffer((prev) => {
      if (prev.concessions.includes(id)) {
        return { ...prev, concessions: prev.concessions.filter((c) => c !== id) };
      }
      if (prev.concessions.length >= 2) return prev;
      return { ...prev, concessions: [...prev.concessions, id] };
    });
  };

  const handleSubmit = (submittedOffer: NegotiationOffer, submittedRound: 1 | 2) => {
    const res = submitTableOffer(state, table, submittedOffer, submittedRound);
    if (res.status === 'error') {
      setOutcome({ status: 'error', message: res.message });
      return;
    }
    if (res.status === 'counter' && res.counter) {
      setCounter(res.counter);
      setRound(2);
      setOutcome(null);
      return;
    }
    setCounter(null);
    setOutcome({ status: res.status === 'accepted' ? 'accepted' : 'walked', message: res.message });
    if (res.state !== state) onResult(res.state);
  };

  return (
    <div className="lolsim-modal-backdrop" role="dialog" aria-modal="true" aria-label="The kitchen table">
      <div className="lolsim-modal-card kt-modal">
        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
          <div className="card-title" style={{ margin: 0 }}>
            At the table with {player.ign} ({player.role}, {player.ratings.ovr} OVR · Age {player.age})
          </div>
          {(!outcome || outcome.status === 'error') && (
            <span className="badge" style={{ background: 'var(--bg-surface-alt)', border: '1px solid var(--border)' }}>
              Round {round} of 2
            </span>
          )}
        </div>

        <p className="preview-sub" style={{ margin: '4px 0 8px' }}>
          {table.relationshipNote}
          {table.abroad
            ? ` · Transfer fee to ${table.abroad.clubName} (${table.abroad.league}): ${formatMoney(table.abroad.fee)}.`
            : rival
              ? ` · ${rival.name} (${rival.appeal}): ~${formatMoney(rival.amount)}/yr × ${rival.years} yr.`
              : ''}
        </p>

        <div className="kt-priorities" aria-label="Player priorities">
          <span className="kt-priority-pill">Money <strong>{table.priorities.money}%</strong></span>
          <span className="kt-priority-pill">Winning <strong>{table.priorities.winning}%</strong></span>
          <span className="kt-priority-pill">Role <strong>{table.priorities.role}%</strong></span>
          <span className="kt-priority-pill">Culture <strong>{table.priorities.culture}%</strong></span>
        </div>

        {outcome && outcome.status !== 'error' ? (
          <div
            className="kt-outcome"
            style={{
              borderColor: outcome.status === 'accepted' ? 'var(--accent-green)' : 'var(--accent-red)',
              background: outcome.status === 'accepted' ? 'var(--row-success)' : 'var(--row-danger)',
            }}
          >
            <p style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>{outcome.message}</p>
          </div>
        ) : (
          <>
            <div className="kt-gauge">
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6 }}>
                <strong style={{ fontSize: 13 }}>
                  Deal chance: <span style={{ color: gaugeColor }}>{ev.chance}%</span>
                </strong>
                <span className="badge" style={{ background: 'var(--bg-surface-alt)', color: gaugeColor, fontWeight: 700 }}>
                  {VERDICT_LABEL[ev.verdict]}
                </span>
              </div>
              <div className="kt-gauge-track">
                <div
                  className="kt-gauge-fill"
                  style={{ width: `${ev.chance}%`, background: gaugeColor }}
                />
              </div>
              <p className="preview-sub" style={{ margin: '4px 0 0' }}>{ev.summary}</p>
              {ev.factors.length > 0 && (
                <div className="kt-factors">
                  {ev.factors.map((f) => (
                    <span
                      key={f.label}
                      className={`phc-pill ${f.delta > 0 ? 'green' : 'red'}`}
                    >
                      {f.delta > 0 ? `+${f.delta}` : f.delta} {f.label}
                    </span>
                  ))}
                </div>
              )}
              {(ev.capError || outcome?.status === 'error') && (
                <p className="preview-sub" role="alert" style={{ color: 'var(--accent-red)', fontWeight: 600, margin: '6px 0 0' }}>
                  {ev.capError ?? outcome?.message}
                </p>
              )}
            </div>

            {counter && (
              <div className="kt-counter">
                <div style={{ fontSize: 13, fontWeight: 600 }}>{player.ign}’s counter-offer</div>
                <p style={{ margin: '2px 0 8px', fontSize: 13 }}>{counter.line}</p>
                <div className="row-wrap" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={Boolean(evaluateTableOffer(state, table, counter.offer).capError)}
                    title={evaluateTableOffer(state, table, counter.offer).capError}
                    onClick={() => {
                      setOffer(counter.offer);
                      handleSubmit(counter.offer, 2);
                    }}
                  >
                    Accept Counter ({formatMoney(counter.offer.amount)}/yr · {counter.offer.years} yr)
                  </button>
                  <span className="preview-sub">or tweak below and send your final offer.</span>
                </div>
              </div>
            )}

            <div className="kt-controls">
              <div>
                <div className="kt-label">
                  Annual Salary <span className="preview-sub">(ask {formatMoney(table.asking.amount)})</span>
                </div>
                <div className="row-wrap" style={{ gap: 4, alignItems: 'center' }}>
                  <button type="button" className="btn btn-sm" onClick={() => adjustAmount(offer.amount * 0.95)}>
                    -5%
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => adjustAmount(offer.amount - 15)}>
                    -$15K
                  </button>
                  <strong className="kt-amount">
                    {formatMoney(offer.amount)}/yr{' '}
                    <span className="preview-sub" style={{ fontWeight: 600 }}>
                      ({pctVsAsk >= 0 ? `+${pctVsAsk}%` : `${pctVsAsk}%`})
                    </span>
                  </strong>
                  <button type="button" className="btn btn-sm" onClick={() => adjustAmount(offer.amount + 15)}>
                    +$15K
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => adjustAmount(offer.amount * 1.05)}>
                    +5%
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => adjustAmount(table.asking.amount)}>
                    Ask
                  </button>
                </div>
              </div>

              <div>
                <div className="kt-label">
                  Contract Length <span className="preview-sub">(prefers {table.preferredYears} yr)</span>
                </div>
                <div className="row-wrap" style={{ gap: 4 }}>
                  {[1, 2, 3, 4].map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      className={`btn btn-sm${offer.years === yr ? ' btn-primary' : ''}`}
                      aria-pressed={offer.years === yr}
                      onClick={() => setOffer((prev) => ({ ...prev, years: yr }))}
                    >
                      {yr} yr{yr === table.preferredYears ? ' ★' : ''}
                    </button>
                  ))}
                </div>
              </div>

              {table.canUseBonus && (
                <div>
                  <label className="row-wrap" style={{ gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={offer.withBonus}
                      onChange={(e) => setOffer((prev) => ({ ...prev, withBonus: e.target.checked }))}
                    />
                    <span>
                      <strong>Performance Bonus Deal</strong>{' '}
                      <span className="preview-sub">
                        ({formatMoney(bonus.amount)} base + {formatMoney(bonus.bonus)} bonus ·{' '}
                        {table.likesBonusDeal ? 'backs themselves' : 'prefers guaranteed'})
                      </span>
                    </span>
                  </label>
                </div>
              )}

              <div>
                <div className="kt-label">
                  Commitments &amp; Pitch{' '}
                  <span className="preview-sub">({offer.concessions.length}/2 selected)</span>
                </div>
                <div className="kt-concessions">
                  {table.concessions.map((c) => {
                    const active = offer.concessions.includes(c.id);
                    const maxed = !active && offer.concessions.length >= 2;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`kt-concession-btn${active ? ' active' : ''}`}
                        aria-pressed={active}
                        disabled={maxed}
                        onClick={() => toggleConcession(c.id)}
                      >
                        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6, width: '100%' }}>
                          <strong style={{ fontSize: 12.5 }}>{c.label}</strong>
                          <span className="phc-pill green">+{c.impact}</span>
                        </div>
                        <span className="preview-sub" style={{ textAlign: 'left', fontSize: 11.5 }}>{c.detail}</span>
                        {c.binding && (
                          <span className="badge" style={{ alignSelf: 'flex-start', fontSize: 10, background: 'rgba(245, 158, 11, 0.16)', color: 'var(--accent-amber)' }}>
                            {c.binding}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        )}

        <div className="row-wrap" style={{ gap: 8, marginTop: 12 }}>
          {(!outcome || outcome.status === 'error') && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(ev.capError)}
              onClick={() => handleSubmit(offer, round)}
            >
              {round === 1 ? 'Make Offer' : 'Send Final Offer'}
            </button>
          )}
          {(!outcome || outcome.status === 'error') && (
            <button type="button" className="btn" onClick={onSkip}>
              Sign at Ask (Skip)
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {outcome && outcome.status !== 'error' ? 'Close' : 'Walk Away'}
          </button>
        </div>
      </div>
    </div>
  );
};
