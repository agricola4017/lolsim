import React, { useState } from 'react';
import {
  abroadTableFor,
  answerAbroadTable,
  AnswerId,
  answerTable,
  fits,
  tableFor,
  tablePrice,
  WORRIES,
} from '../../engine/round2/features';
import { LeagueState } from '../../types';
import { formatMoney } from '../../utils/format';

/** A short face-to-face before a big signing or overseas buyout. */
export const KitchenTable: React.FC<{
  state: LeagueState;
  pid: number;
  abroad?: { clubId: string; fee: number };
  onResult: (state: LeagueState) => void;
  onClose: () => void;
  /** Sign or buy them the usual way, at today's price. */
  onSkip: () => void;
}> = ({ state, pid, abroad, onResult, onClose, onSkip }) => {
  const [picks, setPicks] = useState<AnswerId[]>([]);
  const [outcome, setOutcome] = useState<string | null>(null);
  // Kept from before the answer, which changes what the table would offer
  const [table] = useState(() =>
    abroad ? abroadTableFor(state, abroad.clubId, pid) : tableFor(state, pid)
  );
  if (!table) return null;
  const { player, rival } = table;

  return (
    <div className="lolsim-modal-backdrop" role="dialog" aria-modal="true" aria-label="The kitchen table">
      <div className="lolsim-modal-card" style={{ padding: 16, overflowY: 'auto' }}>
        <div className="card-title">
          At the table with {player.ign} ({player.role}, {player.ratings.ovr} OVR)
        </div>
        {outcome ? (
          <p style={{ fontSize: 14 }}>{outcome}</p>
        ) : (
          <>
            <p className="preview-sub">
              {table.abroad
                ? `Transfer fee to ${table.abroad.clubName}: ${formatMoney(table.abroad.fee)}. `
                : rival
                  ? `${rival.name} are talking to them too. `
                  : ''}
              Asking price: ${table.asking.amount}K for {table.asking.years}{' '}
              {table.asking.years === 1 ? 'year' : 'years'}. Answer each worry with something true. A fitting answer takes 6% off
              and a poor one adds 4%.
            </p>
            {(rival || table.abroad) && picks[0] && !fits(table.worries[0], picks[0]) && (
              <p className="preview-sub" role="alert">
                {table.abroad
                  ? `That didn’t land. A second poor answer and they stay at ${table.abroad.clubName}.`
                  : `That didn’t land. A second poor answer and they sign with ${rival!.name}.`}
              </p>
            )}
            {picks[0] && picks[1] && <p className="preview-sub">Your offer: ${tablePrice(state, table, picks)}K a year.</p>}
            {table.worries.map((worry, i) => (
              <div key={worry} style={{ margin: '10px 0' }}>
                <p style={{ margin: '0 0 6px', fontSize: 14 }}>{WORRIES[worry].line}</p>
                <div className="row-wrap">
                  {table.answers.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className={`btn btn-sm ${picks[i] === a.id ? 'btn-primary' : ''}`}
                      aria-pressed={picks[i] === a.id}
                      disabled={picks[1 - i] === a.id}
                      onClick={() => setPicks((prev) => Object.assign([...prev], { [i]: a.id }))}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
        <div className="row-wrap">
          {!outcome && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!picks[0] || !picks[1]}
              onClick={() => {
                const res = abroad
                  ? answerAbroadTable(state, abroad.clubId, pid, picks)
                  : answerTable(state, pid, picks);
                setOutcome(res.message);
                if (res.state !== state) onResult(res.state);
              }}
            >
              Make the offer
            </button>
          )}
          {!outcome && (
            <button type="button" className="btn" onClick={onSkip}>
              Skip the talk
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>
            {outcome ? 'Close' : 'Not now'}
          </button>
        </div>
      </div>
    </div>
  );
};
