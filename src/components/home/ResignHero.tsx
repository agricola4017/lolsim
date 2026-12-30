import React from 'react';
import { Trophy } from 'lucide-react';
import {
  CORNERSTONE_DISCOUNT,
  CORNERSTONE_LOCK,
  CORNERSTONE_YEARS,
  cornerstonePrice,
  cornerstoneProblem,
} from '../../engine/cornerstone';
import { originOpen } from '../../engine/origin';
import { worldsPremium } from '../../engine/worldsAwards';
import { titleRaise } from '../../engine/cycles';
import { potText } from '../../engine/scouting';
import { askingPrice } from '../../engine/storyline';
import { formatMoney } from '../../utils/format';
import { userWorldsRun } from '../../engine/worldsFinish';
import { WorldsAwardsLine } from '../WorldsAwardsCard';
import { Hero, HeroProps, LastMatch, PlayNow, PlayerName, showCard, teamOf } from './shared';

/** The season in review, then who to keep. */
export const ResignHero: React.FC<HeroProps & { onResign: (pid: number) => void; onCornerstone: (pid: number) => void; onShowTrophy: () => void }> = ({
  state,
  play,
  badge,
  onResign,
  onCornerstone,
  onShowTrophy,
  onSelectPlayer,
  onSelectGame,
  onNavigate,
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
  const builders = expiring.filter((p) => !cornerstoneProblem(state, p));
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
      <div className="report-links">
        {worlds?.completed && (
          <button type="button" className="btn btn-primary" onClick={() => onNavigate(`playoffs/review?season=${state.season}`)}>
            Full Worlds review
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => onNavigate(`stats/review?season=${state.season}`)}>
          Full season review
        </button>
      </div>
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
                    {titleRaise(state, p) > 0 && ' · more after a deep playoff run'}
                  </span>
                </span>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => onResign(p.pid)}>
                  Keep
                </button>
              </div>
            );
          })}
          {builders.length > 0 && (
            <details className="home-question">
              <summary>Build around one of them: a cornerstone deal</summary>
              <p style={{ fontSize: 13 }}>
                {CORNERSTONE_YEARS} years at {Math.round(CORNERSTONE_DISCOUNT * 100)}% less, but you can’t trade or release them for{' '}
                {CORNERSTONE_LOCK} seasons. You can have one at a time.
              </p>
              {builders.map((p) => (
                <div key={p.pid} className="home-row">
                  <span className="home-row-text">
                    <strong>{p.ign}</strong>{' '}
                    <span className="preview-sub">
                      {p.role} · {p.age} · {p.ratings.ovr}/{potText(state, p)} ·{' '}
                      {formatMoney(cornerstonePrice(askingPrice(state, p).amount, state.settings.minContract))} × {CORNERSTONE_YEARS}yr
                    </span>
                  </span>
                  <button type="button" className="btn btn-sm" onClick={() => onCornerstone(p.pid)}>
                    Build around
                  </button>
                </div>
              ))}
            </details>
          )}
          {originOpen(state) && (
            <button type="button" className="home-row" onClick={() => showCard('q-origin')}>
              <span className="home-mark optional">Optional</span>
              <span className="home-row-text">
                {state.originRun?.season === state.season ? 'Finish your Origin Run rookie' : 'Origin Run, before the draft'}
              </span>
              <span aria-hidden="true">›</span>
            </button>
          )}
        </div>
      )}
      <PlayNow play={play} badge={badge} />
    </Hero>
  );
};
