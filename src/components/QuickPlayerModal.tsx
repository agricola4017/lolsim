import { StoryTag } from './StoryTag';
import { Nick } from './story/Nick';
import { summarizeImpact } from '../engine/impact';
import React, { useState } from 'react';
import { careerStory } from '../engine/story/career';
import { personaOf } from '../engine/story/persona';
import { playerWheel, ratingsWheel } from '../engine/wheel';
import { isUnseenProspect } from '../engine/origin';
import { StatWheel } from './StatWheel';
import { ExternalLink, GitCompare, Star, X } from 'lucide-react';
import { LeagueState, SKILL_BADGE_INFO } from '../types';
import { getPlayerAdvancedStats } from '../engine/analytics';
import { calcPlayerValue } from '../engine/ratings';
import { getPlayerLastNStats } from '../engine/trends';
import { aggregateStats, formatKda, formatMoney, formatSigned, getRoleColor } from '../utils/format';
import { ArchetypeBadge } from './ArchetypeBadge';
import { PlayerAction, PlayerActions } from './PlayerActions';
import { Term } from './Term';
import { PlayerAvatar } from './PlayerAvatar';
import { potText } from '../engine/scouting';

export interface QuickPlayerModalProps {
  state: LeagueState;
  pid: number | null;
  onClose: () => void;
  onOpenProfile: (pid: number) => void;
  onCompare: (pid: number) => void;
  onToggleWatch: (pid: number) => void;
  actions: PlayerAction[];
}

/**
 * BBGM-style Quick-Peek Player Scout Modal (works cleanly on both PC and Mobile without losing scroll!).
 */
