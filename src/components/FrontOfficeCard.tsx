import React from 'react';
import { hasPerk, perkProblem, PERKS } from '../engine/frontOffice';
import {
  canChooseSponsor,
  committedSalaries,
  hasBudget,
  spendable,
  SPONSOR_GOALS,
  sponsorOffers,
} from '../engine/budget';
import { LeagueState, PerkId, SponsorId } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onBuy: (id: PerkId) => void;
  onSponsor: (id: SponsorId) => void;
}

/** One or two purchases a season, paid from team cash. */
export const FrontOfficeCard: React.FC<Props> = ({ state, onBuy, onSponsor }) => {
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team || state.settings.spectatorMode) return null;
  return (
    <div className="card">
      <div className="card-title">
        <span>Front office</span>
        <span className="preview-sub">{formatMoney(team.cash)} cash</span>
      </div>
      {hasBudget(state) && (
        <>
          <p className="preview-sub" style={{ margin: '0 0 8px' }}>
            {formatMoney(committedSalaries(state, team.tid))} of salaries still to pay, so{' '}
            <strong>{formatMoney(spendable(state, team.tid))}</strong> is free to spend.
          </p>
          <p style={{ margin: '0 0 4px', fontWeight: 700, fontSize: 12.5 }}>Sponsor this season</p>
          <ul className="preview-list">
            {sponsorOffers(state, team.tid).map((offer) => {
              const chosen = team.sponsor?.season === state.season ? team.sponsor.id : 'safe';
              const rival = state.teams.find((t) => t.tid === offer.rivalTid);
              return (
                <li key={offer.id}>
                  <strong style={{ minWidth: 140 }}>{offer.name}</strong>
                  <span className="preview-sub">
                    {offer.goal
                      ? `${formatMoney(offer.base)}, plus ${formatMoney(offer.bonus)} if ${SPONSOR_GOALS[offer.goal]}${rival ? ` (${rival.abbrev})` : ''}`
                      : 'Safe money: about $600K, more for a champion'}
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm ${chosen === offer.id ? 'btn-primary' : ''}`}
                    style={{ marginLeft: 'auto' }}
                    aria-pressed={chosen === offer.id}
                    disabled={!canChooseSponsor(state)}
                    onClick={() => onSponsor(offer.id)}
                  >
                    {chosen === offer.id ? 'Chosen' : 'Choose'}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <ul className="preview-list">
        {PERKS.filter((perk) => perk.id !== 'psychologist' || !hasBudget(state)).map((perk) => {
          const owned = hasPerk(state, team, perk.id);
          const problem = perkProblem(state, team, perk.id);
          return (
            <li key={perk.id}>
              <strong style={{ minWidth: 140 }}>{perk.name}</strong>
              <span className="preview-sub">{perk.effect}</span>
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginLeft: 'auto' }}
                disabled={Boolean(problem)}
                title={problem}
                onClick={() => onBuy(perk.id)}
              >
                {owned ? 'Bought' : `Buy ${formatMoney(perk.cost)}`}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
