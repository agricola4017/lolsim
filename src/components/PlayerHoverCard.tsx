import React, { useEffect, useMemo, useRef, useState } from 'react';
import { aggregateSeasonStats } from '../engine/awards';
import { seasonPerformance } from '../engine/impact';
import { moodOf } from '../engine/mood';
import { isUnseenProspect } from '../engine/origin';
import { potText } from '../engine/scouting';
import { getYearsStarted } from '../engine/veterancy';
import { LeagueState, Player, Team } from '../types';
import { formatMoney, formatSigned, getRatingColor } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';

export interface PlayerHoverSummary {
  player: Player;
  team?: Team;
  locationLabel: string;
  unseen: boolean;
  ovr: number;
  pot: string;
  salary: string;
  exp: number;
  expiring: boolean;
  gp: number;
  teamGp: number;
  kda?: string;
  dpm?: number;
  gd15?: number;
  impact?: number;
  ywt: number;
  yst: number;
  mood?: string;
  streak?: Player['streak'];
  memories: { id: string; good: boolean; text: string }[];
}

/** Pure summary builder for the global player hover card (also unit-tested). */
export function buildPlayerHoverSummary(
  state: LeagueState,
  pid: number
): PlayerHoverSummary | null {
  const player = state.players.find((p) => p.pid === pid);
  if (!player) return null;

  const team = player.tid >= 0 ? state.teams.find((t) => t.tid === player.tid) : undefined;
  let locationLabel: string;
  if (team) {
    locationLabel = `${team.abbrev} · ${player.rosterSlot < 5 ? 'Starter' : 'Bench'}`;
  } else if (player.tid === -1) {
    locationLabel = 'Free Agent';
  } else if (player.tid === -2) {
    locationLabel = 'Retired';
  } else if (player.tid === -3) {
    const parent = state.teams.find((t) => t.tid === player.academyTid);
    locationLabel = parent ? `${parent.abbrev} Academy` : 'Academy';
  } else if (player.tid === -4) {
    const club = state.internationalRivals?.find((r) => r.id === player.abroadClubId);
    locationLabel = club ? `${club.abbrev} (Abroad)` : 'Abroad';
  } else {
    locationLabel = 'Free Agent';
  }

  const unseen = isUnseenProspect(state, player);
  const regLine = aggregateSeasonStats(player.stats, state.season, false, player.tid);
  const gp = regLine?.gp ?? 0;
  const teamGp = team ? team.wins + team.losses : 0;
  const kda =
    regLine && gp > 0
      ? ((regLine.kills + regLine.assists) / Math.max(1, regLine.deaths)).toFixed(2)
      : undefined;
  const mins = regLine ? (regLine.minutes > 0 ? regLine.minutes : gp * 30) : 0;
  const dpm = regLine && gp > 0 ? Math.round(regLine.damage / Math.max(1, mins)) : undefined;
  const gd15 = regLine && gp > 0 ? Math.round(regLine.goldDiff15 / gp) : undefined;
  const perf = gp > 0 ? seasonPerformance(player.stats, state.season, false) : undefined;
  const impact = perf && perf.gp > 0 ? Math.round(perf.impact) : undefined;

  const memories = (player.memories ?? [])
    .filter((m) => m.tid === state.userTid)
    .slice(-2)
    .reverse()
    .map((m) => ({ id: m.id, good: m.good, text: m.text }));

  return {
    player,
    team,
    locationLabel,
    unseen,
    ovr: player.ratings.ovr,
    pot: potText(state, player),
    salary: formatMoney(player.contract.amount),
    exp: player.contract.exp,
    expiring: player.tid >= 0 && player.contract.exp <= state.season,
    gp,
    teamGp,
    kda,
    dpm,
    gd15,
    impact,
    ywt: player.yearsWithTeam,
    yst: getYearsStarted(player),
    mood: player.tid === state.userTid ? moodOf(state, player)?.word : undefined,
    streak: player.streak,
    memories,
  };
}

const CARD_W = 288;
const VIEW_PAD = 12;

