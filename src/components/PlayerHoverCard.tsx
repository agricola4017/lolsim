import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { aggregateSeasonStats } from '../engine/awards';
import { seasonPerformance } from '../engine/impact';
import { moodOf } from '../engine/mood';
import { computeGameOpggRatings } from '../engine/opggRatings';
import { isUnseenProspect } from '../engine/origin';
import { calcPlayerValue } from '../engine/ratings';
import { potText } from '../engine/scouting';
import { getPlayerLastNStats } from '../engine/trends';
import { getYearsStarted } from '../engine/veterancy';
import { ARCHETYPE_LABELS, LeagueState, Player, SKILL_BADGE_INFO, SkillBadge, Team } from '../types';
import { formatMoney, formatSigned, getRatingColor } from '../utils/format';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerWheel } from './StatWheel';

export interface PlayerHoverSummary {
  player: Player;
  team?: Team;
  locationLabel: string;
  colors: { primary: string; secondary: string };
  unseen: boolean;
  isInternational?: boolean;
  ovr: number;
  pot: string;
  archetypeLabel?: string;
  value: number;
  salary: string;
  exp: number;
  expiring: boolean;
  coreRatings: {
    laning: number;
    teamFighting: number;
    awareness: number;
    skillShots: number;
    positioning: number;
    lastHitting: number;
  };
  skills: SkillBadge[];
  gp: number;
  teamGp: number;
  kda?: string;
  dpm?: number;
  gd15?: number;
  impact?: number;
  last5?: {
    gp: number;
    wins: number;
    losses: number;
    kda: number;
    avgDpm: number;
    avgGd15: number;
    avgOp: number;
  };
  ywt: number;
  yst: number;
  fatigue?: number;
  mood?: string;
  streak?: Player['streak'];
  memories: { id: string; good: boolean; text: string }[];
}

function findInternationalPlayer(
  state: LeagueState,
  pid: number
): { player: Player; clubName: string; abbrev: string; region: string; color: string; secondaryColor: string } | null {
  for (const r of state.internationalRivals ?? []) {
    const p = r.starters.find((x) => x.pid === pid);
    if (p) {
      return {
        player: p,
        clubName: r.name,
        abbrev: r.abbrev,
        region: r.region,
        color: r.color,
        secondaryColor: r.secondaryColor,
      };
    }
  }
  for (const club of state.worlds?.participants ?? []) {
    const p = club.starters.find((x) => x.pid === pid);
    if (p) {
      return {
        player: p,
        clubName: club.name,
        abbrev: club.abbrev,
        region: club.region,
        color: club.color,
        secondaryColor: club.secondaryColor,
      };
    }
  }
  return null;
}

