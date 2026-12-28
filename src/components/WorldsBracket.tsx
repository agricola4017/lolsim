import React, { useMemo, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, Eye, FastForward, Play } from 'lucide-react';
import { InternationalTeam, LeagueState, WorldsSeries, WorldsTournament } from '../types';
import { ANALYSTS, combineOdds, getAnalystOdds, openWorldsDesk } from '../engine/analysts';
import { currentRound, isSwiss, isSwissRound, swissRecord, SWISS_ROUNDS } from '../engine/worldsFormat';
import { buildElbowPath } from '../utils/bracket';
import { formatWorldsSeed, resolveWorldsPlayerPid } from '../utils/worldsDisplay';
import { SeriesGameChip } from './SeriesGameChip';
import { TeamLogo } from './TeamLogo';

const CARD_W = 250;
const CARD_H = 184;
const GAP_X = 26;
const STEP = CARD_H + 12;
const LOWER_TOP = STEP * 4 + 34;
const TITLE_H = 24;

/** Column and top edge of each series, by the last part of its id. */
type Place = [column: number, top: number];

const PLACES: Record<string, Place> = {
  u1: [0, 0],
  u2: [0, STEP],
  u3: [0, STEP * 2],
  u4: [0, STEP * 3],
  us1: [1, STEP * 0.5],
  us2: [1, STEP * 2.5],
  uf: [2, STEP * 1.5],
  l1: [0, LOWER_TOP],
  l2: [0, LOWER_TOP + STEP],
  m1: [1, LOWER_TOP],
  m2: [1, LOWER_TOP + STEP],
  ls: [2, LOWER_TOP + STEP * 0.5],
  lf: [3, LOWER_TOP + STEP * 0.5],
  gf: [4, STEP * 3],
  // The knockout after the Swiss rounds, and single-elimination Worlds from older saves
  qf1: [0, 0],
  qf2: [0, STEP],
  qf3: [0, STEP * 2],
  qf4: [0, STEP * 3],
  sf1: [1, STEP * 0.5],
  sf2: [1, STEP * 2.5],
  fin: [2, STEP * 1.5],
};

const keyOf = (series: WorldsSeries) => series.id.split('-').pop() ?? '';
const placeOf = (series: WorldsSeries): Place => PLACES[keyOf(series)] ?? [0, 0];
const leftOf = (column: number) => column * (CARD_W + GAP_X);

/** "Upper Semifinal 2" or "Lower Round 1, match 2", from the round and the last part of the id. */
function shortName(series: WorldsSeries): string {
  const round = series.roundName.replace(/^Worlds /, '');
  const number = keyOf(series).match(/\d$/)?.[0];
  if (!number) return round;
  return round.endsWith('finals') ? `${round.slice(0, -1)} ${number}` : `${round}, match ${number}`;
}

export interface WorldsBracketProps {
  worlds: WorldsTournament;
  userTid: number;
  /** Optional league state for pre-game analyst odds & clickable player profiles. */
  state?: LeagueState;
  /** Whether matches can still be played, which is only true for this season's Worlds. */
  canPlay: boolean;
  onSimGame: (seriesId: string, live: boolean) => void;
  onSimSeries: (seriesId: string) => void;
  onSelectGame: (gid: number) => void;
  onSelectTeam: (tid: number) => void;
  onSelectWorldClub?: (id: string) => void;
  onSelectPlayer?: (pid: number) => void;
}

/**
 * Worlds as it is played: a knockout is a whole diagram on wide screens and one round at a time on
 * phones. Swiss rounds are always shown one at a time.
 */
