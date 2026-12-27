import { useMemo, useState, type CSSProperties } from 'react';
import { CheckCircle2, AlertCircle, Search, UserPlus, Scale } from 'lucide-react';
import { PlayerLine } from '../components/PlayerLine';
import { useShowMore } from '../components/ShowMore';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { RegionPill } from '../components/RegionPill';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import { FreeAgentCompare } from '../components/FreeAgentCompare';
import { importCap, importsUnlimited, isResident, starterImportCount } from '../engine/imports';
import { calcContractDemand, calcPlayerValue } from '../engine/ratings';
import { getTeamPayroll } from '../engine/league';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  PlayerArchetype,
  Role,
  ROLES,
  SKILL_BADGE_INFO,
} from '../types';
import { formatMoney } from '../utils/format';
import { potMid, potText } from '../engine/scouting';
import { askingPrice } from '../engine/storyline';
import { isCompetitive, rivalInterest, rivalSignings } from '../engine/rivalClubs';

export interface FreeAgentsViewProps {
  state: LeagueState;
  onSignPlayer: (
    pid: number,
    amount?: number,
    years?: number,
    withBonus?: boolean
  ) => { ok: boolean; error?: string; pending?: boolean };
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onQuickScoutPlayer?: (pid: number) => void;
  onNavigate?: (target: string) => void;
}

type SortKey = 'ovr' | 'pot' | 'age' | 'ask' | 'value';

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#16a34a',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

function getOvrPillStyle(ovr: number): CSSProperties | undefined {
  if (ovr > 100) return undefined;
  if (ovr >= 85) return { background: 'rgba(245, 158, 11, 0.18)', color: 'var(--accent-amber)' };
  if (ovr >= 70) return { background: 'rgba(34, 160, 85, 0.18)', color: 'var(--accent-green)' };
  if (ovr >= 55) return { background: 'rgba(37, 99, 235, 0.16)', color: 'var(--accent-blue)' };
  if (ovr >= 40) return { background: 'var(--bg-surface-alt)', color: 'var(--text-main)' };
  return { background: 'rgba(220, 53, 69, 0.16)', color: 'var(--accent-red)' };
}

function getCapTypeLabel(capType: LeagueState['settings']['capType']): string {
  if (capType === 'hard') return 'Hard Cap';
  if (capType === 'soft') return 'Soft Cap';
  return 'No Cap';
}

