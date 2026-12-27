import React from 'react';
import { userSeries } from '../../engine/elimination';
import { activePressReaction } from '../../engine/pressQuotes';
import { canSkipToFinal, waitingForMatch } from '../../engine/skips';
import { userStillIn } from '../../engine/stages';
import { finishingOrder, QUALIFIER_PLACES } from '../../engine/qualifier';
import { getWorldsFinal, isSwissRound, SWISS_TARGET, swissRecord } from '../../engine/worldsFormat';
import { InternationalTeam, LeagueState, WorldsSeries } from '../../types';
import { FinalBuildUp } from '../FinalBuildUp';
import { FoeLines } from '../WorldsAwardsCard';
import { Hero, HeroProps, Matchup, MatchupClub, PlayNow, stakesLine, teamOf } from './shared';

/** A club out of the playoffs may still reach Worlds. */
const outlook = (state: LeagueState) =>
  finishingOrder(state).indexOf(state.userTid) < QUALIFIER_PLACES
    ? 'Worlds is still on: you go into the qualifier once the playoffs end.'
    : 'Only the top eight reach the Worlds qualifier, so your season is over.';

/** How the user's tournament ended. */
function exitLine(state: LeagueState): string {
  if (state.phase === 'WORLDS') {
    const me = state.worlds?.participants.find((p) => p.tid === state.userTid)?.id;
    if (!me) return 'You did not qualify for Worlds.';
    const { wins, losses } = swissRecord(state.worlds!, me);
    if (losses >= SWISS_TARGET) return `Knocked out in the Swiss rounds, ${wins}–${losses}.`;
    const last = [...state.worlds!.series].reverse().find((s) => s.winnerId && s.winnerId !== me && (s.blueId === me || s.redId === me));
    const by = state.worlds!.participants.find((p) => p.id === last?.winnerId);
    return `Knocked out in ${last?.roundName ?? 'Worlds'}${by ? ` by ${by.name}` : ''}.`;
  }
  const lost = state.playoffs.find(
    (s) => s.winnerTid !== undefined && s.winnerTid !== state.userTid && [s.highSeedTid, s.lowSeedTid].includes(state.userTid)
  );
  return lost ? `Knocked out in the ${lost.roundName} by ${teamOf(state, lost.winnerTid!).name}.` : 'You missed the playoffs.';
}

/** What winning and losing a Worlds series lead to. */
function worldsStakes(state: LeagueState, s: WorldsSeries, me: string): { win: string; lose: string } {
  if (isSwissRound(state.worlds!, s)) {
    const { wins, losses } = swissRecord(state.worlds!, me);
    return {
      win: wins + 1 >= SWISS_TARGET ? 'you are in the quarterfinals' : `you move to ${wins + 1}–${losses}`,
      lose: losses + 1 >= SWISS_TARGET ? 'your Worlds is over' : `you drop to ${wins}–${losses + 1}`,
    };
  }
  return {
    win: s.nextSeriesId ? 'you go through' : 'you are world champions',
    lose: s.loserSeriesId ? 'you drop to the lower bracket' : 'your Worlds is over',
  };
}

/** The playoffs or Worlds: the series in front of you, or how things stand once you are out. */
export const SeriesHero: React.FC<HeroProps & {
  planRow?: React.ReactNode;
  onSkipToFinal: () => void;
  onToMyMatch: () => void;
}> = (props) => {
  const { state, play, badge, planRow, onSkipToFinal, onToMyMatch, onNavigate } = props;
  const worlds = state.phase === 'WORLDS';
  const where = worlds ? 'Worlds' : 'Playoffs';
  const bracket = (
    <button type="button" className="btn btn-sm" onClick={() => onNavigate('playoffs')}>
      Bracket
    </button>
  );

  if (!userStillIn(state)) {
    return (
      <Hero title={worlds ? 'Worlds goes on without you' : 'The playoffs go on without you'} sub={exitLine(state)}>
        {!worlds && !state.settings.spectatorMode && <p>{outlook(state)}</p>}
        <PlayNow play={play} badge={badge} dayLabel="Play one day" />
        <div className="row-wrap">
          {canSkipToFinal(state) && (
            <button type="button" className="btn btn-sm" onClick={onSkipToFinal}>
              Skip to the final
            </button>
          )}
          {bracket}
        </div>
      </Hero>
    );
  }

  const series = userSeries(state);
  if (!series) {
    return (
      <Hero title={`${where}: you are through`} sub="Your next opponent is still being decided.">
        <PlayNow play={play} badge={badge} dayLabel="Play one day" />
        <div className="row-wrap">
          {waitingForMatch(state) && (
            <button type="button" className="btn btn-sm" onClick={onToMyMatch}>
              To my next match
            </button>
          )}
          {bracket}
        </div>
      </Hero>
    );
  }

  let us = 0;
  let them = 0;
  let bestOf = 5;
  let stakes = { win: 'you go through', lose: 'your playoffs are over' };
  let other: MatchupClub;
  let foe: InternationalTeam | undefined;
  let final = false;
  if (worlds) {
    const s = state.worlds!.series.find((x) => x.id === series.id)!;
    const me = state.worlds!.participants.find((p) => p.tid === state.userTid)!.id;
    foe = state.worlds!.participants.find((p) => p.id === (s.blueId === me ? s.redId : s.blueId))!;
    other = foe;
    final = getWorldsFinal(state.worlds!)?.id === s.id;
    [us, them] = s.blueId === me ? [s.blueWins, s.redWins] : [s.redWins, s.blueWins];
    bestOf = s.bestOf;
    stakes = worldsStakes(state, s, me);
  } else {
    const s = state.playoffs.find((x) => x.id === series.id)!;
    [us, them] = s.highSeedTid === state.userTid ? [s.highWins, s.lowWins] : [s.lowWins, s.highWins];
    bestOf = s.bestOf;
    other = teamOf(state, series.them.tid);
  }

  return (
    <Hero title={series.name} sub={`Best of ${bestOf} · Game ${us + them + 1}`}>
      <Matchup us={teamOf(state, state.userTid)} them={other} score={[us, them]} onNavigate={onNavigate} />
      <p>{stakesLine(us, them, bestOf, stakes.win, stakes.lose)}</p>
      {foe && (final ? <FinalBuildUp state={state} foe={foe} /> : <FoeLines state={state} foe={foe} />)}
      {(() => {
        const latest = activePressReaction(state);
        const edge = state.press?.season === state.season
          ? state.press.edges.find((e) => (foe ? e.vsFoeId === foe.id : e.vsTid === other.tid))
          : undefined;
        const line = edge ? `Press buzz: ${edge.text}.` : latest ? `Press desk: ${latest.headline}` : undefined;
        return line ? <p className="preview-sub">{line}</p> : null;
      })()}
      {planRow}
      <PlayNow play={play} badge={badge} dayLabel={`Play game ${us + them + 1}`} />
    </Hero>
  );
};
