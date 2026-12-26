import React from 'react';
import { getTeamStarters } from '../../engine/ratings';
import { ordinal } from '../../utils/format';
import { setupRows } from './SetupHero';
import { Checklist, Hero, HeroProps, Logo, PlayNow, PlayerName, teamOf } from './shared';

/** The analysts' short view of the season, then the first match. */
export const OpeningHero: React.FC<HeroProps> = (props) => {
  const { state, onNavigate, onSelectPlayer } = props;
  const preview = state.seasonPreviews?.find((p) => p.season === state.season && p.user.tid === state.userTid);
  const first = state.schedule.find((g) => !g.played && [g.blueTid, g.redTid].includes(state.userTid));
  const foe = first && teamOf(state, first.blueTid === state.userTid ? first.redTid : first.blueTid);
  const title = preview?.teams.find((t) => t.tid === state.userTid)?.title;
  const favourite = preview && state.teams.find((t) => t.tid === preview.teams[0]?.tid);
  const mvp = preview?.mvpFavourites[0];
  // A new league has no preseason, so what is optional shows here too
  const newLeague = state.awards.length === 0 && !getTeamStarters(state.players, state.userTid).some((p) => p.stats.some((s) => s.season < state.season));
  const open = setupRows(state, onNavigate).filter((r) => r.status === 'matters' || (newLeague && r.status === 'optional'));

  return (
    <Hero title={`Season ${state.season} opening day`}>
      {preview && (
        <div className="home-facts">
          <p>
            Analysts have you <strong>{ordinal(preview.user.rank)}</strong> of {preview.teams.length}
            {title !== undefined && `, ${title}% to win the title`}.
          </p>
          <p>
            <strong>Strength:</strong> {preview.user.strength}
          </p>
          <p>
            <strong>Worry:</strong> {preview.user.worry}
          </p>
          <p>
            {favourite && <>Favourite: <strong>{favourite.abbrev}</strong>. </>}
            {mvp && (
              <>
                MVP favourite: <PlayerName pid={mvp.pid} ign={mvp.ign} onSelect={onSelectPlayer} />.
              </>
            )}{' '}
            <button type="button" className="player-link" onClick={() => onNavigate('season_preview')}>
              Full preview
            </button>
          </p>
        </div>
      )}
      {foe && (
        <p className="row-wrap" style={{ gap: 6 }}>
          First match: <Logo team={foe} /> <strong>{foe.name}</strong>
        </p>
      )}
      <PlayNow play={props.play} badge={props.badge} dayLabel="Play the first match" />
      {open.length > 0 && <Checklist rows={open} />}
    </Hero>
  );
};
