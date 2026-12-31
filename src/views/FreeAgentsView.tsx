import { Hint } from '../components/Hint';
import { Who } from '../components/story/Who';
import { marketLine } from '../engine/story/spot';
import { useMemo, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  Binoculars,
  CheckCircle2,
  Compass,
  Handshake,
  Scale,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import { styleName } from '../engine/playstyle';
import { FreeAgentCompare } from '../components/FreeAgentCompare';
import { BuyoutListing } from '../components/BuyoutListing';
import { ScoutReportModal } from '../components/ScoutReport';
import { ScoutTrips } from '../components/ScoutTrips';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlayerLine } from '../components/PlayerLine';
import { RegionPill } from '../components/RegionPill';
import { useShowMore } from '../components/ShowMore';
import {
  buildAdvisorBrief,
  buildAdvisorOutlook,
  canSignFreeAgentToday,
  computeClubAppeal,
  faSigningChance,
  getPrevSeasonMetrics,
  hasScoutAdvisor,
  isMultiDayFaActive,
  MAX_FA_PROMISES,
  projectRosterWithTargets,
  SalaryReliefPlan,
  SCOUT_ADVISOR_COST,
  suggestSalaryRelief,
} from '../engine/freeAgency';
import { hasBudget, spendable } from '../engine/budget';
import { MarketEntry, marketEntries } from '../engine/market';
import { habitsSettled, habitsOf } from '../engine/scoutReport';
import { getContractRequest, getFaTrust } from '../engine/frontOffice';
import { importCap, importsUnlimited, isResident, starterImportCount } from '../engine/imports';
import { getTeamPayroll } from '../engine/league';
import { calcPlayerValue } from '../engine/ratings';
import { isCompetitive, rivalInterest, rivalSignings } from '../engine/rivalClubs';
import { potMid, potText } from '../engine/scouting';
import { askingPrice } from '../engine/storyline';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  PlayerArchetype,
  Role,
  ROLES,
  SKILL_BADGE_INFO,
} from '../types';
import { formatMoney, getRatingColor } from '../utils/format';

export type FaSortKey = 'ovr' | 'pot' | 'age' | 'ask' | 'value' | 'impact';

const SORT_LABELS: Record<FaSortKey, string> = {
  ovr: 'OVR',
  pot: 'POT',
  age: 'Age',
  ask: 'Ask',
  value: 'Val',
  impact: 'Imp',
};

export interface FreeAgentsUiState {
  season: number;
  slotId: string;
  search: string;
  roleFilter: Role | 'ALL';
  archetypeFilter: PlayerArchetype | 'ALL';
  affordableOnly: boolean;
  intlOnly: boolean;
  /** Free agents, buyouts or both. */
  source?: 'all' | 'free' | 'buyout';
  sortBy: FaSortKey;
  sortDesc: boolean;
  bonusDeals: boolean;
  cartPids: number[];
}

export const DEFAULT_FA_UI_STATE: Omit<FreeAgentsUiState, 'season' | 'slotId'> = {
  search: '',
  roleFilter: 'ALL',
  archetypeFilter: 'ALL',
  affordableOnly: false,
  intlOnly: false,
  source: 'all',
  sortBy: 'ovr',
  sortDesc: true,
  bonusDeals: false,
  cartPids: [],
};

export interface FreeAgentsViewProps {
  state: LeagueState;
  uiState?: FreeAgentsUiState;
  onUiStateChange?: (next: FreeAgentsUiState) => void;
  onSignPlayer: (
    pid: number,
    amount?: number,
    years?: number,
    withBonus?: boolean
  ) => { ok: boolean; error?: string; pending?: boolean };
  onMakePromise?: (pid: number) => { ok: boolean; error?: string };
  onBreakPromise?: (pid: number) => { ok: boolean; error?: string };
  onAdvanceFaDay?: () => void;
  onFinishFa?: () => void;
  onHireAdvisor?: () => { ok: boolean; error?: string };
  onSelectPlayer: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
  onQuickScoutPlayer?: (pid: number) => void;
  onBuyoutAbroad?: (clubId: string, rivalPid: number) => void;
  onSellAbroad?: (pid: number, clubId: string) => void;
  /** Buy a player a domestic club has up for buyout. */
  onBuyListed?: (pid: number) => void;
  /** Sell one of your players to a domestic club. */
  onSellHome?: (pid: number, tid: number) => void;
  onScout?: (pid: number) => void;
  /** Apply a change made by the scouts, such as a scouting trip. */
  onScoutUpdate?: (next: (state: LeagueState) => LeagueState) => void;
  onNavigate?: (target: string) => void;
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

function getCapTypeLabel(capType: LeagueState['settings']['capType']): string {
  if (capType === 'hard') return 'Hard Cap';
  if (capType === 'soft') return 'Soft Cap';
  return 'No Cap';
}

function requestBadgeText(req: ReturnType<typeof getContractRequest>): string | undefined {
  if (!req) return undefined;
  if (req.kind === 'growth_team') return 'Wants: Growth';
  if (req.kind === 'combo_sign') return `Combo: ${req.partnerIgn ?? 'Partner'}`;
  if (req.kind === 'starter') return 'Wants: Starter';
  return 'Wants: Playoffs';
}

/** Which club is selling, on a player who costs a fee. */
function BuyoutMark({ entry }: { entry: MarketEntry }) {
  return (
    <span className="player-mark amber">
      BUYOUT · {entry.club}
      {entry.league ? ` (${entry.league})` : ''}
    </span>
  );
}

/** A hint of what the scouts know: a player's habits, or that nobody has looked. */
function HabitMark({ state, player }: { state: LeagueState; player: Player }) {
  const habits = habitsOf(player);
  if (habits.length === 0) {
    return habitsSettled(state, player) ? null : (
      <span className="player-mark" style={{ color: 'var(--text-muted)' }} title="Habits unknown until scouted">
        ?
      </span>
    );
  }
  return (
    <>
      {habits.map(({ trait, playsLike }) => (
        <span key={trait.id} className={`player-mark ${trait.good ? 'green' : 'red'}`} title={`${trait.desc}: plays like ${playsLike}`}>
          {trait.name}
        </span>
      ))}
    </>
  );
}

export function FreeAgentsView({
  state,
  uiState,
  onUiStateChange,
  onSignPlayer,
  onMakePromise,
  onBreakPromise,
  onAdvanceFaDay,
  onFinishFa,
  onHireAdvisor,
  onSelectPlayer,
  onComparePlayer,
  onQuickScoutPlayer,
  onBuyoutAbroad,
  onSellAbroad,
  onBuyListed,
  onSellHome,
  onScout,
  onScoutUpdate,
  onNavigate,
}: FreeAgentsViewProps) {
  const [localUi, setLocalUi] = useState<FreeAgentsUiState>(() => ({
    ...DEFAULT_FA_UI_STATE,
    season: state.season,
    slotId: 'local',
  }));
  const ui = uiState ?? localUi;
  const patchUi = (patch: Partial<Omit<FreeAgentsUiState, 'season' | 'slotId'>>) => {
    const next: FreeAgentsUiState = { ...ui, ...patch };
    if (onUiStateChange) onUiStateChange(next);
    else setLocalUi(next);
  };

  const {
    search,
    roleFilter,
    archetypeFilter,
    affordableOnly,
    intlOnly,
    sortBy,
    sortDesc,
    bonusDeals,
    source = 'all',
  } = ui;

  const [comparePid, setComparePid] = useState<number | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [reportPid, setReportPid] = useState<number | null>(null);
  const [blockedPlan, setBlockedPlan] = useState<{
    targetName: string;
    targetRole: Role;
    ask: number;
    relief: SalaryReliefPlan;
  } | null>(null);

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

  const multiDay = isMultiDayFaActive(state);
  const fa = multiDay ? state.freeAgency! : undefined;
  const dailyCheck = canSignFreeAgentToday(state);
  const trust = getFaTrust(userTeam);
  const appeal = useMemo(() => computeClubAppeal(state, state.userTid), [state]);
  const promisedSet = useMemo(
    () => new Set(fa?.promises.map((pr) => pr.pid) ?? []),
    [fa?.promises]
  );

  // Auto-prune players who are no longer free agents
  const cartPids = useMemo(
    () =>
      ui.cartPids.filter((pid) =>
        state.players.some((p) => p.pid === pid && p.tid === -1)
      ),
    [ui.cartPids, state.players]
  );
  const cartSet = useMemo(() => new Set(cartPids), [cartPids]);

  const toggleCart = (pid: number) => {
    const next = cartSet.has(pid)
      ? cartPids.filter((id) => id !== pid)
      : [...cartPids, pid];
    patchUi({ cartPids: next });
  };

  const addMultipleToCart = (pids: number[]) => {
    const valid = pids.filter((pid) =>
      state.players.some((p) => p.pid === pid && p.tid === -1)
    );
    patchUi({ cartPids: [...new Set([...cartPids, ...valid])] });
  };

  const cartProjection = useMemo(
    () =>
      cartPids.length > 0
        ? projectRosterWithTargets(state, cartPids, { bonusDeals })
        : undefined,
    [state, cartPids, bonusDeals]
  );

  const advisorActive = hasScoutAdvisor(state);
  // Without a budget there is nothing to pay, so the long brief is asked for instead
  const [longBrief, setLongBrief] = useState(false);
  const fullBrief = hasBudget(state) ? advisorActive : longBrief;
  const advisorOutlook = useMemo(
    () => (fullBrief ? buildAdvisorOutlook(state) : undefined),
    [fullBrief, state]
  );
  const advisorIdeas = useMemo(
    () => buildAdvisorBrief(state, cartPids).slice(0, fullBrief ? undefined : 2),
    [fullBrief, state, cartPids]
  );
  const cartRelief = useMemo(() => {
    if (!cartProjection || (cartProjection.fitsCap && cartProjection.fitsBudget)) return undefined;
    const replaceRoles = cartPids
      .map((pid) => state.players.find((p) => p.pid === pid)?.role)
      .filter((r): r is Role => Boolean(r));
    return suggestSalaryRelief(state, cartProjection.totalCost, { replaceRoles });
  }, [cartProjection, cartPids, state]);

  const expiringPlayers = useMemo(() => {
    if (state.phase !== 'RESIGNING') return [];
    return state.players
      .filter((p) => p.tid === state.userTid && p.contract.exp <= state.season)
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  }, [state.players, state.phase, state.userTid, state.season]);

  const entries = useMemo(() => marketEntries(state), [state]);
  const buyoutCount = entries.filter((e) => e.kind !== 'free').length;

  const freeAgents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = entries
      .map((entry) => {
        const p = entry.player;
        const free = entry.kind === 'free';
        const demand = { amount: entry.salary, years: entry.years };
        const value = calcPlayerValue(p);
        const affordable = capType === 'none' || payroll + demand.amount <= salaryCap;
        const metrics = getPrevSeasonMetrics(state, p);
        const request = free ? getContractRequest(state, p) : undefined;
        const odds = free ? faSigningChance(state, p) : undefined;
        return { entry, player: p, demand, value, affordable, metrics, request, odds };
      })
      .filter(({ entry, player, affordable }) => {
        if (source === 'free' && entry.kind !== 'free') return false;
        if (source === 'buyout' && entry.kind === 'free') return false;
        if (q && !player.ign.toLowerCase().includes(q)) return false;
        if (roleFilter !== 'ALL' && player.role !== roleFilter) return false;
        if (archetypeFilter !== 'ALL' && player.archetype !== archetypeFilter) return false;
        if (affordableOnly && !affordable) return false;
        // A buyout also needs the fee in cash
        if (affordableOnly && entry.kind !== 'free' && hasBudget(state) && spendable(state, state.userTid) < entry.fee + entry.salary) {
          return false;
        }
        if (intlOnly && !player.fromAbroad && entry.kind !== 'abroad') return false;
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
          diff = a.demand.amount + a.entry.fee - (b.demand.amount + b.entry.fee);
          break;
        case 'value':
          diff = a.value - b.value;
          break;
        case 'impact':
          diff = (a.metrics?.impact ?? -1) - (b.metrics?.impact ?? -1);
          break;
      }
      return sortDesc ? -diff : diff;
    });

