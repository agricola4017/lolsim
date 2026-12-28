import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronDown, FastForward, History, Globe, Play, Trophy } from 'lucide-react';
import { SeriesCallsCard } from '../components/SeriesCallsCard';
import { RegionPill } from '../components/RegionPill';
import { WorldsBracket } from '../components/WorldsBracket';
import { WorldsChampionBanner } from '../components/WorldsChampionBanner';
import { WorldsHistory } from '../components/WorldsHistory';
import { WorldsPreview } from '../components/WorldsPreview';
import { WorldsStage } from '../components/WorldsStage';
import { WorldsAwardsCard } from '../components/WorldsAwardsCard';
import { WorldsTeamCards } from '../components/WorldsTeamCards';
import { currentRound, isSwiss, SWISS_ROUNDS } from '../engine/worldsFormat';
import { getWorldsKnockoutMvps } from '../utils/worldsDisplay';
import { listWorldsSeasons } from '../engine/worldsReport';
import { HOME_LEAGUE, HOME_PLACES, placesFor } from '../engine/worldLeagues';
import { LeagueState } from '../types';
import { QualifierLadder } from '../components/home/QualifierLadder';
import { PlayoffsView } from './PlayoffsView';
import { WorldsReportView } from './WorldsReportView';

export interface PostseasonViewProps {
  state: LeagueState;
  initialTab?: PostseasonTab;
  initialSeason?: number;
  onTabChange?: (tab: PostseasonTab) => void;
  onSimNextDay: () => void;
  onSimPlayoffGame: (seriesId: string, openLive?: boolean) => void;
  onSimPlayoffSeries: (seriesId: string) => void;
  onSimWorldsGame: (seriesId: string, live: boolean) => void;
  onSimWorldsSeries: (seriesId: string) => void;
  onSimWorldsRound: () => void;
  onSimRemainingWorlds: () => void;
  onSelectGame: (gid: number) => void;
  onSelectPlayer: (pid: number) => void;
  onSelectTeam: (tid: number) => void;
  onReadReview: (season?: number) => void;
  onNavigate: (view: string) => void;
}

export type PostseasonTab = 'bracket' | 'history' | 'review';

const BASE_TABS: { id: PostseasonTab; label: string; icon: typeof Trophy }[] = [
  { id: 'bracket', label: 'Brackets', icon: Trophy },
  { id: 'history', label: 'Worlds history', icon: History },
];

