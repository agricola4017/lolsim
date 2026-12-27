import React, { useMemo, useState } from 'react';
import { Globe, ArrowRightLeft } from 'lucide-react';
import { Crest, Navigate } from './ClubRow';
import { RegionPill } from '../RegionPill';
import { PlayerLine } from '../PlayerLine';
import { spendable, hasBudget } from '../../engine/budget';
import {
  estimateRampGames,
  importCap,
  importsUnlimited,
  isResident,
  starterImportCount,
} from '../../engine/imports';
import { abroadTargets, abroadTransferProblem } from '../../engine/transfers';
import { LeagueState, Role, ROLES } from '../../types';
import { formatMoney, getRatingColor } from '../../utils/format';

export interface TransferMarketTabProps {
  state: LeagueState;
  onNavigate: Navigate;
  onBuyout: (clubId: string, rivalPid: number) => void;
  onSelectPlayer?: (pid: number) => void;
}

const LEAGUES = ['ALL', 'LCK', 'LPL', 'LEC', 'PCS'] as const;

export const TransferMarketTab: React.FC<TransferMarketTabProps> = ({
  state,
  onNavigate,
  onBuyout,
  onSelectPlayer,
}) => {
  const [leagueFilter, setLeagueFilter] = useState<(typeof LEAGUES)[number]>('ALL');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [availableOnly, setAvailableOnly] = useState(true);

  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const windowOpen = state.phase === 'FREE_AGENCY';
  const unlimited = importsUnlimited(state);
  const usedImports = userTeam ? starterImportCount(state.players, userTeam) : 0;
  const maxImports = importCap(state);
  const cashAvail = userTeam
    ? hasBudget(state)
      ? Math.max(0, spendable(state, userTeam.tid))
      : userTeam.cash
    : 0;
  const buyoutUsed = userTeam?.intlBuyoutSeason === state.season;

  const targets = useMemo(() => {
    if (!windowOpen) return [];
    return abroadTargets(state).filter((t) => {
      if (leagueFilter !== 'ALL' && t.league !== leagueFilter) return false;
      if (roleFilter !== 'ALL' && t.player.role !== roleFilter) return false;
      if (availableOnly && !t.available) return false;
      return true;
    });
  }, [state, windowOpen, leagueFilter, roleFilter, availableOnly]);

  const activeLoans = useMemo(
    () => state.players.filter((p) => p.loan && p.loan.season === state.season),
    [state.players, state.season]
  );

  const log = useMemo(() => [...(state.transferLog ?? [])].reverse(), [state.transferLog]);

  return (
    <div className="stack">
      {windowOpen && (
        <>
          <div className="card">
            <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
              <div>
                <div className="card-title" style={{ marginBottom: 4 }}>
                  <Globe size={16} aria-hidden="true" /> Winter Transfer Window
                </div>
                <p className="preview-sub" style={{ margin: 0 }}>
                  Negotiate one direct buyout from LCK, LPL, LEC, or PCS per winter.
                </p>
              </div>
              <div className="row-wrap" style={{ gap: 8 }}>
                <span className="import-pill">Cash: {formatMoney(cashAvail)}</span>
                {!unlimited && (
                  <span className="import-pill">
                    Imports: {usedImports}/{maxImports} starters
                  </span>
                )}
                <span
                  className="import-pill"
                  style={{
                    color: buyoutUsed ? 'var(--accent-amber)' : 'var(--accent-green)',
                  }}
                >
                  {buyoutUsed ? 'Buyout used' : '1 buyout available'}
                </span>
              </div>
            </div>

            <div className="row-wrap" style={{ marginTop: 10, gap: 6 }}>
              {LEAGUES.map((lg) => (
                <button
                  key={lg}
                  type="button"
                  className={`btn btn-sm${leagueFilter === lg ? ' btn-primary' : ''}`}
                  aria-pressed={leagueFilter === lg}
                  onClick={() => setLeagueFilter(lg)}
                >
                  {lg}
                </button>
              ))}
              <select
                className="select"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as Role | 'ALL')}
                aria-label="Filter by role"
              >
                <option value="ALL">All Roles</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <label className="row-wrap" style={{ gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                />
                Available only
              </label>
            </div>
          </div>

          <div className="desktop-only-table">
            <div className="table-wrap">
              <table className="z-table">
                <thead>
                  <tr>
                    <th className="sticky-col">Player</th>
                    <th>Club</th>
                    <th>Role</th>
                    <th className="num">Age</th>
                    <th>Reg</th>
                    <th className="num">OVR</th>
                    <th className="num">POT</th>
                    <th className="num">Buyout Fee</th>
                    <th className="num">Est. Salary</th>
                    <th>Comms</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {targets.length === 0 ? (
                    <tr>
                      <td colSpan={11} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                        No international starters match your filters.
                      </td>
                    </tr>
                  ) : (
                    targets.map((t) => {
                      const problem = userTeam
                        ? abroadTransferProblem(state, userTeam.tid, t.club.id, t.player.pid)
                        : 'No club';
                      const ramp = userTeam ? estimateRampGames(state, t.player, userTeam) : 0;
                      const res = userTeam ? isResident(t.player, userTeam) : true;
                      return (
                        <tr key={`${t.club.id}-${t.player.pid}`}>
                          <td className="sticky-col">
                            <strong>{t.player.ign}</strong>
                            {t.club.star?.pid === t.player.pid && (
                              <span className="world-star"> ★</span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="player-link"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                              onClick={() => onNavigate(`world/${t.club.id}`)}
                            >
                              <Crest club={t.club} size={18} />
                              <span>{t.club.abbrev}</span>
                              <span className="preview-sub">{t.league}</span>
                            </button>
                          </td>
                          <td>{t.player.role}</td>
                          <td className="num">{t.player.age}</td>
                          <td>
                            <span className="cell-inline" style={{ gap: 4 }}>
                              <RegionPill region={t.player.region} />
                              {!unlimited && (
                                <span className={`player-mark ${res ? 'green' : 'amber'}`}>
                                  {res ? 'RES' : 'IMP'}
                                </span>
                              )}
                            </span>
                          </td>
                          <td className={`num ${getRatingColor(t.player.ratings.ovr)}`}>
                            <strong>{t.player.ratings.ovr}</strong>
                          </td>
                          <td className="num">{t.player.ratings.pot}</td>
                          <td className="num" style={{ fontWeight: 700 }}>
                            {formatMoney(t.fee)}
                          </td>
                          <td className="num">
                            {formatMoney(t.demand.amount)}/{t.demand.years}y
                          </td>
                          <td>
                            {ramp > 0 ? (
                              <span className="comms-badge">~{ramp}g</span>
                            ) : (
                              <span className="preview-sub">None</span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={Boolean(problem)}
                              title={problem}
                              onClick={() => onBuyout(t.club.id, t.player.pid)}
                            >
                              {t.available ? 'Negotiate Buyout' : 'Locked'}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="mobile-only-cards card player-lines">
            {targets.length === 0 ? (
              <p className="preview-sub" style={{ textAlign: 'center', margin: 12 }}>
                No international starters match your filters.
              </p>
            ) : (
              targets.map((t) => {
                const problem = userTeam
                  ? abroadTransferProblem(state, userTeam.tid, t.club.id, t.player.pid)
                  : 'No club';
                const ramp = userTeam ? estimateRampGames(state, t.player, userTeam) : 0;
                const res = userTeam ? isResident(t.player, userTeam) : true;
                return (
                  <PlayerLine
                    key={`${t.club.id}-${t.player.pid}`}
                    player={t.player}
                    marks={
                      <>
                        <RegionPill region={t.player.region} />
                        {!unlimited && (
                          <span className={`player-mark ${res ? 'green' : 'amber'}`}>
                            {res ? 'RES' : 'IMP'}
                          </span>
                        )}
                        {ramp > 0 && <span className="player-mark blue">~{ramp}g</span>}
                      </>
                    }
                    sub={`${t.club.name} (${t.league}) · Fee ${formatMoney(t.fee)} · Est. ${formatMoney(t.demand.amount)}/yr`}
                    right={
                      <>
                        <strong>{t.player.ratings.ovr}</strong>
                        <span className="preview-sub">POT {t.player.ratings.pot}</span>
                      </>
                    }
                  >
                    <p className="preview-sub" style={{ margin: '0 0 8px' }}>
                      {t.available
                        ? `Age ${t.player.age} · ${ramp > 0 ? `~${ramp} games comms ramp.` : 'No comms penalty.'}`
                        : t.reason}
                    </p>
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ flex: 1, minHeight: 44 }}
                        disabled={Boolean(problem)}
                        title={problem}
                        onClick={() => onBuyout(t.club.id, t.player.pid)}
                      >
                        {t.available ? `Negotiate (${formatMoney(t.fee)})` : 'Locked'}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        style={{ minHeight: 44 }}
                        onClick={() => onNavigate(`world/${t.club.id}`)}
                      >
                        Club
                      </button>
                    </div>
                  </PlayerLine>
                );
              })
            )}
          </div>
        </>
      )}

      {!windowOpen && (
        <div className="card">
          <div className="card-title">
            <ArrowRightLeft size={16} aria-hidden="true" /> Winter Transfer Window
          </div>
          <p className="preview-sub" style={{ margin: 0 }}>
            Direct cross-region buyouts open each offseason during Free Agency. Review active
            overseas academy loans and recent cross-region moves below.
          </p>
        </div>
      )}

      <div className="card home-lines">
        <div className="card-title">Active overseas academy loans ({activeLoans.length})</div>
        {activeLoans.length === 0 ? (
          <p className="preview-sub" style={{ margin: 0 }}>
            No academy prospects are currently on loan abroad.
          </p>
        ) : (
          activeLoans.map((p) => {
            const loan = p.loan!;
            const parent = state.teams.find((t) => t.tid === p.academyTid);
            return (
              <div key={p.pid} className="home-row">
                <span className="home-mark">{loan.league}</span>
                <span className="home-row-text">
                  {onSelectPlayer ? (
                    <button type="button" className="player-link" onClick={() => onSelectPlayer(p.pid)}>
                      {p.ign}
                    </button>
                  ) : (
                    <strong>{p.ign}</strong>
                  )}{' '}
                  <span className="preview-sub">
                    ({parent?.abbrev ?? 'PRL'} →{' '}
                    <button
                      type="button"
                      className="player-link"
                      onClick={() => onNavigate(`world/${loan.clubId}`)}
                    >
                      {loan.clubName}
                    </button>
                    )
                  </span>
                </span>
                <span className="preview-sub">
                  {loan.matchesPlayed} GP ({loan.wins}–{loan.losses})
                </span>
              </div>
            );
          })
        )}
      </div>

      <div className="card home-lines">
        <div className="card-title">Winter transfer log ({log.length})</div>
        {log.length === 0 ? (
          <p className="preview-sub" style={{ margin: 0 }}>
            No cross-region transfers or loans have occurred yet.
          </p>
        ) : (
          log.map((rec) => (
            <div key={rec.id} className="home-row">
              <span
                className={`player-mark ${
                  rec.direction === 'in' ? 'green' : rec.direction === 'out' ? 'amber' : 'blue'
                }`}
              >
                {rec.direction.toUpperCase()}
              </span>
              <span className="home-row-text">
                <strong>{rec.ign}</strong>{' '}
                <span className="preview-sub">
                  {rec.role} · {rec.ovr} OVR · {rec.from} → {rec.to}
                </span>
              </span>
              <span className="preview-sub">
                {rec.fee === 0
                  ? 'Free'
                  : rec.fee < 0
                    ? `+${formatMoney(-rec.fee)}`
                    : formatMoney(rec.fee)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
