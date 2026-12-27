import { ImpactSummary, summarizeImpact } from '../engine/impact';
import React, { useMemo, useState } from 'react';
import { Plus, Scale, Search, Sparkles, X } from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { AdvancedMetrics, computeAdvancedMetrics } from '../engine/analytics';
import { computeLiveAwardRaces } from '../engine/awards';
import { calcPlayerValue, RATING_GROUPS } from '../engine/ratings';
import { ArchetypeBadge } from '../components/ArchetypeBadge';
import { ARCHETYPE_LABELS, LeagueState, Player, Role } from '../types';
import {
  aggregateStats,
  formatKda,
  formatMoney,
  formatPct,
  formatSigned,
  getRatingColor,
  getRoleColor,
} from '../utils/format';
import { potMid, potText } from '../engine/scouting';

export interface CompareViewProps {
  state: LeagueState;
  initialPids: number[];
  onUpdatePids: (pids: number[]) => void;
  onSelectPlayer: (pid: number) => void;
}

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

function getRatingHex(val: number): string {
  if (val > 100) return '#a855f7';
  if (val >= 85) return '#f59e0b';
  if (val >= 70) return '#22c55e';
  if (val >= 55) return '#3b82f6';
  if (val >= 40) return '#94a3b8';
  return '#ef4444';
}

interface CompareRowDef {
  key: string;
  label: string;
  lowerIsBetter?: boolean;
  getCell: (p: Player, stat: PlayerComputedStats) => {
    num: number | null;
    display: React.ReactNode;
  };
}

interface PlayerComputedStats {
  gp: number;
  winPct: number | null;
  kdaNum: number | null;
  kdaStr: string;
  kpg: number | null;
  dpg: number | null;
  apg: number | null;
  dpm: number | null;
  dmgPct: number | null;
  csm: number | null;
  gd15: number | null;
  csd15: number | null;
  kp: number | null;
  visPg: number | null;
  adv: AdvancedMetrics;
  impact?: ImpactSummary;
}

