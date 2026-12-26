import React from 'react';
import { worldsReward } from '../../engine/worldsFinish';
import { formatMoney } from '../../utils/format';
import { ChampionBanner } from './Champions';
import { Hero, HeroProps, LastMatch, Logo, PlayNow, PlayerName, teamOf } from './shared';

/** The league has a champion and Worlds has not started. */
export const PlayoffAwardsHero: React.FC<HeroProps> = ({ state, play, badge, onSelectPlayer, onSelectGame }) => {
  const awards = state.awards.find((a) => a.season === state.season);
  const champion = state.teams.find((t) => t.tid === awards?.championTid);
  const watching = state.settings.spectatorMode;
  const won = !watching && champion?.tid === state.userTid;
  const five = won
    ? state.historicalSnapshots?.find((s) => s.season === state.season && s.tid === state.userTid)?.starters
    : undefined;
  const worlds = state.worlds;
  const me = worlds?.participants.find((p) => p.tid === state.userTid);
  const opener = me && worlds?.series.find((s) => s.blueId === me.id || s.redId === me.id);
  const foe = opener && worlds?.participants.find((p) => p.id === (opener.blueId === me!.id ? opener.redId : opener.blueId));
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
      {!watching && (
        <p>
          {result && ran[result]} {me ? <strong>You are going to Worlds.</strong> : 'You did not qualify for Worlds.'}
          {foe && ` First up: ${foe.name} (${foe.region}).`}{' '}
          <LastMatch
            state={state}
            games={state.games.filter((g) => g.season === state.season && g.playoffs)}
            onSelectGame={onSelectGame}
          />
        </p>
      )}
      {worlds && (
        <p className="preview-sub">The field: {worlds.participants.map((p) => p.abbrev).join(', ')}. The winner takes {formatMoney(worldsReward(state, 1).prize)}.</p>
      )}
      <PlayNow play={play} badge={badge} dayLabel="Start Worlds" />
    </Hero>
  );
};
