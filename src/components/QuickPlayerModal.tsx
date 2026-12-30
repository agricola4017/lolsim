import { StoryTag } from './StoryTag';
import { Nick } from './story/Nick';
import React, { useState } from 'react';
import { careerStory } from '../engine/story/career';
import { personaOf } from '../engine/story/persona';
import { playstyleOf } from '../engine/playstyle';
import { dutyOf, rolePoints } from '../engine/roleMeta';
import { playerWheel, ratingsWheel } from '../engine/wheel';
import { isUnseenProspect } from '../engine/origin';
import { StatWheel } from './StatWheel';
import { ExternalLink, GitCompare, Star, X } from 'lucide-react';
import { LeagueState, Player, RatingKey, ROLE_LABELS, SKILL_BADGE_INFO } from '../types';
import { calcPlayerValue, RATING_GROUPS } from '../engine/ratings';
import { getYearsStarted } from '../engine/veterancy';
import { summarizeImpact } from '../engine/impact';
import { formatMoney, getRoleColor } from '../utils/format';
import { moodOf } from '../engine/mood';
import { OvrDelta } from './OvrDelta';
import { PerformanceTable, playedSeasons, seasonRow } from './PlayerGlance';
import { ArchetypeBadge } from './ArchetypeBadge';
import { PlayerAction, PlayerActions } from './PlayerActions';
import { Term } from './Term';
import { PlayerAvatar } from './PlayerAvatar';
import { RivalStory, VersusYours } from './RivalGlance';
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

type PeekTab = 'wheel' | 'career';
const PEEK_TABS: [PeekTab, string][] = [
  ['wheel', 'Stat wheel'],
  ['career', 'Career'],
];
/** Rating names short enough for four columns on a phone. */
const SHORT_NAMES: Partial<Record<RatingKey, string>> = {
  adaptability: 'Adapt',
  fortitude: 'Grit',
  consistency: 'Steady',
  teamPlayer: 'Team play',
  leadership: 'Leader',
  teamFighting: 'Teamfight',
  riskTaking: 'Risk',
  positioning: 'Position',
  skillShots: 'Skillshot',
  lastHitting: 'Last hit',
  summonerSpells: 'Spells',
  injuryResistance: 'Durable',
};
const tone = (value: number) => (value >= 70 ? 'up' : value < 40 ? 'down' : undefined);
const CAREER_PAGE = 5;

/**
 * BBGM-style Quick-Peek Player Scout Modal (works cleanly on both PC and Mobile without losing scroll!).
 */
export const QuickPlayerModal: React.FC<QuickPlayerModalProps> = (props) => {
  const player = props.pid === null ? undefined : props.state.players.find((p) => p.pid === props.pid);
  // Keyed by player, so each one opens on the first tab
  return player ? <PeekCard key={player.pid} {...props} player={player} /> : null;
};

