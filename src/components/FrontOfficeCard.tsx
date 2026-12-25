import React from 'react';
import { hasPerk, perkProblem, PERKS } from '../engine/frontOffice';
import { LeagueState, PerkId } from '../types';
import { formatMoney } from '../utils/format';

interface Props {
  state: LeagueState;
  onBuy: (id: PerkId) => void;
}

/** One or two purchases a season, paid from team cash. */
export const FrontOfficeCard: React.FC<Props> = ({ state, onBuy }) => {
  const team = state.teams.find((t) => t.tid === state.userTid);
  if (!team || state.settings.spectatorMode) return null;
  return (
    <div className="card">
      <div className="card-title">
        <span>Front office</span>
        <span className="preview-sub">{formatMoney(team.cash)} cash</span>
      </div>
      <ul className="preview-list">
        {PERKS.map((perk) => {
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
