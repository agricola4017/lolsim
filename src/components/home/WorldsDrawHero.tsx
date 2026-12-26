import React from 'react';
import { worldsReward } from '../../engine/worldsFinish';
import { InternationalTeam } from '../../types';
import { formatMoney } from '../../utils/format';
import { RegionPill } from '../RegionPill';
import { FoeLines } from '../WorldsAwardsCard';
import { Hero, HeroProps, Logo, Matchup, PlayNow } from './shared';

/** Worlds is drawn and nothing has been played: who is there, and who you meet first. */
export const WorldsDrawHero: React.FC<HeroProps> = ({ state, play, badge, onNavigate }) => {
  const worlds = state.worlds!;
  const me = state.settings.spectatorMode ? undefined : worlds.participants.find((p) => p.tid === state.userTid);
  const first = me && worlds.series.find((s) => s.blueId === me.id || s.redId === me.id);
  const foe = first && worlds.participants.find((p) => p.id === (first.blueId === me.id ? first.redId : first.blueId));
  const regions = [...new Set(worlds.participants.map((p) => p.region))];
  const chip = (p: InternationalTeam) => (
    <span key={p.id} className={`draw-club${p === me ? ' mine' : ''}`}>
      <Logo team={p} size={18} /> {p.abbrev}
    </span>
  );
  return (
    <Hero
      title={`Worlds ${state.season}`}
      sub={`${worlds.participants.length} clubs from ${regions.length} regions. The winner takes ${formatMoney(worldsReward(state, 1).prize)}.`}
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
      {regions.map((region) => (
        <div key={region} className="draw-row">
          <RegionPill region={region} />
          <span className="draw-clubs">{worlds.participants.filter((p) => p.region === region).map(chip)}</span>
        </div>
      ))}
      <PlayNow play={play} badge={badge} dayLabel="Start Worlds" />
      <button type="button" className="btn btn-sm" onClick={() => onNavigate('playoffs')}>
        Meet the teams
      </button>
    </Hero>
  );
};
