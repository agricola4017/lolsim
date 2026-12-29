import React, { useMemo, useState } from 'react';
import { Globe, ArrowRightLeft } from 'lucide-react';
import { Crest, Navigate } from './ClubRow';
import { RegionPill } from '../RegionPill';
import { PlayerLine } from '../PlayerLine';
import { spendable, hasBudget } from '../../engine/budget';
import { suggestSalaryRelief } from '../../engine/freeAgency';
import { getTeamPayroll } from '../../engine/league';
import {
  estimateRampGames,
  importCap,
  importsUnlimited,
  isResident,
  starterImportCount,
} from '../../engine/imports';
import { abroadTargets, abroadTransferProblem, shopPlayerAbroad } from '../../engine/transfers';
import { LeagueState, Role, ROLES } from '../../types';
import { formatMoney, getRatingColor } from '../../utils/format';

export interface TransferMarketTabProps {
  state: LeagueState;
  onNavigate: Navigate;
  onBuyout: (clubId: string, rivalPid: number) => void;
  onSellAbroad?: (pid: number, clubId: string) => void;
  onSelectPlayer?: (pid: number) => void;
}

const LEAGUES = ['ALL', 'LCK', 'LPL', 'LEC', 'PCS'] as const;
const MIN_OVR_OPTIONS = [0, 55, 60, 65, 70] as const;
const MIN_POT_OPTIONS = [0, 65, 70, 75, 80] as const;
const MAX_AGE_OPTIONS = [0, 20, 22, 24, 26] as const;

type CommsFilter = 'all' | 'none' | 'low' | 'resident';
type TransferSortKey = 'ovr' | 'pot' | 'age' | 'fee' | 'salary' | 'comms';