export const QuickPlayerModal: React.FC<QuickPlayerModalProps> = ({
  state,
  pid,
  onClose,
  onOpenProfile,
  onCompare,
  onToggleWatch,
  actions,
}) => {
  const [showRatings, setShowRatings] = useState(false);
  const [overlay, setOverlay] = useState(false);
  if (pid === null) return null;
  const player = state.players.find((p) => p.pid === pid);
  if (!player) return null;

  const unseen = isUnseenProspect(state, player);
  const season = playerWheel(state, player);
  const wheel = showRatings ? ratingsWheel(player) : season;
  // The other player in this role at the same club, to lay over this one
  const mate = state.players
    .filter((p) => p.pid !== player.pid && p.role === player.role && player.tid >= 0 && p.tid === player.tid)
    .sort((a, b) => a.rosterSlot - b.rosterSlot)[0];
  const mateWheel = mate && (wheel.mode === 'ratings' ? ratingsWheel(mate) : playerWheel(state, mate));
  const persona = personaOf(player);
  const latest = player.storyline[player.storyline.length - 1]?.text;
  const story = latest ?? (player.stats.length > 0 ? careerStory(state, player).summary : persona.line);

  const team = player.tid >= 0 ? state.teams.find((t) => t.tid === player.tid) : undefined;
  const seasonLines = player.stats.filter((s) => s.season === state.season && !s.playoffs);
  const agg = aggregateStats(seasonLines);
  const adv = getPlayerAdvancedStats(player, state.season, false);
  const last5 = getPlayerLastNStats(state, player.pid, 5);
  const val = calcPlayerValue(player);

  return (
    <div className="lolsim-modal-backdrop peek-backdrop" onClick={onClose}>
      <div
        className="lolsim-modal-card peek-card"
        style={{ maxWidth: 520, animation: 'none' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <PlayerAvatar
              avatar={player.avatar}
              primaryColor={team?.color}
              secondaryColor={team?.secondaryColor}
              size={52}
            />
            <div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className={`badge role-badge ${getRoleColor(player.role)}`}>{player.role}</span>
                <strong style={{ fontSize: 17 }}>{player.ign}</strong> <Nick player={player} />
                <StoryTag pid={player.pid} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {team ? team.name : player.tid === -1 ? 'Free Agent' : 'Retired'} · Age {player.age} · {player.region}
              </div>
              <div style={{ marginTop: 4 }}>
                <ArchetypeBadge archetype={player.archetype} compact />
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close quick scout">
            <X size={14} />
          </button>
        </div>

        {/* Core Pills */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 8,
            marginTop: 12,
            padding: '8px 10px',
            borderRadius: 'var(--radius)',
            background: 'var(--bg-surface-alt)',
            border: '1px solid var(--border)',
            textAlign: 'center',
          }}
        >
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>OVR / POT</div>
            <div style={{ fontWeight: 800, fontSize: 14 }}>
              {player.ratings.ovr} / {potText(state, player)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>CONTRACT</div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              {formatMoney(player.contract.amount)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>VALUE</div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>{val}</div>
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-muted)' }}>
              <Term of="impact">IMPACT</Term>
            </div>
            <div style={{ fontWeight: 700, fontSize: 13 }}>
              {summarizeImpact(player.stats)?.impact.toFixed(0) ?? '—'}
            </div>
          </div>
        </div>

        {!unseen && (
          <div className="peek-wheel">
            <StatWheel
              wheel={wheel}
              size={200}
              labels
              mid={player.ratings.ovr}
              compare={overlay && mateWheel?.mode === wheel.mode ? mateWheel.values : undefined}
            />
            <div className="peek-wheel-side">
              <strong>{persona.title}</strong>
              <p>{story}</p>
              <div className="row-wrap" style={{ gap: 4 }}>
                {season.mode === 'season' && (
                  <button type="button" className="btn btn-sm" onClick={() => setShowRatings((v) => !v)}>
                    {showRatings ? 'Show season' : 'Show ratings'}
                  </button>
                )}
                {mate && (
                  <button
                    type="button"
                    className={`btn btn-sm${overlay ? ' btn-primary' : ''}`}
                    aria-pressed={overlay}
                    onClick={() => setOverlay((v) => !v)}
                  >
                    vs {mate.ign}
                  </button>
                )}
              </div>
              <span className="preview-sub">
                {wheel.mode === 'season' ? `Against other ${player.role} players, out of 100` : 'Ratings, out of 100'}
              </span>
            </div>
          </div>
        )}

        {/* Season & Last 5 Form */}
        <div
          style={{
            marginTop: 10,
            padding: '8px 10px',
            borderRadius: 'var(--radius)',
            border: '1px solid var(--border)',
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>S{state.season} ({agg.gp} GP)</span>
            <strong>
              {agg.gp > 0
                ? `${formatKda(agg.kills, agg.deaths, agg.assists)} KDA · ${Math.round(agg.dpm)} DPM · ${formatSigned(Math.round(agg.goldDiff15 / agg.gp))} GD@15`
                : 'No games yet'}
            </strong>
          </div>
          {last5.gp > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>
                Last {last5.gp}:{' '}
                <strong style={{ color: last5.wins >= last5.losses ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                  {last5.wins}-{last5.losses}
                </strong>
              </span>
              <span>
                {last5.kda.toFixed(2)} KDA · {last5.avgDpm} DPM · {formatSigned(last5.avgGd15)} GD@15 · OP {last5.avgOp.toFixed(1)}
              </span>
            </div>
          )}
        </div>

        {player.skills.length > 0 && (
          <div className="row-wrap" style={{ gap: 4, marginTop: 8 }}>
            {player.skills.map((sk) => (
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

        <div style={{ marginTop: 12 }}>
          <PlayerActions pid={player.pid} actions={actions} />
        </div>

        {/* Actions */}
        <div className="row-wrap" style={{ marginTop: 14, justifyContent: 'space-between', gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn btn-sm ${player.watch ? 'btn-primary' : ''}`}
              onClick={() => onToggleWatch(player.pid)}
            >
              <Star size={13} fill={player.watch ? 'currentColor' : 'none'} />
              {player.watch ? 'Following' : 'Follow'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onClose();
                onCompare(player.pid);
              }}
            >
              <GitCompare size={13} />
              Compare
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              onClose();
              onOpenProfile(player.pid);
            }}
          >
            Full Profile
            <ExternalLink size={13} />
          </button>
        </div>
      </div>
    </div>
  );
};
