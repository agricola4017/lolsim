import React from 'react';
import { Trophy } from 'lucide-react';
import { originOpen } from '../../engine/origin';
import { worldsPremium } from '../../engine/worldsAwards';
import { potText } from '../../engine/scouting';
import { askingPrice } from '../../engine/storyline';
import { formatMoney } from '../../utils/format';
import { userWorldsRun } from '../../engine/worldsFinish';
import { WorldsAwardsLine } from '../WorldsAwardsCard';
import { Hero, HeroProps, LastMatch, PlayNow, PlayerName, showCard, teamOf } from './shared';

/** The season in review, then who to keep. */
export const ResignHero: React.FC<HeroProps & { onResign: (pid: number) => void; onShowTrophy: () => void }> = ({
  state,
  play,
  badge,
  onResign,
  onShowTrophy,
  onSelectPlayer,
  onSelectGame,
}) => {
  const team = teamOf(state, state.userTid);
  const watching = state.settings.spectatorMode;
  const worlds = state.worlds?.season === state.season ? state.worlds : undefined;
  const run = userWorldsRun(state);
  const record = team.history.find((h) => h.season === state.season);
  const awards = state.awards.find((a) => a.season === state.season);
  const finalsMvp = worlds?.participants.flatMap((p) => p.starters).find((p) => p.ign === worlds.finalsMvpIgn);
  const expiring = watching
    ? []
    : state.players
        .filter((p) => p.tid === state.userTid && p.contract.exp <= state.season)
        .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  const yours = [record?.playoffResult === 'Champion' ? 'league champions' : record?.playoffResult.toLowerCase(),
    run ? run.label.charAt(0).toLowerCase() + run.label.slice(1) : 'no Worlds']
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
      {run?.place === 1 ? (
        <button type="button" className="home-row" onClick={onShowTrophy}>
          <Trophy size={20} color="var(--accent-amber)" aria-hidden="true" />
          <span className="home-row-text">
            <strong>World champions!</strong> See the trophy
          </span>
          <span aria-hidden="true">›</span>
        </button>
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
          Your year: {record.wins}-{record.losses}, {yours}
          {run && run.prize > 0 && ` (+${formatMoney(run.prize)})`}.{' '}
          <LastMatch state={state} games={worlds?.games ?? []} onSelectGame={onSelectGame} />
        </p>
      )}
      {worlds?.awards && <WorldsAwardsLine awards={worlds.awards} />}
      {winners.length > 0 && <p className="preview-sub">{winners.join(' · ')}</p>}
      {!watching && (
        <div>
          <p>
            <strong>{expiring.length > 0 ? 'Contracts ending' : 'No contracts are waiting on you.'}</strong>
            {expiring.length > 0 && <span className="preview-sub"> Anyone you leave walks. {formatMoney(team.cash)} cash.</span>}
          </p>
          {expiring.map((p) => {
            const ask = askingPrice(state, p);
            return (
              <div key={p.pid} className="home-row">
                <span className="home-row-text">
                  <PlayerName pid={p.pid} ign={p.ign} onSelect={onSelectPlayer} />{' '}
                  <span className="preview-sub">
                    {p.homegrownTid === p.tid && 'homegrown · '}
                    {p.role} · {p.age} · {p.ratings.ovr}/{potText(state, p)} · {formatMoney(ask.amount)} × {ask.years}yr
                    {worldsPremium(state, p.pid) > 1 && ' · more after a great Worlds'}
                  </span>
                </span>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => onResign(p.pid)}>
                  Keep
                </button>
              </div>
            );
          })}
          {originOpen(state) && state.originRun?.season !== state.season && (
            <button type="button" className="home-row" onClick={() => showCard('q-origin')}>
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