export function FreeAgentsView({
  state,
  onSignPlayer,
  onSelectPlayer,
  onComparePlayer,
  onQuickScoutPlayer,
  onNavigate,
}: FreeAgentsViewProps) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [archetypeFilter, setArchetypeFilter] = useState<PlayerArchetype | 'ALL'>('ALL');
  const [affordableOnly, setAffordableOnly] = useState(false);
  const [intlOnly, setIntlOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('ovr');
  const [sortDesc, setSortDesc] = useState(true);
  const [comparePid, setComparePid] = useState<number | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);

  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const unlimitedImports = importsUnlimited(state);
  const maxImports = importCap(state);
  const usedImports = useMemo(
    () => (userTeam ? starterImportCount(state.players, userTeam) : 0),
    [state.players, userTeam]
  );
  const payroll = getTeamPayroll(state, state.userTid);
  const { salaryCap, capType, minContract, maxContract } = state.settings;
  const capSpace = salaryCap - payroll;
  const userRosterCount = useMemo(
    () => state.players.filter((p) => p.tid === state.userTid).length,
    [state.players, state.userTid]
  );

  const expiringPlayers = useMemo(() => {
    if (state.phase !== 'RESIGNING') return [];
    return state.players
      .filter((p) => p.tid === state.userTid && p.contract.exp <= state.season)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  }, [state.players, state.phase, state.userTid, state.season]);

  const freeAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = state.players
      .filter((p) => p.tid === -1)
      .map((p) => {
        const demand = askingPrice(state, p);
        const value = calcPlayerValue(p);
        const affordable = capType === 'none' || payroll + demand.amount <= salaryCap;
        return { player: p, demand, value, affordable };
      })
      .filter(({ player, affordable }) => {
        if (q && !player.ign.toLowerCase().includes(q)) return false;
        if (roleFilter !== 'ALL' && player.role !== roleFilter) return false;
        if (archetypeFilter !== 'ALL' && player.archetype !== archetypeFilter) return false;
        if (affordableOnly && !affordable) return false;
        if (intlOnly && !player.fromAbroad) return false;
        return true;
      });

    list.sort((a, b) => {
      let diff = 0;
      switch (sortBy) {
        case 'ovr':
          diff = a.player.ratings.ovr - b.player.ratings.ovr;
          break;
        case 'pot':
          diff = potMid(state, a.player) - potMid(state, b.player);
          break;
        case 'age':
          diff = a.player.age - b.player.age;
          break;
        case 'ask':
          diff = a.demand.amount - b.demand.amount;
          break;
        case 'value':
          diff = a.value - b.value;
          break;
      }
      return sortDesc ? -diff : diff;
    });

    return list;
  }, [
    state.players,
    search,
    roleFilter,
    archetypeFilter,
    affordableOnly,
    intlOnly,
    sortBy,
    sortDesc,
    minContract,
    maxContract,
    capType,
    payroll,
    salaryCap,
  ]);

  const interest = useMemo(() => rivalInterest(state), [state]);
  const taken = state.phase === 'FREE_AGENCY' ? rivalSignings(state) : [];

  const wanted = (pid: number) => {
    const n = interest.get(pid);
    return n ? `${n} ${n === 1 ? 'rival wants' : 'rivals want'} them` : '';
  };

  const { shown, more } = useShowMore(freeAgents, 15);
  const weakest = state.players
    .filter((p) => p.tid === state.userTid && p.rosterSlot < 5)
    .sort((a, b) => a.ratings.ovr - b.ratings.ovr)[0];
  const upgrades = weakest
    ? state.players.filter((p) => p.tid === -1 && p.role === weakest.role && p.ratings.ovr > weakest.ratings.ovr).length
    : 0;

  const handleSortHeader = (key: SortKey) => {
    if (sortBy === key) {
      setSortDesc((prev) => !prev);
    } else {
      setSortBy(key);
      setSortDesc(key !== 'age' && key !== 'ask');
    }
  };

  const [bonusDeals, setBonusDeals] = useState(false);

  const handleSign = (p: Player, amount: number, years: number, isResign: boolean) => {
    const res = onSignPlayer(p.pid, amount, years, bonusDeals);
    // The talk at the kitchen table reports its own result
    if (res.pending) return;
    if (res.ok) {
      setToast({
        ok: true,
        text: bonusDeals && state.settings.realBudget
          ? `${isResign ? 'Re-signed' : 'Signed'} ${p.ign} on a bonus deal (${years}yr).`
          : `${isResign ? 'Re-signed' : 'Signed'} ${p.ign} for ${formatMoney(amount)}/yr (${years}yr).`,
      });
    } else {
      setToast({
        ok: false,
        text: res.error ?? `Unable to ${isResign ? 're-sign' : 'sign'} ${p.ign}.`,
      });
    }
  };

  const sortIndicator = (key: SortKey) => {
    if (sortBy !== key) return '';
    return sortDesc ? ' ▼' : ' ▲';
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Free Agents</h1>
          <p className="page-subtitle">
            {userTeam ? `${userTeam.name} (${userTeam.abbrev})` : 'Your Team'} · {userRosterCount}{' '}
            players on roster · {freeAgents.length} matching free agents
          </p>
        </div>
        <div className="row-wrap">
          {!unlimitedImports && (
            <span className="import-pill">
              Imports: {usedImports}/{maxImports} starters
            </span>
          )}
          <span
            className="badge"
            style={{
              background: 'var(--bg-surface)',
              border: '1px solid var(--border-strong)',
              padding: '4px 10px',
              fontSize: 12,
            }}
          >
            {getCapTypeLabel(capType)}
          </span>
        </div>
      </div>

      {/* Payroll vs Salary Cap KPI Summary */}
      <div className="grid-4">
        <div className="kpi-tile desktop-only-table">
          <div className="kpi-label">Team Payroll</div>
          <div className="kpi-val">{formatMoney(payroll)}</div>
          <div className="kpi-sub">{userRosterCount} active contracts</div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Salary Cap ({getCapTypeLabel(capType)})</div>
          <div className="kpi-val">
            {capType === 'none' ? 'Unlimited' : formatMoney(salaryCap)}
          </div>
          <div className="kpi-sub">
            Min {formatMoney(minContract)} · Max {formatMoney(maxContract)}
          </div>
        </div>
        <div className="kpi-tile">
          <div className="kpi-label">Cap Space</div>
          <div
            className="kpi-val"
            style={{
              color:
                capType === 'none'
                  ? 'var(--accent-green)'
                  : capSpace >= 0
                    ? 'var(--accent-green)'
                    : 'var(--accent-red)',
            }}
          >
            {capType === 'none'
              ? 'Unlimited'
              : `${capSpace < 0 ? '-' : ''}${formatMoney(Math.abs(capSpace))}`}
          </div>
          <div className="kpi-sub">
            {capType === 'hard'
              ? 'Strict limit enforced'
              : capType === 'soft'
                ? 'Can exceed via signings'
                : 'No cap restrictions'}
          </div>
        </div>
        <div className="kpi-tile desktop-only-table">
          <div className="kpi-label">Available Pool</div>
          <div className="kpi-val">
            {state.players.filter((p) => p.tid === -1).length}
          </div>
          <div className="kpi-sub">{freeAgents.length} shown with filters</div>
        </div>
      </div>

      {/* Toast Feedback Banner */}
      {toast && (
        <div
          className="card"
          style={{
            background: toast.ok ? 'var(--row-success)' : 'var(--row-danger)',
            borderColor: toast.ok ? 'var(--accent-green)' : 'var(--accent-red)',
            padding: '10px 14px',
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <div className="row-wrap">
              {toast.ok ? (
                <CheckCircle2 size={16} color="var(--accent-green)" />
              ) : (
                <AlertCircle size={16} color="var(--accent-red)" />
              )}
              <span style={{ fontWeight: 600 }}>{toast.text}</span>
            </div>
            <button className="btn btn-sm" onClick={() => setToast(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Dedicated RESIGNING Card */}
      {state.phase === 'RESIGNING' && (
        <div className="card" style={{ borderLeft: '4px solid var(--accent-blue)' }}>
          <div className="card-title">
            <span>Your Expiring Players ({expiringPlayers.length})</span>
            <span className="badge" style={{ background: 'var(--row-warning)', color: 'var(--accent-amber)' }}>
              Re-Signing Window
            </span>
          </div>
          {expiringPlayers.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 13 }}>
              You have no remaining expiring contracts this season.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="z-table">
                <thead>
                  <tr>
                    <th className="sticky-col">Player</th>
                    <th>Role</th>
                    <th className="num">Age</th>
                    <th className="num">OVR</th>
                    <th className="num">POT</th>
                    <th className="num">Prev Salary</th>
                    <th className="num">Asking Contract</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {expiringPlayers.map((p) => {
                    const demand = askingPrice(state, p);
                    const adjustedPayroll = payroll - p.contract.amount + demand.amount;
                    const overHardCap = capType === 'hard' && adjustedPayroll > salaryCap;
                    return (
                      <tr key={p.pid} className="row-user">
                        <td className="sticky-col">
                          <div className="row-wrap" style={{ gap: 8, flexWrap: 'nowrap' }}>
                            <PlayerAvatar
                              avatar={p.avatar}
                              primaryColor={userTeam?.color}
                              secondaryColor={userTeam?.secondaryColor}
                              size={26}
                            />
                            <button className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                              {p.ign}
                            </button>
                          </div>
                        </td>
                        <td>
                          <span className="badge role-badge" style={{ background: ROLE_BG[p.role] }}>
                            {p.role}
                          </span>
                        </td>
                        <td className="num">{p.age}</td>
                        <td className="num">
                          <span
                            className={`ovr-pill ${p.ratings.ovr > 100 ? 'ovr-transcendent' : ''}`}
                            style={getOvrPillStyle(p.ratings.ovr)}
                          >
                            {p.ratings.ovr}
                          </span>
                        </td>
                        <td className="num">{potText(state, p)}</td>
                        <td className="num">{formatMoney(p.contract.amount)}</td>
                        <td
                          className="num"
                          style={{ color: overHardCap ? 'var(--accent-red)' : undefined, fontWeight: 700 }}
                        >
                          {formatMoney(demand.amount)} / {demand.years}yr
                        </td>
                        <td>
                          <div className="cell-inline" style={{ gap: 6 }}>
                            <button
                              className="btn btn-sm btn-success"
                              onClick={() => handleSign(p, demand.amount, demand.years, true)}
                            >
                              <UserPlus size={13} />
                              Re-Sign
                            </button>
                            <button className="btn btn-sm" onClick={() => onComparePlayer(p.pid)}>
                              <Scale size={13} />
                              Compare
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {state.settings.realBudget && (
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5 }}>
          <input type="checkbox" checked={bonusDeals} onChange={(e) => setBonusDeals(e.target.checked)} />
          <span>
            <strong>Offer bonus deals:</strong> 85% of the asking salary, plus 30% more if the player
            makes All-League, wins MVP or wins the title. Older players turn these down.
          </span>
        </label>
      )}

      {state.phase === 'FREE_AGENCY' && isCompetitive(state) && !state.settings.spectatorMode && (
        <div className="card" style={{ fontSize: 13 }}>
          <strong>Each time you sign someone, every rival may sign one player too.</strong>{' '}
          <span style={{ color: 'var(--text-muted)' }}>
            Rivals want {interest.size} {interest.size === 1 ? 'player' : 'players'} on this list.
          </span>
          {taken.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary>
                Gone so far: {taken.length}. Latest: {taken[0].text}
              </summary>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {taken.slice(1).map((e) => (
                  <li key={e.id}>{e.text}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {state.phase === 'FREE_AGENCY' && onNavigate && (
        <div className="card row-wrap" style={{ justifyContent: 'space-between', fontSize: 13 }}>
          <span>
            <strong>Winter Transfer Window open</strong> — scout &amp; buy out starters from LCK,
            LPL, LEC &amp; PCS.
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onNavigate('world/transfers')}
          >
            Open Transfer Market ›
          </button>
        </div>
      )}

      {weakest && (
        <div className="card row-wrap" style={{ justifyContent: 'space-between', fontSize: 13 }}>
          <span>
            Your weakest starter is <strong>{weakest.ign}</strong> ({weakest.role}, {weakest.ratings.ovr}).{' '}
            {upgrades === 0 ? 'No free agent there is better.' : `${upgrades} free ${upgrades === 1 ? 'agent is' : 'agents are'} better.`}
          </span>
          {upgrades > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setRoleFilter(roleFilter === weakest.role ? 'ALL' : weakest.role)}
            >
              {roleFilter === weakest.role ? 'Show every role' : `Show ${weakest.role}`}
            </button>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="card">
        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
          <div className="row-wrap" style={{ flex: 1, minWidth: 220 }}>
            <div style={{ position: 'relative', flex: '1 1 180px', maxWidth: 260 }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                className="input"
                placeholder="Search IGN..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: 30, width: '100%' }}
              />
            </div>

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

          </div>
          <details className="filters">
            <summary className="btn btn-sm">Sort and filter</summary>
            <div className="row-wrap" style={{ marginTop: 8 }}>
            <select
              className="select"
              value={archetypeFilter}
              onChange={(e) => setArchetypeFilter(e.target.value as PlayerArchetype | 'ALL')}
              aria-label="Filter by archetype"
            >
              <option value="ALL">All Archetypes</option>
              {(Object.keys(ARCHETYPE_LABELS) as PlayerArchetype[]).map((arch) => (
                <option key={arch} value={arch}>
                  {ARCHETYPE_LABELS[arch]}
                </option>
              ))}
            </select>

            <label
              className="row-wrap"
              style={{ gap: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
            >
              <input
                type="checkbox"
                checked={affordableOnly}
                onChange={(e) => setAffordableOnly(e.target.checked)}
              />
              Affordable Only
            </label>
            <label
              className="row-wrap"
              style={{ gap: 6, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}
            >
              <input
                type="checkbox"
                checked={intlOnly}
                onChange={(e) => setIntlOnly(e.target.checked)}
              />
              International only
            </label>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 700 }}>Sort:</span>
            <select
              className="select"
              value={sortBy}
              onChange={(e) => {
                const k = e.target.value as SortKey;
                setSortBy(k);
                setSortDesc(k !== 'age' && k !== 'ask');
              }}
              aria-label="Sort free agents"
            >
              <option value="ovr">OVR</option>
              <option value="pot">POT</option>
              <option value="age">Age</option>
              <option value="ask">Ask Salary</option>
              <option value="value">Value</option>
            </select>
            <button
              className="btn btn-sm"
              onClick={() => setSortDesc((prev) => !prev)}
              title="Toggle sort direction"
            >
              {sortDesc ? 'Desc ▼' : 'Asc ▲'}
            </button>
            </div>
          </details>
        </div>
      </div>

      {/* Free Agents Table (Desktop) */}
      <div className="desktop-only-table">
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col">Player</th>
                <th>Role</th>
                <th className="num sortable" onClick={() => handleSortHeader('age')}>
                  Age{sortIndicator('age')}
                </th>
                <th>Reg</th>
                <th>Archetype</th>
                <th className="num sortable" onClick={() => handleSortHeader('ovr')}>
                  OVR{sortIndicator('ovr')}
                </th>
                <th className="num sortable" onClick={() => handleSortHeader('pot')}>
                  POT{sortIndicator('pot')}
                </th>
                <th className="num sortable" onClick={() => handleSortHeader('value')}>
                  Val{sortIndicator('value')}
                </th>
                <th>Skills</th>
                <th className="num sortable" onClick={() => handleSortHeader('ask')}>
                  Asking{sortIndicator('ask')}
                </th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {freeAgents.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                    No free agents match the current filters.
                  </td>
                </tr>
              ) : (
                shown.map(({ player: p, demand, value, affordable }) => {
                  const hardCapBlocked = capType === 'hard' && !affordable;
                  return (
                    <tr key={p.pid}>
                      <td className="sticky-col">
                        <div className="cell-inline" style={{ gap: 8 }}>
                          <PlayerAvatar avatar={p.avatar} size={28} />
                          <div className="cell-inline" style={{ gap: 4 }}>
                            <button className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                              {p.ign}
                            </button>
                            {onQuickScoutPlayer && (
                              <button
                                type="button"
                                onClick={() => onQuickScoutPlayer(p.pid)}
                                title={`Quick Scout ${p.ign}`}
                                aria-label={`Quick Scout ${p.ign}`}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: '0 2px',
                                  cursor: 'pointer',
                                  fontSize: 13,
                                  lineHeight: 1,
                                  color: 'var(--accent-blue)',
                                  fontWeight: 700,
                                }}
                              >
                                ⓘ
                              </button>
                            )}
                            {p.godModeEdited && (
                              <span className="badge god-badge" style={{ fontSize: 9 }}>
                                GOD
                              </span>
                            )}
                            {wanted(p.pid) && <span className="preview-sub">{wanted(p.pid)}</span>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className="badge role-badge" style={{ background: ROLE_BG[p.role] }}>
                          {p.role}
                        </span>
                      </td>
                      <td className="num">{p.age}</td>
                      <td>
                        <span className="cell-inline" style={{ gap: 4 }}>
                          <RegionPill region={p.region} />
                          {p.fromAbroad && (
                            <span className="player-mark blue">INTL · {p.fromAbroad.league}</span>
                          )}
                          {!unlimitedImports && userTeam && !isResident(p, userTeam) && (
                            <span className="player-mark amber">IMP</span>
                          )}
                        </span>
                      </td>
                      <td>
                        <ArchetypeBadge archetype={p.archetype} />
                      </td>
                      <td className="num">
                        <span
                          className={`ovr-pill ${p.ratings.ovr > 100 ? 'ovr-transcendent' : ''}`}
                          style={getOvrPillStyle(p.ratings.ovr)}
                        >
                          {p.ratings.ovr}
                        </span>
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {potText(state, p)}
                      </td>
                      <td className="num" style={{ color: 'var(--text-muted)' }}>
                        {value.toFixed(1)}
                      </td>
                      <td>
                        <div className="cell-inline">
                          {p.skills.length === 0 ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>—</span>
                          ) : (
                            p.skills.map((sk) => (
                              <span
                                key={sk}
                                className="skill-badge"
                                title={`${SKILL_BADGE_INFO[sk].name}: ${SKILL_BADGE_INFO[sk].desc}`}
                              >
                                {sk}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                      <td
                        className="num"
                        style={{
                          fontWeight: 700,
                          color: hardCapBlocked
                            ? 'var(--accent-red)'
                            : !affordable
                              ? 'var(--accent-amber)'
                              : undefined,
                        }}
                      >
                        {formatMoney(demand.amount)} / {demand.years}yr
                      </td>
                      <td>
                        <div className="cell-inline" style={{ gap: 6 }}>
                          <button
                            className="btn btn-sm"
                            onClick={() => setComparePid(p.pid)}
                            title={`Compare with your ${p.role}`}
                          >
                            <Scale size={13} />
                            Compare
                          </button>
                          <button
                            className="btn btn-sm btn-success"
                            onClick={() => handleSign(p, demand.amount, demand.years, false)}
                            title={
                              hardCapBlocked
                                ? 'Exceeds Hard Salary Cap'
                                : `Sign ${p.ign} for ${formatMoney(demand.amount)}/yr`
                            }
                          >
                            <UserPlus size={13} />
                            Sign
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Free Agents Stacked Cards (Mobile) */}
      <div className="mobile-only-cards card player-lines">
        {freeAgents.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
            No free agents match the current filters.
          </div>
        ) : (
          shown.map(({ player: p, demand, value, affordable }) => {
            const hardCapBlocked = capType === 'hard' && !affordable;
            return (
              <PlayerLine
                key={p.pid}
                player={p}
                marks={
                  <>
                    <RegionPill region={p.region} />
                    {p.fromAbroad && (
                      <span className="player-mark blue">INTL · {p.fromAbroad.league}</span>
                    )}
                    {!unlimitedImports && userTeam && !isResident(p, userTeam) && (
                      <span className="player-mark amber">IMP</span>
                    )}
                  </>
                }
                sub={`Age ${p.age} · ${formatMoney(demand.amount)} for ${demand.years}yr${hardCapBlocked ? ' · over the cap' : ''}${wanted(p.pid) ? ` · ${wanted(p.pid)}` : ''}`}
                right={
                  <>
                    <strong>{p.ratings.ovr}</strong>
                    <span className="preview-sub">{potText(state, p)}</span>
                  </>
                }
              >
                <div className="row-wrap" style={{ gap: 6, fontSize: 12 }}>
                  <ArchetypeBadge archetype={p.archetype} compact />
                  <span className="preview-sub">{p.region}</span>
                </div>

                {/* Skills & Trade/FA Value Strip */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginTop: 9,
                    padding: '6px 9px',
                    borderRadius: 'var(--radius)',
                    backgroundColor: 'var(--bg-surface-alt)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="row-wrap" style={{ gap: 4 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)' }}>
                      Skills:
                    </span>
                    {p.skills.length === 0 ? (
                      <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>—</span>
                    ) : (
                      p.skills.map((sk) => (
                        <span
                          key={sk}
                          className="skill-badge"
                          title={`${SKILL_BADGE_INFO[sk].name}: ${SKILL_BADGE_INFO[sk].desc}`}
                        >
                          {sk}
                        </span>
                      ))
                    )}
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>
                    Val {value.toFixed(1)}
                  </span>
                </div>

                {/* Full-width Compare & Sign Buttons */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 8,
                    marginTop: 10,
                  }}
                >
                  <button
                    className="btn"
                    style={{ width: '100%', minHeight: 44 }}
                    onClick={() => setComparePid(p.pid)}
                  >
                    <Scale size={14} />
                    Compare
                  </button>
                  <button
                    className="btn btn-success"
                    style={{ width: '100%', minHeight: 44 }}
                    onClick={() => handleSign(p, demand.amount, demand.years, false)}
                  >
                    <UserPlus size={14} />
                    Sign
                  </button>
                </div>
                <button type="button" className="btn" style={{ width: '100%', minHeight: 44, marginTop: 8 }} onClick={() => onSelectPlayer(p.pid)}>
                  Full page
                </button>
              </PlayerLine>
            );
          })
        )}
      </div>

      {more}

      {comparePid !== null && (
        <FreeAgentCompare
          state={state}
          pid={comparePid}
          onClose={() => setComparePid(null)}
          onSelectPlayer={onSelectPlayer}
          onAddToCompare={onComparePlayer}
        />
      )}
    </div>
  );
}
