import { GameRecord, LeagueState, Player, Team } from '../../types';
import { withSeed } from '../../utils/seededRandom';
import { simulateGame } from '../gameSim';

/**
 * A match that counts for nothing. It plays on copies and is never recorded, so season stats,
 * records, form and streaks are untouched.
 */
export function exhibition(
  state: LeagueState,
  seed: number,
  blue: { team: Team; players: Player[] },
  red: { team: Team; players: Player[] },
  edge?: [number, number]
): GameRecord {
  const copy = structuredClone({ blue, red, champions: state.champions });
  return withSeed(Math.floor(seed * 2 ** 31), () =>
    simulateGame({
      gid: -1,
      season: state.season,
      day: state.day,
      blueTeam: copy.blue.team,
      redTeam: copy.red.team,
      blueStarters: copy.blue.players,
      redStarters: copy.red.players,
      champions: copy.champions,
      playoffs: false,
      context: { edge },
    })
  );
}

export function mvpOf(game: GameRecord): number | undefined {
  const winners = game.blue.won ? game.blue.players : game.red.players;
  return [...winners].sort((a, b) => b.mvpScore - a.mvpScore)[0]?.pid;
}
