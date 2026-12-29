import React, { useMemo, useState } from 'react';
import { clashGrudge } from '../engine/clash';
import { currentRound } from '../engine/worldsFormat';
import { grudgeLine, starLine, yearLines } from '../engine/worldsStory';
import { ARCHETYPE_LABELS, InternationalTeam, LeagueState, Player, Role, ROLES, WorldsTournament } from '../types';
import { formatKda, formatSigned, getRatingColor, getRoleColor } from '../utils/format';
import {
  collectWorldsPlayersStats,
  formatWorldsSeed,
  worldsLeagueCode,
  worldsSeedNumber,
} from '../utils/worldsDisplay';
import { avgStarterOvr, OvrChange } from './ClubForm';
import { PlayerAvatar } from './PlayerAvatar';
import { TeamLogo } from './TeamLogo';

/** Stops a score such as 3–1 from splitting over two lines. */
const keepScoresTogether = (text: string) => text.replace(/(\d)–(?=\d)/g, '$1\u2060–\u2060');

const LEAGUES: Record<string, string> = {
  PRL: 'Your league',
  LCK: 'LCK, Korea',
  LPL: 'LPL, China',
  LEC: 'LEC, Europe',
  PCS: 'PCS, Pacific',
};

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

/** "LCK #2" is in the LCK. The wildcard and a friend's visiting club have no league of their own here. */
const leagueOf = (club: InternationalTeam) => {
  const league = club.tid !== undefined ? 'PRL' : club.seedLabel.split(' ')[0];
  return LEAGUES[league] ?? (league === 'Guest' ? 'Guest' : 'Wildcard');
};

