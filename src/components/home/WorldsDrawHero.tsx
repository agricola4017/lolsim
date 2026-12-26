import React from 'react';
import { worldsReward } from '../../engine/worldsFinish';
import { InternationalTeam } from '../../types';
import { formatMoney } from '../../utils/format';
import { FoeLines } from '../WorldsAwardsCard';
import { Hero, HeroProps, Logo, Matchup, PlayNow } from './shared';

/** Worlds is drawn and nothing has been played: who is there, and who you meet first. */
export const WorldsDrawHero: React.FC<HeroProps> = ({ state, play, badge, onNavigate }) => {
  const worlds = state.worlds!;
  const me = state.settings.spectatorMode ? undefined : worlds.participants.find((p) => p.tid === state.userTid);
  const first = me && worlds.series.find((s) => s.blueId === me.id || s.redId === me.id);
  const foe = first && worlds.participants.find((p) => p.id === (first.blueId === me.id ? first.redId : first.blueId));
  const leagueOf = (p: InternationalTeam) => p.seedLabel.split(' ')[0];
  const leagues = [...new Set(worlds.participants.map(leagueOf))];
  const top = worlds.participants.find((p) => p.id === worlds.topSeed);
  const chip = (p: InternationalTeam) => (
    <span key={p.id} className={`draw-club${p === me ? ' mine' : ''}`}>
      <Logo team={p} size={18} /> {p.abbrev}
    </span>
  );
  return (
    <Hero
      title={`Worlds ${state.season}`}
      sub={`${worlds.participants.length} clubs from ${leagues.length} leagues, each here on its results this season. The winner takes ${formatMoney(worldsReward(state, 1).prize)}.`}
    >
      {me && foe ? (
        <>
          <p>
            <strong>You are at Worlds.</strong> First up:
          </p>
          <Matchup us={me} them={foe} score={[0, 0]} onNavigate={onNavigate} />
          <FoeLines state={state} foe={foe} />
          <p>Three series wins put you in the quarterfinals. Three losses send you home.</p>
        </>
      ) : (
        !state.settings.spectatorMode && <p>You did not qualify for Worlds this year.</p>
      )}
      {top && (
        <p>
          <strong>{top === me ? 'You are' : `${top.name} are`} the top seed</strong> after winning the Midseason Clash, and open against one of the four weakest clubs.
        </p>
      )}
      {leagues.map((league) => (
        <div key={league} className="draw-row">
          <strong>{league}</strong>
          <span className="draw-clubs">{worlds.participants.filter((p) => leagueOf(p) === league).map(chip)}</span>
        </div>
      ))}
      <PlayNow play={play} badge={badge} dayLabel="Start Worlds" />
      <button type="button" className="btn btn-sm" onClick={() => onNavigate('playoffs')}>
        Meet the teams
      </button>
    </Hero>
  );
};
