import React, { useMemo, useState } from 'react';
import { finishingOrder, QUALIFIER_PLACES, qualifierPath, worldsBound } from '../engine/qualifier';
import { summarizeImpact } from '../engine/impact';
import { getTeamStarters } from '../engine/ratings';
import { abroadQualified, HOME_LEAGUE, HOME_PLACES, leagueOfClub, placesFor, worldTable } from '../engine/worldLeagues';
import { ARCHETYPE_LABELS, LeagueState, Player, Role, ROLES, TeamIconId } from '../types';
import { formatKda, getRatingColor, getRoleColor, ordinal } from '../utils/format';
import { avgStarterOvr, ERA_TEXT } from './ClubForm';
import { PlayerAvatar } from './PlayerAvatar';
import { TeamLogo } from './TeamLogo';

const ROLE_BG: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

const LEAGUE_FILTERS = ['ALL', 'LCK', 'LPL', 'LEC', 'PCS'] as const;

interface PreviewClub {
  id: string;
  tid?: number;
  name: string;
  abbrev: string;
  color: string;
  secondaryColor: string;
  icon?: TeamIconId;
  league: string;
  seedNum: number;
  seedLabel: string;
  ovr: number;
  starters: Player[];
  starPid?: number;
  worldsTitles: number;
  isForeign: boolean;
}

function buildPreviewNote(state: LeagueState, p: Player, club: PreviewClub): string {
  const parts: string[] = [ARCHETYPE_LABELS[p.archetype]];
  if (p.skills.length > 0) parts.push(p.skills.slice(0, 2).join('/'));
  if (club.tid !== undefined) {
    const reg = p.stats.filter((s) => s.season === state.season && !s.playoffs);
    const gp = reg.reduce((n, s) => n + s.gp, 0);
    if (gp >= 4) {
      const k = reg.reduce((n, s) => n + s.kills, 0);
      const d = reg.reduce((n, s) => n + s.deaths, 0);
      const a = reg.reduce((n, s) => n + s.assists, 0);
      const imp = summarizeImpact(reg)?.impact;
      parts.push(imp ? `${formatKda(k, d, a)} KDA · ${imp.toFixed(0)} Imp` : `${formatKda(k, d, a)} KDA`);
    }
  } else if (p.age <= 19) {
    parts.push('Rising teen');
  } else if (club.worldsTitles > 0) {
    parts.push(`${club.worldsTitles}× Worlds club`);
  }
  return parts.join(' · ');
}

