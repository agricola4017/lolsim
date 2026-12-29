import { useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  AlertCircle,
  Lightbulb,
  Scale,
  Sparkles,
  X,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { TeamLogo } from '../components/TeamLogo';
import {
  calcTradeValue,
  computeTeamStrategy,
  findTradeCounterOffers,
  getTeamTradeProfile,
  TradeCounterOffer,
} from '../engine/aiStrategy';
import { evaluateTrade, getTeamPayroll } from '../engine/league';
import { LeagueState, Player, Role, Team, TEAM_STRATEGY_LABELS, TeamStrategy } from '../types';
import { formatMoney } from '../utils/format';
import { potText } from '../engine/scouting';

export interface TradeViewProps {
  state: LeagueState;
  onExecuteTrade: (
    partnerTid: number,
    userGivesPids: number[],
    partnerGivesPids: number[]
  ) => { ok: boolean; error?: string; pending?: boolean };
  onSelectPlayer: (pid: number) => void;
  onComparePlayers: (pids: number[]) => void;
  /** Team to open with, such as one whose offer is being countered. */
  initialPartnerTid?: number;
}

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

interface RosterTradeCardProps {
  state: LeagueState;
  team: Team;
  players: Player[];
  selectedPids: number[];
  onTogglePid: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
  isUser: boolean;
  /** Values are shown the way the AI partner sees them, so they add up to the totals above. */
  partnerStrategy: TeamStrategy;
}

function RosterTradeCard({
  team,
  players,
  selectedPids,
  onTogglePid,
  onSelectPlayer,
  isUser,
  partnerStrategy,
  state,
}: RosterTradeCardProps) {
  const selectedSet = new Set(selectedPids);
  const payroll = players.reduce((s, p) => s + p.contract.amount, 0);

  return (
    <div className="card">
      <div className="card-title">
        <div className="row-wrap" style={{ gap: 8 }}>
          <TeamLogo
            abbrev={team.abbrev}
            color={team.color}
            secondaryColor={team.secondaryColor}
            icon={team.icon}
            size={20}
          />
          <span>
            {team.name} ({team.abbrev})
          </span>
          {isUser && (
            <span className="badge" style={{ background: 'var(--row-user)', color: 'var(--accent-blue)' }}>
              You
            </span>
          )}
        </div>
        <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
          {team.wins}-{team.losses} · {formatMoney(payroll)}
        </span>
      </div>

      <div className="table-wrap">
        <table className="z-table">
          <thead>
            <tr>
              <th style={{ width: 32 }}></th>
              <th className="sticky-col">Player</th>
              <th>Role</th>
              <th className="num">Age</th>
              <th className="num">OVR / POT</th>
              <th className="num">Salary</th>
              <th className="num">Value</th>
            </tr>
          </thead>
          <tbody>
            {players.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--text-muted)' }}>
                  No players on roster.
                </td>
              </tr>
            ) : (
              players.map((p) => {
                const checked = selectedSet.has(p.pid);
                const val = calcTradeValue(p, partnerStrategy, !isUser, Boolean(state.settings.toughRivals));
                return (
                  <tr
                    key={p.pid}
                    className={checked ? 'row-user' : undefined}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onTogglePid(p.pid)}
                  >
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onTogglePid(p.pid)}
                        aria-label={`Select ${p.ign}`}
                      />
                    </td>
                    <td className="sticky-col">
                      <div className="row-wrap" style={{ gap: 7, flexWrap: 'nowrap' }}>
                        <PlayerAvatar
                          avatar={p.avatar}
                          primaryColor={team.color}
                          secondaryColor={team.secondaryColor}
                          size={24}
                        />
                        <button
                          className="player-link"
                          data-pid={p.pid}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPlayer(p.pid);
                          }}
                        >
                          {p.ign}
                        </button>
                        {p.tradeRequested === true && (
                          <span
                            className="badge"
                            title="Star has formally requested a trade"
                            style={{
                              background: 'rgba(245, 158, 11, 0.18)',
                              color: 'var(--accent-amber)',
                              border: '1px solid rgba(245, 158, 11, 0.45)',
                              fontSize: 9.5,
                              padding: '0 5px',
                              flexShrink: 0,
                            }}
                          >
                            TRADE REQ
                          </span>
                        )}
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
                      <span style={{ color: 'var(--text-muted)', marginLeft: 4, fontSize: 11 }}>
                        /{potText(state, p)}
                      </span>
                    </td>
                    <td className="num">{formatMoney(p.contract.amount)}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {val.toFixed(1)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function TradeView({
  state,
  onExecuteTrade,
  onSelectPlayer,
  onComparePlayers,
  initialPartnerTid,
}: TradeViewProps) {
  const otherTeams = useMemo(
    () => state.teams.filter((t) => t.tid !== state.userTid),
    [state.teams, state.userTid]
  );

  const [selectedPartnerTid, setSelectedPartnerTid] = useState<number>(
    () => initialPartnerTid ?? otherTeams[0]?.tid ?? 0
  );
  const [userGivesRaw, setUserGivesRaw] = useState<number[]>([]);
  const [partnerGivesRaw, setPartnerGivesRaw] = useState<number[]>([]);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [counterOffers, setCounterOffers] = useState<TradeCounterOffer[] | null>(null);
  const [partnerSort, setPartnerSort] = useState<'rank' | 'desperate' | 'cap'>('rank');

  const partnerProfiles = useMemo(
    () => new Map(otherTeams.map((t) => [t.tid, getTeamTradeProfile(state, t.tid)])),
    [state, otherTeams]
  );

  const sortedPartners = useMemo(() => {
    const list = [...otherTeams];
    if (partnerSort === 'desperate') {
      list.sort(
        (a, b) =>
          (partnerProfiles.get(b.tid)?.desperationScore ?? 0) -
            (partnerProfiles.get(a.tid)?.desperationScore ?? 0) ||
          a.tid - b.tid
      );
    } else if (partnerSort === 'cap') {
      list.sort(
        (a, b) =>
          (partnerProfiles.get(b.tid)?.capRoom ?? 0) -
            (partnerProfiles.get(a.tid)?.capRoom ?? 0) ||
          a.tid - b.tid
      );
    } else {
      list.sort(
        (a, b) =>
          (partnerProfiles.get(a.tid)?.rank ?? 99) - (partnerProfiles.get(b.tid)?.rank ?? 99) ||
          a.tid - b.tid
      );
    }
    return list;
  }, [otherTeams, partnerProfiles, partnerSort]);

  const partnerTid = otherTeams.some((t) => t.tid === selectedPartnerTid)
    ? selectedPartnerTid
    : (otherTeams[0]?.tid ?? 0);

  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const partnerTeam = state.teams.find((t) => t.tid === partnerTid);
  const partnerProfile = partnerProfiles.get(partnerTid);
  const partnerStrategy = partnerProfile
    ? partnerProfile.strategy
    : partnerTeam
      ? (partnerTeam.strategy ?? computeTeamStrategy(state, partnerTid))
      : 'balanced';
  const partnerStrategyMeta = TEAM_STRATEGY_LABELS[partnerStrategy];

  const userRoster = useMemo(
    () =>
      state.players
        .filter((p) => p.tid === state.userTid)
        .sort((a, b) => a.rosterSlot - b.rosterSlot),
    [state.players, state.userTid]
  );

  const partnerRoster = useMemo(
    () =>
      state.players
        .filter((p) => p.tid === partnerTid)
        .sort((a, b) => a.rosterSlot - b.rosterSlot),
    [state.players, partnerTid]
  );

  const userGives = useMemo(() => {
    const valid = new Set(userRoster.map((p) => p.pid));
    return userGivesRaw.filter((pid) => valid.has(pid));
  }, [userGivesRaw, userRoster]);

  const partnerGives = useMemo(() => {
    const valid = new Set(partnerRoster.map((p) => p.pid));
    return partnerGivesRaw.filter((pid) => valid.has(pid));
  }, [partnerGivesRaw, partnerRoster]);

  const toggleUserPid = (pid: number) => {
    setUserGivesRaw((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
    setCounterOffers(null);
  };

  const togglePartnerPid = (pid: number) => {
    setPartnerGivesRaw((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
    setCounterOffers(null);
  };

  const handlePartnerChange = (newTid: number) => {
    setSelectedPartnerTid(newTid);
    setPartnerGivesRaw([]);
    setToast(null);
    setCounterOffers(null);
  };

  const handleClear = () => {
    setUserGivesRaw([]);
    setPartnerGivesRaw([]);
    setCounterOffers(null);
  };

  const evalRes = useMemo(
    () => evaluateTrade(state, state.userTid, partnerTid, userGives, partnerGives),
    [state, partnerTid, userGives, partnerGives]
  );

  const userSalaryOut = useMemo(
    () =>
      userRoster
        .filter((p) => userGives.includes(p.pid))
        .reduce((s, p) => s + p.contract.amount, 0),
    [userRoster, userGives]
  );
  const partnerSalaryOut = useMemo(
    () =>
      partnerRoster
        .filter((p) => partnerGives.includes(p.pid))
        .reduce((s, p) => s + p.contract.amount, 0),
    [partnerRoster, partnerGives]
  );

  const userPayrollBefore = getTeamPayroll(state, state.userTid);
  const userPayrollAfter = userPayrollBefore - userSalaryOut + partnerSalaryOut;
  const partnerPayrollBefore = getTeamPayroll(state, partnerTid);
  const partnerPayrollAfter = partnerPayrollBefore - partnerSalaryOut + userSalaryOut;

  const isGodForce = state.settings.enabled && state.settings.forceTrades;
  const selectedAllPids = [...userGives, ...partnerGives];
  const hasSelection = selectedAllPids.length > 0;

  const handlePropose = () => {
    const res = onExecuteTrade(partnerTid, userGives, partnerGives);
    if (res.pending) return;
    if (res.ok) {
      setToast({
        ok: true,
        text: `Trade completed with ${partnerTeam?.name ?? 'partner team'}!`,
      });
      handleClear();
    } else {
      setToast({
        ok: false,
        text: res.error ?? 'Trade could not be completed.',
      });
    }
  };

  const handleFindCounterOffers = () => {
    const offers = findTradeCounterOffers(
      state,
      state.userTid,
      partnerTid,
      userGives,
      partnerGives
    ).slice(0, 3);
    setCounterOffers(offers);
  };

  const handleApplyCounterOffer = (offer: TradeCounterOffer) => {
    setUserGivesRaw(offer.userGivesPids);
    setPartnerGivesRaw(offer.partnerGivesPids);
    setCounterOffers(null);
    setToast(null);
  };

  const playerMap = useMemo(
    () => new Map(state.players.map((p) => [p.pid, p])),
    [state.players]
  );

  if (!userTeam || !partnerTeam) {
    return (
      <div className="card">
        <p style={{ margin: 0 }}>Not enough teams available for trading.</p>
      </div>
    );
  }

  const valueDiff = Math.round((evalRes.aValue - evalRes.bValue) * 10) / 10;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Trade Machine</h1>
          <p className="page-subtitle">
            Negotiate player deals across the league · Cap:{' '}
            {state.settings.capType === 'none'
              ? 'No Cap'
              : `${formatMoney(state.settings.salaryCap)} (${state.settings.capType})`}
          </p>
        </div>
      </div>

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

      <div className="trade-layout">
        <aside className="card trade-partner-rail" aria-label="Trade Partners">
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6, marginBottom: 6 }}>
            <strong style={{ fontSize: 13 }}>Trade Partners ({otherTeams.length})</strong>
            <div className="row-wrap" style={{ gap: 3 }}>
              {([
                ['rank', 'Rank'],
                ['desperate', 'Saving $'],
                ['cap', 'Cap'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`btn btn-sm trade-sort-btn${partnerSort === key ? ' btn-primary' : ''}`}
                  aria-pressed={partnerSort === key}
                  onClick={() => setPartnerSort(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="trade-partner-list">
            {sortedPartners.map((t) => {
              const prof = partnerProfiles.get(t.tid)!;
              const meta = TEAM_STRATEGY_LABELS[prof.strategy];
              const active = t.tid === partnerTid;
              return (
                <button
                  key={t.tid}
                  type="button"
                  className={`trade-partner-btn${active ? ' active' : ''}`}
                  aria-pressed={active}
                  onClick={() => handlePartnerChange(t.tid)}
                >
                  <div className="trade-partner-top">
                    <span className="cell-inline" style={{ gap: 6, minWidth: 0 }}>
                      <TeamLogo
                        abbrev={t.abbrev}
                        color={t.color}
                        secondaryColor={t.secondaryColor}
                        icon={t.icon}
                        size={18}
                      />
                      <strong className="trade-partner-name">{t.abbrev} · {t.name.split(' ').slice(-1)[0]}</strong>
                    </span>
                    <span className="preview-sub" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {t.wins}-{t.losses}
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 4 }}>
                    <span
                      className="badge trade-mini-badge"
                      style={{ backgroundColor: meta.color, color: '#fff' }}
                    >
                      {meta.short}
                    </span>
                    <span className={`badge trade-mini-badge trade-desp-${prof.desperation}`}>
                      {prof.desperationLabel}
                    </span>
                  </div>
                  <div className="trade-partner-meta">
                    {formatMoney(prof.payroll)}
                    {prof.overCap ? ' · Over cap' : ''}
                    {prof.needRoles.length > 0 ? ` · Needs ${prof.needRoles.join('/')}` : ''}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="stack trade-workspace">
      {/* Trade Summary Card */}
      <div className={`card ${isGodForce ? 'god-card' : ''}`}>
        <div className="card-title">
          <div className="row-wrap" style={{ gap: 8 }}>
            <ArrowLeftRight size={16} />
            <span>Trade Summary</span>
            {partnerProfile && (
              <span className={`badge trade-mini-badge trade-desp-${partnerProfile.desperation}`}>
                {partnerProfile.stanceLabel}
              </span>
            )}
          </div>
          {isGodForce && (
            <span className="badge god-badge">
              <Sparkles size={11} style={{ marginRight: 4 }} />
              Force Trades Active
            </span>
          )}
        </div>

        {partnerProfile && (
          <div className="trade-outlook-banner">
            <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6 }}>
              <span className="cell-inline" style={{ gap: 6 }}>
                <TeamLogo
                  abbrev={partnerTeam.abbrev}
                  color={partnerTeam.color}
                  secondaryColor={partnerTeam.secondaryColor}
                  icon={partnerTeam.icon}
                  size={18}
                />
                <strong>{partnerTeam.name}</strong>
                <span className="badge trade-mini-badge" style={{ backgroundColor: partnerStrategyMeta.color, color: '#fff' }}>
                  {partnerStrategyMeta.short}
                </span>
                <span className={`badge trade-mini-badge trade-desp-${partnerProfile.desperation}`}>
                  {partnerProfile.desperationLabel}
                </span>
              </span>
              <span className="preview-sub">
                Payroll {formatMoney(partnerProfile.payroll)}
                {state.settings.realBudget ? ` · Cash ${formatMoney(partnerProfile.cash)}` : ''}
                {partnerProfile.needRoles.length > 0 ? ` · Needs ${partnerProfile.needRoles.join('/')}` : ''}
              </span>
            </div>
            <div className="preview-sub" style={{ fontSize: 12 }}>{partnerProfile.goalSummary}</div>
          </div>
        )}

        <div className="grid-4" style={{ marginBottom: 12 }}>
          <div className="kpi-tile">
            <div className="kpi-label">Outgoing Value ({userTeam.abbrev})</div>
            <div className="kpi-val">{evalRes.aValue.toFixed(1)}</div>
            <div className="kpi-sub">
              {userGives.length} player{userGives.length === 1 ? '' : 's'} ·{' '}
              {formatMoney(userSalaryOut)}
            </div>
          </div>

          <div className="kpi-tile">
            <div className="kpi-label">Incoming Value ({partnerTeam.abbrev})</div>
            <div className="kpi-val">{evalRes.bValue.toFixed(1)}</div>
            <div className="kpi-sub">
              {partnerGives.length} player{partnerGives.length === 1 ? '' : 's'} ·{' '}
              {formatMoney(partnerSalaryOut)}
            </div>
          </div>

          <div className="kpi-tile">
            <div className="kpi-label">{userTeam.abbrev} Payroll</div>
            <div className="kpi-val" style={{ fontSize: 16 }}>
              {formatMoney(userPayrollBefore)} →{' '}
              <span
                style={{
                  color:
                    state.settings.capType === 'hard' &&
                    userPayrollAfter > state.settings.salaryCap
                      ? 'var(--accent-red)'
                      : 'var(--accent-green)',
                }}
              >
                {formatMoney(userPayrollAfter)}
              </span>
            </div>
            <div className="kpi-sub">
              Net Value Sent: {valueDiff > 0 ? `+${valueDiff}` : valueDiff}
            </div>
          </div>

          <div className="kpi-tile">
            <div className="kpi-label">{partnerTeam.abbrev} Payroll</div>
            <div className="kpi-val" style={{ fontSize: 16 }}>
              {formatMoney(partnerPayrollBefore)} →{' '}
              <span
                style={{
                  color:
                    state.settings.capType === 'hard' &&
                    partnerPayrollAfter > state.settings.salaryCap
                      ? 'var(--accent-red)'
                      : 'var(--accent-green)',
                }}
              >
                {formatMoney(partnerPayrollAfter)}
              </span>
            </div>
            <div className="kpi-sub">
              Cap Status:{' '}
              <strong style={{ color: evalRes.capOk ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                {evalRes.capOk ? 'Valid' : 'Violates Hard Cap'}
              </strong>
            </div>
          </div>
        </div>

        {/* AI Front-Office Verdict */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 'var(--radius)',
            border: '1px solid var(--border)',
            background: !hasSelection
              ? 'var(--bg-surface-alt)'
              : evalRes.accepted
                ? 'var(--row-success)'
                : 'var(--row-warning)',
            marginBottom: 12,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div className="stack" style={{ gap: 4 }}>
            <div className="row-wrap">
              {evalRes.accepted ? (
                <CheckCircle2 size={16} color="var(--accent-green)" />
              ) : (
                <AlertCircle size={16} color="var(--accent-amber)" />
              )}
              <span style={{ fontWeight: 600, fontSize: 13 }}>{evalRes.reason}</span>
            </div>
            {evalRes.contextNotes && evalRes.contextNotes.length > 0 && (
              <div className="trade-factor-strip">
                {evalRes.contextNotes.map((note) => (
                  <span
                    key={note}
                    className={`badge trade-mini-badge ${note.startsWith('-') ? 'trade-desp-3' : 'trade-desp-0'}`}
                  >
                    {note}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="row-wrap">
            {!evalRes.accepted && partnerGives.length > 0 && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={handleFindCounterOffers}
              >
                <Lightbulb size={14} />
                What Would Make This Work?
              </button>
            )}
            <button
              className="btn btn-sm"
              disabled={selectedAllPids.length === 0}
              onClick={() => onComparePlayers(selectedAllPids)}
            >
              <Scale size={14} />
              Compare Selected ({selectedAllPids.length})
            </button>
            <button className="btn btn-sm" disabled={!hasSelection} onClick={handleClear}>
              <X size={14} />
              Clear
            </button>
            {isGodForce ? (
              <button
                className="btn btn-sm btn-god"
                disabled={!hasSelection}
                onClick={handlePropose}
              >
                <Sparkles size={14} />
                Force Trade (God Mode)
              </button>
            ) : (
              <button
                className="btn btn-sm btn-success"
                disabled={!hasSelection}
                onClick={handlePropose}
              >
                <ArrowLeftRight size={14} />
                Propose Trade
              </button>
            )}
          </div>
        </div>

        {/* Counter-Offers ("What Would Make This Work?") */}
        {!evalRes.accepted && partnerGives.length > 0 && counterOffers !== null && (
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--radius)',
              border: '1px solid var(--border-strong)',
              background: 'var(--bg-surface-alt)',
              marginBottom: 4,
            }}
          >
            <div
              className="row-wrap"
              style={{ justifyContent: 'space-between', marginBottom: 8 }}
            >
              <div className="row-wrap" style={{ gap: 6 }}>
                <Lightbulb size={15} color="var(--accent-blue)" />
                <strong style={{ fontSize: 13 }}>
                  Suggested Counter-Offers from {partnerTeam.abbrev} ({partnerStrategyMeta.short})
                </strong>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setCounterOffers(null)}
              >
                <X size={13} />
                Hide
              </button>
            </div>

            {counterOffers.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                No realistic counter-offer found using your remaining roster players. Try
                including higher-value assets or removing a player from {partnerTeam.abbrev}&apos;s
                side.
              </div>
            ) : (
              <div className="grid-3" style={{ gap: 10 }}>
                {counterOffers.slice(0, 3).map((offer, idx) => {
                  const sendNames = offer.userGivesPids
                    .map((pid) => playerMap.get(pid)?.ign ?? `#${pid}`)
                    .join(', ');
                  const recvNames = offer.partnerGivesPids
                    .map((pid) => playerMap.get(pid)?.ign ?? `#${pid}`)
                    .join(', ');
                  return (
                    <div
                      key={`${offer.label}-${idx}`}
                      className="stack"
                      style={{
                        gap: 8,
                        justifyContent: 'space-between',
                        padding: 10,
                        borderRadius: 'var(--radius)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <div className="stack" style={{ gap: 4 }}>
                        <div style={{ fontWeight: 700, fontSize: 13 }}>{offer.label}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {offer.reason}
                        </div>
                        <div style={{ fontSize: 11.5, marginTop: 2 }}>
                          <div>
                            <strong>Send:</strong> {sendNames || 'None'}
                          </div>
                          <div>
                            <strong>Receive:</strong> {recvNames || 'None'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-success"
                        onClick={() => handleApplyCounterOffer(offer)}
                      >
                        Apply Offer
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Responsive 2-column Roster Pickers */}
      <div className="grid-2">
        <RosterTradeCard
          state={state}
          team={userTeam}
          players={userRoster}
          selectedPids={userGives}
          onTogglePid={toggleUserPid}
          onSelectPlayer={onSelectPlayer}
          isUser={true}
          partnerStrategy={partnerStrategy}
        />
        <RosterTradeCard
          state={state}
          team={partnerTeam}
          players={partnerRoster}
          selectedPids={partnerGives}
          onTogglePid={togglePartnerPid}
          onSelectPlayer={onSelectPlayer}
          isUser={false}
          partnerStrategy={partnerStrategy}
        />
      </div>
        </div>
      </div>
    </div>
  );
}
