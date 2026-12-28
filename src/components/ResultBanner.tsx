import React, { useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import { ANALYSTS, combineOdds, resolveGameAnalystOdds, UPSET_CHANCE } from '../engine/analysts';
import { computeGameOpggRatings, getGameAce, opScoreTone } from '../engine/opggRatings';
import { GameRecord, LeagueState } from '../types';
import { formatDuration, ordinal } from '../utils/format';
import { getMatchTeams, getSeriesScore } from '../utils/matchLookup';
import { TeamLogo } from './TeamLogo';
import { getGameVerdict } from '../engine/gameTags';
import { getGameStory } from '../engine/story/gameStory';

/** Short reasons for a result, most telling first. */
function explainResult(game: GameRecord, winner: string): string[] {
  const [won, lost] = game.blue.won ? [game.blue, game.red] : [game.red, game.blue];
  const early = game.goldTimeline.find((p) => p.min === 14)?.diff ?? 0;
  const behind = game.blue.won ? -early : early;
  const lead = won.gold - lost.gold;
  const reasons: string[] = [];
  if (behind >= 1500 && getGameVerdict(game).id !== 'comeback') {
    reasons.push(`${winner} came back from ${(behind / 1000).toFixed(1)}k gold down`);
  }
  reasons.push(
    lead >= 0
      ? `Finished ${(lead / 1000).toFixed(1)}k gold ahead`
      : `Won despite ending ${(-lead / 1000).toFixed(1)}k gold behind`
  );
  if (won.barons > lost.barons) reasons.push(`Barons ${won.barons}–${lost.barons}`);
  if (won.dragons >= lost.dragons + 2) reasons.push(`Dragons ${won.dragons}–${lost.dragons}`);
  if (won.towers >= lost.towers + 5) reasons.push(`Towers ${won.towers}–${lost.towers}`);
  return reasons.slice(0, 3);
}

/** Who won, by how much and why. The first thing shown after a match. */
export const ResultBanner: React.FC<{
  state: LeagueState;
  game: GameRecord;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam?: (tid: number) => void;
  onNavigate?: (target: string) => void;
}> = ({ state, game, onSelectPlayer, onSelectTeam, onNavigate }) => {
  const teams = getMatchTeams(state, game);
  const winner = game.blue.won ? teams.blue : teams.red;
  const mine = [game.blue, game.red].find((t) => t.tid === state.userTid);
  let color = 'var(--accent-blue)';
  let headline = `${winner?.name ?? 'Winner'} win`;
  if (mine) {
    color = mine.won ? 'var(--accent-green)' : 'var(--accent-red)';
    headline = mine.won ? 'Victory' : 'Defeat';
  }
  // Cards have their own box above
  const why = game.why?.filter((line) => !game.cards?.some((card) => card.text === line.text)) ?? [];
  const series = getSeriesScore(state, game);
  const verdict = getGameVerdict(game);
  const story = getGameStory(state, game, (box) => (box === game.blue ? teams.blue : teams.red)?.abbrev ?? (box === game.blue ? 'Blue' : 'Red'));
  const mvp = [...game.blue.players, ...game.red.players].find((p) => p.pid === game.mvpPid);
  const mvpInLeague = state.players.some((p) => p.pid === game.mvpPid);
  const opRatings = useMemo(() => computeGameOpggRatings(game), [game]);
  const mvpRating = mvp ? opRatings.get(mvp.pid) : undefined;
  const ace = useMemo(() => getGameAce(game), [game]);
  const aceInLeague = ace ? state.players.some((p) => p.pid === ace.player.pid) : false;
  const [showAnalysts, setShowAnalysts] = useState(false);
  const analystOdds = useMemo(() => resolveGameAnalystOdds(state, game), [state, game]);
  const bluePct = analystOdds ? combineOdds(analystOdds) : undefined;
  const redPct = bluePct !== undefined ? 100 - bluePct : undefined;
  const analystTooltip = analystOdds
    ? ANALYSTS.map((a, i) => `${a.name}: ${teams.blue?.abbrev ?? 'BLU'} ${analystOdds[i]}% / ${teams.red?.abbrev ?? 'RED'} ${100 - analystOdds[i]}%`).join(' · ')
    : undefined;

  const renderSide = (which: 'blue' | 'red') => {
    const team = teams[which];
    const { won } = game[which];
    const pct = which === 'blue' ? bluePct : redPct;
    const isUpsetSide = Boolean(won && pct !== undefined && pct <= UPSET_CHANCE);
    const openClub =
      team?.tid !== undefined && onSelectTeam
        ? () => onSelectTeam(team.tid!)
        : team?.id && onNavigate && state.internationalRivals?.some((r) => r.id === team.id)
          ? () => onNavigate(`world/${team.id}`)
          : undefined;
    const inner = (
      <>
        {team && (
          <TeamLogo
            abbrev={team.abbrev}
            color={team.color}
            secondaryColor={team.secondaryColor}
            icon={team.icon}
            size={44}
          />
        )}
        <span style={{ fontSize: 14, fontWeight: won ? 800 : 600 }}>
          {won && '✓ '}
          {team?.name ?? which}
        </span>
      </>
    );
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 4,
          minWidth: 0,
        }}
      >
        {openClub ? (
          <button
            type="button"
            className="home-side"
            style={{ gap: 4, opacity: won ? 1 : 0.6, minWidth: 0 }}
            onClick={openClub}
          >
            {inner}
          </button>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              opacity: won ? 1 : 0.6,
              minWidth: 0,
            }}
          >
            {inner}
          </div>
        )}
        {pct !== undefined && (
          <button
            type="button"
            className="analyst-side-pill"
            aria-expanded={showAnalysts}
            title={analystTooltip}
            onClick={() => setShowAnalysts((v) => !v)}
          >
            <span>Analysts: {pct}%</span>
            {isUpsetSide && <span className="badge upset-badge">Upset</span>}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="card" style={{ borderTop: `4px solid ${color}`, textAlign: 'center' }}>
      <h2 style={{ margin: 0, fontSize: 28, fontWeight: 900, color }}>{headline}</h2>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
          alignItems: 'center',
          gap: 12,
          margin: '10px 0 6px',
        }}
      >
        {renderSide('blue')}
        <div
          style={{
            fontSize: 30,
            fontWeight: 900,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
          }}
        >
          {game.blue.kills} – {game.red.kills}
        </div>
        {renderSide('red')}
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
        Kills · {formatDuration(game.durationMin)}
        {series && (
          <strong>
            {' '}
            · Series {series[0]}–{series[1]}
          </strong>
        )}
      </div>
      <div className={`verdict verdict-${verdict.tone}`}>
        <strong>{verdict.label}</strong>
        <span>{verdict.desc}</span>
      </div>
      <div className="row-wrap" style={{ gap: 6, justifyContent: 'center', marginTop: 10 }}>
        {explainResult(game, winner?.abbrev ?? 'The winner').map((r) => (
          <span key={r} className="badge archetype-badge">
            {r}
          </span>
        ))}
      </div>
      {showAnalysts && analystOdds && (
        <div className="analyst-breakdown-strip" aria-label="Analyst pre-game probabilities">
          {ANALYSTS.map((analyst, i) => (
            <div key={analyst.id} className="analyst-breakdown-item">
              <span className="preview-sub">{analyst.name}</span>
              <strong>
                {teams.blue?.abbrev ?? 'BLU'} {analystOdds[i]}% / {teams.red?.abbrev ?? 'RED'} {100 - analystOdds[i]}%
              </strong>
            </div>
          ))}
        </div>
      )}
      {game.cards?.map((card) => (
        <div key={card.name} className={`play-card play-result play-${card.grade}`}>
          <span className="play-grade">{card.grade} card</span>
          <span>{card.text}.</span>
          <strong style={{ color: card.points > 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
            {card.points > 0 ? '+' : '−'}
            {Math.abs(card.points)} win chance
            {card.after && `, then ${card.after}`}
          </strong>
        </div>
      ))}
      {(why.length > 0 || (game.moved && game.moved[0] !== game.moved[1])) && (
        <div className="why">
          {game.moved && game.moved[0] !== game.moved[1] && (
            <p style={{ margin: 0 }}>
              You moved from {ordinal(game.moved[0])} to <strong>{ordinal(game.moved[1])}</strong>.
            </p>
          )}
          {why.length > 0 && (
            <>
              <p className="preview-sub" style={{ margin: 0 }}>
                {game.cards ? 'What else shaped it' : 'What shaped it'}, in points of win chance before the start
              </p>
              {why.map((line) => (
                <p key={line.text} className="why-line">
                  <span>{line.text}</span>
                  <strong style={{ color: line.points > 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                    {line.points > 0 ? '+' : '−'}
                    {Math.abs(line.points).toFixed(1)}
                  </strong>
                </p>
              ))}
            </>
          )}
        </div>
      )}
      <div className="game-story">
        <strong className="game-story-head">{story.headline}</strong>
        {story.lines.map((line) => {
          const text = (
            <>
              {line.kind === 'hero' && <Star size={13} fill="#eab308" color="#eab308" style={{ verticalAlign: -2, marginRight: 4 }} />}
              {line.text}
            </>
          );
          return line.pid !== undefined && state.players.some((p) => p.pid === line.pid) ? (
            <button key={line.kind} type="button" className="game-story-line" data-pid={line.pid} onClick={() => onSelectPlayer(line.pid!)}>
              {text}
            </button>
          ) : (
            <span key={line.kind} className="game-story-line">{text}</span>
          );
        })}
      </div>
      {(mvp || ace) && (
        <div className="banner-honors">
          {mvp && (
            <span className="banner-honor-item">
              <span className="op-badge op-badge-mvp">MVP</span>
              {mvpRating && (
                <strong className={`op-score op-score-${opScoreTone(mvpRating.score)}`}>
                  {mvpRating.score.toFixed(1)}
                </strong>
              )}
              {mvpInLeague ? (
                <button type="button" className="player-link" data-pid={mvp.pid} onClick={() => onSelectPlayer(mvp.pid)}>
                  {mvp.ign}
                </button>
              ) : (
                <strong>{mvp.ign}</strong>
              )}
              <span style={{ color: 'var(--text-muted)' }}>
                {mvp.champName} · {mvp.kills}/{mvp.deaths}/{mvp.assists} · {mvp.dpm} DPM
              </span>
            </span>
          )}
          {ace && (
            <span className="banner-honor-item">
              <span className="op-badge op-badge-ace">ACE</span>
              <strong className={`op-score op-score-${opScoreTone(ace.rating.score)}`}>
                {ace.rating.score.toFixed(1)}
              </strong>
              {ace.rating.unlucky && <span className="op-badge op-badge-unlucky">Unlucky</span>}
              {aceInLeague ? (
                <button
                  type="button"
                  className="player-link"
                  data-pid={ace.player.pid}
                  onClick={() => onSelectPlayer(ace.player.pid)}
                >
                  {ace.player.ign}
                </button>
              ) : (
                <strong>{ace.player.ign}</strong>
              )}
              <span style={{ color: 'var(--text-muted)' }}>
                {ace.player.champName} · {ace.player.kills}/{ace.player.deaths}/{ace.player.assists}
              </span>
            </span>
          )}
        </div>
      )}
    </div>
  );
};