/** Meet the teams & Meet the players at Worlds, with seeds, scouting lines and live tournament stats. */
export const WorldsTeamCards: React.FC<{
  state: LeagueState;
  worlds: WorldsTournament;
  userTid: number;
  onSelectTeam: (tid: number) => void;
  onSelectPlayer?: (pid: number) => void;
  onNavigate?: (view: string) => void;
}> = ({ state, worlds, userTid, onSelectTeam, onSelectPlayer, onNavigate }) => {
  const [tab, setTab] = useState<'teams' | 'players'>('teams');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [leagueFilter, setLeagueFilter] = useState<string>('ALL');

  const mine = worlds.participants.find((p) => p.tid === userTid)?.id;
  const round = currentRound(worlds);
  const match = worlds.series.find((s) => s.round === round && !s.winnerId && mine && [s.blueId, s.redId].includes(mine));
  const next = match && (match.blueId === mine ? match.redId : match.blueId);
  const current = worlds.season === state.season;
  const leaguePids = useMemo(() => new Set(state.players.map((p) => p.pid)), [state.players]);
  const statsByPid = useMemo(() => collectWorldsPlayersStats(worlds), [worlds]);

  const leagues = [...new Set([...Object.values(LEAGUES), ...worlds.participants.map(leagueOf)])]
    .map((name) => ({
      name,
      clubs: worlds.participants
        .filter((p) => leagueOf(p) === name)
        .sort((a, b) => worldsSeedNumber(a) - worldsSeedNumber(b) || avgStarterOvr(b) - avgStarterOvr(a)),
    }))
    .filter((l) => l.clubs.length > 0);

  const playerEntries = useMemo(() => {
    const out = worlds.participants.flatMap((club) =>
      club.starters.slice(0, 5).map((player) => {
        const agg = statsByPid.get(player.pid);
        const lg = worldsLeagueCode(club);
        const normLeague = LEAGUES[lg] ? lg : 'WC';
        return {
          player,
          club,
          seed: formatWorldsSeed(club),
          leagueCode: normLeague,
          agg,
          rankScore: agg && agg.gp >= 2 ? agg.mvpScoreSum / agg.gp : player.ratings.ovr / 10,
        };
      })
    );
    return out.sort((a, b) => {
      const aHas = Boolean(a.agg && a.agg.gp >= 2);
      const bHas = Boolean(b.agg && b.agg.gp >= 2);
      if (aHas && bHas) return b.rankScore - a.rankScore;
      return b.player.ratings.ovr - a.player.ratings.ovr;
    });
  }, [worlds.participants, statsByPid]);

  const roleLeaders = useMemo(
    () =>
      ROLES.map((role) => ({
        role,
        entry: playerEntries.find((e) => e.player.role === role),
      })),
    [playerEntries]
  );

  const filteredPlayers = useMemo(
    () =>
      playerEntries
        .filter((e) => roleFilter === 'ALL' || e.player.role === roleFilter)
        .filter((e) => leagueFilter === 'ALL' || e.leagueCode === leagueFilter)
        .slice(0, 20),
    [playerEntries, roleFilter, leagueFilter]
  );

  const hasBlurbs = worlds.participants.some((p) => p.blurb);
  if (!hasBlurbs && worlds.participants.every((p) => p.starters.length === 0)) return null;

  const renderPlayerName = (p: Player) => {
    if (onSelectPlayer && leaguePids.has(p.pid)) {
      return (
        <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
          <strong>{p.ign}</strong>
        </button>
      );
    }
    return <strong data-hover-pid={p.pid}>{p.ign}</strong>;
  };

  const renderStatLine = (p: Player, agg = statsByPid.get(p.pid)) => {
    if (agg && agg.gp > 0) {
      const kda = formatKda(agg.kills, agg.deaths, agg.assists);
      const dpm = Math.round(agg.damage / Math.max(1, agg.minutes));
      const gd15 = Math.round(agg.goldDiff15 / agg.gp);
      return `${agg.gp} GP · ${agg.wins}-${agg.gp - agg.wins} · ${kda} KDA · ${dpm} DPM · ${formatSigned(gd15)} GD@15`;
    }
    const sk = p.skills.length > 0 ? ` · ${p.skills.slice(0, 2).join('/')}` : '';
    return `${ARCHETYPE_LABELS[p.archetype]}${sk}`;
  };

  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div className="card-title" style={{ marginBottom: 0 }}>
          {tab === 'teams' ? 'Meet the teams' : 'Meet the players'}
        </div>
        <div className="rift-pulse-tabs" role="tablist" aria-label="Worlds showcase">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'teams'}
            className={`rift-pulse-tab${tab === 'teams' ? ' active' : ''}`}
            onClick={() => setTab('teams')}
          >
            Meet the teams
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'players'}
            className={`rift-pulse-tab${tab === 'players' ? ' active' : ''}`}
            onClick={() => setTab('players')}
          >
            Meet the players
          </button>
        </div>
      </div>

      {tab === 'teams' && (
        <div className="worlds-leagues">
          {leagues.map(({ name, clubs }) => (
            <section key={name} className="worlds-league" aria-label={name}>
              <h3 className="bracket-round-title">{name}</h3>
              {clubs.map((team) => {
                const { blurb } = team;
                const ovr = avgStarterOvr(team);
                const seed = formatWorldsSeed(team);
                const notes = current
                  ? [
                      team.id === mine ? undefined : clashGrudge(state, team.id),
                      team.id === mine ? undefined : grudgeLine(state, team.id, 'past'),
                      starLine(state, team),
                      ...yearLines(team),
                    ].filter(Boolean)
                  : [];
                return (
                  <details
                    key={`${team.id}-${team.id === next}`}
                    className={`worlds-intro${team.id === mine ? ' user' : ''}`}
                    style={{ borderLeftColor: team.color }}
                    open={team.id === next}
                  >
                    <summary>
                      <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={26} />
                      <span className="worlds-intro-name">
                        <span className="row-wrap" style={{ gap: 5 }}>
                          <strong>{team.name}</strong>
                          <span className="worlds-seed-tag">{seed}</span>
                          {team.worldsTitles > 0 && (
                            <span
                              className="badge"
                              style={{ background: 'rgba(245, 158, 11, 0.18)', color: 'var(--accent-amber)', fontSize: 9.5 }}
                            >
                              {team.worldsTitles}× Worlds
                            </span>
                          )}
                        </span>
                        <span className="worlds-intro-sub">
                          {worlds.topSeed === team.id && 'Top seed · '}
                          {team.id === next ? 'Your next opponent' : blurb && `${blurb.record} · ${blurb.placing}`}
                        </span>
                      </span>
                      <span className="worlds-intro-ovr">
                        <strong className={getRatingColor(ovr)}>{ovr}</strong> <OvrChange club={team} />
                      </span>
                    </summary>
                    {notes.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    {blurb && (
                      <>
                        <p>{keepScoresTogether(blurb.journey)}</p>
                        <p>{blurb.playstyle}</p>
                      </>
                    )}
                    <ul>
                      {team.starters.slice(0, 5).map((p) => {
                        const agg = statsByPid.get(p.pid);
                        return (
                          <li key={p.pid}>
                            <span className={getRatingColor(p.ratings.ovr)}>{p.ratings.ovr}</span>
                            {renderPlayerName(p)}
                            <span className="worlds-intro-line">
                              {p.role} · Age {p.age} ·{' '}
                              {agg && agg.gp > 0
                                ? `${agg.gp} GP, ${formatKda(agg.kills, agg.deaths, agg.assists)} KDA, ${Math.round(agg.damage / Math.max(1, agg.minutes))} DPM`
                                : ARCHETYPE_LABELS[p.archetype]}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {team.tid !== undefined ? (
                      <button type="button" className="btn btn-sm" onClick={() => onSelectTeam(team.tid!)}>
                        See the club
                      </button>
                    ) : (
                      onNavigate &&
                      team.id.startsWith('intl-') &&
                      state.internationalRivals?.some((r) => r.id === team.id) && (
                        <button type="button" className="btn btn-sm" onClick={() => onNavigate(`world/${team.id}`)}>
                          See the club
                        </button>
                      )
                    )}
                  </details>
                );
              })}
            </section>
          ))}
        </div>
      )}

      {tab === 'players' && (
        <div className="stack" style={{ gap: 12 }}>
          <div>
            <div className="bracket-round-title" style={{ margin: '0 0 6px' }}>
              Top by role at Worlds
            </div>
            <div className="worlds-role-leaders">
              {roleLeaders.map(({ role, entry }) => (
                <div key={role} className="kpi-tile" style={{ padding: '8px 10px' }}>
                  <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                    <span
                      className={`badge role-badge ${getRoleColor(role)}`}
                      style={{ background: ROLE_BG[role], fontSize: 10 }}
                    >
                      {role}
                    </span>
                    {entry && (
                      <strong className={getRatingColor(entry.player.ratings.ovr)}>
                        {entry.player.ratings.ovr}
                      </strong>
                    )}
                  </div>
                  {entry ? (
                    <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <PlayerAvatar
                        avatar={entry.player.avatar}
                        primaryColor={entry.club.color}
                        secondaryColor={entry.club.secondaryColor}
                        size={28}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {renderPlayerName(entry.player)}
                        </div>
                        <div className="preview-sub" style={{ fontSize: 11 }}>
                          {entry.club.abbrev} · {entry.seed}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <span className="preview-sub">—</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
            <div className="row-wrap" style={{ gap: 4 }}>
              {(['ALL', ...ROLES] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`btn btn-sm${roleFilter === r ? ' btn-primary' : ''}`}
                  onClick={() => setRoleFilter(r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="row-wrap" style={{ gap: 4 }}>
              {(['ALL', 'PRL', 'LCK', 'LPL', 'LEC', 'PCS', 'WC'] as const).map((lg) => (
                <button
                  key={lg}
                  type="button"
                  className={`btn btn-sm${leagueFilter === lg ? ' btn-primary' : ''}`}
                  onClick={() => setLeagueFilter(lg)}
                >
                  {lg}
                </button>
              ))}
            </div>
          </div>

          <div className="table-wrap">
            <table className="z-table">
              <thead>
                <tr>
                  <th className="num" style={{ width: 32 }}>#</th>
                  <th className="sticky-col">Player</th>
                  <th>Role</th>
                  <th className="num">Age</th>
                  <th>Club &amp; Seed</th>
                  <th className="num">OVR</th>
                  <th>Tournament Line</th>
                </tr>
              </thead>
              <tbody>
                {filteredPlayers.map(({ player: p, club, seed, agg }, idx) => (
                  <tr key={`${club.id}-${p.pid}`} className={club.tid === userTid ? 'row-user' : ''}>
                    <td className="num">{idx + 1}</td>
                    <td className="sticky-col">
                      <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <PlayerAvatar avatar={p.avatar} primaryColor={club.color} secondaryColor={club.secondaryColor} size={24} />
                        {renderPlayerName(p)}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge role-badge ${getRoleColor(p.role)}`}
                        style={{ background: ROLE_BG[p.role], fontSize: 10 }}
                      >
                        {p.role}
                      </span>
                    </td>
                    <td className="num">{p.age}</td>
                    <td>
                      <div className="row-wrap" style={{ gap: 5, flexWrap: 'nowrap' }}>
                        <TeamLogo abbrev={club.abbrev} color={club.color} secondaryColor={club.secondaryColor} icon={club.icon} size={16} />
                        {club.tid !== undefined ? (
                          <button type="button" className="player-link" onClick={() => onSelectTeam(club.tid!)}>
                            {club.abbrev}
                          </button>
                        ) : onNavigate && club.id.startsWith('intl-') ? (
                          <button type="button" className="player-link" onClick={() => onNavigate(`world/${club.id}`)}>
                            {club.abbrev}
                          </button>
                        ) : (
                          <strong>{club.abbrev}</strong>
                        )}
                        <span className="worlds-seed-tag">{seed}</span>
                      </div>
                    </td>
                    <td className="num">
                      <strong className={getRatingColor(p.ratings.ovr)}>{p.ratings.ovr}</strong>
                    </td>
                    <td className="preview-sub" style={{ whiteSpace: 'normal', fontSize: 12 }}>
                      {renderStatLine(p, agg)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