export function CompareView({
  state,
  initialPids,
  onUpdatePids,
  onSelectPlayer,
}: CompareViewProps) {
  const [statScope, setStatScope] = useState<'season' | 'career'>('season');
  const [searchQuery, setSearchQuery] = useState('');

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );

  const playerMap = useMemo(
    () => new Map(state.players.map((p) => [p.pid, p])),
    [state.players]
  );

  // Clean up initialPids to valid unique players up to 4
  const selectedPlayers = useMemo(() => {
    const seen = new Set<number>();
    const list: Player[] = [];
    for (const pid of initialPids) {
      if (seen.has(pid)) continue;
      const p = playerMap.get(pid);
      if (p) {
        seen.add(pid);
        list.push(p);
      }
      if (list.length >= 4) break;
    }
    return list;
  }, [initialPids, playerMap]);

  const selectedSet = useMemo(
    () => new Set(selectedPlayers.map((p) => p.pid)),
    [selectedPlayers]
  );

  const availablePlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...state.players]
      .filter((p) => !selectedSet.has(p.pid))
      .filter((p) => {
        if (!q) return true;
        const team = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
        const hay = `${p.ign} ${p.firstName} ${p.lastName} ${p.role} ${team?.abbrev ?? ''} ${team?.name ?? ''}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        // Active players above retired, then highest OVR
        const aRet = a.tid === -2 ? 1 : 0;
        const bRet = b.tid === -2 ? 1 : 0;
        if (aRet !== bRet) return aRet - bRet;
        return b.ratings.ovr - a.ratings.ovr;
      });
  }, [state.players, selectedSet, searchQuery, teamMap]);

  const handleAddPlayer = (pid: number) => {
    if (selectedPlayers.length >= 4 || selectedSet.has(pid)) return;
    onUpdatePids([...selectedPlayers.map((p) => p.pid), pid]);
  };

  const handleRemovePlayer = (pid: number) => {
    onUpdatePids(selectedPlayers.filter((p) => p.pid !== pid).map((p) => p.pid));
  };

  const handlePresetTopMvps = () => {
    const picks: number[] = [];
    const pushUnique = (pid?: number) => {
      if (pid === undefined || picks.includes(pid) || !playerMap.has(pid)) return;
      picks.push(pid);
    };

    // 1. Live season MVP candidates
    const races = computeLiveAwardRaces(state);
    for (const r of races.mvpRace) {
      pushUnique(r.pid);
      if (picks.length >= 4) break;
    }

    // 2. Past season MVPs if still < 4
    if (picks.length < 4) {
      for (const aw of [...state.awards].reverse()) {
        pushUnique(aw.mvp?.pid);
        pushUnique(aw.finalsMvp?.pid);
        if (picks.length >= 4) break;
      }
    }

    // 3. Fallback to highest-OVR active players if preseason / early season
    if (picks.length < 4) {
      const topActive = [...state.players]
        .filter((p) => p.tid !== -2)
        .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
      for (const p of topActive) {
        pushUnique(p.pid);
        if (picks.length >= 4) break;
      }
    }

    onUpdatePids(picks.slice(0, 4));
  };

  // Precompute stats per selected player for the selected scope
  const computedByPid = useMemo(() => {
    const out = new Map<number, PlayerComputedStats>();
    for (const p of selectedPlayers) {
      const lines =
        statScope === 'season'
          ? (() => {
              const reg = p.stats.filter(
                (s) => s.season === state.season && !s.playoffs && s.gp > 0
              );
              return reg.length > 0
                ? reg
                : p.stats.filter((s) => s.season === state.season && s.gp > 0);
            })()
          : p.stats.filter((s) => s.gp > 0);

      const agg = aggregateStats(lines);
      const adv = computeAdvancedMetrics(p, lines, p.stats);
      const impact = summarizeImpact(lines);
      if (agg.gp <= 0) {
        out.set(p.pid, {
          gp: 0,
          winPct: null,
          kdaNum: null,
          kdaStr: '—',
          kpg: null,
          dpg: null,
          apg: null,
          dpm: null,
          dmgPct: null,
          csm: null,
          gd15: null,
          csd15: null,
          kp: null,
          visPg: null,
          adv,
        });
        continue;
      }

      const rawGd15Sum = lines.reduce((sum, l) => sum + l.goldDiff15, 0);
      const rawCsd15Sum = lines.reduce((sum, l) => sum + l.csDiff15, 0);

      out.set(p.pid, {
        gp: agg.gp,
        winPct: agg.wins / agg.gp,
        kdaNum: agg.kda,
        kdaStr: formatKda(agg.kills, agg.deaths, agg.assists),
        kpg: agg.kills / agg.gp,
        dpg: agg.deaths / agg.gp,
        apg: agg.assists / agg.gp,
        dpm: agg.dpm,
        dmgPct: agg.damageShare,
        csm: agg.csm,
        gd15: rawGd15Sum / agg.gp,
        csd15: rawCsd15Sum / agg.gp,
        kp: agg.kp,
        visPg: agg.visionScore / agg.gp,
        adv,
      });
    }
    return out;
  }, [selectedPlayers, statScope, state.season]);

  const overviewRows: CompareRowDef[] = [
    {
      key: 'ovr',
      label: 'OVR',
      getCell: (p) => ({
        num: p.ratings.ovr,
        display: (
          <span
            className={`ovr-pill ${p.ratings.ovr > 100 ? 'ovr-transcendent' : ''}`}
            style={
              p.ratings.ovr > 100
                ? undefined
                : { background: 'var(--bg-surface-alt)', color: getRatingHex(p.ratings.ovr) }
            }
          >
            {p.ratings.ovr}
          </span>
        ),
      }),
    },
    {
      key: 'pot',
      label: 'POT',
      getCell: (p) => ({
        num: p.ratings.pot,
        display: (
          <span
            className={`ovr-pill ${potMid(state, p) > 100 ? 'ovr-transcendent' : ''}`}
            style={
              potMid(state, p) > 100
                ? undefined
                : { background: 'var(--bg-surface-alt)', color: getRatingHex(Math.round(potMid(state, p))) }
            }
          >
            {potText(state, p)}
          </span>
        ),
      }),
    },
    {
      key: 'peakOvr',
      label: 'Peak OVR',
      getCell: (p) => ({
        num: p.peakOvr,
        display: <strong>{p.peakOvr}</strong>,
      }),
    },
    {
      key: 'value',
      label: 'Trade Value',
      getCell: (p) => {
        const val = calcPlayerValue(p);
        return { num: val, display: val.toFixed(1) };
      },
    },
    {
      key: 'awards',
      label: 'Awards Count',
      getCell: (p) => ({
        num: p.awards.length,
        display: p.awards.length,
      }),
    },
  ];

  const performanceRows: CompareRowDef[] = [
    {
      key: 'gp',
      label: 'GP',
      getCell: (_p, s) => ({ num: s.gp > 0 ? s.gp : null, display: s.gp || '—' }),
    },
    {
      key: 'winPct',
      label: 'Win%',
      getCell: (_p, s) => ({
        num: s.winPct,
        display: s.winPct !== null ? formatPct(s.winPct) : '—',
      }),
    },
    {
      key: 'kda',
      label: 'KDA',
      getCell: (_p, s) => ({
        num: s.kdaNum,
        display: (
          <span>
            <strong>{s.kdaStr}</strong> KDA
            {s.kpg !== null && s.dpg !== null && s.apg !== null && (
              <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>
                {s.kpg.toFixed(1)} / {s.dpg.toFixed(1)} / {s.apg.toFixed(1)} K/D/A per game
              </span>
            )}
          </span>
        ),
      }),
    },
    {
      key: 'kpg',
      label: 'Kills / G',
      getCell: (_p, s) => ({
        num: s.kpg,
        display: s.kpg !== null ? s.kpg.toFixed(1) : '—',
      }),
    },
    {
      key: 'dpg',
      label: 'Deaths / G',
      lowerIsBetter: true,
      getCell: (_p, s) => ({
        num: s.dpg,
        display: s.dpg !== null ? s.dpg.toFixed(1) : '—',
      }),
    },
    {
      key: 'apg',
      label: 'Assists / G',
      getCell: (_p, s) => ({
        num: s.apg,
        display: s.apg !== null ? s.apg.toFixed(1) : '—',
      }),
    },
    {
      key: 'dpm',
      label: 'DPM',
      getCell: (_p, s) => ({
        num: s.dpm,
        display: s.dpm !== null ? Math.round(s.dpm) : '—',
      }),
    },
    {
      key: 'dmgPct',
      label: 'DMG%',
      getCell: (_p, s) => ({
        num: s.dmgPct,
        display: s.dmgPct !== null ? formatPct(s.dmgPct) : '—',
      }),
    },
    {
      key: 'csm',
      label: 'CS / m',
      getCell: (_p, s) => ({
        num: s.csm,
        display: s.csm !== null ? s.csm.toFixed(1) : '—',
      }),
    },
    {
      key: 'gd15',
      label: 'GD@15',
      getCell: (_p, s) => ({
        num: s.gd15,
        display: s.gd15 !== null ? formatSigned(s.gd15, 0) : '—',
      }),
    },
    {
      key: 'csd15',
      label: 'CSD@15',
      getCell: (_p, s) => ({
        num: s.csd15,
        display: s.csd15 !== null ? formatSigned(s.csd15, 1) : '—',
      }),
    },
    {
      key: 'kp',
      label: 'KP%',
      getCell: (_p, s) => ({
        num: s.kp,
        display: s.kp !== null ? formatPct(s.kp) : '—',
      }),
    },
    {
      key: 'vision',
      label: 'Vision / G',
      getCell: (_p, s) => ({
        num: s.visPg,
        display: s.visPg !== null ? s.visPg.toFixed(1) : '—',
      }),
    },
  ];

  const advancedRows: CompareRowDef[] = [
    {
      key: 'impact',
      label: 'Impact',
      getCell: (_p, s) => ({
        num: s.impact ? s.impact.impact : null,
        display: s.impact ? <strong>{s.impact.impact.toFixed(1)}</strong> : '—',
      }),
    },
    {
      key: 'laningImpact',
      label: 'Laning',
      getCell: (_p, s) => ({
        num: s.impact ? s.impact.laning : null,
        display: s.impact ? s.impact.laning.toFixed(0) : '—',
      }),
    },
    {
      key: 'fightingImpact',
      label: 'Fighting',
      getCell: (_p, s) => ({
        num: s.impact ? s.impact.fighting : null,
        display: s.impact ? s.impact.fighting.toFixed(0) : '—',
      }),
    },
    {
      key: 'visionImpact',
      label: 'Vision',
      getCell: (_p, s) => ({
        num: s.impact ? s.impact.vision : null,
        display: s.impact ? s.impact.vision.toFixed(0) : '—',
      }),
    },
    {
      key: 'winsAdded',
      label: 'Wins Added',
      getCell: (_p, s) => ({
        num: s.impact ? s.impact.winsAdded : null,
        display: s.impact ? formatSigned(s.impact.winsAdded, 1) : '—',
      }),
    },
    {
      key: 'consistency',
      label: 'Consistency',
      getCell: (_p, s) => ({
        num: s.impact ? s.impact.consistency : null,
        display: s.impact ? formatPct(s.impact.consistency) : '—',
      }),
    },
    {
      key: 'laneRating',
      label: 'Lane Rating',
      getCell: (_p, s) => ({
        num: s.adv.gp > 0 ? s.adv.laneRating : null,
        display:
          s.adv.gp > 0 ? (
            <span className={getRatingColor(s.adv.laneRating)}>
              {s.adv.laneRating.toFixed(1)}
            </span>
          ) : (
            '—'
          ),
      }),
    },
    {
      key: 'teamfightRating',
      label: 'Teamfight Rating',
      getCell: (_p, s) => ({
        num: s.adv.gp > 0 ? s.adv.teamfightRating : null,
        display:
          s.adv.gp > 0 ? (
            <span className={getRatingColor(s.adv.teamfightRating)}>
              {s.adv.teamfightRating.toFixed(1)}
            </span>
          ) : (
            '—'
          ),
      }),
    },
    {
      key: 'dmgPerGold',
      label: 'DMG / Gold',
      getCell: (_p, s) => ({
        num: s.adv.gp > 0 ? s.adv.dmgPerGold : null,
        display: s.adv.gp > 0 ? s.adv.dmgPerGold.toFixed(2) : '—',
      }),
    },
    {
      key: 'killShare',
      label: 'Kill Share',
      getCell: (_p, s) => ({
        num: s.adv.gp > 0 ? s.adv.killShare : null,
        display: s.adv.gp > 0 ? formatPct(s.adv.killShare) : '—',
      }),
    },
    {
      key: 'soloKillRate',
      label: 'Solo Kills / G',
      getCell: (_p, s) => ({
        num: s.adv.gp > 0 ? s.adv.soloKillRate : null,
        display: s.adv.gp > 0 ? s.adv.soloKillRate.toFixed(2) : '—',
      }),
    },
    {
      key: 'firstBloodRate',
      label: 'First Blood %',
      getCell: (_p, s) => ({
        num: s.adv.gp > 0 ? s.adv.firstBloodRate : null,
        display: s.adv.gp > 0 ? formatPct(s.adv.firstBloodRate) : '—',
      }),
    },
  ];

  const renderSectionRows = (rows: CompareRowDef[]) => {
    const canHighlight = selectedPlayers.length >= 2;
    return rows.map((row) => {
      const cells = selectedPlayers.map((p) => {
        const st = computedByPid.get(p.pid)!;
        return row.getCell(p, st);
      });

      const validNums = cells
        .map((c) => c.num)
        .filter((n): n is number => n !== null && Number.isFinite(n));
      const minVal = validNums.length >= 2 ? Math.min(...validNums) : null;
      const maxVal = validNums.length >= 2 ? Math.max(...validNums) : null;
      const hasSpread =
        canHighlight && minVal !== null && maxVal !== null && maxVal > minVal;

      return (
        <tr key={row.key}>
          <td className="sticky-col" style={{ fontWeight: 600 }}>
            {row.label}
          </td>
          {cells.map((cell, idx) => {
            const p = selectedPlayers[idx];
            let isBest = false;
            let isWorst = false;
            if (hasSpread && cell.num !== null && minVal !== null && maxVal !== null) {
              isBest = row.lowerIsBetter ? cell.num === minVal : cell.num === maxVal;
              isWorst = row.lowerIsBetter ? cell.num === maxVal : cell.num === minVal;
            }
            const cls = `num ${isBest ? 'row-success' : isWorst ? 'row-danger' : ''}`;
            const bgStyle: React.CSSProperties | undefined = isBest
              ? { background: 'var(--row-success)', fontWeight: 700 }
              : isWorst
                ? { background: 'var(--row-danger)' }
                : undefined;
            return (
              <td key={p.pid} className={cls} style={bgStyle}>
                {cell.display}
              </td>
            );
          })}
        </tr>
      );
    });
  };

  return (
    <div className="stack">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Scale size={20} />
            Compare Players
          </h1>
          <p className="page-subtitle">
            Side-by-side ratings, bio, and statistical comparison for 2 to 4 players.
          </p>
        </div>

        <div className="row-wrap">
          <button
            type="button"
            className={`btn btn-sm ${statScope === 'season' ? 'btn-primary' : ''}`}
            onClick={() => setStatScope('season')}
          >
            Current Season (S{state.season})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${statScope === 'career' ? 'btn-primary' : ''}`}
            onClick={() => setStatScope('career')}
          >
            Career Totals
          </button>
        </div>
      </div>

      {/* Top Selector Bar */}
      <div className="card stack" style={{ gap: 10 }}>
        <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
          <div className="row-wrap" style={{ flex: 1, minWidth: 240 }}>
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
                className="input"
                type="text"
                placeholder="Filter players..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: '100%', paddingLeft: 30 }}
                disabled={selectedPlayers.length >= 4}
              />
            </div>

            <select
              className="select"
              value=""
              disabled={selectedPlayers.length >= 4 || availablePlayers.length === 0}
              onChange={(e) => {
                const pid = Number(e.target.value);
                if (!Number.isNaN(pid)) {
                  handleAddPlayer(pid);
                  setSearchQuery('');
                }
              }}
              style={{ flex: '1 1 220px', maxWidth: 340 }}
            >
              <option value="">
                {selectedPlayers.length >= 4
                  ? 'Max 4 players selected'
                  : `+ Add player (${availablePlayers.length} available)...`}
              </option>
              {availablePlayers.slice(0, 120).map((p) => {
                const tm = p.tid >= 0 ? teamMap.get(p.tid)?.abbrev : p.tid === -1 ? 'FA' : p.tid === -3 ? 'ACA' : p.tid === -4 ? 'ABR' : 'RET';
                return (
                  <option key={p.pid} value={p.pid}>
                    {p.ign} ({p.role} · {p.ratings.ovr} OVR · {tm})
                  </option>
                );
              })}
            </select>

            {availablePlayers.length > 0 && selectedPlayers.length < 4 && searchQuery.trim() !== '' && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  handleAddPlayer(availablePlayers[0].pid);
                  setSearchQuery('');
                }}
              >
                <Plus size={14} />
                Add {availablePlayers[0].ign}
              </button>
            )}
          </div>

          <div className="row-wrap">
            {selectedPlayers.length < 2 && (
              <button
                type="button"
                className="btn btn-sm btn-success"
                onClick={handlePresetTopMvps}
              >
                <Sparkles size={14} />
                Compare Top MVPs
              </button>
            )}
            {selectedPlayers.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onUpdatePids([])}
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Selected Player Chips */}
        {selectedPlayers.length > 0 && (
          <div className="row-wrap" style={{ gap: 8 }}>
            {selectedPlayers.map((p) => {
              const tm = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
              return (
                <div
                  key={p.pid}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 8px',
                    borderRadius: 'var(--radius)',
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-surface-alt)',
                    fontSize: 12.5,
                  }}
                >
                  <span
                    className={`badge role-badge ${getRoleColor(p.role)}`}
                    style={{ background: ROLE_BG[p.role], minWidth: 30, fontSize: 10 }}
                  >
                    {p.role}
                  </span>
                  <button
                    type="button"
                    className="player-link"
                    data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                  >
                    {p.ign}
                  </button>
                  <span style={{ color: 'var(--text-muted)', fontSize: 11.5 }}>
                    ({tm ? tm.abbrev : p.tid === -1 ? 'FA' : p.tid === -3 ? 'ACA' : p.tid === -4 ? 'ABR' : 'RET'} · {p.ratings.ovr})
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${p.ign}`}
                    onClick={() => handleRemovePlayer(p.pid)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: 2,
                      display: 'inline-flex',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty / Single Player State */}
      {selectedPlayers.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 28 }}>
          <h3 style={{ margin: '0 0 6px' }}>No Players Selected</h3>
          <p className="page-subtitle" style={{ marginBottom: 14 }}>
            Pick 2 to 4 players above or compare the league&apos;s top MVP candidates.
          </p>
          <button
            type="button"
            className="btn btn-success"
            onClick={handlePresetTopMvps}
          >
            <Sparkles size={15} />
            Compare Top MVPs
          </button>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap" style={{ border: 'none' }}>
            <table className="z-table">
              <thead>
                <tr>
                  <th className="sticky-col" style={{ minWidth: 150, verticalAlign: 'bottom' }}>
                    Metric
                  </th>
                  {selectedPlayers.map((p) => {
                    const tm = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
                    return (
                      <th
                        key={p.pid}
                        style={{
                          minWidth: 165,
                          textTransform: 'none',
                          fontWeight: 500,
                          color: 'var(--text-main)',
                          verticalAlign: 'top',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <PlayerAvatar
                            avatar={p.avatar}
                            primaryColor={tm?.color ?? '#475569'}
                            secondaryColor={tm?.secondaryColor ?? '#1e293b'}
                            size={44}
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <button
                                type="button"
                                className="player-link"
                                style={{ fontSize: 14 }}
                                data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                              >
                                {p.ign}
                              </button>
                              <span
                                className={`badge role-badge ${getRoleColor(p.role)}`}
                                style={{ background: ROLE_BG[p.role], fontSize: 10, minWidth: 28 }}
                              >
                                {p.role}
                              </span>
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                              {tm ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                  <span className="team-dot" style={{ background: tm.color }} />
                                  {tm.abbrev}
                                </span>
                              ) : p.tid === -1 ? (
                                'Free Agent'
                              ) : (
                                'Retired'
                              )}{' '}
                              · Age {p.age}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                              <ArchetypeBadge archetype={p.archetype} compact /> ·{' '}
                              {p.tid === -2 ? 'RET' : formatMoney(p.contract.amount)}
                            </div>
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {/* Section 1: Overview */}
                <tr>
                  <td
                    colSpan={selectedPlayers.length + 1}
                    style={{
                      background: 'var(--bg-surface-alt)',
                      fontWeight: 800,
                      fontSize: 11.5,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      color: 'var(--text-muted)',
                    }}
                  >
                    Overview
                  </td>
                </tr>
                {renderSectionRows(overviewRows)}

                {/* Section 2: Performance Stats */}
                <tr>
                  <td
                    colSpan={selectedPlayers.length + 1}
                    style={{
                      background: 'var(--bg-surface-alt)',
                      fontWeight: 800,
                      fontSize: 11.5,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      color: 'var(--text-muted)',
                    }}
                  >
                    Performance Stats ({statScope === 'season' ? `Season ${state.season}` : 'Career'})
                  </td>
                </tr>
                {renderSectionRows(performanceRows)}

                {/* Section 2.5: Advanced Analytics (BBGM) */}
                <tr>
                  <td
                    colSpan={selectedPlayers.length + 1}
                    style={{
                      background: 'var(--bg-surface-alt)',
                      fontWeight: 800,
                      fontSize: 11.5,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      color: 'var(--text-muted)',
                    }}
                  >
                    Advanced Analytics (BBGM) (
                    {statScope === 'season' ? `Season ${state.season}` : 'Career'})
                  </td>
                </tr>
                {renderSectionRows(advancedRows)}

                {/* Section 3: All 15 Ratings */}
                {RATING_GROUPS.map((grp) => (
                  <React.Fragment key={grp.title}>
                    <tr>
                      <td
                        colSpan={selectedPlayers.length + 1}
                        style={{
                          background: 'var(--bg-surface-alt)',
                          fontWeight: 800,
                          fontSize: 11.5,
                          textTransform: 'uppercase',
                          letterSpacing: 0.5,
                          color: 'var(--text-muted)',
                        }}
                      >
                        Ratings — {grp.title}
                      </td>
                    </tr>
                    {renderSectionRows(
                      grp.keys.map((k) => ({
                        key: k.key,
                        label: k.label,
                        getCell: (p) => {
                          const val = p.ratings[k.key];
                          return {
                            num: val,
                            display: (
                              <span
                                className={getRatingColor(val)}
                                style={{
                                  color: getRatingHex(val),
                                  fontWeight: val >= 70 ? 700 : 500,
                                }}
                              >
                                {val}
                              </span>
                            ),
                          };
                        },
                      }))
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
