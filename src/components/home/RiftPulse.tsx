import React, { useMemo, useState } from 'react';
import { alumni, alumnusLine, aroundLeague } from '../../engine/aroundLeague';
import { clubKey, isFollowing } from '../../engine/following';
import {
  ABROAD,
  abroadDay,
  HOME_LEAGUE,
  leagueOfClub,
  placesFor,
  worldClub,
  worldNews,
  worldRanking,
  worldTable,
} from '../../engine/worldLeagues';
import { LeagueState } from '../../types';
import { Fold } from '../Fold';
import { getSeasonEventBuzz } from '../SeasonEventsCard';
import { Crest, openWorldClub } from '../world/ClubRow';
import { HeroProps, Logo, PlayerName } from './shared';

const WORLD_NEWS = 3;

/** Unified Home pulse card combining followed domestic clubs/alumni with live global leagues. */
export const RiftPulse: React.FC<
  Pick<HeroProps, 'state' | 'onSelectPlayer' | 'onSelectGame' | 'onNavigate'>
> = ({ state, onSelectPlayer, onSelectGame, onNavigate }) => {
  const [tab, setTab] = useState<'league' | 'world'>('league');
  const worldLive = state.phase === 'REGULAR_SEASON' && abroadDay(state) > 0;
  const rows = aroundLeague(state);
  const visibleRows = rows.slice(0, 3);
  const old = alumni(state);
  const rank = useMemo(
    () => (worldLive ? worldRanking(state).find((r) => r.club.id === clubKey(state.userTid)) : undefined),
    [state, worldLive]
  );
  const news = useMemo(() => (worldLive ? worldNews(state, WORLD_NEWS) : []), [state, worldLive]);
  const worldStarred = news.some((n) => isFollowing(state, n.club) || Boolean(n.foe && isFollowing(state, n.foe)));
  const leagueStarred = rows.some((r) => r.followed);
  const buzz = getSeasonEventBuzz(state);
  const hasFoldBuzz = Boolean(
    buzz && (buzz.raceLines.length > 0 || buzz.rumours.length > 0 || buzz.stories.length > 0)
  );
  const hasLeagueContent = rows.length > 0 || old.length > 0 || Boolean(buzz);

  if (!hasLeagueContent && !worldLive) return null;

  const activeTab: 'league' | 'world' = worldLive ? (!hasLeagueContent ? 'world' : tab) : 'league';

  const leagues =
    worldLive && activeTab === 'world'
      ? [HOME_LEAGUE, ...ABROAD].map((league) => {
          const table = worldTable(state, league);
          const places = placesFor(state, league);
          const [last, first] = [table[places - 1], table[places]];
          const gap = first && last ? last.wins - first.wins : 0;
          return { league, inside: table.slice(0, places), out: first && worldClub(state, first.id), gap };
        })
      : [];

  return (
    <div className="card home-lines" aria-label="Around the Rift">
      <div className="rift-pulse-head">
        <strong style={{ fontSize: 13 }}>Around the Rift</strong>
        {worldLive && hasLeagueContent ? (
          <div className="rift-pulse-tabs" role="tablist" aria-label="Around the Rift">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'league'}
              className={`rift-pulse-tab${activeTab === 'league' ? ' active' : ''}`}
              onClick={() => setTab('league')}
            >
              League{leagueStarred && <span className="world-star"> ★</span>}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'world'}
              className={`rift-pulse-tab${activeTab === 'world' ? ' active' : ''}`}
              onClick={() => setTab('world')}
            >
              World{worldStarred && <span className="world-star"> ★</span>}
            </button>
          </div>
        ) : (
          <button type="button" className="player-link" onClick={() => onNavigate(activeTab === 'world' ? 'world' : 'standings')}>
            {activeTab === 'world' ? 'All leagues' : 'Standings'}
          </button>
        )}
      </div>

      {activeTab === 'league' && (
        <>
          {buzz && (buzz.tags.length > 0 || buzz.absent.length > 0) && (
            <div className="rift-urgent">
              {buzz.tags.length > 0 && (
                <div>
                  <strong style={{ color: 'var(--accent-blue)' }}>Next match:</strong>{' '}
                  {buzz.tags.join(' · ')}
                </div>
              )}
              {buzz.absent.map((line) => (
                <div key={line}>
                  <strong>{line}</strong>
                </div>
              ))}
            </div>
          )}
          {visibleRows.map(({ team, story, followed, last }) => (
            <React.Fragment key={team.tid}>
              <button type="button" className="home-row" onClick={() => onNavigate('roster', team.tid)}>
                <Logo team={team} size={28} />
                <span className="home-row-text">
                  <strong>
                    {followed && <span className="world-star">★ </span>}
                    {team.name}
                  </strong>{' '}
                  <span className="home-mark">{story.tag}</span>
                  <span className="preview-sub" style={{ display: 'block' }}>
                    {story.text}
                  </span>
                </span>
                <span aria-hidden="true">›</span>
              </button>
              {last && (
                <button
                  type="button"
                  className="home-row"
                  style={{ paddingLeft: 38 }}
                  onClick={() => onSelectGame(last.gid)}
                >
                  <span className="home-row-text preview-sub">
                    <strong style={{ color: last.won ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                      {last.won ? 'W' : 'L'}
                    </strong>{' '}
                    {last.text}
                  </span>
                  <span aria-hidden="true">›</span>
                </button>
              )}
            </React.Fragment>
          ))}
          {old.length > 0 && (
            <div style={{ paddingTop: 6 }}>
              <Fold
                title="Your old players"
                note={
                  old.slice(0, 3).map((a) => a.player.ign).join(', ') +
                  (old.length > 3 ? ` +${old.length - 3}` : '')
                }
              >
                <ul className="preview-list">
                  {old.map((a) => (
                    <li key={a.player.pid}>
                      <PlayerName pid={a.player.pid} ign={a.player.ign} onSelect={onSelectPlayer} />
                      <span className="preview-sub">
                        {a.player.role} · {a.team.abbrev}
                      </span>
                      <span className="preview-sub" style={{ flexBasis: '100%' }}>
                        {alumnusLine(state, a)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Fold>
            </div>
          )}
          {hasFoldBuzz && buzz && (
            <div style={{ paddingTop: 6 }}>
              <Fold title="League buzz & rumours" note={buzz.latest}>
                {buzz.raceLines.length > 0 && (
                  <div style={{ marginBottom: 8, fontSize: 13 }}>
                    <p style={{ margin: '0 0 2px', fontWeight: 700 }}>The race</p>
                    {buzz.raceLines.map(([label, teams]) => (
                      <p key={label} style={{ margin: 0 }}>
                        <span className="preview-sub">{label}:</span> {teams}
                      </p>
                    ))}
                  </div>
                )}
                {buzz.rumours.length > 0 && (
                  <div style={{ marginBottom: 8, fontSize: 13 }}>
                    <p style={{ margin: '0 0 2px', fontWeight: 700 }}>Rumours</p>
                    {buzz.rumours.map((r) => (
                      <p key={r.text} style={{ margin: 0 }}>
                        {r.text}
                      </p>
                    ))}
                  </div>
                )}
                {buzz.stories.map((s) => (
                  <p key={`${s.season}-${s.day}-${s.text}`} style={{ margin: '0 0 4px', fontSize: 13 }}>
                    <span className="preview-sub">{s.day ? `Day ${s.day}` : 'Preseason'}: </span>
                    {s.text}
                  </p>
                ))}
              </Fold>
            </div>
          )}
        </>
      )}

      {activeTab === 'world' && worldLive && (
        <>
          <button type="button" className="home-row" onClick={() => onNavigate('world')}>
            <strong className="home-row-text">World Leagues</strong>
            {rank && !state.settings.spectatorMode && (
              <span className="preview-sub">
                You are #{rank.rank}
                {rank.moved !== 0 && (
                  <span className={rank.moved > 0 ? 'ovr-up' : 'ovr-down'}>
                    {' '}
                    {rank.moved > 0 ? `▲${rank.moved}` : `▼${-rank.moved}`}
                  </span>
                )}
              </span>
            )}
            <span aria-hidden="true">›</span>
          </button>
          {news.map((n) => {
            const club = worldClub(state, n.club)!;
            const starred = isFollowing(state, n.club) || Boolean(n.foe && isFollowing(state, n.foe));
            return (
              <button key={n.text} type="button" className="home-row" onClick={() => openWorldClub(onNavigate, club)}>
                <Crest club={club} />
                <span className="home-row-text">
                  {n.text}
                  {starred && <span className="world-star"> ★</span>}
                </span>
                <span className="preview-sub">{leagueOfClub(n.club)}</span>
              </button>
            );
          })}
          <div className="world-race">
            <div className="preview-sub">
              <strong>If Worlds started today</strong> · clubs in a place, then the first one out
            </div>
            {leagues.map(({ league, inside, out, gap }) => (
              <button key={league} type="button" onClick={() => onNavigate(`world/${league}`)}>
                <strong>{league}</strong>
                <span className="world-race-in">
                  {inside.map((r) => (
                    <Crest key={r.id} club={worldClub(state, r.id)!} size={22} />
                  ))}
                </span>
                {out && (
                  <span className="world-race-out">
                    <Crest club={out} size={17} />
                    {gap > 0 ? `${gap} back` : 'level'}
                  </span>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
