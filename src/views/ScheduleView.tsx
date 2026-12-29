import { getGameStory } from '../engine/story/gameStory';
import { matchHook } from '../engine/story/spot';
import { GameTags } from '../components/GameTags';
import { LastSeasonBadge } from '../components/LastSeasonBadge';
import { useShowMore } from '../components/ShowMore';
import { TeamLogo } from '../components/TeamLogo';
import { AnalystOddsLine } from '../components/AnalystOddsLine';
import { openAnalystDesk } from '../engine/analysts';
import React, { useMemo, useState } from 'react';
import { Calendar, Eye, Play } from 'lucide-react';
import { GameRecord, LeagueState, Team } from '../types';
import { formatDuration } from '../utils/format';

export interface ScheduleViewProps {
  state: LeagueState;
  onSelectGame: (gid: number) => void;
  onSimNextDay: () => void;
  onSelectTeam?: (tid: number) => void;
}

interface ScheduleDisplayRow {
  key: string;
  label: string;
  blueTid: number;
  redTid: number;
  played: boolean;
  game?: GameRecord;
  dayOrOrder: number;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  state,
  onSelectGame,
  onSimNextDay,
  onSelectTeam,
}) => {
  const [tab, setTab] = useState<'regular' | 'playoffs'>(
    ['PLAYOFFS', 'WORLDS_QUALIFIER'].includes(state.phase) && state.playoffs.length > 0 ? 'playoffs' : 'regular'
  );
  const [teamFilter, setTeamFilter] = useState<string>('all');

  const teamMap = useMemo(() => {
    const map = new Map<number, Team>();
    for (const t of state.teams) map.set(t.tid, t);
    return map;
  }, [state.teams]);

  const gameMap = useMemo(() => {
    const map = new Map<number, GameRecord>();
    for (const g of state.games) map.set(g.gid, g);
    return map;
  }, [state.games]);

  const userTeam = teamMap.get(state.userTid);

  const selectedTid = useMemo(() => {
    if (teamFilter === 'all') return null;
    if (teamFilter === 'user') return state.userTid;
    const parsed = Number(teamFilter);
    return Number.isNaN(parsed) ? null : parsed;
  }, [teamFilter, state.userTid]);

  const regularRows = useMemo<ScheduleDisplayRow[]>(() => {
    return state.schedule
      .filter((sg) => {
        if (selectedTid === null) return true;
        return sg.blueTid === selectedTid || sg.redTid === selectedTid;
      })
      .map((sg) => ({
        key: sg.id,
        label: `Day ${sg.day}`,
        blueTid: sg.blueTid,
        redTid: sg.redTid,
        played: sg.played,
        game: sg.gid !== undefined ? gameMap.get(sg.gid) : undefined,
        dayOrOrder: sg.day,
      }));
  }, [state.schedule, selectedTid, gameMap]);

  const playoffRows = useMemo<ScheduleDisplayRow[]>(() => {
    const rows: ScheduleDisplayRow[] = [];

    const playedGames = state.games.filter(
      (g) => g.season === state.season && g.playoffs
    );
    for (const g of playedGames) {
      if (selectedTid !== null && g.blue.tid !== selectedTid && g.red.tid !== selectedTid) {
        continue;
      }
      rows.push({
        key: `po-g-${g.gid}`,
        label: `${g.roundName ?? 'Playoffs'} G${g.gameNumber ?? ''}`,
        blueTid: g.blue.tid,
        redTid: g.red.tid,
        played: true,
        game: g,
        dayOrOrder: g.day,
      });
    }

    // Add next scheduled matchup for any active playoff series
    for (const ser of state.playoffs) {
      if (ser.winnerTid !== undefined || ser.highSeedTid < 0 || ser.lowSeedTid < 0) {
        continue;
      }
      const gameNum = ser.highWins + ser.lowWins + 1;
      const highIsBlue = gameNum % 2 === 1;
      const blueTid = highIsBlue ? ser.highSeedTid : ser.lowSeedTid;
      const redTid = highIsBlue ? ser.lowSeedTid : ser.highSeedTid;

      if (selectedTid !== null && blueTid !== selectedTid && redTid !== selectedTid) {
        continue;
      }
      rows.push({
        key: `po-next-${ser.id}-${gameNum}`,
        label: `${ser.roundName} G${gameNum}`,
        blueTid,
        redTid,
        played: false,
        dayOrOrder: 1000 + ser.round * 10 + gameNum,
      });
    }

    return rows;
  }, [state.games, state.playoffs, state.season, selectedTid]);

  const allRows = tab === 'regular' ? regularRows : playoffRows;
  // Open on the next day to play, with the days behind and the later ones folded away
  const [showPast, setShowPast] = useState(false);
  const next = allRows.find((r) => !r.played)?.dayOrOrder;
  const pastRows = next === undefined ? [] : allRows.filter((r) => r.dayOrOrder < next);
  const ahead = next === undefined ? [...allRows].reverse() : allRows.filter((r) => r.dayOrOrder >= next);
  const { shown, more } = useShowMore(ahead, selectedTid === null ? 2 * (state.teams.length / 2) : 12);
  const rows = showPast ? [...pastRows, ...shown] : shown;
  const desk = useMemo(() => openAnalystDesk(state), [state]);

  const canSimDay =
    state.phase === 'REGULAR_SEASON' ||
    state.phase === 'WORLDS_QUALIFIER' ||
    (state.phase === 'PLAYOFFS' &&
      state.playoffs.some(
        (s) => s.winnerTid === undefined && s.highSeedTid >= 0 && s.lowSeedTid >= 0
      ));

  const renderTeamCell = (tid: number, winnerTid: number | undefined) => {
    const isWinner = tid === winnerTid;
    const isLoser = winnerTid !== undefined && !isWinner;
    const t = teamMap.get(tid);
    const isUser = tid === state.userTid;
    return (
      <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap', opacity: isLoser ? 0.6 : 1 }}>
        {t && (
          <TeamLogo
            abbrev={t.abbrev}
            color={t.color}
            secondaryColor={t.secondaryColor}
            icon={t.icon}
            size={18}
          />
        )}
        <button
          type="button"
          className="team-link"
          title={`View ${t?.name ?? `Team ${tid}`} team page`}
          onClick={() => onSelectTeam?.(tid)}
          style={{
            fontWeight: isWinner ? 800 : isUser && !isLoser ? 700 : 500,
          }}
        >
          {isWinner && '✓ '}
          {t?.name ?? `Team ${tid}`}
        </button>
        <LastSeasonBadge state={state} tid={tid} />
        {isUser && (
          <span
            className="badge"
            style={{ background: 'var(--accent-blue)', color: '#fff', fontSize: 10 }}
          >
            YOU
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Season {state.season} Schedule</h1>
          <p className="page-subtitle">
            {tab === 'regular'
              ? `${regularRows.filter((r) => r.played).length} / ${regularRows.length} Regular Season games completed`
              : `${playoffRows.filter((r) => r.played).length} Playoff games completed`}
          </p>
        </div>

        <div className="row-wrap">
          <select
            className="select"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            aria-label="Filter schedule by team"
          >
            <option value="all">All League Games</option>
            <option value="user">My Team ({userTeam?.abbrev ?? 'YOU'})</option>
            {state.teams.map((t) => (
              <option key={t.tid} value={String(t.tid)}>
                {t.name} ({t.abbrev})
              </option>
            ))}
          </select>

          {canSimDay && (
            <button type="button" className="btn btn-success" onClick={onSimNextDay}>
              <Play size={14} />
              Sim Next Day
            </button>
          )}
        </div>
      </div>

      {/* Regular Season / Playoffs Toggle Tabs */}
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'regular' ? 'active' : ''}`}
          onClick={() => setTab('regular')}
        >
          Regular Season
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'playoffs' ? 'active' : ''}`}
          onClick={() => setTab('playoffs')}
        >
          Playoffs
        </button>
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <div className="row-wrap" style={{ gap: 8, color: 'var(--text-muted)' }}>
            <Calendar size={16} />
            <span>
              {tab === 'playoffs'
                ? `No playoff games scheduled yet for Season ${state.season}.`
                : 'No schedule games match the selected filter.'}
            </span>
          </div>
        </div>
      ) : (
        <>
        {pastRows.length > 0 && (
          <button type="button" className="btn show-more" onClick={() => setShowPast(!showPast)}>
            {showPast ? 'Hide the games already played' : `Show the ${pastRows.length} games already played`}
          </button>
        )}
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col">{tab === 'regular' ? 'Day' : 'Round'}</th>
                <th>Result</th>
                <th>Blue Side</th>
                <th>Red Side</th>
                <th className="num">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const isUserGame =
                  row.blueTid === state.userTid || row.redTid === state.userTid;
                const won = row.game?.winnerTid === state.userTid;

                return (
                  <tr key={row.key} className={isUserGame ? 'row-user' : ''}>
                    <td className="sticky-col" style={{ fontWeight: 700 }}>
                      {row.label}
                    </td>
                    <td>
                      {row.played && row.game ? (
                        <span style={{ whiteSpace: 'nowrap' }}>
                          {isUserGame && (
                            <strong
                              style={{
                                color: won ? 'var(--accent-green)' : 'var(--accent-red)',
                                marginRight: 6,
                              }}
                            >
                              {won ? 'W' : 'L'}
                            </strong>
                          )}
                          <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                            {row.game.blue.kills}–{row.game.red.kills}
                          </strong>
                          <span style={{ color: 'var(--text-muted)' }}>
                            {' '}
                            · {formatDuration(row.game.durationMin)}
                          </span>
                          <GameTags game={row.game} />
                          <span className="match-headline">
                            {getGameStory(state, row.game, (box) => teamMap.get(box.tid)?.abbrev ?? '???').headline}
                          </span>
                        </span>
                      ) : (
                        <span
                          className="badge"
                          style={{
                            background: 'var(--bg-surface-alt)',
                            border: '1px solid var(--border)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          Upcoming
                        </span>
                      )}
                      {!row.played && matchHook(state, row.blueTid, row.redTid) && (
                        <span className="match-hook">{matchHook(state, row.blueTid, row.redTid)}</span>
                      )}
                      <AnalystOddsLine
                        state={state}
                        desk={desk}
                        game={row.game}
                        blueTid={row.blueTid}
                        redTid={row.redTid}
                      />
                    </td>
                    <td>{renderTeamCell(row.blueTid, row.game?.winnerTid)}</td>
                    <td>{renderTeamCell(row.redTid, row.game?.winnerTid)}</td>
                    <td className="num">
                      {row.played && row.game ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onSelectGame(row.game!.gid)}
                        >
                          <Eye size={13} />
                          Box Score
                        </button>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {more}
        </>
      )}
    </div>
  );
};
