import React from 'react';
import { userSeries } from '../../engine/elimination';
import { canSkipToFinal, waitingForMatch } from '../../engine/skips';
import { userStillIn } from '../../engine/stages';
import { worldsOutlook } from '../../engine/worldsOutlook';
import { LeagueState } from '../../types';
import { Hero, HeroProps, Logo, PlayNow, teamOf } from './shared';

const OUTLOOK = {
  none: 'You can no longer reach Worlds.',
  third: 'You still qualify for Worlds, as third seed.',
  missed: 'You miss out on Worlds.',
  open: 'Third place at Worlds is still open: it depends on the other semifinal.',
};

/** How the user's tournament ended. */
function exitLine(state: LeagueState): string {
  if (state.phase === 'WORLDS') {
    const me = state.worlds?.participants.find((p) => p.tid === state.userTid)?.id;
    if (!me) return 'You did not qualify for Worlds.';
    const last = [...state.worlds!.series].reverse().find((s) => s.winnerId && s.winnerId !== me && (s.blueId === me || s.redId === me));
    const by = state.worlds!.participants.find((p) => p.id === last?.winnerId);
    return `Knocked out in ${last?.roundName ?? 'Worlds'}${by ? ` by ${by.name}` : ''}.`;
  }
  const lost = state.playoffs.find(
    (s) => s.winnerTid !== undefined && s.winnerTid !== state.userTid && [s.highSeedTid, s.lowSeedTid].includes(state.userTid)
  );
  return lost ? `Knocked out in the ${lost.roundName} by ${teamOf(state, lost.winnerTid!).name}.` : 'You missed the playoffs.';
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
      <Hero title={`${where} go on without you`} sub={exitLine(state)}>
        {!worlds && !state.settings.spectatorMode && <p>{OUTLOOK[worldsOutlook(state)]}</p>}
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
  let dropsDown = false;
  let themName = series.them.abbrev;
  let themLogo: Parameters<typeof Logo>[0]['team'] | undefined;
  if (worlds) {
    const s = state.worlds!.series.find((x) => x.id === series.id)!;
    const me = state.worlds!.participants.find((p) => p.tid === state.userTid)!.id;
    const other = state.worlds!.participants.find((p) => p.id === (s.blueId === me ? s.redId : s.blueId))!;
    [us, them] = s.blueId === me ? [s.blueWins, s.redWins] : [s.redWins, s.blueWins];
    bestOf = s.bestOf;
    dropsDown = Boolean(s.loserSeriesId);
    themName = other.name;
    themLogo = other;
  } else {
    const s = state.playoffs.find((x) => x.id === series.id)!;
    [us, them] = s.highSeedTid === state.userTid ? [s.highWins, s.lowWins] : [s.lowWins, s.highWins];
    bestOf = s.bestOf;
    const other = teamOf(state, series.them.tid);
    themName = other.name;
    themLogo = other;
  }
  const need = Math.ceil(bestOf / 2);
  const lose = dropsDown ? 'you drop to the lower bracket' : worlds ? 'your Worlds is over' : 'your playoffs are over';
  const stakes =
    them === need - 1
      ? us === need - 1
        ? `Deciding game: win and you go through, lose and ${lose}.`
        : `Lose this one and ${lose}.`
      : us === need - 1
        ? 'Match point: win and you take the series.'
        : `First to ${need}. Lose the series and ${lose}.`;

  return (
    <Hero title={series.name} sub={`Best of ${bestOf} · Game ${us + them + 1}`}>
      <div className="home-matchup">
        <div className="home-side">
          <Logo team={teamOf(state, state.userTid)} size={30} />
          <strong>{teamOf(state, state.userTid).name}</strong>
        </div>
        <span className="home-score">
          {us}–{them}
        </span>
        <div className="home-side">
          {themLogo && <Logo team={themLogo} size={30} />}
          <strong>{themName}</strong>
        </div>
      </div>
      <p>{stakes}</p>
      {planRow}
      <PlayNow play={play} badge={badge} dayLabel={`Play game ${us + them + 1}`} />
    </Hero>
  );
};