function clampCoords(rect: DOMRect, cardHeight: number): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = rect.left;
  if (left + CARD_W > vw - VIEW_PAD) left = vw - CARD_W - VIEW_PAD;
  if (left < VIEW_PAD) left = VIEW_PAD;

  const spaceBelow = vh - rect.bottom;
  let top =
    spaceBelow >= cardHeight + 10 || rect.top < cardHeight + 10
      ? rect.bottom + 8
      : rect.top - cardHeight - 8;
  if (top + cardHeight > vh - VIEW_PAD) top = Math.max(VIEW_PAD, vh - cardHeight - VIEW_PAD);
  if (top < VIEW_PAD) top = VIEW_PAD;
  return { top, left };
}

/**
 * Global hover preview card triggered by any element with [data-pid] or [data-hover-pid].
 * Works on desktop pointer devices; silently disabled on touch-only screens.
 */
export const PlayerHoverCard: React.FC<{ state: LeagueState; routeKey?: string }> = ({
  state,
  routeKey,
}) => {
  const [active, setActive] = useState<{ pid: number; rect: DOMRect } | null>(null);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const activePidRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };

  useEffect(() => {
    activePidRef.current = active?.pid ?? null;
  }, [active]);

  useEffect(() => {
    clearTimers();
    setActive(null);
  }, [routeKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.matchMedia && !window.matchMedia('(hover: hover)').matches) return;

    const pidFromTarget = (target: EventTarget | null): { pid: number; el: HTMLElement } | null => {
      if (!(target instanceof Element)) return null;
      const el = target.closest('[data-pid], [data-hover-pid]') as HTMLElement | null;
      if (!el) return null;
      const raw = el.getAttribute('data-pid') ?? el.getAttribute('data-hover-pid');
      const pid = raw ? Number(raw) : NaN;
      if (!Number.isFinite(pid) || pid <= 0) return null;
      return { pid, el };
    };

    const scheduleOpen = (pid: number, el: HTMLElement) => {
      if (closeTimer.current !== null) {
        window.clearTimeout(closeTimer.current);
        closeTimer.current = null;
      }
      if (activePidRef.current === pid) return;
      if (openTimer.current !== null) window.clearTimeout(openTimer.current);
      openTimer.current = window.setTimeout(() => {
        openTimer.current = null;
        if (!el.isConnected) return;
        setActive({ pid, rect: el.getBoundingClientRect() });
      }, 160);
    };

    const scheduleClose = () => {
      if (openTimer.current !== null) {
        window.clearTimeout(openTimer.current);
        openTimer.current = null;
      }
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(() => {
        closeTimer.current = null;
        setActive(null);
      }, 120);
    };

    const onPointerOver = (e: Event) => {
      const target = e.target as Node | null;
      if (cardRef.current && target && cardRef.current.contains(target)) {
        if (closeTimer.current !== null) {
          window.clearTimeout(closeTimer.current);
          closeTimer.current = null;
        }
        return;
      }
      const hit = pidFromTarget(e.target);
      if (hit) scheduleOpen(hit.pid, hit.el);
    };

    const onPointerOut = (e: MouseEvent | FocusEvent) => {
      const related = e.relatedTarget as Node | null;
      if (cardRef.current && related && cardRef.current.contains(related)) return;
      const nextHit = pidFromTarget(related);
      if (nextHit && nextHit.pid === activePidRef.current) return;
      if (pidFromTarget(e.target) || (cardRef.current && e.target instanceof Node && cardRef.current.contains(e.target))) {
        scheduleClose();
      }
    };

    const dismissNow = () => {
      clearTimers();
      setActive(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissNow();
    };

    document.addEventListener('mouseover', onPointerOver);
    document.addEventListener('mouseout', onPointerOut as EventListener);
    document.addEventListener('focusin', onPointerOver);
    document.addEventListener('focusout', onPointerOut as EventListener);
    document.addEventListener('pointerdown', dismissNow);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', dismissNow, true);

    return () => {
      clearTimers();
      document.removeEventListener('mouseover', onPointerOver);
      document.removeEventListener('mouseout', onPointerOut as EventListener);
      document.removeEventListener('focusin', onPointerOver);
      document.removeEventListener('focusout', onPointerOut as EventListener);
      document.removeEventListener('pointerdown', dismissNow);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', dismissNow, true);
    };
  }, []);

  const summary = useMemo(
    () => (active ? buildPlayerHoverSummary(state, active.pid) : null),
    [state, active]
  );

  if (!active || !summary) return null;

  const estHeight = 165 + summary.memories.length * 24;
  const pos = clampCoords(active.rect, cardRef.current?.offsetHeight || estHeight);
  const { player, team } = summary;

  return (
    <div
      ref={cardRef}
      className="player-hover-card"
      role="tooltip"
      style={{ top: pos.top, left: pos.left, width: CARD_W }}
      onMouseEnter={() => {
        if (closeTimer.current !== null) {
          window.clearTimeout(closeTimer.current);
          closeTimer.current = null;
        }
      }}
      onMouseLeave={() => {
        clearTimers();
        setActive(null);
      }}
    >
      <div className="phc-head">
        <PlayerAvatar
          avatar={player.avatar}
          primaryColor={team?.color ?? '#475569'}
          secondaryColor={team?.secondaryColor ?? '#1e293b'}
          size={36}
        />
        <div className="phc-title">
          <div className="phc-name-row">
            <strong>{player.ign}</strong>
            <span className="badge" style={{ fontSize: 10, padding: '1px 5px' }}>
              {player.role}
            </span>
          </div>
          <div className="preview-sub" style={{ fontSize: 11.5 }}>
            {summary.locationLabel} · Age {player.age}
          </div>
        </div>
        {!summary.unseen && (
          <div className="phc-ratings">
            <strong className={getRatingColor(summary.ovr)}>{summary.ovr}</strong>
            <span className="preview-sub" style={{ fontSize: 10.5 }}>
              POT {summary.pot}
            </span>
          </div>
        )}
      </div>

      {summary.unseen ? (
        <div className="preview-sub" style={{ fontSize: 11.5 }}>
          Ratings unseen — scout or draft to reveal.
        </div>
      ) : (
        <>
          <div className="phc-meta">
            <span>
              {summary.salary}/yr · thru S{summary.exp}
            </span>
            {summary.expiring && (
              <span className="phc-pill amber">Expiring</span>
            )}
            {summary.mood && <span className="phc-pill">{summary.mood}</span>}
            {summary.streak && (
              <span className={`phc-pill ${summary.streak.hot ? 'green' : 'red'}`}>
                {summary.streak.hot ? 'Hot' : 'Cold'}
              </span>
            )}
          </div>

          <div className="phc-stats">
            <div>
              <span className="phc-stat-k">GP</span>
              <span className="phc-stat-v">
                {summary.gp}
                {summary.teamGp > 0 ? `/${summary.teamGp}` : ''}
              </span>
            </div>
            <div>
              <span className="phc-stat-k">KDA</span>
              <span className="phc-stat-v">{summary.kda ?? '—'}</span>
            </div>
            <div>
              <span className="phc-stat-k">DPM</span>
              <span className="phc-stat-v">{summary.dpm ?? '—'}</span>
            </div>
            <div>
              <span className="phc-stat-k">GD@15</span>
              <span className="phc-stat-v">
                {summary.gd15 !== undefined ? formatSigned(summary.gd15) : '—'}
              </span>
            </div>
            <div>
              <span className="phc-stat-k">Impact</span>
              <span className="phc-stat-v">{summary.impact ?? '—'}</span>
            </div>
          </div>

          {player.tid >= 0 && (
            <div className="preview-sub" style={{ fontSize: 11 }}>
              YWT {summary.ywt} · YSt {summary.yst}
            </div>
          )}
        </>
      )}

      {summary.memories.length > 0 && (
        <div className="phc-memories">
          <div className="phc-stat-k" style={{ marginBottom: 2 }}>
            Memories with your club
          </div>
          {summary.memories.map((m) => (
            <div key={m.id} className="phc-memory">
              <span style={{ color: m.good ? 'var(--accent-green)' : 'var(--accent-red)', fontWeight: 800 }}>
                {m.good ? '✓' : '✗'}
              </span>{' '}
              <span>{m.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