    return list;
  }, [
    state,
    entries,
    source,
    search,
    roleFilter,
    archetypeFilter,
    affordableOnly,
    intlOnly,
    sortBy,
    sortDesc,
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

  /** Which three numbers the phone list shows. */
  const [columns, setColumns] = useState<'Price' | 'Form' | 'Value'>('Price');
  const { shown, more } = useShowMore(freeAgents, 15);
  const shownImpacts = useMemo(() => {
    const map = new Map<number, ReturnType<typeof projectRosterWithTargets>>();
    for (const row of shown) {
      if (row.entry.kind === 'free') {
        map.set(row.player.pid, projectRosterWithTargets(state, [row.player.pid], { bonusDeals }));
      }
    }
    return map;
  }, [shown, state, bonusDeals]);

  const weakest = state.players
    .filter((p) => p.tid === state.userTid && p.rosterSlot < 5)
    .sort((a, b) => a.ratings.ovr - b.ratings.ovr)[0];
  const upgrades = weakest
    ? state.players.filter((p) => p.tid === -1 && p.role === weakest.role && p.ratings.ovr > weakest.ratings.ovr).length
    : 0;
  const starterOvrByRole = useMemo(() => {
    const map = new Map<Role, number>();
    for (const p of state.players) {
      if (p.tid === state.userTid && p.rosterSlot >= 0 && p.rosterSlot < 5) {
        const slotRole = ROLES[p.rosterSlot] ?? p.role;
        map.set(slotRole, p.ratings.ovr);
      }
    }
    return map;
  }, [state.players, state.userTid]);
  const extraFilterCount =
    (archetypeFilter !== 'ALL' ? 1 : 0) + (intlOnly ? 1 : 0) + (sortBy !== 'ovr' ? 1 : 0);
  const showBuyoutFeeCol = source !== 'free' && buyoutCount > 0;

  const handleSortHeader = (key: FaSortKey) => {
    if (sortBy === key) {
      patchUi({ sortDesc: !sortDesc });
    } else {
      patchUi({ sortBy: key, sortDesc: key !== 'age' && key !== 'ask' });
    }
  };

  const handleSign = (p: Player, amount: number, years: number, isResign: boolean) => {
    const res = onSignPlayer(p.pid, amount, years, bonusDeals);
    if (res.pending) return;
    if (res.ok) {
      if (cartSet.has(p.pid)) {
        patchUi({ cartPids: cartPids.filter((id) => id !== p.pid) });
      }
      setBlockedPlan(null);
      setToast({
        ok: true,
        text:
          bonusDeals && state.settings.realBudget
            ? `${isResign ? 'Re-signed' : 'Signed'} ${p.ign} on a bonus deal (${years}yr).`
            : `${isResign ? 'Re-signed' : 'Signed'} ${p.ign} for ${formatMoney(amount)}/yr (${years}yr).`,
      });
    } else {
      const relief = suggestSalaryRelief(state, amount, {
        replaceRoles: [p.role],
        isResignPid: isResign ? p.pid : undefined,
      });
      if (relief.need > 0) {
        setBlockedPlan({ targetName: p.ign, targetRole: p.role, ask: amount, relief });
      } else {
        setBlockedPlan(null);
      }
      setToast({
        ok: false,
        text: res.error ?? `Unable to ${isResign ? 're-sign' : 'sign'} ${p.ign}.`,
      });
    }
  };

  const buyOutEntry = (entry: MarketEntry) => {
    if (entry.kind === 'abroad') onBuyoutAbroad?.(entry.clubId!, entry.player.pid);
    else onBuyListed?.(entry.player.pid);
  };

  const handlePromiseToggle = (p: Player) => {
    if (promisedSet.has(p.pid)) {
      const res = onBreakPromise?.(p.pid);
      if (res) {
        setToast({
          ok: res.ok,
          text: res.ok
            ? `Withdrew your verbal promise to ${p.ign} (-10 FA Trust).`
            : res.error ?? 'Could not withdraw promise.',
        });
      }
    } else {
      const res = onMakePromise?.(p.pid);
      if (res) {
        setToast({
          ok: res.ok,
          text: res.ok
            ? `Promised ${p.ign} a contract offer (improves hold odds against rivals).`
            : res.error ?? 'Could not make promise.',
        });
      }
    }
  };

  const sortIndicator = (key: FaSortKey) => {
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

      {/* Multi-Day FA Window & Club Trust Banner */}
      {(fa || trust < 70) && (
        <div
          className="card"
          style={{
            borderLeft: `4px solid ${
              trust < 60
                ? 'var(--accent-red)'
                : fa?.signedToday
                  ? 'var(--accent-amber)'
                  : 'var(--accent-green)'
            }`,
            fontSize: 13,
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 10 }}>
            <div className="stack" style={{ gap: 4 }}>
              <div className="row-wrap" style={{ gap: 6 }}>
                {fa && (
                  <span
                    className="badge"
                    style={{
                      background: 'rgba(37, 99, 235, 0.14)',
                      color: 'var(--accent-blue)',
                      fontWeight: 800,
                    }}
                  >
                    FA Day {fa.day}/{fa.totalDays}
                  </span>
                )}
                {fa && (
                  <span
                    className="badge"
                    style={{
                      background: dailyCheck.ok ? 'var(--row-success)' : 'var(--row-warning)',
                      color: dailyCheck.ok ? 'var(--accent-green)' : 'var(--accent-amber)',
                      fontWeight: 700,
                    }}
                  >
                    {dailyCheck.ok ? '1 signing available today' : "Today's signing used"}
                  </span>
                )}
                <span
                  className="badge"
                  style={{
                    background:
                      trust >= 70
                        ? 'var(--row-success)'
                        : trust >= 50
                          ? 'var(--row-warning)'
                          : 'var(--row-danger)',
                    color:
                      trust >= 70
                        ? 'var(--accent-green)'
                        : trust >= 50
                          ? 'var(--accent-amber)'
                          : 'var(--accent-red)',
                  }}
                >
                  FA Trust {trust}/100
                </span>
                {fa && (
                  <span className="preview-sub">
                    Promises: {fa.promises.length}/{MAX_FA_PROMISES}
                  </span>
                )}
              </div>
              <div className="preview-sub">
                Appeal: {appeal.prestigeLabel} (#{appeal.contenderRank}) · {appeal.devLabel}
                {trust < 70 && ' — low trust reduces signing odds (offset by prestige & dev appeal)'}
              </div>
            </div>

            {fa && (
              <div className="row-wrap" style={{ gap: 6 }}>
                {fa.day < fa.totalDays && onAdvanceFaDay && (
                  <button
                    type="button"
                    className={`btn btn-sm ${fa.signedToday ? 'btn-primary' : ''}`}
                    style={{ minHeight: 38 }}
                    onClick={onAdvanceFaDay}
                  >
                    Next FA Day ({fa.day + 1}/{fa.totalDays})
                  </button>
                )}
                {onFinishFa && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ minHeight: 38 }}
                    onClick={onFinishFa}
                  >
                    Finish FA ›
                  </button>
                )}
              </div>
            )}
          </div>

          {fa && (fa.dailyLog?.length ?? 0) > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--text-muted)' }}>
                FA daily log ({fa.dailyLog!.length}) — latest: {fa.dailyLog![0]}
              </summary>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12 }}>
                {fa.dailyLog!.slice(1).map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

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
            {entries.length}
          </div>
          <div className="kpi-sub">{freeAgents.length} shown with filters</div>
        </div>
      </div>

      {/* Paid Scout Advisor Brief */}
      {!state.settings.spectatorMode && (
        <div
          className="card"
          style={{
            borderLeft: `4px solid ${advisorActive ? 'var(--accent-blue)' : 'var(--border-strong)'}`,
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
            <div className="row-wrap" style={{ gap: 6 }}>
              <Compass size={15} color="var(--accent-blue)" />
              <strong style={{ fontSize: 13.5 }}>Scout Advisor</strong>
              {advisorActive && hasBudget(state) && (
                <span className="badge" style={{ background: 'rgba(37,99,235,0.12)', color: 'var(--accent-blue)', fontSize: 11 }}>
                  Active for S{state.season}
                </span>
              )}
            </div>
            {!hasBudget(state) && (
              <button type="button" className="btn btn-sm" aria-expanded={longBrief} onClick={() => setLongBrief(!longBrief)}>
                {longBrief ? 'Less' : 'Full brief'}
              </button>
            )}
            {!advisorActive && onHireAdvisor && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ minHeight: 38 }}
                onClick={() => {
                  const res = onHireAdvisor();
                  setToast({
                    ok: res.ok,
                    text: res.ok
                      ? `Hired Scout Advisor for S${state.season} (${formatMoney(SCOUT_ADVISOR_COST)}).`
                      : res.error ?? 'Could not hire advisor.',
                  });
                }}
              >
                <Sparkles size={13} />
                Hire Advisor ({formatMoney(SCOUT_ADVISOR_COST)})
              </button>
            )}
          </div>
          {!fullBrief && !advisorActive && (
            <Hint short="Hire for the full brief.">
              The full brief adds your outlook, every pick with its reasons, package deals and promise advice. Free with a Level 3 Academy.
            </Hint>
          )}
            <div className="stack" style={{ gap: 8, marginTop: 8 }}>
              {advisorOutlook && (
                <div
                  className="stack"
                  style={{
                    gap: 6,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--bg-surface-alt)',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div className="row-wrap" style={{ gap: 6, fontSize: 11.5 }}>
                    <span className="badge" style={{ background: 'rgba(37,99,235,0.14)', color: 'var(--accent-blue)', fontWeight: 700 }}>
                      {advisorOutlook.timelineLabel}
                    </span>
                    <span className="badge archetype-badge">{advisorOutlook.ownerSummary}</span>
                    <span className="preview-sub">
                      Avg Starter Age {advisorOutlook.rosterNeeds.avgStarterAge} · Proj. #{advisorOutlook.rosterNeeds.expectedRank}
                    </span>
                  </div>
                  {(advisorOutlook.ownerGoals.length > 0 || advisorOutlook.activeQuestHooks.length > 0) && (
                    <div className="preview-sub" style={{ fontSize: 11.5 }}>
                      {advisorOutlook.ownerGoals.length > 0 && (
                        <span>
                          <strong>Goals:</strong> {advisorOutlook.ownerGoals.join(' · ')}
                        </span>
                      )}
                      {advisorOutlook.ownerGoals.length > 0 && advisorOutlook.activeQuestHooks.length > 0 && ' · '}
                      {advisorOutlook.activeQuestHooks.length > 0 && (
                        <span>
                          <strong>Quests:</strong> {advisorOutlook.activeQuestHooks.join(', ')}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="report-team-grid">
                    {(
                      [
                        ['1-Year Outlook', advisorOutlook.horizons.year1],
                        ['3-Year Outlook', advisorOutlook.horizons.year3],
                        ['5-Year Outlook', advisorOutlook.horizons.year5],
                      ] as const
                    ).map(([label, text]) => (
                      <div
                        key={label}
                        style={{
                          padding: '6px 8px',
                          borderRadius: 'var(--radius)',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border)',
                          fontSize: 11.5,
                          lineHeight: 1.35,
                        }}
                      >
                        <strong style={{ display: 'block', marginBottom: 2, fontSize: 10.5, textTransform: 'uppercase', color: 'var(--text-muted)' }}>
                          {label}
                        </strong>
                        <span>{text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {advisorIdeas.length === 0 ? (
                <p className="preview-sub" style={{ margin: 0 }}>
                  No standout recommendations remain in the current pool.
                </p>
              ) : (
                advisorIdeas.map((idea) => {
                  const allInCart = idea.pids.length > 0 && idea.pids.every((id) => cartSet.has(id));
                  return (
                    <div
                      key={idea.id}
                      className="row-wrap"
                      style={{
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 'var(--radius)',
                        background: 'var(--bg-surface-alt)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                        <div className="row-wrap" style={{ gap: 6 }}>
                          {fullBrief && (
                            <span className="badge" style={{ fontSize: 10, background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                              {idea.tag}
                            </span>
                          )}
                          <strong style={{ fontSize: 12.5 }}>{idea.title}</strong>
                        </div>
                        <div className="preview-sub" style={{ marginTop: 2 }}>{idea.detail}</div>
                        {fullBrief && idea.reason && (
                          <div style={{ marginTop: 2, fontSize: 11.5, color: 'var(--text-main)' }}>
                            <strong>Why:</strong> {idea.reason}
                          </div>
                        )}
                      </div>
                      {idea.actionLabel && idea.pids.length > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ minHeight: 36 }}
                          disabled={allInCart}
                          onClick={() => addMultipleToCart(idea.pids)}
                        >
                          {allInCart ? 'In cart' : idea.actionLabel}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
        </div>
      )}

      {/* Shopping Cart / Signing Plan Panel */}
      {cartPids.length > 0 && cartProjection && (
        <div
          className="card"
          style={{
            borderColor:
              cartProjection.fitsCap && cartProjection.fitsBudget && cartProjection.fitsImports
                ? 'var(--accent-green)'
                : 'var(--accent-red)',
            borderLeftWidth: 4,
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <div className="row-wrap" style={{ gap: 6 }}>
              <ShoppingBag size={15} />
              <strong>Signing Cart ({cartPids.length})</strong>
              <span
                className="badge"
                style={{
                  background:
                    cartProjection.fitsCap && cartProjection.fitsBudget && cartProjection.fitsImports
                      ? 'var(--row-success)'
                      : 'var(--row-danger)',
                  color:
                    cartProjection.fitsCap && cartProjection.fitsBudget && cartProjection.fitsImports
                      ? 'var(--accent-green)'
                      : 'var(--accent-red)',
                }}
              >
                {cartProjection.fitsCap && cartProjection.fitsBudget && cartProjection.fitsImports
                  ? 'Fits roster plan'
                  : 'Check constraints'}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => patchUi({ cartPids: [] })}
            >
              <Trash2 size={12} />
              Clear
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
              gap: 6,
              marginBottom: 8,
            }}
          >
            <div className="kpi-tile" style={{ padding: '7px 9px' }}>
              <div className="kpi-label">Cart Cost</div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{formatMoney(cartProjection.totalCost)}/yr</div>
            </div>
            <div className="kpi-tile" style={{ padding: '7px 9px' }}>
              <div className="kpi-label">Team OVR</div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>
                {cartProjection.currentTeamOvr} →{' '}
                <span style={{ color: cartProjection.ovrDelta > 0 ? 'var(--accent-green)' : cartProjection.ovrDelta < 0 ? 'var(--accent-red)' : undefined }}>
                  {cartProjection.projectedTeamOvr} ({cartProjection.ovrDelta >= 0 ? '+' : ''}{cartProjection.ovrDelta})
                </span>
              </div>
            </div>
            <div className="kpi-tile" style={{ padding: '7px 9px' }}>
              <div className="kpi-label">Proj. Rank</div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>
                #{cartProjection.currentRank} →{' '}
                <span style={{ color: cartProjection.rankDelta > 0 ? 'var(--accent-green)' : cartProjection.rankDelta < 0 ? 'var(--accent-red)' : undefined }}>
                  #{cartProjection.projectedRank}
                </span>
              </div>
            </div>
            <div className="kpi-tile" style={{ padding: '7px 9px' }}>
              <div className="kpi-label">Cash / Cap Left</div>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 14,
                  color:
                    !cartProjection.fitsCap || !cartProjection.fitsBudget
                      ? 'var(--accent-red)'
                      : 'var(--accent-green)',
                }}
              >
                {capType === 'none'
                  ? 'Open'
                  : formatMoney(cartProjection.projectedCapSpace)}
              </div>
            </div>
            {!unlimitedImports && (
              <div className="kpi-tile" style={{ padding: '7px 9px' }}>
                <div className="kpi-label">Imports</div>
                <div
                  style={{
                    fontWeight: 800,
                    fontSize: 14,
                    color: cartProjection.fitsImports ? undefined : 'var(--accent-red)',
                  }}
                >
                  {cartProjection.projectedStarterImports}/{maxImports}
                </div>
              </div>
            )}
            <div className="kpi-tile" style={{ padding: '7px 9px' }}>
              <div className="kpi-label">Roster Size</div>
              <div style={{ fontWeight: 800, fontSize: 14 }}>
                {userRosterCount} → {cartProjection.projectedRosterSize}
              </div>
            </div>
          </div>

          {(!cartProjection.fitsCap ||
            !cartProjection.fitsBudget ||
            !cartProjection.fitsImports ||
            cartProjection.duplicateRoles.length > 0 ||
            cartProjection.remainingHoles.length > 0) && (
            <div className="stack" style={{ gap: 2, marginBottom: 8, fontSize: 12 }}>
              {!cartProjection.fitsCap && (
                <span style={{ color: 'var(--accent-red)', fontWeight: 600 }}>
                  • Over Hard Cap by {formatMoney(Math.abs(cartProjection.projectedCapSpace))}.
                </span>
              )}
              {!cartProjection.fitsBudget && (
                <span style={{ color: 'var(--accent-red)', fontWeight: 600 }}>
                  • Not enough spendable cash for this combination.
                </span>
              )}
              {!cartProjection.fitsImports && (
                <span style={{ color: 'var(--accent-red)', fontWeight: 600 }}>
                  • Exceeds starter import cap ({cartProjection.projectedStarterImports}/{maxImports}).
                </span>
              )}
              {cartProjection.duplicateRoles.length > 0 && (
                <span style={{ color: 'var(--accent-amber)' }}>
                  • Duplicate target role(s): {cartProjection.duplicateRoles.join(', ')}.
                </span>
              )}
              {cartProjection.remainingHoles.length > 0 && (
                <span className="preview-sub">
                  • Remaining roster hole(s): {cartProjection.remainingHoles.join(', ')}.
                </span>
              )}
              {cartRelief && cartRelief.need > 0 && (
                <div
                  style={{
                    marginTop: 4,
                    padding: '6px 8px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--row-danger)',
                    border: '1px solid var(--accent-red)',
                  }}
                >
                  <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 6 }}>
                    <strong style={{ color: 'var(--accent-red)' }}>
                      Need +{formatMoney(cartRelief.need)} more {cartRelief.reason === 'cap' ? 'cap space' : cartRelief.reason === 'cash' ? 'cash' : 'cap & cash'} to afford this cart
                    </strong>
                    {onNavigate && (
                      <button type="button" className="btn btn-sm" onClick={() => onNavigate('trade')}>
                        Open Trade ›
                      </button>
                    )}
                  </div>
                  {cartRelief.singles.length > 0 ? (
                    <div className="row-wrap" style={{ gap: 6, marginTop: 4, fontSize: 11.5 }}>
                      <span className="preview-sub">Trade one:</span>
                      {cartRelief.singles.map((s) => (
                        <span key={s.player.pid} className="badge archetype-badge">
                          <button type="button" className="player-link" data-pid={s.player.pid} onClick={() => onSelectPlayer(s.player.pid)}>
                            {s.player.ign}
                          </button>{' '}
                          ({s.player.role}, {formatMoney(s.salary)} · +{formatMoney(s.surplus)} spare · {s.note})
                        </span>
                      ))}
                    </div>
                  ) : cartRelief.pair ? (
                    <div className="preview-sub" style={{ marginTop: 4, fontSize: 11.5 }}>
                      Trade pair:{' '}
                      <button type="button" className="player-link" data-pid={cartRelief.pair.players[0].pid} onClick={() => onSelectPlayer(cartRelief.pair!.players[0].pid)}>
                        {cartRelief.pair.players[0].ign}
                      </button>{' '}
                      +{' '}
                      <button type="button" className="player-link" data-pid={cartRelief.pair.players[1].pid} onClick={() => onSelectPlayer(cartRelief.pair!.players[1].pid)}>
                        {cartRelief.pair.players[1].ign}
                      </button>{' '}
                      (frees {formatMoney(cartRelief.pair.combinedSalary)}, +{formatMoney(cartRelief.pair.surplus)} spare)
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          )}

          <div className="stack" style={{ gap: 6 }}>
            {cartPids.map((pid) => {
              const p = state.players.find((x) => x.pid === pid && x.tid === -1);
              if (!p) return null;
              const demand = askingPrice(state, p);
              const req = getContractRequest(state, p);
              const promised = promisedSet.has(pid);
              const partnerMissing =
                req?.kind === 'combo_sign' &&
                req.partnerPid !== undefined &&
                !cartSet.has(req.partnerPid) &&
                state.players.some((x) => x.pid === req.partnerPid && x.tid === -1);

              return (
                <div
                  key={pid}
                  className="row-wrap"
                  style={{
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '6px 8px',
                    borderRadius: 'var(--radius)',
                    background: 'var(--bg-surface-alt)',
                    border: '1px solid var(--border)',
                    fontSize: 12.5,
                  }}
                >
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <span className="badge role-badge" style={{ background: ROLE_BG[p.role] }}>
                      {p.role}
                    </span>
                    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                      {p.ign}
                    </button>
                    <span className="preview-sub">
                      {p.ratings.ovr} OVR · {formatMoney(demand.amount)}/{demand.years}yr
                    </span>
                    {req && (
                      <span className="badge" style={{ fontSize: 10, background: 'var(--row-warning)', color: 'var(--accent-amber)' }}>
                        {requestBadgeText(req)}
                      </span>
                    )}
                  </div>
                  <div className="row-wrap" style={{ gap: 4 }}>
                    {partnerMissing && req?.partnerPid !== undefined && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => addMultipleToCart([req.partnerPid!])}
                      >
                        + {req.partnerIgn}
                      </button>
                    )}
                    {fa && onMakePromise && (
                      <button
                        type="button"
                        className={`btn btn-sm ${promised ? 'btn-primary' : ''}`}
                        onClick={() => handlePromiseToggle(p)}
                      >
                        <Handshake size={12} />
                        {promised ? 'Promised' : 'Promise'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-success"
                      disabled={fa ? !dailyCheck.ok : false}
                      onClick={() => handleSign(p, demand.amount, demand.years, false)}
                    >
                      Sign
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      aria-label={`Remove ${p.ign} from cart`}
                      onClick={() => toggleCart(pid)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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

      {/* Affordability Shortfall & Trade Relief Card */}
      {blockedPlan && blockedPlan.relief.need > 0 && (
        <div
          className="card stack"
          style={{
            gap: 6,
            background: 'var(--row-danger)',
            borderColor: 'var(--accent-red)',
            borderLeftWidth: 4,
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
            <strong style={{ color: 'var(--accent-red)', fontSize: 13 }}>
              Need +{formatMoney(blockedPlan.relief.need)} more{' '}
              {blockedPlan.relief.reason === 'cap'
                ? 'cap space'
                : blockedPlan.relief.reason === 'cash'
                  ? 'cash'
                  : 'cap & cash'}{' '}
              to sign {blockedPlan.targetName} ({formatMoney(blockedPlan.ask)}/yr)
            </strong>
            <div className="row-wrap" style={{ gap: 6 }}>
              {onNavigate && (
                <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate('trade')}>
                  Open Trade ›
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                aria-label="Dismiss shortfall suggestions"
                onClick={() => setBlockedPlan(null)}
              >
                <X size={12} />
              </button>
            </div>
          </div>
          {blockedPlan.relief.singles.length > 0 ? (
            <div className="row-wrap" style={{ gap: 6, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>Suggested trades:</span>
              {blockedPlan.relief.singles.map((s) => (
                <span key={s.player.pid} className="badge" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                  <button
                    type="button"
                    className="player-link"
                    data-pid={s.player.pid}
                    onClick={() => onSelectPlayer(s.player.pid)}
                  >
                    <strong>{s.player.ign}</strong>
                  </button>{' '}
                  ({s.player.role} · {s.player.ratings.ovr} OVR · frees {formatMoney(s.salary)}, +{formatMoney(s.surplus)} spare · {s.note})
                </span>
              ))}
            </div>
          ) : blockedPlan.relief.pair ? (
            <div style={{ fontSize: 12 }}>
              <strong>Suggested 2-player trade:</strong>{' '}
              <button type="button" className="player-link" data-pid={blockedPlan.relief.pair.players[0].pid} onClick={() => onSelectPlayer(blockedPlan.relief.pair!.players[0].pid)}>
                <strong>{blockedPlan.relief.pair.players[0].ign}</strong>
              </button>{' '}
              ({formatMoney(blockedPlan.relief.pair.players[0].contract.amount)}) +{' '}
              <button type="button" className="player-link" data-pid={blockedPlan.relief.pair.players[1].pid} onClick={() => onSelectPlayer(blockedPlan.relief.pair!.players[1].pid)}>
                <strong>{blockedPlan.relief.pair.players[1].ign}</strong>
              </button>{' '}
              ({formatMoney(blockedPlan.relief.pair.players[1].contract.amount)}) — frees{' '}
              {formatMoney(blockedPlan.relief.pair.combinedSalary)} (+{formatMoney(blockedPlan.relief.pair.surplus)} spare).
            </div>
          ) : (
            <span className="preview-sub">
              No tradeable roster contracts cover the gap (cornerstones and locked players are excluded).
            </span>
          )}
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
          <input
            type="checkbox"
            checked={bonusDeals}
            onChange={(e) => patchUi({ bonusDeals: e.target.checked })}
          />
          <span>
            <strong>Offer bonus deals:</strong> 85% of the asking salary, plus 30% more if the player
            makes All-League, wins MVP or wins the title. Older players turn these down.
          </span>
        </label>
      )}

      {state.phase === 'FREE_AGENCY' && isCompetitive(state) && !state.settings.spectatorMode && (
        <div className="card" style={{ fontSize: 13 }}>
          <strong>
            {fa
              ? `Rivals bid when you advance each FA day (${fa.day}/${fa.totalDays}).`
              : 'Each time you sign someone, every rival may sign one player too.'}
          </strong>{' '}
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

      {state.phase === 'FREE_AGENCY' && buyoutCount > 0 && (
        <p className="preview-sub" style={{ margin: 0 }}>
          {buyoutCount} {buyoutCount === 1 ? 'player' : 'players'} on this list can be bought out for a fee, from
          clubs here and in LCK, LPL, LEC and PCS. You can buy one from each side per offseason.
        </p>
      )}

      {onScoutUpdate && !state.settings.spectatorMode && (
        <ScoutTrips state={state} onSend={onScoutUpdate} onOpenReport={setReportPid} />
      )}

      {onSellHome && (
        <BuyoutListing
          state={state}
          onSellHome={onSellHome}
          onSellAbroad={onSellAbroad}
          onSelectPlayer={onSelectPlayer}
        />
      )}

      {weakest && (
        <div className="card row-wrap fa-weakest-banner">
          <span>
            Weakest: <strong>{weakest.ign}</strong> ({weakest.role}, {weakest.ratings.ovr}) ·{' '}
            {upgrades === 0 ? 'no upgrades' : `${upgrades} ${upgrades === 1 ? 'upgrade' : 'upgrades'}`}
          </span>
          {upgrades > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => patchUi({ roleFilter: roleFilter === weakest.role ? 'ALL' : weakest.role })}
            >
              {roleFilter === weakest.role ? 'All roles' : `Show ${weakest.role}`}
            </button>
          )}
        </div>
      )}

      {/* Filter Bar (persisted for current season) */}
      <div className="card fa-filter-bar">
        <div className="fa-filter-top">
          <div className="fa-search-wrap">
            <Search size={13} className="fa-search-icon" />
            <input
              type="text"
              className="input fa-search-input"
              placeholder="Search IGN..."
              value={search}
              onChange={(e) => patchUi({ search: e.target.value })}
            />
          </div>

          <select
            className="select fa-role-select"
            value={roleFilter}
            onChange={(e) => patchUi({ roleFilter: e.target.value as Role | 'ALL' })}
            aria-label="Filter by role"
          >
            <option value="ALL">All Roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <details className="filters fa-more-filters">
            <summary className="btn btn-sm fa-filters-btn">
              Filters
              {extraFilterCount > 0 && (
                <span className="fa-filter-count">{extraFilterCount}</span>
              )}
            </summary>
            <div className="fa-more-panel">
              <select
                className="select"
                value={archetypeFilter}
                onChange={(e) => patchUi({ archetypeFilter: e.target.value as PlayerArchetype | 'ALL' })}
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
                style={{ gap: 6, cursor: 'pointer', fontSize: 12.5, fontWeight: 600 }}
              >
                <input
                  type="checkbox"
                  checked={intlOnly}
                  onChange={(e) => patchUi({ intlOnly: e.target.checked })}
                />
                International only
              </label>

              <div className="row-wrap" style={{ gap: 6 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 700 }}>Sort:</span>
                <select
                  className="select"
                  value={sortBy}
                  onChange={(e) => {
                    const k = e.target.value as FaSortKey;
                    patchUi({ sortBy: k, sortDesc: k !== 'age' && k !== 'ask' });
                  }}
                  aria-label="Sort free agents"
                >
                  <option value="ovr">OVR</option>
                  <option value="pot">POT</option>
                  <option value="age">Age</option>
                  <option value="ask">Ask Salary</option>
                  <option value="value">Value</option>
                  <option value="impact">Last Yr Impact</option>
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => patchUi({ sortDesc: !sortDesc })}
                  title="Toggle sort direction"
                >
                  {sortDesc ? 'Desc ▼' : 'Asc ▲'}
                </button>
              </div>
            </div>
          </details>
        </div>

        <div className="fa-filter-chips">
          {buyoutCount > 0 && (
            <div className="fa-seg-group" role="group" aria-label="Player source">
              {(
                [
                  ['all', `All (${entries.length})`],
                  ['free', `Free (${entries.length - buyoutCount})`],
                  ['buyout', `Buyouts (${buyoutCount})`],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`fa-chip${source === val ? ' active' : ''}`}
                  aria-pressed={source === val}
                  onClick={() => patchUi({ source: val })}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className={`fa-chip${affordableOnly ? ' active' : ''}`}
            aria-pressed={affordableOnly}
            onClick={() => patchUi({ affordableOnly: !affordableOnly })}
          >
            Affordable
          </button>
          <button
            type="button"
            className="fa-chip fa-sort-chip"
            onClick={() => patchUi({ sortDesc: !sortDesc })}
            title="Toggle sort direction"
          >
            Sort: {SORT_LABELS[sortBy]} {sortDesc ? '▼' : '▲'}
          </button>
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
                <th className="num sortable" onClick={() => handleSortHeader('impact')}>
                  Last Yr{sortIndicator('impact')}
                </th>
                <th className="num sortable" onClick={() => handleSortHeader('value')}>
                  Val{sortIndicator('value')}
                </th>
                <th>Skills</th>
                <th className="num sortable" onClick={() => handleSortHeader('ask')}>
                  Asking{sortIndicator('ask')}
                </th>
                <th title="Sign · Cart · Promise · Compare">Actions</th>
              </tr>
            </thead>
            <tbody>
              {freeAgents.length === 0 ? (
                <tr>
                  <td colSpan={12} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                    No free agents match the current filters.
                  </td>
                </tr>
              ) : (
                shown.map(({ entry, player: p, demand, value, affordable, metrics, request, odds }) => {
                  const buyout = entry.kind !== 'free';
                  const hardCapBlocked = capType === 'hard' && !affordable;
                  const imp = shownImpacts.get(p.pid);
                  const inCart = cartSet.has(p.pid);
                  const promised = promisedSet.has(p.pid);
                  const reqLabel = requestBadgeText(request);
                  return (
                    <tr key={p.pid}>
                      <td className="sticky-col">
                        <div className="cell-inline" style={{ gap: 8 }}>
                          <PlayerAvatar avatar={p.avatar} size={28} />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <div className="cell-inline" style={{ gap: 4 }}>
                              <button
                                className="player-link"
                                data-pid={p.pid}
                                onClick={() => (entry.kind === 'abroad' ? setReportPid(p.pid) : onSelectPlayer(p.pid))}
                              >
                                {p.ign}
                              </button>
                              {onQuickScoutPlayer && entry.kind !== 'abroad' && (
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
                              <Who player={p} />
                              {buyout && <BuyoutMark entry={entry} />}
                              <HabitMark state={state} player={p} />
                            </div>
                            <span className="market-line">{marketLine(state, p)}</span>
                            <div className="row-wrap" style={{ gap: 4 }}>
                              {imp && imp.ovrDelta > 0 && (
                                <span className="badge" style={{ fontSize: 9.5, background: 'var(--row-success)', color: 'var(--accent-green)' }}>
                                  +{imp.ovrDelta} OVR{imp.rankDelta > 0 ? ` · #${imp.projectedRank}` : ''}
                                </span>
                              )}
                              {reqLabel && (
                                <span className="badge" style={{ fontSize: 9.5, background: 'var(--row-warning)', color: 'var(--accent-amber)' }}>
                                  {reqLabel}
                                </span>
                              )}
                              {odds && odds.chance < 100 && (
                                <span
                                  className="badge"
                                  title={odds.reasons.join(' · ')}
                                  style={{ fontSize: 9.5, background: 'var(--row-danger)', color: 'var(--accent-red)' }}
                                >
                                  {odds.chance}% odds
                                </span>
                              )}
                              {wanted(p.pid) && <span className="preview-sub">{wanted(p.pid)}</span>}
                            </div>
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
                        <div className="preview-sub">{styleName(p)}</div>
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
                      <td className="num" style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>
                        {metrics ? (
                          <div>
                            <div style={{ fontWeight: 700 }}>
                              {metrics.gp} GP · {metrics.kda} KDA
                            </div>
                            <div className="preview-sub">
                              {metrics.impact !== undefined && (
                                <span className={getRatingColor(metrics.impact >= 110 ? 75 : metrics.impact >= 100 ? 62 : metrics.impact >= 92 ? 50 : 38)}>
                                  {metrics.impact} Imp
                                </span>
                              )}
                              {metrics.impact !== undefined ? ' · ' : ''}
                              {metrics.dpm} DPM
                            </div>
                          </div>
                        ) : (
                          <span className="preview-sub">—</span>
                        )}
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
                        {buyout && <div>{formatMoney(entry.fee)} fee +</div>}
                        <div>{formatMoney(demand.amount)} / {demand.years}yr</div>
                        {(() => {
                          if (buyout) return null;
                          const rel = suggestSalaryRelief(state, demand.amount, { replaceRoles: [p.role] });
                          if (rel.need <= 0) return null;
                          return (
                            <div
                              style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--accent-red)' }}
                              title={
                                rel.singles.length > 0
                                  ? `Trade: ${rel.singles.slice(0, 2).map((s) => `${s.player.ign} (${formatMoney(s.salary)})`).join(' or ')}`
                                  : undefined
                              }
                            >
                              Need +{formatMoney(rel.need)}
                            </div>
                          );
                        })()}
                      </td>
                      <td>
                        {buyout ? (
                          <div className="fa-actions-row">
                            <button
                              type="button"
                              className="btn btn-sm btn-success"
                              disabled={Boolean(entry.problem)}
                              title={entry.problem ?? `Buy out ${p.ign} for ${formatMoney(entry.fee)}`}
                              onClick={() => buyOutEntry(entry)}
                            >
                              <UserPlus size={12} />
                              Buy out
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm fa-icon-btn"
                              aria-label={`Scouting report on ${p.ign}`}
                              title="Scouting report"
                              onClick={() => setReportPid(p.pid)}
                            >
                              <Binoculars size={13} />
                            </button>
                          </div>
                        ) : (
                        <div className="fa-actions-row">
                          <button
                            type="button"
                            className="btn btn-sm btn-success"
                            disabled={fa ? !dailyCheck.ok : false}
                            onClick={() => handleSign(p, demand.amount, demand.years, false)}
                            title={
                              fa && !dailyCheck.ok
                                ? dailyCheck.reason
                                : hardCapBlocked
                                  ? 'Exceeds Hard Salary Cap'
                                  : `Sign ${p.ign} for ${formatMoney(demand.amount)}/yr`
                            }
                          >
                            <UserPlus size={12} />
                            Sign
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm fa-icon-btn${inCart ? ' btn-primary' : ''}`}
                            aria-pressed={inCart}
                            aria-label={inCart ? `Remove ${p.ign} from cart` : `Add ${p.ign} to cart`}
                            onClick={() => toggleCart(p.pid)}
                            title={inCart ? 'Remove from signing cart' : 'Add to signing cart'}
                          >
                            <ShoppingBag size={13} />
                          </button>
                          {fa && onMakePromise && (
                            <button
                              type="button"
                              className={`btn btn-sm fa-icon-btn${promised ? ' btn-primary' : ''}`}
                              aria-pressed={promised}
                              aria-label={promised ? `Withdraw promise to ${p.ign}` : `Make verbal promise to ${p.ign}`}
                              onClick={() => handlePromiseToggle(p)}
                              title={promised ? 'Withdraw verbal promise (-10 FA Trust)' : 'Make verbal promise (not guaranteed)'}
                            >
                              <Handshake size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm fa-icon-btn"
                            aria-label={`Scouting report on ${p.ign}`}
                            title="Scouting report"
                            onClick={() => setReportPid(p.pid)}
                          >
                            <Binoculars size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm fa-icon-btn"
                            aria-label={`Compare ${p.ign} with your ${p.role}`}
                            onClick={() => setComparePid(p.pid)}
                            title={`Compare with your ${p.role}`}
                          >
                            <Scale size={13} />
                          </button>
                        </div>
                        )}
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
      <div className="mobile-only-cards card player-lines fa-mobile-list">
        <div className="roster-cols-head fa-cols-head">
          {(['Price', 'Form', 'Value'] as const).map((name) => (
            <button key={name} type="button" className={`btn btn-sm${columns === name ? ' btn-primary' : ''}`} aria-pressed={columns === name} onClick={() => setColumns(name)}>
              {name}
            </button>
          ))}
          <span className="roster-cols">
            {columns === 'Price' ? (
              <>
                <button
                  type="button"
                  className={`fa-head-sort${sortBy === 'ask' ? ' active' : ''}`}
                  onClick={() => handleSortHeader('ask')}
                >
                  ASK{sortBy === 'ask' ? (sortDesc ? '▼' : '▲') : ''}
                </button>
                <span>{showBuyoutFeeCol ? 'FEE/%' : 'ODDS'}</span>
                <button
                  type="button"
                  className={`fa-head-sort${sortBy === 'value' ? ' active' : ''}`}
                  onClick={() => handleSortHeader('value')}
                >
                  VAL{sortBy === 'value' ? (sortDesc ? '▼' : '▲') : ''}
                </button>
              </>
            ) : columns === 'Form' ? (
              <>
                <span>KDA</span>
                <button
                  type="button"
                  className={`fa-head-sort${sortBy === 'impact' ? ' active' : ''}`}
                  onClick={() => handleSortHeader('impact')}
                >
                  IMP{sortBy === 'impact' ? (sortDesc ? '▼' : '▲') : ''}
                </button>
                <span>DPM</span>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`fa-head-sort${sortBy === 'value' ? ' active' : ''}`}
                  onClick={() => handleSortHeader('value')}
                >
                  VAL{sortBy === 'value' ? (sortDesc ? '▼' : '▲') : ''}
                </button>
                <span>ΔOVR</span>
                <button
                  type="button"
                  className={`fa-head-sort${sortBy === 'age' ? ' active' : ''}`}
                  onClick={() => handleSortHeader('age')}
                >
                  AGE{sortBy === 'age' ? (sortDesc ? '▼' : '▲') : ''}
                </button>
              </>
            )}
          </span>
          <button
            type="button"
            className={`roster-ovr-head fa-head-sort${sortBy === 'ovr' ? ' active' : ''}`}
            onClick={() => handleSortHeader('ovr')}
          >
            OVR{sortBy === 'ovr' ? (sortDesc ? '▼' : '▲') : ''}
          </button>
        </div>
        {freeAgents.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
            No free agents match the current filters.
          </div>
        ) : (
          shown.map(({ entry, player: p, demand, value, affordable, metrics, request, odds }) => {
            const buyout = entry.kind !== 'free';
            const hardCapBlocked = capType === 'hard' && !affordable;
            const starterOvr = starterOvrByRole.get(p.role);
            const roleDelta = starterOvr !== undefined ? p.ratings.ovr - starterOvr : undefined;
            const inCart = cartSet.has(p.pid);
            const promised = promisedSet.has(p.pid);
            const reqLabel = requestBadgeText(request);
            const wantedText = wanted(p.pid);
            return (
              <PlayerLine
                key={p.pid}
                className="fa-mobile-row"
                player={p}
                marks={
                  <>
                    <RegionPill region={p.region} />
                    {roleDelta !== undefined && roleDelta > 0 && (
                      <span className="fa-delta-pill">+{roleDelta}</span>
                    )}
                  </>
                }
                sub=""
                facts={
                  <span className="fa-row-meta">
                    {buyout && <BuyoutMark entry={entry} />}
                    {p.fromAbroad && (
                      <span className="player-mark blue">INTL · {p.fromAbroad.league}</span>
                    )}
                    {!unlimitedImports && userTeam && !isResident(p, userTeam) && (
                      <span className="player-mark amber">IMP</span>
                    )}
                    {hardCapBlocked && <span className="player-mark red">over cap</span>}
                    {metrics ? (
                      <span className="fa-meta-stat">
                        {metrics.gp} GP · {metrics.kda} KDA
                        {metrics.impact !== undefined ? ` · ${metrics.impact} Imp` : ''}
                      </span>
                    ) : (
                      <span className="fa-meta-stat">{ARCHETYPE_LABELS[p.archetype]}</span>
                    )}
                    <span className="fa-meta-stat">{styleName(p)}</span>
                    {p.skills.slice(0, 3).map((sk) => (
                      <span
                        key={sk}
                        className="fa-mini-skill"
                        title={`${SKILL_BADGE_INFO[sk].name}: ${SKILL_BADGE_INFO[sk].desc}`}
                      >
                        {sk}
                      </span>
                    ))}
                    <HabitMark state={state} player={p} />
                    {reqLabel && <span className="player-mark amber">{reqLabel}</span>}
                    {wantedText && <span className="fa-meta-wanted">{wantedText}</span>}
                  </span>
                }
                stats={
                  <span className="roster-cols">
                    {columns === 'Price' ? (
                      <>
                        <span className="fa-col-cell">
                          <span>{formatMoney(demand.amount)}</span>
                          <span className="fa-col-sub">{demand.years}yr</span>
                        </span>
                        <span className="fa-col-cell">
                          {buyout ? (
                            <>
                              <span className="fa-val-amber">{formatMoney(entry.fee)}</span>
                              <span className="fa-col-sub">fee</span>
                            </>
                          ) : odds ? (
                            <>
                              <span
                                className={
                                  odds.chance >= 70
                                    ? 'fa-val-green'
                                    : odds.chance >= 40
                                      ? 'fa-val-amber'
                                      : 'fa-val-red'
                                }
                              >
                                {odds.chance}%
                              </span>
                              <span className="fa-col-sub">odds</span>
                            </>
                          ) : (
                            <span>—</span>
                          )}
                        </span>
                        <span className="fa-col-cell">
                          <span>{value.toFixed(1)}</span>
                        </span>
                      </>
                    ) : columns === 'Form' ? (
                      <>
                        <span className="fa-col-cell">
                          <span>{metrics?.kda ?? '—'}</span>
                          {metrics && <span className="fa-col-sub">{metrics.gp}gp</span>}
                        </span>
                        <span className="fa-col-cell">
                          <span>{metrics?.impact ?? '—'}</span>
                        </span>
                        <span className="fa-col-cell">
                          <span>{metrics?.dpm ?? '—'}</span>
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="fa-col-cell">
                          <span>{value.toFixed(1)}</span>
                        </span>
                        <span className="fa-col-cell">
                          {roleDelta === undefined ? (
                            <span className="fa-col-sub">—</span>
                          ) : (
                            <span
                              className={
                                roleDelta > 0
                                  ? 'fa-val-green'
                                  : roleDelta < 0
                                    ? 'fa-val-red'
                                    : 'fa-col-sub'
                              }
                            >
                              {roleDelta > 0 ? `+${roleDelta}` : roleDelta}
                            </span>
                          )}
                        </span>
                        <span className="fa-col-cell">
                          <span>{p.age}</span>
                        </span>
                      </>
                    )}
                  </span>
                }
                right={
                  <>
                    <strong style={{ color: getRatingColor(p.ratings.ovr) }}>{p.ratings.ovr}</strong>
                    <span className="preview-sub">{potText(state, p)}</span>
                  </>
                }
              >
                <div className="row-wrap" style={{ gap: 6, marginBottom: 2 }}>
                  <Who player={p} />
                </div>
                <span className="market-line">{marketLine(state, p)}</span>
                <div className="row-wrap" style={{ gap: 6, fontSize: 12 }}>
                  <ArchetypeBadge archetype={p.archetype} compact />
                  <span className="preview-sub">{p.region}</span>
                  {reqLabel && (
                    <span className="badge" style={{ fontSize: 10.5, background: 'var(--row-warning)', color: 'var(--accent-amber)' }}>
                      {reqLabel}
                    </span>
                  )}
                  {odds && odds.chance < 100 && (
                    <span className="badge" style={{ fontSize: 10.5, background: 'var(--row-danger)', color: 'var(--accent-red)' }}>
                      {odds.chance}% odds
                    </span>
                  )}
                  {(() => {
                    if (buyout) return null;
                    const rel = suggestSalaryRelief(state, demand.amount, { replaceRoles: [p.role] });
                    if (rel.need <= 0) return null;
                    return (
                      <span className="badge" style={{ fontSize: 10.5, background: 'var(--row-danger)', color: 'var(--accent-red)' }}>
                        Need +{formatMoney(rel.need)}
                      </span>
                    );
                  })()}
                </div>

                {metrics && (
                  <div
                    style={{
                      marginTop: 8,
                      padding: '6px 9px',
                      borderRadius: 'var(--radius)',
                      backgroundColor: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border)',
                      fontSize: 12,
                    }}
                  >
                    <strong>S{metrics.season} ({metrics.gp} GP):</strong> {metrics.wins}–{metrics.losses} ·{' '}
                    {metrics.kda} KDA · {metrics.dpm} DPM · {metrics.csm} CS/m
                    {metrics.impact !== undefined && ` · ${metrics.impact} Imp`}
                  </div>
                )}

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

                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%', minHeight: 44, marginTop: 10 }}
                  onClick={() => setReportPid(p.pid)}
                >
                  <Binoculars size={14} />
                  Scouting report
                </button>
                {buyout ? (
                  <>
                    <p style={{ margin: '10px 0 0', fontSize: 13 }}>
                      {formatMoney(entry.fee)} fee, then {formatMoney(demand.amount)}/yr for {demand.years}yr.
                      {entry.problem && <span className="preview-sub"> {entry.problem}</span>}
                    </p>
                    <button
                      type="button"
                      className="btn btn-success"
                      style={{ width: '100%', minHeight: 44, marginTop: 8 }}
                      disabled={Boolean(entry.problem)}
                      onClick={() => buyOutEntry(entry)}
                    >
                      <UserPlus size={14} />
                      Buy out
                    </button>
                  </>
                ) : (
                  <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 8,
                    marginTop: 10,
                  }}
                >
                  <button
                    className={`btn ${inCart ? 'btn-primary' : ''}`}
                    style={{ width: '100%', minHeight: 44 }}
                    onClick={() => toggleCart(p.pid)}
                  >
                    <ShoppingBag size={14} />
                    {inCart ? 'In Cart' : '+ Cart'}
                  </button>
                  <button
                    className="btn btn-success"
                    style={{ width: '100%', minHeight: 44 }}
                    disabled={fa ? !dailyCheck.ok : false}
                    onClick={() => handleSign(p, demand.amount, demand.years, false)}
                  >
                    <UserPlus size={14} />
                    Sign
                  </button>
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: fa && onMakePromise ? '1fr 1fr' : '1fr',
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  {fa && onMakePromise && (
                    <button
                      type="button"
                      className={`btn ${promised ? 'btn-primary' : ''}`}
                      style={{ width: '100%', minHeight: 44 }}
                      onClick={() => handlePromiseToggle(p)}
                    >
                      <Handshake size={14} />
                      {promised ? 'Promised' : 'Promise'}
                    </button>
                  )}
                  <button
                    className="btn"
                    style={{ width: '100%', minHeight: 44 }}
                    onClick={() => setComparePid(p.pid)}
                  >
                    <Scale size={14} />
                    Compare
                  </button>
                </div>
                  </>
                )}
                {entry.kind !== 'abroad' && (
                  <button
                    type="button"
                    className="btn"
                    data-hover-pid={p.pid}
                    style={{ width: '100%', minHeight: 44, marginTop: 8 }}
                    onClick={() => onSelectPlayer(p.pid)}
                  >
                    Full page
                  </button>
                )}
              </PlayerLine>
            );
          })
        )}
      </div>

      {more}

      {onScout && (
        <ScoutReportModal
          state={state}
          pid={reportPid}
          onScout={onScout}
          onClose={() => setReportPid(null)}
          onSelectPlayer={onSelectPlayer}
        />
      )}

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
