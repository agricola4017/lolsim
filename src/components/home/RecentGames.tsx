import React, { useMemo } from 'react';
import { Trophy } from 'lucide-react';
import { GameRecord, LeagueState } from '../../types';
import { formatDuration } from '../../utils/format';
import { GameTags } from '../GameTags';
import { LastSeasonBadge } from '../LastSeasonBadge';
import { TeamLogo } from '../TeamLogo';
import { teamOf } from './shared';

export const RecentGames: React.FC<{ state: LeagueState; onSelectGame: (gid: number) => void }> = ({ state, onSelectGame }) => {
  const userTeam = teamOf(state, state.userTid);
  const teamMap = useMemo(() => new Map(state.teams.map((t) => [t.tid, t])), [state.teams]);
  const playerMap = useMemo(() => new Map(state.players.map((p) => [p.pid, p])), [state.players]);
  const recentGames: GameRecord[] = useMemo(
    () =>
      state.games
        .filter(
          (g) =>
            g.season === state.season &&
            (g.blue.tid === userTeam.tid || g.red.tid === userTeam.tid)
        )
        .slice(-6)
        .reverse(),
    [state.games, state.season, userTeam.tid]
  );

  return (
        <div className="card">
          <div className="card-title">
            <span className="row-wrap">
              <Trophy size={16} />
              <span>Recent Team Games</span>
            </span>
            <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 }}>
              <span><span className="hint-mouse">Click</span><span className="hint-touch">Tap</span> for Box Score</span>
            </span>
          </div>

          {recentGames.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '12px 0' }}>
              No games played yet in Season {state.season}.
            </div>
          ) : (
            <div className="stack" style={{ gap: 5 }}>
              {recentGames.map((g) => {
                const isBlue = g.blue.tid === userTeam.tid;
                const won = g.winnerTid === userTeam.tid;
                const oppTid = isBlue ? g.red.tid : g.blue.tid;
                const opp = teamMap.get(oppTid);
                const myBox = isBlue ? g.blue : g.red;
                const oppBox = isBlue ? g.red : g.blue;
                const mvp = playerMap.get(g.mvpPid);

                return (
                  <button
                    key={g.gid}
                    type="button"
                    onClick={() => onSelectGame(g.gid)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      width: '100%',
                      textAlign: 'left',
                      padding: '6px 10px',
                      borderRadius: 'var(--radius)',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface-alt)',
                      cursor: 'pointer',
                    }}
                  >
                    <div className="row-wrap" style={{ gap: 8 }}>
                      <span
                        className="badge"
                        style={{
                          minWidth: 26,
                          justifyContent: 'center',
                          backgroundColor: won
                            ? 'rgba(34, 160, 85, 0.18)'
                            : 'rgba(220, 53, 69, 0.16)',
                          color: won ? 'var(--accent-green)' : 'var(--accent-red)',
                        }}
                      >
                        {won ? 'W' : 'L'}
                      </span>
                      {opp && (
                        <TeamLogo
                          abbrev={opp.abbrev}
                          color={opp.color}
                          secondaryColor={opp.secondaryColor}
                          icon={opp.icon}
                          size={18}
                        />
                      )}
                      <strong style={{ fontSize: 13 }}>
                        vs {opp?.name ?? `Team ${oppTid}`}
                      </strong>
                      <LastSeasonBadge state={state} tid={oppTid} />
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {g.playoffs ? g.roundName ?? 'Playoffs' : `Day ${g.day}`}
                      </span>
                    </div>

                    <div style={{ textAlign: 'right', fontSize: 12 }}>
                      <div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                        {myBox.kills}-{oppBox.kills} ({formatDuration(g.durationMin)}) <GameTags game={g} />
                      </div>
                      {mvp && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          MVP: {mvp.ign}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
  );
};