export const TransferMarketTab: React.FC<TransferMarketTabProps> = ({
  state,
  onNavigate,
  onBuyout,
  onSellAbroad,
  onSelectPlayer,
}) => {
  const [search, setSearch] = useState('');
  const [listedPid, setListedPid] = useState<number | null>(null);
  const [leagueFilter, setLeagueFilter] = useState<(typeof LEAGUES)[number]>('ALL');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [minOvr, setMinOvr] = useState<number>(0);
  const [minPot, setMinPot] = useState<number>(0);
  const [maxAge, setMaxAge] = useState<number>(0);
  const [commsFilter, setCommsFilter] = useState<CommsFilter>('all');
  const [availableOnly, setAvailableOnly] = useState(true);
  const [canBuyOnly, setCanBuyOnly] = useState(false);
  const [sortBy, setSortBy] = useState<TransferSortKey>('ovr');
  const [sortDesc, setSortDesc] = useState(true);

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

  const allTargets = useMemo(() => {
    if (!windowOpen) return [];
    const curPayroll = userTeam ? getTeamPayroll(state, userTeam.tid) : 0;
    return abroadTargets(state).map((target) => {
      const problem = userTeam
        ? abroadTransferProblem(state, userTeam.tid, target.club.id, target.player.pid)
        : 'No club';
      const ramp = userTeam ? estimateRampGames(state, target.player, userTeam) : 0;
      const resident = userTeam ? isResident(target.player, userTeam) : true;
      const feeCashNeed = hasBudget(state)
        ? Math.max(0, target.fee + target.demand.amount - cashAvail)
        : Math.max(0, target.fee - cashAvail);
      const capNeed =
        state.settings.capType === 'hard'
          ? Math.max(0, curPayroll + target.demand.amount - state.settings.salaryCap)
          : 0;
      const need = userTeam ? Math.max(feeCashNeed, capNeed) : 0;
      const relief =
        need > 0 && userTeam
          ? suggestSalaryRelief(state, target.fee + target.demand.amount, {
              replaceRoles: [target.player.role],
            })
          : undefined;
      return { target, problem, ramp, resident, need, relief };
    });
  }, [state, windowOpen, userTeam, cashAvail]);

  const targets = useMemo(() => {
    if (!windowOpen) return [];
    const q = search.trim().toLowerCase();
    const filtered = allTargets.filter(({ target: t, problem, ramp, resident }) => {
      if (q) {
        const hay = `${t.player.ign} ${t.club.name} ${t.club.abbrev} ${t.league}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (leagueFilter !== 'ALL' && t.league !== leagueFilter) return false;
      if (roleFilter !== 'ALL' && t.player.role !== roleFilter) return false;
      if (minOvr > 0 && t.player.ratings.ovr < minOvr) return false;
      if (minPot > 0 && t.player.ratings.pot < minPot) return false;
      if (maxAge > 0 && t.player.age > maxAge) return false;
      if (commsFilter === 'none' && ramp !== 0) return false;
      if (commsFilter === 'low' && ramp > 5) return false;
      if (commsFilter === 'resident' && !unlimited && !resident) return false;
      if (availableOnly && !t.available) return false;
      if (canBuyOnly && Boolean(problem)) return false;
      return true;
    });

    filtered.sort((a, b) => {
      let diff = 0;
      switch (sortBy) {
        case 'ovr':
          diff = a.target.player.ratings.ovr - b.target.player.ratings.ovr;
          break;
        case 'pot':
          diff = a.target.player.ratings.pot - b.target.player.ratings.pot;
          break;
        case 'age':
          diff = a.target.player.age - b.target.player.age;
          break;
        case 'fee':
          diff = a.target.fee - b.target.fee;
          break;
        case 'salary':
          diff = a.target.demand.amount - b.target.demand.amount;
          break;
        case 'comms':
          diff = a.ramp - b.ramp;
          break;
      }
      if (diff !== 0) return sortDesc ? -diff : diff;
      const ovrTie = b.target.player.ratings.ovr - a.target.player.ratings.ovr;
      if (ovrTie !== 0) return ovrTie;
      return a.target.fee - b.target.fee;
    });

    return filtered;
  }, [
    allTargets,
    windowOpen,
    search,
    leagueFilter,
    roleFilter,
    minOvr,
    minPot,
    maxAge,
    commsFilter,
    unlimited,
    availableOnly,
    canBuyOnly,
    sortBy,
    sortDesc,
  ]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    leagueFilter !== 'ALL' ||
    roleFilter !== 'ALL' ||
    minOvr !== 0 ||
    minPot !== 0 ||
    maxAge !== 0 ||
    commsFilter !== 'all' ||
    !availableOnly ||
    canBuyOnly ||
    sortBy !== 'ovr' ||
    !sortDesc;

  const resetFilters = () => {
    setSearch('');
    setLeagueFilter('ALL');
    setRoleFilter('ALL');
    setMinOvr(0);
    setMinPot(0);
    setMaxAge(0);
    setCommsFilter('all');
    setAvailableOnly(true);
    setCanBuyOnly(false);
    setSortBy('ovr');
    setSortDesc(true);
  };

  const handleSort = (key: TransferSortKey) => {
    if (sortBy === key) {
      setSortDesc((d) => !d);
    } else {
      setSortBy(key);
      setSortDesc(key === 'ovr' || key === 'pot');
    }
  };

  const sortIndicator = (key: TransferSortKey) => {
    if (sortBy !== key) return '';
    return sortDesc ? ' ▼' : ' ▲';
  };

  const activeLoans = useMemo(
    () => state.players.filter((p) => p.loan && p.loan.season === state.season),
    [state.players, state.season]
  );

  const log = useMemo(() => [...(state.transferLog ?? [])].reverse(), [state.transferLog]);

  const userRoster = useMemo(
    () =>
      windowOpen && !state.settings.spectatorMode
        ? state.players
            .filter((p) => p.tid === state.userTid)
            .sort((a, b) => a.rosterSlot - b.rosterSlot || b.ratings.ovr - a.ratings.ovr)
        : [],
    [state.players, state.userTid, state.settings.spectatorMode, windowOpen]
  );
  const listedBids = useMemo(
    () => (listedPid !== null ? shopPlayerAbroad(state, listedPid) : []),
    [state, listedPid]
  );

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

            <div className="row-wrap" style={{ marginTop: 10, gap: 6, alignItems: 'center' }}>
              <input
                type="search"
                className="input"
                placeholder="Search player or club..."
                aria-label="Search player or club"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ flex: '1 1 180px', minWidth: 160, maxWidth: 260 }}
              />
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
              <select
                className="select"
                value={sortBy}
                onChange={(e) => {
                  const next = e.target.value as TransferSortKey;
                  setSortBy(next);
                  setSortDesc(next === 'ovr' || next === 'pot');
                }}
                aria-label="Sort players by"
              >
                <option value="ovr">Sort: OVR</option>
                <option value="pot">Sort: POT</option>
                <option value="age">Sort: Age</option>
                <option value="fee">Sort: Buyout Fee</option>
                <option value="salary">Sort: Est. Salary</option>
                <option value="comms">Sort: Comms</option>
              </select>
              <button
                type="button"
                className="btn btn-sm"
                aria-label={sortDesc ? 'Sort ascending' : 'Sort descending'}
                title={sortDesc ? 'Descending (click for ascending)' : 'Ascending (click for descending)'}
                onClick={() => setSortDesc((d) => !d)}
              >
                {sortDesc ? '▼' : '▲'}
              </button>
            </div>

            <div className="row-wrap" style={{ marginTop: 8, gap: 6, alignItems: 'center' }}>
              <select
                className="select"
                value={minOvr}
                onChange={(e) => setMinOvr(Number(e.target.value))}
                aria-label="Minimum OVR"
              >
                {MIN_OVR_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v === 0 ? 'Any OVR' : `${v}+ OVR`}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={minPot}
                onChange={(e) => setMinPot(Number(e.target.value))}
                aria-label="Minimum POT"
              >
                {MIN_POT_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v === 0 ? 'Any POT' : `${v}+ POT`}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={maxAge}
                onChange={(e) => setMaxAge(Number(e.target.value))}
                aria-label="Maximum age"
              >
                {MAX_AGE_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v === 0 ? 'Any Age' : `Age ≤ ${v}`}
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={commsFilter}
                onChange={(e) => setCommsFilter(e.target.value as CommsFilter)}
                aria-label="Comms or origin filter"
              >
                <option value="all">Any Comms</option>
                <option value="none">No Comms Penalty</option>
                <option value="low">≤ 5g Comms Ramp</option>
                {!unlimited && <option value="resident">Residents Only</option>}
              </select>
              <label className="row-wrap" style={{ gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                />
                Available only
              </label>
              <label className="row-wrap" style={{ gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={canBuyOnly}
                  onChange={(e) => setCanBuyOnly(e.target.checked)}
                />
                Can buy now
              </label>
              <span
                className="preview-sub"
                style={{ marginLeft: 'auto', fontSize: 12 }}
              >
                Showing {targets.length} of {allTargets.length}
              </span>
              {hasActiveFilters && (
                <button type="button" className="btn btn-sm" onClick={resetFilters}>
                  Reset
                </button>
              )}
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
                    <th
                      className="num"
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                      onClick={() => handleSort('age')}
                    >
                      Age{sortIndicator('age')}
                    </th>
                    <th>Reg</th>
                    <th
                      className="num"
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                      onClick={() => handleSort('ovr')}
                    >
                      OVR{sortIndicator('ovr')}
                    </th>
                    <th
                      className="num"
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                      onClick={() => handleSort('pot')}
                    >
                      POT{sortIndicator('pot')}
                    </th>
                    <th
                      className="num"
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                      onClick={() => handleSort('fee')}
                    >
                      Buyout Fee{sortIndicator('fee')}
                    </th>
                    <th
                      className="num"
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                      onClick={() => handleSort('salary')}
                    >
                      Est. Salary{sortIndicator('salary')}
                    </th>
                    <th
                      style={{ cursor: 'pointer', userSelect: 'none' }}
                      onClick={() => handleSort('comms')}
                    >
                      Comms{sortIndicator('comms')}
                    </th>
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
                    targets.map(({ target: t, problem, ramp, resident, need, relief }) => (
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
                              <span className={`player-mark ${resident ? 'green' : 'amber'}`}>
                                {resident ? 'RES' : 'IMP'}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className={`num ${getRatingColor(t.player.ratings.ovr)}`}>
                          <strong>{t.player.ratings.ovr}</strong>
                        </td>
                        <td className="num">{t.player.ratings.pot}</td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          <div>{formatMoney(t.fee)}</div>
                          {problem && need > 0 && (
                            <div
                              style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--accent-red)' }}
                              title={
                                relief?.singles.length
                                  ? `Move: ${relief.singles.slice(0, 2).map((s) => `${s.player.ign} (${formatMoney(s.salary)})`).join(' or ')}`
                                  : undefined
                              }
                            >
                              Need +{formatMoney(need)}
                            </div>
                          )}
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
                          <div className="cell-inline" style={{ gap: 4 }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={Boolean(problem)}
                              title={problem}
                              onClick={() => onBuyout(t.club.id, t.player.pid)}
                            >
                              {t.available ? 'Negotiate Buyout' : 'Locked'}
                            </button>
                            {problem && need > 0 && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                title="Open Trade screen to free cash/cap space"
                                onClick={() => onNavigate('trade')}
                              >
                                Trade ›
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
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
              targets.map(({ target: t, problem, ramp, resident }) => (
                <PlayerLine
                  key={`${t.club.id}-${t.player.pid}`}
                  player={t.player}
                  marks={
                    <>
                      <RegionPill region={t.player.region} />
                      {!unlimited && (
                        <span className={`player-mark ${resident ? 'green' : 'amber'}`}>
                          {resident ? 'RES' : 'IMP'}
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
              ))
            )}
          </div>

          {!state.settings.spectatorMode && onSellAbroad && userRoster.length > 0 && (
            <div className="card home-lines">
              <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div className="card-title" style={{ marginBottom: 4 }}>
                    <ArrowRightLeft size={16} aria-hidden="true" /> List Your Players Abroad
                  </div>
                  <p className="preview-sub" style={{ margin: 0 }}>
                    Shop any player on your roster to LCK, LPL, LEC, or PCS clubs for a transfer fee and salary relief.
                    {userRoster.length <= 5 ? ' (Sign a 6th player first to keep a full lineup.)' : ''}
                  </p>
                </div>
              </div>
              {userRoster.map((p) => {
                const isOpen = listedPid === p.pid;
                const locked = Boolean(p.locked) || userRoster.length <= 5;
                return (
                  <div key={p.pid} className="stack" style={{ gap: 6, padding: '6px 0', borderTop: '1px solid var(--border)' }}>
                    <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
                      <div className="row-wrap" style={{ gap: 8, minWidth: 0 }}>
                        <span className="home-mark">{p.role}</span>
                        {onSelectPlayer ? (
                          <button
                            type="button"
                            className="player-link"
                            data-pid={p.pid}
                            onClick={() => onSelectPlayer(p.pid)}
                          >
                            {p.ign}
                          </button>
                        ) : (
                          <strong data-hover-pid={p.pid}>{p.ign}</strong>
                        )}
                        <span className={getRatingColor(p.ratings.ovr)} style={{ fontWeight: 700 }}>
                          {p.ratings.ovr} OVR
                        </span>
                        <span className="preview-sub">
                          POT {p.ratings.pot} · Age {p.age} · {formatMoney(p.contract.amount)}/yr (exp {p.contract.exp})
                        </span>
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm${isOpen ? ' btn-primary' : ''}`}
                        disabled={locked && !isOpen}
                        title={
                          p.locked
                            ? 'Player is locked'
                            : userRoster.length <= 5
                              ? 'Must keep at least 5 players on your roster'
                              : undefined
                        }
                        onClick={() => setListedPid(isOpen ? null : p.pid)}
                      >
                        {isOpen ? 'Hide Bids' : 'List Abroad'}
                      </button>
                    </div>
                    {isOpen && (
                      <div className="stack" style={{ gap: 6, paddingLeft: 12 }}>
                        {listedBids.length === 0 ? (
                          <p className="preview-sub" style={{ margin: 0 }}>
                            No overseas club is currently looking to buy {p.ign}.
                          </p>
                        ) : (
                          listedBids.map((bid) => (
                            <div
                              key={bid.club.id}
                              className="row-wrap"
                              style={{
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '6px 10px',
                                borderRadius: 8,
                                background: 'var(--bg-surface-alt)',
                              }}
                            >
                              <div className="row-wrap" style={{ gap: 8, minWidth: 0 }}>
                                <Crest club={bid.club} />
                                <div className="stack" style={{ gap: 1 }}>
                                  <div className="row-wrap" style={{ gap: 6 }}>
                                    <button
                                      type="button"
                                      className="player-link"
                                      onClick={() => onNavigate(`world/${bid.club.id}`)}
                                    >
                                      {bid.club.name}
                                    </button>
                                    <span className="home-mark">{bid.league}</span>
                                  </div>
                                  <span className="preview-sub">
                                    {bid.reason} · Frees {formatMoney(p.contract.amount)}/yr
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => {
                                  onSellAbroad(p.pid, bid.club.id);
                                  setListedPid(null);
                                }}
                              >
                                Sell for {formatMoney(bid.fee)}
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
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
                    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                      {p.ign}
                    </button>
                  ) : (
                    <strong data-hover-pid={p.pid}>{p.ign}</strong>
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