/** Everything worth reading is on the first view; the tabs only open deeper detail. */
const PeekCard: React.FC<QuickPlayerModalProps & { player: Player }> = ({
  state,
  player,
  onClose,
  onOpenProfile,
  onCompare,
  onToggleWatch,
  actions,
}) => {
  const [tab, setTab] = useState<PeekTab | null>(null);
  const [page, setPage] = useState(0);
  const [showRatings, setShowRatings] = useState(false);
  const [overlay, setOverlay] = useState(false);

  const unseen = isUnseenProspect(state, player);
  const season = playerWheel(state, player);
  const wheel = showRatings ? ratingsWheel(player) : season;
  // The other player in this role at the same club, to lay over this one
  const mate = state.players
    .filter((p) => p.pid !== player.pid && p.role === player.role && player.tid >= 0 && p.tid === player.tid)
    .sort((a, b) => a.rosterSlot - b.rosterSlot)[0];
  const mateWheel = mate && (wheel.mode === 'ratings' ? ratingsWheel(mate) : playerWheel(state, mate));
  const persona = personaOf(player);
  const playstyle = playstyleOf(player);
  const latest = player.storyline[player.storyline.length - 1]?.text;
  const story = latest ?? (player.stats.length > 0 ? careerStory(state, player).summary : persona.line);

  const team = player.tid >= 0 ? state.teams.find((t) => t.tid === player.tid) : undefined;
  const mood = player.tid === state.userTid ? moodOf(state, player)?.word : undefined;
  const expiring = player.tid >= 0 && player.contract.exp <= state.season;
  const careers = playedSeasons(player);
  const pages = Math.max(1, Math.ceil(careers.length / CAREER_PAGE));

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
              size={44}
            />
            <div>
              <div className="row-wrap" style={{ gap: 6 }}>
                <span className={`badge role-badge ${getRoleColor(player.role)}`}>{player.role}</span>
                <strong style={{ fontSize: 17 }}>{player.ign}</strong> <Nick player={player} />
                <StoryTag pid={player.pid} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {team ? `${team.name} · ${player.rosterSlot < 5 ? 'Starter' : 'Bench'}` : player.tid === -1 ? 'Free Agent' : player.tid === -3 ? 'Academy' : player.tid === -4 ? 'Abroad' : 'Retired'} · {player.region}
              </div>
            </div>
          </div>

          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close quick scout">
            <X size={14} />
          </button>
        </div>

        <div className="glance-strip">
          <div>
            <span>Age</span>
            <strong>{player.age}</strong>
          </div>
          <div>
            <span>OVR</span>
            <strong>
              {player.ratings.ovr}
              <OvrDelta player={player} />
            </strong>
          </div>
          <div>
            <span>POT</span>
            <strong>{potText(state, player)}</strong>
          </div>
          <div>
            <span>
              <Term of="impact">Impact</Term>
            </span>
            <strong>{summarizeImpact(player.stats)?.impact.toFixed(0) ?? '—'}</strong>
            <small>career</small>
          </div>
          <div>
            <span>Pay</span>
            <strong>{formatMoney(player.contract.amount)}</strong>
            {team && <small className={expiring ? 'down' : undefined}>{expiring ? 'expiring' : `to S${player.contract.exp}`}</small>}
          </div>
          <div>
            <span>Value</span>
            <strong>{calcPlayerValue(player)}</strong>
          </div>
        </div>

        <PerformanceTable state={state} player={player} />

        <VersusYours state={state} player={player} />
        <RivalStory state={state} player={player} />

        {!unseen && season.mode === 'season' && (
          <>
            <div className="peek-label">This season against other {player.role} players, out of 100</div>
            <div className="peek-versus">
              {season.axes.map((axis, i) => (
                <div key={axis}>
                  <span>{axis}</span>
                  <strong className={tone(season.values[i])}>{season.values[i]}</strong>
                </div>
              ))}
            </div>
          </>
        )}

        {!unseen && (
          <div className="peek-groups">
            {RATING_GROUPS.map((group) => (
              <div key={group.title}>
                <div className="peek-label">{group.title}</div>
                {group.keys.map(({ key, label }) => (
                  <div key={key} className="peek-rating">
                    <span>{SHORT_NAMES[key] ?? label}</span>
                    <strong className={tone(player.ratings[key])}>{player.ratings[key]}</strong>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        <div className="peek-about">
          <div className="row-wrap" style={{ gap: 4 }}>
            <ArchetypeBadge archetype={player.archetype} compact />
            {player.skills.map((sk) => (
              <span key={sk} className="skill-badge" title={SKILL_BADGE_INFO[sk].desc}>
                {SKILL_BADGE_INFO[sk].name}
              </span>
            ))}
          </div>
          <div className="preview-sub">
            {team && `${player.yearsWithTeam} yr with team · started ${getYearsStarted(player)} · `}
            {mood && `${mood} · `}
            {(player.fatigue ?? 0) >= 40 && `${(player.fatigue ?? 0) >= 56 ? 'Tired' : 'Tiring'} · `}
            {player.streak && `${player.streak.hot ? 'Hot' : 'Cold'} streak · `}
            {persona.title}
          </div>
          <p>
            <strong>{playstyle?.style.name ?? 'All-rounder'}</strong>
            {playstyle && `: ${playstyle.style.does}. ${playstyle.style.price}.`}
          </p>
          {!unseen && (
            <div className="preview-sub">
              {ROLE_LABELS[player.role]} is a {dutyOf(player.role, state.season)} role this season:{' '}
              {rolePoints(player, player.role, state.season) >= 0.5
                ? `+${Math.round(rolePoints(player, player.role, state.season))} in matches`
                : `no bonus, their ${dutyOf(player.role, state.season) === 'carry' ? 'selfish' : 'team'} ratings aren’t ahead`}
            </div>
          )}
          <p>{story}</p>
        </div>

        <div className="tabs peek-tabs" role="tablist" aria-label="Deeper detail">
          {PEEK_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`tab-btn${tab === id ? ' active' : ''}`}
              onClick={() => setTab(tab === id ? null : id)}
            >
              {label} {tab === id ? '▴' : '▾'}
            </button>
          ))}
        </div>

        {tab === 'wheel' &&
          (unseen ? (
            <p className="peek-panel preview-sub">Ratings unseen. Scout or draft to reveal.</p>
          ) : (
            <div className="peek-wheel peek-panel">
              <StatWheel
                wheel={wheel}
                size={200}
                labels
                mid={player.ratings.ovr}
                compare={overlay && mateWheel?.mode === wheel.mode ? mateWheel.values : undefined}
              />
              <div className="peek-wheel-side">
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
          ))}

        {tab === 'career' && (
          <div className="peek-panel">
            {careers.length === 0 ? (
              <p className="preview-sub">No seasons on record yet.</p>
            ) : (
              <div className="glance-perf">
                <table>
                  <thead>
                    <tr>
                      <th>Season</th>
                      <th>Age</th>
                      <th>Team</th>
                      <th>GP</th>
                      <th>KDA</th>
                      <th>DPM</th>
                      <th>Impact</th>
                    </tr>
                  </thead>
                  <tbody>
                    {careers.slice(page * CAREER_PAGE, (page + 1) * CAREER_PAGE).map((year) => {
                      const row = seasonRow(player, year);
                      const clubs = [...new Set(row.lines.map((l) => state.teams.find((t) => t.tid === l.tid)?.abbrev ?? '—'))];
                      return (
                        <tr key={year}>
                          <th scope="row">S{year}</th>
                          <td>{player.age - (state.season - year)}</td>
                          <td>{clubs.join('/')}</td>
                          <td>{row.gp}</td>
                          <td>{row.kda.toFixed(2)}</td>
                          <td>{row.dpm}</td>
                          <td>{row.impact?.toFixed(0) ?? '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <div className="row-wrap peek-pager">
                <button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>
                  Newer
                </button>
                <span className="preview-sub">
                  {page + 1} of {pages}
                </span>
                <button type="button" className="btn btn-sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
                  Older
                </button>
              </div>
            )}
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
