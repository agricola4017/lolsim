import React, { useEffect, useMemo, useState } from 'react';
import { Table } from '../components/report/parts';
import {
  JUDGE_AFTER,
  listLookBacks,
  LookBackMilestone,
  summarizeLookBackPlayer,
} from '../engine/draftLookBack';
import { LeagueState, Role } from '../types';
import { formatSigned, getRoleColor } from '../utils/format';

const PAGE_SIZE = 5;

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const MILESTONE_STYLE: Record<LookBackMilestone['tone'], React.CSSProperties> = {
  gold: {
    background: 'rgba(245, 158, 11, 0.18)',
    color: 'var(--accent-amber)',
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  blue: {
    background: 'rgba(59, 130, 246, 0.14)',
    color: 'var(--accent-blue)',
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  green: {
    background: 'rgba(34, 197, 94, 0.14)',
    color: 'var(--accent-green)',
    borderColor: 'rgba(34, 197, 94, 0.35)',
  },
  muted: {
    background: 'var(--bg-surface-alt)',
    color: 'var(--text-muted)',
    borderColor: 'var(--border)',
  },
};

interface Props {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  initialSeason?: number;
}

export const DraftLookBackView: React.FC<Props> = ({ state, onSelectPlayer, initialSeason }) => {
  const all = useMemo(() => listLookBacks(state), [state]);
  const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const [page, setPage] = useState<number>(() => {
    if (initialSeason !== undefined) {
      const idx = all.findIndex((d) => d.season === initialSeason);
      if (idx >= 0) return Math.floor(idx / PAGE_SIZE);
    }
    return 0;
  });

  useEffect(() => {
    if (initialSeason === undefined) return;
    const idx = all.findIndex((d) => d.season === initialSeason);
    if (idx >= 0) setPage(Math.floor(idx / PAGE_SIZE));
  }, [initialSeason, all]);

  const safePage = Math.max(0, Math.min(page, totalPages - 1));

  if (all.length === 0) {
    return (
      <div className="stack">
        <h1 className="page-title">Draft look-back</h1>
        <div className="card">
          After your first draft class has played a season, you can see here who you passed over and what became of them.
        </div>
      </div>
    );
  }

  const pageItems = all.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const firstSeason = pageItems[0]?.season;
  const lastSeason = pageItems[pageItems.length - 1]?.season;
  const club = (tid: number) =>
    state.teams.find((t) => t.tid === tid)?.abbrev ??
    (tid === -2 ? 'Retired' : tid === -3 ? 'Academy' : tid === -4 ? 'Abroad' : 'FA');

  const renderPager = () =>
    totalPages > 1 ? (
      <div className="row-wrap" style={{ gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage === 0}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
        >
          ← Newer
        </button>
        <span className="preview-sub" style={{ fontSize: 12 }}>
          Page {safePage + 1} of {totalPages}
          {firstSeason !== undefined && lastSeason !== undefined
            ? ` (S${firstSeason}${lastSeason !== firstSeason ? `–S${lastSeason}` : ''})`
            : ''}
        </span>
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage >= totalPages - 1}
          onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
        >
          Older →
        </button>
      </div>
    ) : null;

  return (
    <div className="stack report">
      <div className="page-header">
        <div>
          <h1 className="page-title">Draft look-back</h1>
          <p className="page-subtitle">
            {all.length} draft {all.length === 1 ? 'class' : 'classes'} · newest first (showing up to {PAGE_SIZE} per page)
          </p>
        </div>
        {renderPager()}
      </div>

      {pageItems.map((draft) => {
        const best = Math.max(...draft.rows.map((r) => r.player.peakOvr));
        const numbered = draft.rows.some((r) => r.pick !== undefined);
        const isHighlighted = initialSeason !== undefined && draft.season === initialSeason;
        return (
          <div
            key={draft.season}
            className="card stack"
            style={{
              gap: 8,
              borderColor: isHighlighted ? 'var(--accent-blue)' : undefined,
            }}
          >
            <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <strong style={{ fontSize: 16 }}>Season {draft.season} Draft</strong>
              <span className="preview-sub">
                {draft.played} {draft.played === 1 ? 'season' : 'seasons'} on
                {draft.played < JUDGE_AFTER ? ' · early look' : ''}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 13 }}>{draft.verdict}</p>
            <Table
              head={[
                'Rookie',
                ...(numbered ? ['Pick'] : []),
                'Drafted',
                'OVR (Δ)',
                'Peak',
                'Club & This Year',
                'Milestones',
              ]}
              text={numbered ? [2, 5, 6] : [1, 4, 5]}
              rows={draft.rows.map((r) => {
                const now = r.player.ratings.ovr;
                const delta = now - r.then;
                const meta = summarizeLookBackPlayer(state, r.player);
                return {
                  key: r.player.pid,
                  mine: r.mine,
                  cells: [
                    <span className="cell-inline" style={{ gap: 5 }}>
                      <span
                        className={`badge role-badge ${getRoleColor(r.player.role)}`}
                        style={{ background: ROLE_BG[r.player.role], fontSize: 9.5, minWidth: 28 }}
                      >
                        {r.player.role}
                      </span>
                      <button
                        type="button"
                        className="player-link"
                        data-pid={r.player.pid}
                        onClick={() => onSelectPlayer(r.player.pid)}
                      >
                        {r.player.ign}
                      </button>
                    </span>,
                    ...(numbered ? [r.pick ?? '—'] : []),
                    club(r.tid),
                    <span
                      style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}
                      title={`Drafted at ${r.then} OVR · Now ${now} OVR`}
                    >
                      {delta === 0 ? (
                        <>
                          <strong>{now}</strong>{' '}
                          <span className="preview-sub">(±0)</span>
                        </>
                      ) : (
                        <>
                          <span className="preview-sub">{r.then} → </span>
                          <strong>{now}</strong>{' '}
                          <span className={delta > 0 ? 'ovr-up' : 'ovr-down'}>
                            ({formatSigned(delta)})
                          </span>
                        </>
                      )}
                    </span>,
                    r.player.peakOvr === best ? (
                      <strong style={{ color: 'var(--accent-green)' }}>{r.player.peakOvr}</strong>
                    ) : (
                      r.player.peakOvr
                    ),
                    <span style={{ whiteSpace: 'normal' }}>
                      <strong>{meta.clubLabel}</strong>
                      {meta.placement && (
                        <span className="preview-sub"> · {meta.placement}</span>
                      )}
                    </span>,
                    meta.milestones.length > 0 ? (
                      <span className="row-wrap" style={{ gap: 4 }}>
                        {meta.milestones.map((m) => (
                          <span
                            key={m.label}
                            className="badge"
                            style={{ fontSize: 10, padding: '1px 5px', border: '1px solid', ...MILESTONE_STYLE[m.tone] }}
                          >
                            {m.label}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="preview-sub">{meta.gp > 0 ? `${meta.gp} GP` : '—'}</span>
                    ),
                  ],
                };
              })}
            />
          </div>
        );
      })}

      {renderPager()}
      <p className="preview-sub">
        OVR shows draft → current (±change). Your picks are highlighted, and the best peak per class is green.
      </p>
    </div>
  );
};
