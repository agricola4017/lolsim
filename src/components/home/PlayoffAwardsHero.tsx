import React from 'react';
import { finishingOrder, qualifierPath } from '../../engine/qualifier';
import { HOME_LEAGUE, HOME_PLACES, placesFor } from '../../engine/worldLeagues';
import { ordinal } from '../../utils/format';
import { ChampionBanner } from './Champions';
import { Hero, HeroProps, LastMatch, Logo, PlayNow, PlayerName, teamOf } from './shared';

/** The league has a champion, and the roster window has not opened. */
export const PlayoffAwardsHero: React.FC<HeroProps> = ({ state, play, badge, onSelectPlayer, onSelectGame, onNavigate }) => {
  const awards = state.awards.find((a) => a.season === state.season);
  const champion = state.teams.find((t) => t.tid === awards?.championTid);
  const watching = state.settings.spectatorMode;
  const won = !watching && champion?.tid === state.userTid;
  const five = won
    ? state.historicalSnapshots?.find((s) => s.season === state.season && s.tid === state.userTid)?.starters
    : undefined;
  const extra = placesFor(state, HOME_LEAGUE) > HOME_PLACES;
  const place = finishingOrder(state).indexOf(state.userTid) + 1;
  const result = teamOf(state, state.userTid).history.find((h) => h.season === state.season)?.playoffResult;
  const ran: Record<string, string> = {
    Champion: 'You won the league.',
    Finals: 'You lost the final.',
    Semifinals: 'You went out in the semifinals.',
    Quarterfinals: 'You went out in the quarterfinals.',
    'Missed Playoffs': 'You missed the playoffs.',
  };
  const mvps = awards && (
    <div>
      {awards.finalsMvp && (
        <div className="home-award">
          <span className="preview-sub">Finals MVP</span>
          <PlayerName pid={awards.finalsMvp.pid} ign={awards.finalsMvp.ign} onSelect={onSelectPlayer} />
        </div>
      )}
      {awards.semifinalsMvps.length > 0 && (
        <div className="home-award">
          <span className="preview-sub">Semifinal MVPs</span>
          <span>
            {awards.semifinalsMvps.map((r, i) => (
              <React.Fragment key={r.pid}>
                {i > 0 && ', '}
                <PlayerName pid={r.pid} ign={r.ign} onSelect={onSelectPlayer} />
              </React.Fragment>
            ))}
          </span>
        </div>
      )}
    </div>
  );

  return (
    <Hero title={`Season ${state.season} playoffs are over`}>
      {won && champion ? (
        <ChampionBanner title="League champions!" color={champion.color} secondary={champion.secondaryColor}>
          <p className="row-wrap" style={{ justifyContent: 'center' }}>
            <Logo team={champion} size={28} /> <strong>{champion.name}</strong>
          </p>
          {five && (
            <p>
              {five.map((p, i) => (
                <React.Fragment key={p.pid}>
                  {i > 0 && ' · '}
                  <PlayerName pid={p.pid} ign={p.ign} onSelect={onSelectPlayer} />
                </React.Fragment>
              ))}
            </p>
          )}
        </ChampionBanner>
      ) : (
        champion && (
          <p className="row-wrap" style={{ gap: 6 }}>
            <Logo team={champion} /> <strong>{champion.name}</strong> are champions.
          </p>
        )
      )}
      {mvps}
      <button type="button" className="btn btn-primary home-play" onClick={() => onNavigate(`stats/review?season=${state.season}`)}>
        Read the full season review
      </button>
      {!watching && (
        <p>
          {result && ran[result]} You finished {ordinal(place)}: <strong>{qualifierPath(place, extra)}</strong>.{' '}
          <LastMatch
            state={state}
            games={state.games.filter((g) => g.season === state.season && g.playoffs)}
            onSelectGame={onSelectGame}
          />
        </p>
      )}
      <p className="preview-sub">
        The champion goes straight to Worlds. The next seven clubs play the qualifier for {extra ? 'three' : 'two'} more places.
      </p>
      <PlayNow play={play} badge={badge} />
    </Hero>
  );
};
