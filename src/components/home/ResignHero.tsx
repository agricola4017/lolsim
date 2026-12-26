import React from 'react';
import { originOpen } from '../../engine/origin';
import { calcContractDemand } from '../../engine/ratings';
import { potText } from '../../engine/scouting';
import { formatMoney } from '../../utils/format';
import { ChampionBanner } from './Champions';
import { Hero, HeroProps, LastMatch, PlayNow, PlayerName, showCard, teamOf } from './shared';

/** The season in review, then who to keep. */
export const ResignHero: React.FC<HeroProps & { onResign: (pid: number) => void }> = ({
  state,
  play,
  badge,
  onResign,
  onSelectPlayer,
  onSelectGame,
}) => {
  const team = teamOf(state, state.userTid);
  const watching = state.settings.spectatorMode;
  const worlds = state.worlds?.season === state.season ? state.worlds : undefined;
  const wonWorlds = !watching && worlds?.championId === `reg-${state.userTid}`;
  const me = worlds?.participants.find((p) => p.tid === state.userTid);
  const record = team.history.find((h) => h.season === state.season);
  const awards = state.awards.find((a) => a.season === state.season);
  const finalsMvp = worlds?.participants.flatMap((p) => p.starters).find((p) => p.ign === worlds.finalsMvpIgn);
  const expiring = watching
    ? []
    : state.players
        .filter((p) => p.tid === state.userTid && p.contract.exp <= state.season)
        .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  const yours = [record?.playoffResult === 'Champion' ? 'league champions' : record?.playoffResult.toLowerCase(),
    wonWorlds ? 'world champions' : me ? 'went to Worlds' : 'no Worlds']
    .filter(Boolean)
    .join(', ');
  const winners = (
    [
      ['MVP', awards?.mvp],
      ['Rookie', awards?.roy],
      ['Improved', awards?.mip],
      ['League Finals MVP', awards?.finalsMvp],
    ] as const
  ).flatMap(([label, r]) => (r ? [`${label} ${r.ign}`] : []));

  return (
    <Hero title={`Season ${state.season} review`}>
      {wonWorlds && worlds ? (
        <ChampionBanner title="World champions!" color={team.color} secondary={team.secondaryColor}>
          <p>
            <strong>{team.name}</strong> win Season {state.season} Worlds. Finals MVP: {worlds.finalsMvpIgn}.
          </p>
          <p>
            {me?.starters.map((p, i) => (
              <React.Fragment key={p.pid}>
                {i > 0 && ' · '}
                <PlayerName pid={p.pid} ign={p.ign} onSelect={onSelectPlayer} />
              </React.Fragment>
            ))}
          </p>
        </ChampionBanner>
      ) : (
        worlds?.championName && (
          <p>
            <strong>{worlds.championName}</strong> won Worlds. Finals MVP:{' '}
            {finalsMvp ? <PlayerName pid={finalsMvp.pid} ign={finalsMvp.ign} onSelect={onSelectPlayer} /> : worlds.finalsMvpIgn}.
          </p>
        )
      )}
      {!watching && record && (
        <p>
          Your year: {record.wins}-{record.losses}, {yours}.{' '}
          <LastMatch state={state} games={worlds?.games ?? []} onSelectGame={onSelectGame} />
        </p>
      )}
      {winners.length > 0 && <p className="preview-sub">{winners.join(' · ')}</p>}
      {!watching && (
        <div>
          <p>
            <strong>{expiring.length > 0 ? 'Contracts ending' : 'No contracts are waiting on you.'}</strong>
            {expiring.length > 0 && <span className="preview-sub"> Anyone you leave walks. {formatMoney(team.cash)} cash.</span>}
          </p>
          {expiring.map((p) => {
            const ask = calcContractDemand(p, state.settings.minContract, state.settings.maxContract);
            return (
              <div key={p.pid} className="home-row">
                <span className="home-row-text">
                  <PlayerName pid={p.pid} ign={p.ign} onSelect={onSelectPlayer} />{' '}
                  <span className="preview-sub">
                    {p.role} · {p.age} · {p.ratings.ovr}/{potText(state, p)} · {formatMoney(ask.amount)} × {ask.years}yr
                  </span>
                </span>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => onResign(p.pid)}>
                  Keep
                </button>
              </div>
            );
          })}
          {originOpen(state) && state.originRun?.season !== state.season && (
            <button type="button" className="home-row" onClick={() => showCard('home-stories')}>
              <span className="home-mark optional">Optional</span>
              <span className="home-row-text">Origin Run, before the draft</span>
              <span aria-hidden="true">›</span>
            </button>
          )}
        </div>
      )}
      <PlayNow play={play} badge={badge} />
    </Hero>
  );
};