/** Pure summary builder for the global player hover card (also unit-tested). */
export function buildPlayerHoverSummary(
  state: LeagueState,
  pid: number
): PlayerHoverSummary | null {
  const leaguePlayer = state.players.find((p) => p.pid === pid);
  const intlHit = leaguePlayer ? null : findInternationalPlayer(state, pid);
  const player = leaguePlayer ?? intlHit?.player;
  if (!player) return null;

  const team = leaguePlayer && player.tid >= 0 ? state.teams.find((t) => t.tid === player.tid) : undefined;
  let locationLabel: string;
  let colors = { primary: team?.color ?? '#475569', secondary: team?.secondaryColor ?? '#1e293b' };

  if (intlHit) {
    locationLabel = `${intlHit.abbrev} (${intlHit.region})`;
    colors = { primary: intlHit.color || '#475569', secondary: intlHit.secondaryColor || '#1e293b' };
  } else if (team) {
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

  const unseen = !intlHit && isUnseenProspect(state, player);
  let gp = 0;
  let teamGp = team ? team.wins + team.losses : 0;
  let kda: string | undefined;
  let dpm: number | undefined;
  let gd15: number | undefined;
  let impact: number | undefined;
  let last5: PlayerHoverSummary['last5'];

  if (intlHit) {
    const worldsGames = (state.worlds?.games ?? []).filter(
      (g) => g.blue.players.some((b) => b.pid === pid) || g.red.players.some((b) => b.pid === pid)
    );
    if (worldsGames.length > 0) {
      let wins = 0;
      let kills = 0;
      let deaths = 0;
      let assists = 0;
      let dmg = 0;
      let mins = 0;
      let gdSum = 0;
      let impSum = 0;
      let impN = 0;
      let opSum = 0;
      for (const g of worldsGames) {
        const isBlue = g.blue.players.some((b) => b.pid === pid);
        const box = (isBlue ? g.blue : g.red).players.find((b) => b.pid === pid)!;
        if (isBlue ? g.blue.won : g.red.won) wins++;
        kills += box.kills;
        deaths += box.deaths;
        assists += box.assists;
        dmg += box.damage;
        mins += g.durationMin;
        gdSum += box.goldDiff15;
        if (box.impact !== undefined && Number.isFinite(box.impact)) {
          impSum += box.impact;
          impN++;
        }
        opSum += computeGameOpggRatings(g).get(pid)?.score ?? 5.0;
      }
      gp = worldsGames.length;
      const kdaNum = (kills + assists) / Math.max(1, deaths);
      kda = kdaNum.toFixed(2);
      dpm = Math.round(dmg / Math.max(1, mins));
      gd15 = Math.round(gdSum / gp);
      impact = impN > 0 ? Math.round(impSum / impN) : undefined;
      if (gp > 0) {
        const recent = worldsGames.slice(-5);
        let rWins = 0;
        let rK = 0;
        let rD = 0;
        let rA = 0;
        let rDpm = 0;
        let rGd = 0;
        let rOp = 0;
        for (const g of recent) {
          const isBlue = g.blue.players.some((b) => b.pid === pid);
          const box = (isBlue ? g.blue : g.red).players.find((b) => b.pid === pid)!;
          if (isBlue ? g.blue.won : g.red.won) rWins++;
          rK += box.kills;
          rD += box.deaths;
          rA += box.assists;
          rDpm += box.dpm;
          rGd += box.goldDiff15;
          rOp += computeGameOpggRatings(g).get(pid)?.score ?? 5.0;
        }
        last5 = {
          gp: recent.length,
          wins: rWins,
          losses: recent.length - rWins,
          kda: Math.round(((rK + rA) / Math.max(1, rD)) * 100) / 100,
          avgDpm: Math.round(rDpm / recent.length),
          avgGd15: Math.round(rGd / recent.length),
          avgOp: Math.round((rOp / recent.length) * 10) / 10,
        };
      }
    }
  } else {
    const regLine = aggregateSeasonStats(player.stats, state.season, false, player.tid);
    gp = regLine?.gp ?? 0;
    kda =
      regLine && gp > 0
        ? ((regLine.kills + regLine.assists) / Math.max(1, regLine.deaths)).toFixed(2)
        : undefined;
    const mins = regLine ? (regLine.minutes > 0 ? regLine.minutes : gp * 30) : 0;
    dpm = regLine && gp > 0 ? Math.round(regLine.damage / Math.max(1, mins)) : undefined;
    gd15 = regLine && gp > 0 ? Math.round(regLine.goldDiff15 / gp) : undefined;
    const perf = gp > 0 ? seasonPerformance(player.stats, state.season, false) : undefined;
    impact = perf && perf.gp > 0 ? Math.round(perf.impact) : undefined;
    const l5 = getPlayerLastNStats(state, player.pid, 5);
    if (l5.gp > 0) {
      last5 = {
        gp: l5.gp,
        wins: l5.wins,
        losses: l5.losses,
        kda: l5.kda,
        avgDpm: l5.avgDpm,
        avgGd15: l5.avgGd15,
        avgOp: l5.avgOp,
      };
    }
  }

  const memories = intlHit
    ? []
    : (player.memories ?? [])
        .filter((m) => m.tid === state.userTid)
        .slice(-2)
        .reverse()
        .map((m) => ({ id: m.id, good: m.good, text: m.text }));

  return {
    player,
    team,
    locationLabel,
    colors,
    unseen,
    isInternational: Boolean(intlHit),
    ovr: player.ratings.ovr,
    pot: potText(state, player),
    archetypeLabel: player.archetype ? ARCHETYPE_LABELS[player.archetype] : undefined,
    value: calcPlayerValue(player),
    salary: formatMoney(player.contract.amount),
    exp: player.contract.exp,
    expiring: !intlHit && player.tid >= 0 && player.contract.exp <= state.season,
    coreRatings: {
      laning: player.ratings.laning,
      teamFighting: player.ratings.teamFighting,
      awareness: player.ratings.awareness,
      skillShots: player.ratings.skillShots,
      positioning: player.ratings.positioning,
      lastHitting: player.ratings.lastHitting,
    },
    skills: player.skills ?? [],
    gp,
    teamGp,
    kda,
    dpm,
    gd15,
    impact,
    last5,
    ywt: player.yearsWithTeam,
    yst: getYearsStarted(player),
    fatigue: !intlHit ? player.fatigue : undefined,
    mood: !intlHit && player.tid === state.userTid ? moodOf(state, player)?.word : undefined,
    streak: player.streak,
    memories,
  };
}

const CARD_W = 380;
const VIEW_PAD = 12;

function clampCoords(rect: DOMRect, cardWidth: number, cardHeight: number): { top: number; left: number } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = rect.left;
  if (left + cardWidth > vw - VIEW_PAD) left = vw - cardWidth - VIEW_PAD;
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
 * Global hover preview modal triggered by any element with [data-pid] or [data-hover-pid].
 * Works for every player (PRL roster, rivals, FA, prospects, retired, overseas, Worlds wildcards).
 * Silently disabled on touch-only screens.
 */
export const PlayerHoverCard: React.FC<{ state: LeagueState; routeKey?: string }> = ({
  state,
  routeKey,
}) => {
  const [active, setActive] = useState<{ pid: number; rect: DOMRect } | null>(null);
  const [measuredH, setMeasuredH] = useState<number>(0);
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

  useLayoutEffect(() => {
    if (active && cardRef.current) {
      setMeasuredH(cardRef.current.offsetHeight);
    } else {
      setMeasuredH(0);
    }
  }, [active, state]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.matchMedia && !window.matchMedia('(hover: hover)').matches) return;

    const pidFromTarget = (target: EventTarget | null): { pid: number; el: HTMLElement } | null => {
      if (!(target instanceof Element)) return null;
      const el = target.closest('[data-pid], [data-hover-pid]') as HTMLElement | null;
      if (!el) return null;
      const raw = el.getAttribute('data-pid') ?? el.getAttribute('data-hover-pid');
      const pid = raw ? Number(raw) : NaN;
      if (!Number.isFinite(pid) || pid === 0) return null;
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

  const cardW = Math.min(CARD_W, window.innerWidth - VIEW_PAD * 2);
  const estHeight =
    260 +
    (summary.last5 ? 42 : 0) +
    (summary.skills.length > 0 ? 28 : 0) +
    summary.memories.length * 24;
  const pos = clampCoords(active.rect, cardW, measuredH || estHeight);
  const { player } = summary;

  return (
    <div
      ref={cardRef}
      className="player-hover-card"
      role="tooltip"
      style={{ top: pos.top, left: pos.left, width: cardW }}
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
          primaryColor={summary.colors.primary}
          secondaryColor={summary.colors.secondary}
          size={44}
        />
        <div className="phc-title">
          <div className="phc-name-row">
            <strong>{player.ign}</strong>
            <span className="badge" style={{ fontSize: 10.5, padding: '1px 6px' }}>
              {player.role}
            </span>
            {summary.archetypeLabel && (
              <span className="phc-pill">{summary.archetypeLabel}</span>
            )}
          </div>
          <div className="preview-sub" style={{ fontSize: 12 }}>
            {summary.locationLabel} · Age {player.age} · {player.region}
          </div>
        </div>
        {!summary.unseen && <PlayerWheel player={player} size={46} />}
        {!summary.unseen && (
          <div className="phc-ratings">
            <strong className={getRatingColor(summary.ovr)}>{summary.ovr}</strong>
            <span className="preview-sub" style={{ fontSize: 11 }}>
              POT {summary.pot}
            </span>
          </div>
        )}
      </div>

      {summary.unseen ? (
        <div className="preview-sub" style={{ fontSize: 12 }}>
          Ratings unseen — scout or draft to reveal.
        </div>
      ) : (
        <>
          <div className="phc-meta">
            {summary.isInternational ? (
              <span className="phc-pill">International</span>
            ) : (
              <span>
                {summary.salary}/yr · thru S{summary.exp}
              </span>
            )}
            <span className="phc-pill">Val {summary.value}</span>
            {summary.expiring && (
              <span className="phc-pill amber">Expiring</span>
            )}
            {summary.mood && <span className="phc-pill">{summary.mood}</span>}
            {summary.fatigue !== undefined && summary.fatigue >= 40 && (
              <span className={`phc-pill ${summary.fatigue >= 56 ? 'red' : 'amber'}`}>
                {summary.fatigue >= 56 ? 'Tired' : 'Worn'}
              </span>
            )}
            {summary.streak && (
              <span className={`phc-pill ${summary.streak.hot ? 'green' : 'red'}`}>
                {summary.streak.hot ? 'Hot' : 'Cold'}
              </span>
            )}
          </div>

          <div className="phc-attrs">
            <div>Laning <strong>{summary.coreRatings.laning}</strong></div>
            <div>Teamfight <strong>{summary.coreRatings.teamFighting}</strong></div>
            <div>Awareness <strong>{summary.coreRatings.awareness}</strong></div>
            <div>Skill Shots <strong>{summary.coreRatings.skillShots}</strong></div>
            <div>Positioning <strong>{summary.coreRatings.positioning}</strong></div>
            <div>Last Hit <strong>{summary.coreRatings.lastHitting}</strong></div>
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

          {summary.last5 && (
            <div className="phc-last5">
              <span className="phc-stat-k">
                Last {summary.last5.gp}:{' '}
                <strong
                  style={{
                    color:
                      summary.last5.wins >= summary.last5.losses
                        ? 'var(--accent-green)'
                        : 'var(--accent-red)',
                  }}
                >
                  {summary.last5.wins}-{summary.last5.losses}
                </strong>
              </span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                {summary.last5.kda.toFixed(2)} KDA · {summary.last5.avgDpm} DPM ·{' '}
                {formatSigned(summary.last5.avgGd15)} GD@15 · OP {summary.last5.avgOp.toFixed(1)}
              </span>
            </div>
          )}

          {summary.skills.length > 0 && (
            <div className="phc-skills">
              {summary.skills.map((sk) => (
                <span
                  key={sk}
                  className="skill-badge"
                  title={`${SKILL_BADGE_INFO[sk].name}: ${SKILL_BADGE_INFO[sk].desc}`}
                >
                  {sk}
                </span>
              ))}
            </div>
          )}

          {!summary.isInternational && player.tid >= 0 && (
            <div className="preview-sub" style={{ fontSize: 11.5 }}>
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
