import React, { useState } from 'react';
import { Scale, UserPlus } from 'lucide-react';
import {
  defaultProtected,
  getMissingClubs,
  PROTECTED_PLAYERS,
  shouldOfferClubs,
} from '../engine/expansion';
import { LeagueState } from '../types';
import { TeamLogo } from './TeamLogo';

export interface LeagueUpgradeCardsProps {
  state: LeagueState;
  onAddClubs: (protectedPids: number[]) => void;
  onDeclineClubs: () => void;
  onRebalance: (accept: boolean) => void;
  onBudget: (accept: boolean) => void;
}

/** Optional one-time changes offered to leagues that started before 12 teams and slower growth. */
export const LeagueUpgradeCards: React.FC<LeagueUpgradeCardsProps> = ({
  state,
  onAddClubs,
  onDeclineClubs,
  onRebalance,
  onBudget,
}) => {
  const [kept, setKept] = useState<number[]>(() => defaultProtected(state, state.userTid));
  const showClubs = shouldOfferClubs(state);
  const clubs = getMissingClubs(state);
  const roster = state.players
    .filter((p) => p.tid === state.userTid)
    .sort((a, b) => a.rosterSlot - b.rosterSlot);
  const keptOnTeam = kept.filter((pid) => roster.some((p) => p.pid === pid));

  const showBudget =
    state.budgetOffer && ['PRESEASON', 'RESIGNING', 'FREE_AGENCY'].includes(state.phase);
  if (!showClubs && !state.rebalanceOffer && !showBudget) return null;

  return (
    <>
      {showClubs && (
        <div className="card" style={{ borderColor: 'var(--accent-blue)' }}>
          <div className="card-title">
            <span className="row-wrap" style={{ gap: 7 }}>
              <UserPlus size={16} color="var(--accent-blue)" />
              Grow the league to {state.teams.length + clubs.length} teams?
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 14, marginBottom: 8 }}>
            {clubs.map((c) => (
              <span key={c.abbrev} className="row-wrap" style={{ gap: 6, fontWeight: 700 }}>
                <TeamLogo
                  abbrev={c.abbrev}
                  color={c.color}
                  secondaryColor={c.secondaryColor}
                  icon={c.icon}
                  size={24}
                />
                {c.name}
              </span>
            ))}
          </div>
          <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--text-muted)' }}>
            They pick from players other teams leave unprotected, at most one from each team, then
            sign free agents. The season becomes {2 * (state.teams.length + clubs.length - 1)} games.
            {roster.length > PROTECTED_PLAYERS
              ? ` Choose up to ${PROTECTED_PLAYERS} of your players to keep safe.`
              : ' Your roster is too small to lose anyone.'}
          </p>
          {roster.length > PROTECTED_PLAYERS && (
            <div className="row-wrap" style={{ gap: 6, marginBottom: 10 }}>
              {roster.map((p) => {
                const on = keptOnTeam.includes(p.pid);
                const full = keptOnTeam.length >= PROTECTED_PLAYERS;
                return (
                  <button
                    key={p.pid}
                    type="button"
                    className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
                    aria-pressed={on}
                    disabled={!on && full}
                    onClick={() =>
                      setKept(
                        on ? keptOnTeam.filter((pid) => pid !== p.pid) : [...keptOnTeam, p.pid]
                      )
                    }
                  >
                    {p.ign} · {p.role} {p.ratings.ovr}
                  </button>
                );
              })}
            </div>
          )}
          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn btn-success"
              onClick={() => onAddClubs(keptOnTeam)}
            >
              Add Both Clubs
            </button>
            <button type="button" className="btn" onClick={onDeclineClubs}>
              Not This Year
            </button>
          </div>
        </div>
      )}

      {showBudget && (
        <div className="card" style={{ borderColor: 'var(--accent-green)' }}>
          <div className="card-title">
            <span>Play with a real budget?</span>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-muted)' }}>
            Salaries are paid from your cash, and each season brings an equal league share, sponsor
            money, fans and prizes. You start with your salaries covered and $500K spare. It can&apos;t
            be switched off later.
          </p>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={() => onBudget(true)}>
              Use a Real Budget
            </button>
            <button type="button" className="btn" onClick={() => onBudget(false)}>
              Keep Things as They Are
            </button>
          </div>
        </div>
      )}

      {state.rebalanceOffer && (
        <div className="card" style={{ borderColor: 'var(--accent-amber)' }}>
          <div className="card-title">
            <span className="row-wrap" style={{ gap: 7 }}>
              <Scale size={16} color="var(--accent-amber)" />
              Rebalance this league&apos;s ratings?
            </span>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-muted)' }}>
            Older versions let ratings climb, so players here are rated higher than the game now
            expects. Rebalancing lowers everyone by the same amount, so the order of players stays
            the same. God Mode edits are left alone. It can&apos;t be undone, and you can also do it
            later from God Mode.
          </p>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={() => onRebalance(true)}>
              Rebalance Ratings
            </button>
            <button type="button" className="btn" onClick={() => onRebalance(false)}>
              Keep Ratings
            </button>
          </div>
        </div>
      )}
    </>
  );
};
