import React, { useMemo } from 'react';
import { ANALYSTS } from '../../engine/analysts';
import { regularAwardsFor } from '../../engine/awards';
import { getStandings } from '../../engine/league';
import { AwardRecipient } from '../../types';
import { ordinal } from '../../utils/format';
import { Hero, HeroProps, LastMatch, PlayNow, PlayerName, teamOf } from './shared';

/** The regular season's verdict, shown before the first playoff game. */
export const SeasonAwardsHero: React.FC<HeroProps> = ({ state, play, badge, onSelectPlayer, onSelectGame }) => {
  const awards = useMemo(() => regularAwardsFor(state), [state]);
  const standings = getStandings(state);
  const rank = standings.findIndex((t) => t.tid === state.userTid) + 1;
  const me = standings[rank - 1];
  const preview = state.seasonPreviews?.find((p) => p.season === state.season && p.user.tid === state.userTid);
  const watching = state.settings.spectatorMode;
  const mine = (r: AwardRecipient) => !watching && r.tid === state.userTid;
  const allLeague = [
    ['1st', awards.allLeagueFirst],
    ['2nd', awards.allLeagueSecond],
    ['3rd', awards.allLeagueThird],
  ] as const;
  const won: [string, AwardRecipient | undefined][] = [
    ['MVP', awards.mvp],
    ['Best stats', awards.outstanding],
    ['Rookie', awards.roy],
    ['Most improved', awards.mip],
  ];
  // Your own players, with everything each one took
  const honours = new Map<number, { ign: string; labels: string[] }>();
  for (const [label, r] of [
    ...won,
    ...allLeague.flatMap(([place, list]) => list.map((r) => [`All-League ${place}`, r] as [string, AwardRecipient])),
  ]) {
    if (!r || !mine(r)) continue;
    const entry = honours.get(r.pid) ?? { ign: r.ign, labels: [] };
    entry.labels.push(label);
    honours.set(r.pid, entry);
  }
  const closest = awards.mvpRace.findIndex(mine);

  const player = (r: { pid: number; ign: string; tid: number }) => (
    <>
      <PlayerName pid={r.pid} ign={r.ign} onSelect={onSelectPlayer} />{' '}
      <span className="preview-sub">{state.teams.find((t) => t.tid === r.tid)?.abbrev}</span>
    </>
  );
  const nameOf = (pid: number) => state.players.find((p) => p.pid === pid)?.ign ?? '?';

  const path: string[] = [];
  let series = state.playoffs.find((s) => [s.highSeedTid, s.lowSeedTid].includes(state.userTid));
  if (series && !watching) {
    const foe = series.highSeedTid === state.userTid ? series.lowSeedTid : series.highSeedTid;
    path.push(`${series.roundName}${foe >= 0 ? ` vs ${teamOf(state, foe).abbrev}` : ''}`);
    while (series?.nextSeriesId) {
      series = state.playoffs.find((s) => s.id === series!.nextSeriesId);
      if (series) path.push(series.roundName);
    }
  }
  const short = (standings[5]?.wins ?? 0) - (me?.wins ?? 0);

  return (
    <Hero title={`Season ${state.season} awards`}>
      {!watching && me && (
        <p>
          You finished <strong>{ordinal(rank)}</strong> ({me.wins}-{me.losses})
          {preview && `; analysts said ${ordinal(preview.user.rank)}`}.{' '}
          <LastMatch
            state={state}
            games={state.games.filter((g) => g.season === state.season && !g.playoffs)}
            onSelectGame={onSelectGame}
          />
        </p>
      )}
      <div>
        {won.map(
          ([label, r]) =>
            r && (
              <div key={label} className="home-award">
                <span className="preview-sub">{label}</span>
                <span>{player(r)}</span>
              </div>
            )
        )}
      </div>
      {!watching && (
        <p>
          <strong>Yours:</strong>{' '}
          {honours.size > 0
            ? [...honours].map(([pid, h], i) => (
                <React.Fragment key={pid}>
                  {i > 0 && '; '}
                  <PlayerName pid={pid} ign={h.ign} onSelect={onSelectPlayer} /> ({h.labels.join(', ')})
                </React.Fragment>
              ))
            : closest >= 0
              ? `no awards. ${awards.mvpRace[closest].ign} came ${ordinal(closest + 1)} in the MVP race.`
              : 'no awards, and nobody in the top ten of the MVP race.'}
        </p>
      )}
      <details>
        <summary>All-League teams</summary>
        {allLeague.map(([place, list]) => (
          <p key={place}>
            <strong>{place}</strong>{' '}
            {[...list]
              .sort((a, b) => Number(mine(b)) - Number(mine(a)))
              .map((r, i) => (
                <React.Fragment key={r.pid}>
                  {i > 0 && ', '}
                  {r.role} {player(r)}
                </React.Fragment>
              ))}
          </p>
        ))}
      </details>
      {awards.mvpBallots && awards.mvpBallots.length > 0 && (
        <details>
          <summary>Who voted for whom{awards.controversial ? ' (a close vote)' : ''}</summary>
          {awards.mvpBallots.map((b) => (
            <p key={b.analyst}>
              <strong>{ANALYSTS.find((a) => a.id === b.analyst)?.name}:</strong> {b.picks.map(nameOf).join(', ')}
            </p>
          ))}
        </details>
      )}
      {!watching && (
        <p>
          {path.length > 0
            ? `Your path: ${path.join(' → ')}.`
            : short > 0
              ? `You missed the playoffs by ${short} ${short === 1 ? 'win' : 'wins'}.`
              : 'You missed the playoffs on the tiebreak.'}
        </p>
      )}
      <PlayNow play={play} badge={badge} dayLabel="Start the playoffs" />
    </Hero>
  );
};