/** Playoffs and Worlds on one page. Worlds leads once the league has its champion. */
export const PostseasonView: React.FC<PostseasonViewProps> = ({
  state,
  initialTab = 'bracket',
  initialSeason,
  onTabChange,
  onSimNextDay,
  onSimPlayoffGame,
  onSimPlayoffSeries,
  onSimWorldsGame,
  onSimWorldsSeries,
  onSimWorldsRound,
  onSimRemainingWorlds,
  onSelectGame,
  onSelectPlayer,
  onSelectTeam,
  onReadReview,
  onNavigate,
}) => {
  const [internalTab, setInternalTab] = useState<PostseasonTab>(initialTab);
  const [season, setSeason] = useState(initialSeason ?? state.season);
  const [playoffsOpen, setPlayoffsOpen] = useState(false);

  const reviewList = useMemo(() => listWorldsSeasons(state), [state]);
  const reviewSet = useMemo(() => new Set(reviewList), [reviewList]);
  const hasReviews = reviewList.length > 0;
  const tab: PostseasonTab = onTabChange ? initialTab : internalTab;
  const setTab = (next: PostseasonTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const tabs = hasReviews
    ? [...BASE_TABS, { id: 'review' as const, label: 'Worlds review', icon: BookOpen }]
    : BASE_TABS;

  useEffect(() => {
    setSeason(initialSeason ?? state.season);
    setPlayoffsOpen(false);
  }, [state.season, state.phase, initialSeason]);

  const history = useMemo(
    () => [...(state.worldsHistory ?? [])].sort((a, b) => b.season - a.season),
    [state.worldsHistory]
  );
  const seasons = useMemo(() => {
    const all = [
      state.season,
      ...Object.keys(state.playoffHistory ?? {}).map(Number),
      ...history.map((w) => w.season),
    ];
    return [...new Set(all)].sort((a, b) => b - a);
  }, [state.season, state.playoffHistory, history]);

  const isCurrent = season === state.season;
  const worlds =
    state.worlds?.season === season ? state.worlds : history.find((w) => w.season === season);
  const worldsLive = isCurrent && state.phase === 'WORLDS' && Boolean(worlds && !worlds.completed);
  const champion = state.teams.find(
    (t) => t.tid === state.awards.find((a) => a.season === season)?.championTid
  );
  const qualifier = isCurrent && state.qualifier?.season === season ? state.qualifier : worlds?.qualifier;
  const qualifying = isCurrent && state.phase === 'WORLDS_QUALIFIER';
  const canSimDay =
    isCurrent && ['REGULAR_SEASON', 'PLAYOFFS', 'WORLDS_QUALIFIER', 'WORLDS'].includes(state.phase);

  const subtitle = worldsLive
    ? isSwiss(worlds!)
      ? currentRound(worlds!) >= SWISS_ROUNDS
        ? 'Eight clubs left, best of five. One lost series and you go home.'
        : 'Win three Swiss series to reach the last eight. Lose three and you go home.'
      : 'Every team plays on until its second loss.'
    : worlds?.completed
      ? `${worlds.championName} won Worlds.`
      : isCurrent && state.phase === 'PLAYOFFS'
        ? 'Six teams, best-of-five series. The champion is crowned here, then the Worlds qualifier follows.'
        : qualifying
          ? `Seven clubs play for ${qualifier!.extraPlace ? 'three' : 'two'} places at Worlds beside the champion.`
        : isCurrent
          ? `If the playoffs started today (day ${state.day}). The top six qualify.`
          : `${champion?.name ?? 'The champion'} won the league.`;

  const playoffs = (
    <PlayoffsView
      state={state}
      season={season}
      hasQualifier={isCurrent && !worlds ? true : Boolean(worlds?.qualifier)}
      extraPlace={isCurrent ? placesFor(state, HOME_LEAGUE) > HOME_PLACES : worlds?.qualifier?.extraPlace}
      worldsTids={worlds?.participants.flatMap((p) => p.tid ?? [])}
      onSimPlayoffGame={onSimPlayoffGame}
      onSimSeries={onSimPlayoffSeries}
      onSelectGame={onSelectGame}
      onSelectPlayer={onSelectPlayer}
      onSelectTeam={onSelectTeam}
      onNavigate={onNavigate}
    />
  );

  const ladder = qualifier && (
    <div className="card">
      <div className="card-title">Season {season} Worlds qualifier</div>
      <QualifierLadder
        state={state}
        qualifier={qualifier}
        onSelectGame={isCurrent ? onSelectGame : undefined}
        actions={
          qualifying
            ? (id) => (
                <span className="row-wrap" style={{ gap: 4 }}>
                  <button type="button" className="btn btn-sm" onClick={() => onSimPlayoffGame(id, true)}>
                    Watch
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => onSimPlayoffSeries(id)}>
                    Finish
                  </button>
                </span>
              )
            : undefined
        }
      />
    </div>
  );

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{worlds && tab === 'bracket' ? `Worlds ${season}` : 'Playoffs & Worlds'}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <div className="row-wrap" style={{ gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate('world')}>
            <Globe size={14} />
            World Leagues ›
          </button>
          <select
            className="select"
            aria-label="Season"
            value={season}
            onChange={(e) => {
              setSeason(Number(e.target.value));
              setPlayoffsOpen(false);
            }}
          >
            {seasons.map((year) => (
              <option key={year} value={year}>
                Season {year}
                {year === state.season ? ' (current)' : ''}
              </option>
            ))}
          </select>
          {canSimDay && (
            <button type="button" className="btn btn-success" onClick={onSimNextDay}>
              <Play size={14} />
              Sim Next Day
            </button>
          )}
          {worldsLive && (
            <button type="button" className="btn" onClick={onSimWorldsRound}>
              <FastForward size={15} />
              Play the round
            </button>
          )}
          {worldsLive && (
            <button type="button" className="btn" onClick={onSimRemainingWorlds}>
              <FastForward size={15} />
              Finish Worlds
            </button>
          )}
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Playoffs and Worlds">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`tab-btn ${tab === id ? 'active' : ''}`}
            onClick={() => setTab(id)}
          >
            <span className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <Icon size={14} />
              {label}
            </span>
          </button>
        ))}
      </div>

      {tab === 'review' && (
        <WorldsReportView
          state={state}
          hideHeader
          initialSeason={season}
          onSelectPlayer={onSelectPlayer}
          onSelectGame={onSelectGame}
          onNavigate={onNavigate}
        />
      )}

      {tab === 'history' && (
        <WorldsHistory
          historyList={history}
          season={state.season}
          onSelectTeam={onSelectTeam}
          onNavigate={onNavigate}
          reviewSeasons={reviewSet}
          onOpenSeason={(year) => {
            setSeason(year);
            setTab('bracket');
          }}
        />
      )}
      {tab === 'bracket' && !worlds && (
        <>
          {isCurrent && <SeriesCallsCard state={state} />}
          {ladder}
          {playoffs}
          {isCurrent && <WorldsPreview state={state} onSelectTeam={onSelectTeam} onSelectPlayer={onSelectPlayer} onNavigate={onNavigate} />}
        </>
      )}
      {tab === 'bracket' && worlds && (
        <>
          {worlds.completed && <WorldsChampionBanner worlds={worlds} onSelectGame={onSelectGame} />}
          {worlds.completed && (
            <button type="button" className="btn btn-primary" onClick={() => onReadReview(season)}>
              Read the full Worlds review
            </button>
          )}
          <WorldsStage worlds={worlds} userTid={state.userTid} spectating={state.settings.spectatorMode} />
          {isCurrent && <SeriesCallsCard state={state} />}
          <div className="card">
            <div className="card-title">{isSwiss(worlds) ? 'Matches' : `Season ${season} Worlds`}</div>
            <WorldsBracket
              key={season}
              worlds={worlds}
              state={state}
              userTid={state.userTid}
              canPlay={worldsLive}
              onSimGame={onSimWorldsGame}
              onSimSeries={onSimWorldsSeries}
              onSelectGame={onSelectGame}
              onSelectTeam={onSelectTeam}
              onSelectWorldClub={(id) => onNavigate(`world/${id}`)}
              onSelectPlayer={onSelectPlayer}
            />
          </div>
          {(() => {
            const ko = getWorldsKnockoutMvps(worlds);
            return (worlds.awards || ko.finals || ko.semifinals.length > 0) ? (
              <WorldsAwardsCard awards={worlds.awards} worlds={worlds} state={state} onSelectPlayer={onSelectPlayer} />
            ) : null;
          })()}
          <WorldsTeamCards state={state} worlds={worlds} userTid={state.userTid} onSelectTeam={onSelectTeam} onSelectPlayer={onSelectPlayer} onNavigate={onNavigate} />
          <button
            type="button"
            className="card playoffs-fold"
            aria-expanded={playoffsOpen}
            onClick={() => setPlayoffsOpen((open) => !open)}
          >
            <ChevronDown size={18} />
            <span>
              <strong>Season {season} playoffs</strong>
              {champion && (
                <span className="worlds-intro-sub">
                  Won by {champion.name} <RegionPill region={champion.region} />
                </span>
              )}
            </span>
          </button>
          {playoffsOpen && ladder}
          {playoffsOpen && playoffs}
        </>
      )}
    </div>
  );
};