/** Before Worlds: Meet the Worlds (seeds, league strength, contenders) & Meet the Players. */
export const WorldsPreview: React.FC<{
  state: LeagueState;
  onSelectTeam: (tid: number) => void;
  onSelectPlayer?: (pid: number) => void;
  onNavigate: (view: string) => void;
}> = ({ state, onSelectTeam, onSelectPlayer, onNavigate }) => {
  const [tab, setTab] = useState<'worlds' | 'players'>('worlds');
  const [leagueFilter, setLeagueFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'foreign' | 'home'>('all');

  const playing = state.abroad?.season === state.season;
  const extra = placesFor(state, HOME_LEAGUE) > HOME_PLACES;
  const homeSlots = HOME_PLACES + (extra ? 1 : 0);
  const decided = state.phase !== 'REGULAR_SEASON';
  const bound = worldsBound(state);
  const order = finishingOrder(state).slice(0, QUALIFIER_PLACES);
  const settled = bound.length > 0;
  const leaguePids = useMemo(() => new Set(state.players.map((p) => p.pid)), [state.players]);

  const foreignClubs = useMemo(() => {
    if (!playing) return [];
    return abroadQualified(state)
      .map((id) => state.internationalRivals?.find((r) => r.id === id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map((r) => {
        const league = leagueOfClub(r.id);
        const table = worldTable(state, league);
        const idx = table.findIndex((x) => x.id === r.id);
        const row = idx >= 0 ? table[idx] : undefined;
        const seedNum = idx >= 0 ? idx + 1 : 99;
        const seedLabel = idx >= 0 ? `${league} #${seedNum}` : league;
        const ovr = avgStarterOvr(r);
        const star =
          (r.star && r.starters.find((p) => p.pid === r.star!.pid)) ??
          [...r.starters].sort((a, b) => b.ratings.ovr - a.ratings.ovr)[0];
        return {
          rival: r,
          league,
          seedNum,
          seedLabel,
          row,
          ovr,
          star,
          previewClub: {
            id: r.id,
            name: r.name,
            abbrev: r.abbrev,
            color: r.color,
            secondaryColor: r.secondaryColor,
            icon: r.icon,
            league,
            seedNum,
            seedLabel,
            ovr,
            starters: r.starters,
            starPid: r.star?.pid,
            worldsTitles: r.worldsTitles,
            isForeign: true,
          } satisfies PreviewClub,
        };
      })
      .sort((a, b) => b.ovr - a.ovr || a.seedNum - b.seedNum);
  }, [state, playing]);

  const homeClubs = useMemo<PreviewClub[]>(() => {
    const tids = settled ? bound : order.slice(0, homeSlots);
    return tids
      .map((tid, i) => {
        const t = state.teams.find((x) => x.tid === tid);
        if (!t) return undefined;
        const starters = getTeamStarters(state.players, tid);
        const ovr =
          starters.length > 0
            ? Math.round(starters.reduce((sum, p) => sum + p.ratings.ovr, 0) / starters.length)
            : 0;
        return {
          id: `reg-${tid}`,
          tid,
          name: t.name,
          abbrev: t.abbrev,
          color: t.color,
          secondaryColor: t.secondaryColor,
          icon: t.icon,
          league: HOME_LEAGUE,
          seedNum: i + 1,
          seedLabel: `${HOME_LEAGUE} #${i + 1}`,
          ovr,
          starters,
          worldsTitles: (state.worldsHistory ?? []).filter((w) => w.championId === `reg-${tid}`).length,
          isForeign: false,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [state, settled, bound, order, homeSlots]);

  const leagueStrength = useMemo(() => {
    const all: PreviewClub[] = [...homeClubs, ...foreignClubs.map((c) => c.previewClub)];
    const byLeague = new Map<string, PreviewClub[]>();
    for (const c of all) {
      const list = byLeague.get(c.league) ?? [];
      list.push(c);
      byLeague.set(c.league, list);
    }
    return [...byLeague.entries()]
      .map(([league, clubs]) => ({
        league,
        count: clubs.length,
        avgOvr: Math.round(clubs.reduce((s, c) => s + c.ovr, 0) / Math.max(1, clubs.length)),
      }))
      .sort((a, b) => b.avgOvr - a.avgOvr);
  }, [homeClubs, foreignClubs]);

  const allPreviewPlayers = useMemo(() => {
    const clubs: PreviewClub[] = [...homeClubs, ...foreignClubs.map((c) => c.previewClub)];
    return clubs
      .flatMap((club) =>
        club.starters.slice(0, 5).map((p) => ({
          player: p,
          club,
          isStar: club.starPid === p.pid,
        }))
      )
      .sort((a, b) => b.player.ratings.ovr - a.player.ratings.ovr);
  }, [homeClubs, foreignClubs]);

  const roleLeaders = useMemo(
    () =>
      ROLES.map((role) => ({
        role,
        entry: allPreviewPlayers.find((x) => x.player.role === role),
      })),
    [allPreviewPlayers]
  );

  const filteredPlayers = useMemo(
    () =>
      allPreviewPlayers
        .filter((x) => roleFilter === 'ALL' || x.player.role === roleFilter)
        .filter(
          (x) =>
            scopeFilter === 'all' ||
            (scopeFilter === 'foreign' ? x.club.isForeign : !x.club.isForeign)
        )
        .slice(0, 15),
    [allPreviewPlayers, roleFilter, scopeFilter]
  );

  const visibleForeign = useMemo(
    () => foreignClubs.filter((c) => leagueFilter === 'ALL' || c.league === leagueFilter),
    [foreignClubs, leagueFilter]
  );

  const renderPlayerLink = (p: Player) => {
    if (onSelectPlayer && leaguePids.has(p.pid)) {
      return (
        <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
          <strong>{p.ign}</strong>
        </button>
      );
    }
    return <strong data-hover-pid={p.pid}>{p.ign}</strong>;
  };

  return (
    <div className="card stack" style={{ gap: 12 }}>
      <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>
            {settled ? 'Worlds Preview' : 'The way to Worlds, if it ended today'}
          </div>
          <p className="preview-sub" style={{ margin: 0 }}>
            Champion goes straight there; places 2 to 8 play a qualifier for {extra ? 'three' : 'two'} more. Sixteen clubs meet at Worlds.
          </p>
        </div>
        <div className="rift-pulse-tabs" role="tablist" aria-label="Worlds preview">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'worlds'}
            className={`rift-pulse-tab${tab === 'worlds' ? ' active' : ''}`}
            onClick={() => setTab('worlds')}
          >
            Meet the Worlds
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'players'}
            className={`rift-pulse-tab${tab === 'players' ? ' active' : ''}`}
            onClick={() => setTab('players')}
          >
            Meet the Players
          </button>
        </div>
      </div>

      {tab === 'worlds' && (
        <div className="stack" style={{ gap: 12 }}>
          <div className="grid-3">
            {order.map((tid, i) => {
              const team = state.teams.find((t) => t.tid === tid)!;
              const boundIdx = bound.indexOf(tid);
              return (
                <div key={tid} className="worlds-course">
                  <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={26} />
                  <div>
                    <div className="row-wrap" style={{ gap: 5 }}>
                      <button type="button" className="player-link" onClick={() => onSelectTeam(tid)}>
                        {team.name}
                      </button>
                      {boundIdx >= 0 && (
                        <span className="worlds-seed-tag">
                          {HOME_LEAGUE} #{boundIdx + 1}
                        </span>
                      )}
                    </div>
                    <div className="worlds-intro-sub">
                      {ordinal(i + 1)} · {boundIdx >= 0 ? 'going to Worlds' : qualifierPath(i + 1, extra)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {leagueStrength.length > 0 && (
            <div className="worlds-league-strip" aria-label="League strength snapshot">
              <span className="preview-sub" style={{ alignSelf: 'center', fontWeight: 700 }}>
                League strength:
              </span>
              {leagueStrength.map((ls) => (
                <span key={ls.league} className="badge archetype-badge" style={{ fontSize: 11.5 }}>
                  <strong>{ls.league}</strong> ({ls.count}) · Avg{' '}
                  <strong className={getRatingColor(ls.avgOvr)}>{ls.avgOvr}</strong>
                </span>
              ))}
            </div>
          )}

          <div>
            <div className="row-wrap" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <div className="bracket-round-title" style={{ margin: 0 }}>
                {decided ? 'Waiting at Worlds' : 'Holding a Worlds place abroad'}
              </div>
              {playing && (
                <div className="row-wrap" style={{ gap: 4 }}>
                  {LEAGUE_FILTERS.map((lg) => (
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
              )}
            </div>
            {!playing ? (
              <p className="preview-sub">The other leagues start with yours.</p>
            ) : (
              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th>Seed</th>
                      <th className="sticky-col">Team</th>
                      <th>Record</th>
                      <th>Form</th>
                      <th className="num">OVR</th>
                      <th>Star to Watch</th>
                      <th className="num">Titles</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleForeign.map(({ rival: r, seedLabel, row, ovr, star }) => (
                      <tr key={r.id}>
                        <td>
                          <span className="worlds-seed-tag">{seedLabel}</span>
                        </td>
                        <td className="sticky-col">
                          <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                            <TeamLogo abbrev={r.abbrev} color={r.color} secondaryColor={r.secondaryColor} icon={r.icon} size={19} />
                            <button type="button" className="player-link" onClick={() => onNavigate(`world/${r.id}`)}>
                              {r.name}
                            </button>
                          </div>
                        </td>
                        <td>{row ? `${row.wins}–${row.losses}` : '—'}</td>
                        <td>{r.era && ERA_TEXT[r.era.phase]}</td>
                        <td className="num">
                          <strong className={getRatingColor(ovr)}>{ovr}</strong>
                        </td>
                        <td>
                          {star ? (
                            <span className="row-wrap" style={{ gap: 5, fontSize: 12 }}>
                              <span
                                className={`badge role-badge ${getRoleColor(star.role)}`}
                                style={{ background: ROLE_BG[star.role], fontSize: 9.5, minWidth: 26 }}
                              >
                                {star.role}
                              </span>
                              <strong>{star.ign}</strong>
                              <span className="preview-sub">
                                <span className={getRatingColor(star.ratings.ovr)}>{star.ratings.ovr}</span> · Age {star.age}
                              </span>
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="num">{r.worldsTitles}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'players' && (
        <div className="stack" style={{ gap: 12 }}>
          {allPreviewPlayers.length === 0 ? (
            <p className="preview-sub">No Worlds contenders are ready yet.</p>
          ) : (
            <>
              <div>
                <div className="bracket-round-title" style={{ margin: '0 0 6px' }}>
                  Top by role heading to Worlds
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
                              {renderPlayerLink(entry.player)}
                            </div>
                            <div className="preview-sub" style={{ fontSize: 11 }}>
                              {entry.club.abbrev} · {entry.club.seedLabel}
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
                  {(
                    [
                      ['all', 'All Leagues'],
                      ['foreign', 'Foreign Clubs'],
                      ['home', 'Your League'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`btn btn-sm${scopeFilter === id ? ' btn-primary' : ''}`}
                      onClick={() => setScopeFilter(id)}
                    >
                      {label}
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
                      <th>Scouting Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPlayers.map(({ player: p, club, isStar }, idx) => (
                      <tr key={`${club.id}-${p.pid}`} className={club.tid === state.userTid ? 'row-user' : ''}>
                        <td className="num">{idx + 1}</td>
                        <td className="sticky-col">
                          <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                            <PlayerAvatar avatar={p.avatar} primaryColor={club.color} secondaryColor={club.secondaryColor} size={24} />
                            {renderPlayerLink(p)}
                            {isStar && (
                              <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.18)', color: 'var(--accent-amber)', fontSize: 10 }}>
                                ★ Star
                              </span>
                            )}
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
                            ) : (
                              <button type="button" className="player-link" onClick={() => onNavigate(`world/${club.id}`)}>
                                {club.abbrev}
                              </button>
                            )}
                            <span className="worlds-seed-tag">{club.seedLabel}</span>
                          </div>
                        </td>
                        <td className="num">
                          <strong className={getRatingColor(p.ratings.ovr)}>{p.ratings.ovr}</strong>
                        </td>
                        <td className="preview-sub" style={{ whiteSpace: 'normal', fontSize: 12 }}>
                          {buildPreviewNote(state, p, club)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
