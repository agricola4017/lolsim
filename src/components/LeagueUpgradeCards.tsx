import React, { useState } from 'react';
import { Scale, UserPlus } from 'lucide-react';
import {
  defaultProtected,
  getMissingClubs,
  PROTECTED_PLAYERS,
  shouldOfferClubs,
} from '../engine/expansion';
import { MAX_CARRIED, offersBudget } from '../engine/budget';
import { offersCompetitive } from '../engine/rivalClubs';
import { formatMoney } from '../utils/format';
import { LeagueState } from '../types';
import { TeamLogo } from './TeamLogo';

export interface LeagueUpgradeCardsProps {
  state: LeagueState;
  onAddClubs: (protectedPids: number[]) => void;
  onDeclineClubs: () => void;
  onRebalance: (accept: boolean) => void;
  onBudget: (accept: boolean) => void;
  onCompetitive: (accept: boolean) => void;
}

/** Optional one-time changes offered to leagues that started before 16 teams and slower growth. */
export const LeagueUpgradeCards: React.FC<LeagueUpgradeCardsProps> = ({
  state,
  onAddClubs,
  onDeclineClubs,
  onRebalance,
  onBudget,
  onCompetitive,
}) => {
  const [kept, setKept] = useState<number[]>(() => defaultProtected(state, state.userTid));
  const showClubs = shouldOfferClubs(state);
  const clubs = getMissingClubs(state);
  const roster = state.players
    .filter((p) => p.tid === state.userTid)
    .sort((a, b) => a.rosterSlot - b.rosterSlot);
  const keptOnTeam = kept.filter((pid) => roster.some((p) => p.pid === pid));

  const showBudget = offersBudget(state);
  const showCompetitive = offersCompetitive(state);
  if (!showClubs && !state.rebalanceOffer && !showBudget && !showCompetitive) return null;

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
              {clubs.length === 2 ? 'Add Both Clubs' : `Add ${clubs.length} Clubs`}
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

      {showCompetitive && (
        <div className="card" style={{ borderColor: 'var(--accent-red)' }}>
          <div className="card-title">
            <span>Play against tougher rivals?</span>
          </div>
          <ul style={{ margin: '0 0 10px', paddingLeft: 18, fontSize: 12.5, color: 'var(--text-muted)' }}>
            <li>Clubs ask what a contender would pay for their players, and want a little extra.</li>
            <li>Each time you sign a free agent, every rival may sign one too.</li>
            <li>Quests pay half the cash.</li>
            {state.settings.realBudget && (
              <li>Income stops adding to your savings at {formatMoney(MAX_CARRIED)}. You keep what you already have.</li>
            )}
          </ul>
          <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--text-muted)' }}>
            Your players, contracts and titles stay as they are. You can change this later in
            God Mode.
          </p>
          <div className="row-wrap" style={{ gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={() => onCompetitive(true)}>
              Play Competitive
            </button>
            <button type="button" className="btn" onClick={() => onCompetitive(false)}>
              Stay Classic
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
            later from Saves.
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
