import React from 'react';
import { computeGameOpggRatings } from '../engine/opggRatings';
import { GameRecord, LeagueState } from '../types';
import { getMatchTeams } from '../utils/matchLookup';
import { LaneCard } from './LaneCard';
import { SubMark } from './SubMark';

/** A player's last games as lane cards, newest first, each against whoever played the same role. */
export const RecentMatchups: React.FC<{
  state: LeagueState;
  pid: number;
  /** The matches to show, oldest first. */
  gids: number[];
  onSelectGame?: (gid: number) => void;
}> = ({ state, pid, gids, onSelectGame }) => {
  const matchups = [...gids].reverse().flatMap((gid) => {
    const game: GameRecord | undefined = state.games.find((g) => g.gid === gid);
    if (!game) return [];
    const blue = game.blue.players.some((p) => p.pid === pid);
    const [mine, theirs] = blue ? [game.blue, game.red] : [game.red, game.blue];
    const me = mine.players.find((p) => p.pid === pid);
    const them = theirs.players.find((p) => p.role === me?.role);
    if (!me || !them) return [];
    const teams = getMatchTeams(state, game);
    const opponent = (blue ? teams.red : teams.blue)?.abbrev ?? 'OPP';
    const ratings = computeGameOpggRatings(game);
    return [{ game, me, them, won: mine.won, opponent, ratings }];
  });
  if (matchups.length === 0) return null;

  return (
    <div className="lane-list">
      <div className="box-muted">
        Last {matchups.length} against their lane · + means {matchups[0].me.ign} has more · tap for every stat
      </div>
      {matchups.map(({ game, me, them, won, opponent, ratings }) => (
        <LaneCard
          key={`${pid}-${game.gid}`}
          left={me}
          right={them}
          leftRating={ratings.get(me.pid)}
          rightRating={ratings.get(them.pid)}
          rightTeam={opponent}
          mvpPid={game.mvpPid}
          middle={
            <>
              <strong className={`box-delta ${won ? 'up' : 'down'}`}>{won ? 'W' : 'L'}</strong>
              <span className="box-muted">
                S{game.season} D{game.day}
              </span>
              <SubMark line={me} />
            </>
          }
          footer={
            onSelectGame && (
              <button type="button" className="btn btn-sm box-more-btn" onClick={() => onSelectGame(game.gid)}>
                Box score
              </button>
            )
          }
        />
      ))}
    </div>
  );
};