export const WorldsBracket: React.FC<WorldsBracketProps> = ({
  worlds,
  userTid,
  state,
  canPlay,
  onSimGame,
  onSimSeries,
  onSelectGame,
  onSelectTeam,
  onSelectWorldClub,
  onSelectPlayer,
}) => {
  const [tracedId, setTracedId] = useState<string | null>(null);
  const [pickedRound, setPickedRound] = useState<number | null>(null);

  const worldsDesk = useMemo(
    () => (state && state.worlds?.season === worlds.season ? openWorldsDesk(state) : undefined),
    [state, worlds.season]
  );

  const teams = new Map(worlds.participants.map((p) => [p.id, p]));
  const games = new Map(worlds.games.map((g) => [g.gid, g]));
  const traced = tracedId ? teams.get(tracedId) : undefined;
  const hasLower = worlds.series.some((s) => s.loserSeriesId);

  const seriesGameOdds = (series: WorldsSeries): number[] | undefined => {
    if (!series.blueId || !series.redId) return undefined;
    if (!series.winnerId && worldsDesk) {
      return getAnalystOdds(worldsDesk, series.blueId, series.redId);
    }
    for (const gid of series.gids) {
      const odds = games.get(gid)?.analystOdds;
      if (odds && odds.length === ANALYSTS.length) return odds;
    }
    return worldsDesk ? getAnalystOdds(worldsDesk, series.blueId, series.redId) : undefined;
  };

  const swiss = isSwiss(worlds);
  const drawn = swiss ? worlds.series.filter((s) => s.round >= SWISS_ROUNDS) : worlds.series;
  const allRounds = [...new Set(worlds.series.map((s) => s.round))].sort((a, b) => a - b);
  const playing = currentRound(worlds);

  const mineId = worlds.participants.find((p) => p.tid === userTid)?.id;
  const isMine = (s: WorldsSeries) => s.blueId === mineId || s.redId === mineId;

  /** Who will fill an empty slot, such as "Loser of ABC / DEF". */
  const describeEmptySlot = (series: WorldsSeries, slot: 'blue' | 'red'): string => {
    const from = worlds.series.find(
      (s) =>
        (s.nextSeriesId === series.id && s.nextSlot === slot) ||
        (s.loserSeriesId === series.id && s.loserSlot === slot)
    );
    if (!from) return 'To be decided';
    const word = from.nextSeriesId === series.id && from.nextSlot === slot ? 'Winner' : 'Loser';
    const pair = [teams.get(from.blueId), teams.get(from.redId)];
    return `${word} of ${pair[0] && pair[1] ? `${pair[0].abbrev} / ${pair[1].abbrev}` : shortName(from)}`;
  };

  const renderTeam = (series: WorldsSeries, slot: 'blue' | 'red') => {
    const id = slot === 'blue' ? series.blueId : series.redId;
    const wins = slot === 'blue' ? series.blueWins : series.redWins;
    const team: InternationalTeam | undefined = teams.get(id);
    if (!team) {
      return (
        <div className="series-team worlds-team">
          <span className="worlds-empty-slot">{describeEmptySlot(series, slot)}</span>
        </div>
      );
    }
    const won = series.winnerId === id;
    const isUser = team.tid !== undefined && team.tid === userTid;
    const seed = formatWorldsSeed(team);
    const odds = seriesGameOdds(series);
    const blueClub = teams.get(series.blueId);
    const redClub = teams.get(series.redId);
    const pct = odds
      ? slot === 'blue'
        ? combineOdds(odds)
        : 100 - combineOdds(odds)
      : undefined;
    const oddsTip = odds
      ? ANALYSTS.map(
          (a, i) =>
            `${a.name}: ${blueClub?.abbrev ?? 'BLU'} ${odds[i]}% / ${redClub?.abbrev ?? 'RED'} ${100 - odds[i]}%`
        ).join(' · ')
      : undefined;
    const name = (
      <span className="worlds-team-name" title={`${team.name} (${seed})`}>
        {team.name}
      </span>
    );
    return (
      <div
        className={`series-team worlds-team${won ? ' winner' : ''}${isUser ? ' user' : ''}${
          series.winnerId && !won ? ' lost' : ''
        }`}
        style={tracedId === id ? { boxShadow: `inset 3px 0 0 ${team.color}` } : undefined}
        onMouseEnter={() => setTracedId(id)}
        onMouseLeave={() => setTracedId(null)}
      >
        <TeamLogo
          abbrev={team.abbrev}
          color={team.color}
          secondaryColor={team.secondaryColor}
          icon={team.icon}
          size={20}
        />
        <div className="worlds-team-col">
          {team.tid !== undefined ? (
            <button type="button" className="worlds-team-link" onClick={() => onSelectTeam(team.tid!)}>
              {name}
            </button>
          ) : onSelectWorldClub && team.id.startsWith('intl-') ? (
            <button type="button" className="worlds-team-link" onClick={() => onSelectWorldClub(team.id)}>
              {name}
            </button>
          ) : (
            name
          )}
          <div className="worlds-team-meta">
            <span className="worlds-seed-tag">{seed}</span>
            {pct !== undefined && (
              <span
                className={pct >= 55 ? 'worlds-odds fav' : 'worlds-odds'}
                title={oddsTip}
              >
                · Analysts {pct}%
              </span>
            )}
          </div>
        </div>
        <strong className="worlds-team-wins">{wins}</strong>
      </div>
    );
  };

  /** A Swiss series is named by the record both clubs bring to it. */
  const titleOf = (series: WorldsSeries): string => {
    if (!isSwissRound(worlds, series)) return shortName(series);
    const { wins, losses } = swissRecord(worlds, series.blueId, series.round);
    return `Both on ${wins}–${losses}`;
  };

  const renderCard = (series: WorldsSeries, compact: boolean) => {
    const playable = canPlay && !series.winnerId && Boolean(series.blueId && series.redId);
    const isTraced = Boolean(tracedId && [series.blueId, series.redId].includes(tracedId));
    const skey = keyOf(series);
    const mvpPrefix =
      skey === 'fin' || skey === 'gf'
        ? 'Finals MVP'
        : skey.startsWith('sf') || skey.startsWith('us') || skey === 'uf' || skey === 'lf'
          ? 'SF MVP'
          : 'MVP';
    const winnerClub = series.winnerId ? teams.get(series.winnerId) : undefined;
    const mvpPid = series.mvpIgn ? resolveWorldsPlayerPid(state, series.mvpIgn, winnerClub) : undefined;
    return (
      <div
        className="series-card worlds-series"
        style={isTraced && traced ? { borderColor: traced.color } : undefined}
      >
        <div className="series-header">
          <span>{titleOf(series)}</span>
          {series.winnerId && series.mvpIgn ? (
            <span className="worlds-series-mvp" title={`${mvpPrefix}: ${series.mvpIgn}`}>
              <Award size={11} />
              {mvpPrefix}:{' '}
              {onSelectPlayer && mvpPid !== undefined ? (
                <button
                  type="button"
                  className="worlds-team-link"
                  style={{ display: 'inline', textDecoration: 'underline' }}
                  data-pid={mvpPid}
                  onClick={() => onSelectPlayer(mvpPid)}
                >
                  {series.mvpIgn}
                </button>
              ) : (
                series.mvpIgn
              )}
            </span>
          ) : (
            <span>Bo{series.bestOf}</span>
          )}
        </div>
        {renderTeam(series, 'blue')}
        {renderTeam(series, 'red')}
        {(playable || series.gids.length > 0) && (
          <div className="series-actions worlds-actions">
            {playable && (
              <div className="worlds-play-buttons">
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  onClick={() => onSimGame(series.id, true)}
                  title="Watch the next game live"
                >
                  <Eye size={11} />
                  Watch
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => onSimGame(series.id, false)}
                  title="Sim the next game"
                >
                  <Play size={11} />
                  Game
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onSimSeries(series.id)}
                  title="Sim the rest of this series"
                >
                  <FastForward size={11} />
                  Series
                </button>
              </div>
            )}
            {series.gids.length > 0 &&
              (series.gids.every((gid) => games.has(gid)) ? (
                <div className="worlds-game-chips">
                  {series.gids.map((gid, i) => {
                    const game = games.get(gid)!;
                    const blueWon = game.winnerTid === game.blue.tid;
                    return (
                      <SeriesGameChip
                        key={gid}
                        number={i + 1}
                        game={game}
                        winner={teams.get(blueWon ? series.blueId : series.redId)}
                        compact={compact}
                        onClick={() => onSelectGame(gid)}
                      />
                    );
                  })}
                </div>
              ) : (
                <span className="worlds-empty-slot">Match details no longer saved</span>
              ))}
          </div>
        )}
      </div>
    );
  };

  const columns = Math.max(0, ...drawn.map((s) => placeOf(s)[0])) + 1;
  const width = leftOf(columns) - GAP_X;
  const height = Math.max(0, ...drawn.map((s) => placeOf(s)[1])) + CARD_H;

  // Lines follow winners. A loser's drop is written in its next slot instead, to keep this readable.
  const lines = drawn.flatMap((from) => {
    const to = worlds.series.find((s) => s.id === from.nextSeriesId);
    if (!to) return [];
    const [fromColumn, fromTop] = placeOf(from);
    const [toColumn, toTop] = placeOf(to);
    const isTraced = Boolean(
      tracedId &&
        (from.winnerId ? from.winnerId === tracedId : [from.blueId, from.redId].includes(tracedId))
    );
    const path = buildElbowPath(
      leftOf(fromColumn) + CARD_W,
      fromTop + CARD_H / 2,
      leftOf(toColumn),
      toTop + CARD_H / 2
    );
    return [{ id: from.id, path, isTraced, decided: Boolean(from.winnerId) }];
  });

  const renderRounds = (rounds: number[]) => {
    const round = [pickedRound, playing].find((r) => r !== null && rounds.includes(r)) ?? rounds[rounds.length - 1];
    const roundIndex = rounds.indexOf(round);
    return (
      <>
        <div className="worlds-round-picker">
          <button
            type="button"
            className="btn"
            aria-label="Previous round"
            disabled={roundIndex <= 0}
            onClick={() => setPickedRound(rounds[roundIndex - 1])}
          >
            <ChevronLeft size={18} />
          </button>
          <div aria-live="polite">
            <strong>
              {worlds.series.find((s) => s.round === round)?.roundName.replace(/^Worlds /, '')}
            </strong>
            <span>
              {swiss && round >= SWISS_ROUNDS ? 'Knockout' : `Round ${round + 1} of ${swiss ? SWISS_ROUNDS : allRounds.length}`}
              {canPlay && playing === round ? ' · playing now' : ''}
            </span>
          </div>
          <button
            type="button"
            className="btn"
            aria-label="Next round"
            disabled={roundIndex >= rounds.length - 1}
            onClick={() => setPickedRound(rounds[roundIndex + 1])}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="worlds-round-cards">
          {worlds.series
            .filter((s) => s.round === round)
            .sort((a, b) => Number(isMine(b)) - Number(isMine(a)))
            .map((s) => (
              <React.Fragment key={s.id}>{renderCard(s, false)}</React.Fragment>
            ))}
        </div>
      </>
    );
  };

  return (
    <>
      <div className="mobile-only-cards">{renderRounds(allRounds)}</div>
      {drawn.length > 0 && <div className="desktop-only-table worlds-bracket-scroll">
        <div style={{ position: 'relative', width, height: height + TITLE_H }}>
          <div className="bracket-round-title worlds-half-title" style={{ top: 0 }}>
            {hasLower ? 'Upper bracket' : 'Knockout bracket'}
          </div>
          {hasLower && (
            <div className="bracket-round-title worlds-half-title" style={{ top: LOWER_TOP }}>
              Lower bracket: one more loss and you’re out
            </div>
          )}
          <svg
            width={width}
            height={height}
            style={{ position: 'absolute', left: 0, top: TITLE_H, pointerEvents: 'none' }}
            aria-hidden="true"
          >
            {[...lines]
              .sort((a, b) => Number(a.isTraced) - Number(b.isTraced))
              .map((line) => (
                <path
                  key={line.id}
                  d={line.path}
                  fill="none"
                  stroke={
                    line.isTraced && traced
                      ? traced.color
                      : line.decided
                        ? 'var(--text-muted)'
                        : 'var(--border-strong)'
                  }
                  strokeWidth={line.isTraced ? 3 : 2}
                />
              ))}
          </svg>
          {drawn.map((s) => {
            const [column, top] = placeOf(s);
            return (
              <div
                key={s.id}
                className="worlds-slot"
                style={{ left: leftOf(column), top: top + TITLE_H, width: CARD_W, height: CARD_H }}
              >
                {renderCard(s, true)}
              </div>
            );
          })}
        </div>
      </div>}
      {/* Once the knockout is drawn it comes first */}
      {swiss && <div className="desktop-only-table">{renderRounds(allRounds.filter((r) => r < SWISS_ROUNDS))}</div>}
    </>
  );
};
