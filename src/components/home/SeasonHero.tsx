import { matchHook } from '../../engine/story/spot';
import React, { useMemo } from 'react';
import { combineOdds, getAnalystOdds, openAnalystDesk } from '../../engine/analysts';
import { activePressReaction } from '../../engine/pressQuotes';
import { calcTeamOvr, getTeamStarters } from '../../engine/ratings';
import { evaluateMatchStakes } from '../../engine/rivalries';
import { LastSeasonBadge } from '../LastSeasonBadge';
import { Hero, HeroProps, Logo, PlayNow, teamOf } from './shared';

/** The next match and how to play it. */
export const SeasonHero: React.FC<HeroProps & { planRow?: React.ReactNode }> = ({ state, play, badge, planRow, onNavigate }) => {
  const game = state.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(state.userTid));
  const desk = useMemo(() => openAnalystDesk(state), [state]);
  if (!game) {
    return (
      <Hero title={`Day ${state.day}`}>
        <PlayNow play={play} badge={badge} dayLabel="Play the next day" />
      </Hero>
    );
  }

  const blueUser = game.blueTid === state.userTid;
  const foeTid = blueUser ? game.redTid : game.blueTid;
  const chance = combineOdds(getAnalystOdds(desk, game.blueTid, game.redTid));
  const mine = blueUser ? chance : 100 - chance;
  const met = state.games.filter(
    (g) => g.season === state.season && [g.blue.tid, g.red.tid].includes(state.userTid) && [g.blue.tid, g.red.tid].includes(foeTid)
  );
  const won = met.filter((g) => g.winnerTid === state.userTid).length;
  const heat = evaluateMatchStakes(
    state,
    game.blueTid,
    game.redTid,
    getTeamStarters(state.players, game.blueTid),
    getTeamStarters(state.players, game.redTid)
  ).heat;

  const side = (tid: number) => {
    const team = teamOf(state, tid);
    return (
      <button type="button" className="home-side" aria-label={`${team.name}: see the roster`} onClick={() => onNavigate('roster', tid)}>
        <Logo team={team} size={30} />
        <strong>{team.name}</strong>
        <span className="preview-sub">
          {team.wins}-{team.losses} · OVR {calcTeamOvr(state.players, tid)}
        </span>
        <LastSeasonBadge state={state} tid={tid} />
      </button>
    );
  };

  return (
    <Hero title={`Day ${game.day}: next match`}>
      <div className="home-matchup">
        {side(state.userTid)}
        <span className="preview-sub">vs</span>
        {side(foeTid)}
      </div>
      <p className="preview-sub">
        Analysts give you {mine}%
        {met.length > 0 && ` · ${won}-${met.length - won} against them this season`}
        {heat >= 60 ? ' · Heated rivalry' : heat >= 30 ? ' · A rivalry is brewing' : ''}
      </p>
      {(() => {
        const edge = state.press?.season === state.season
          ? state.press.edges.find((e) => e.vsTid === foeTid || (e.tid === foeTid && e.vsTid === state.userTid))
          : undefined;
        const latest = activePressReaction(state);
        const line = edge ? `Press buzz: ${edge.text}.` : latest ? `Press desk: ${latest.headline}` : undefined;
        return line ? <p className="preview-sub" style={{ marginTop: 4 }}>{line}</p> : null;
      })()}
      {matchHook(state, game.blueTid, game.redTid) && <p className="match-hook">{matchHook(state, game.blueTid, game.redTid)}</p>}
      {planRow}
      <PlayNow play={play} badge={badge} dayLabel={`Play day ${game.day}`} />
    </Hero>
  );
};
