import React from 'react';
import { BEST_PLANS, clashChance, clashPlan, clashSeries, SHOWN_COST } from '../../engine/clash';
import { clubKey } from '../../engine/following';
import { LEAGUE_PLACES } from '../../data/rivals';
import { starOf } from '../../engine/worldsStory';
import { worldClub, worldRanking } from '../../engine/worldLeagues';
import { ClashPlan } from '../../types';
import { ClashBracket } from '../world/ClashBracket';
import { Crest } from '../world/ClubRow';
import { Hero, HeroProps, Matchup, PlayNow, stakesLine } from './shared';

const PLANS: { id: ClashPlan; title: string; text: string }[] = [
  {
    id: 'best',
    title: 'Use your best plans',
    text: `Win chance +${BEST_PLANS} in this series. Every visiting club at Worlds gets +${SHOWN_COST} against you.`,
  },
  { id: 'hidden', title: 'Keep them hidden', text: 'No help today, and nothing for clubs at Worlds to study.' },
];

/** The user's series at the Midseason Clash, with the choice that goes with it. */
export const ClashHero: React.FC<HeroProps & { onClashPlan: (seriesId: string, plan: ClashPlan) => void }> = ({
  state,
  play,
  badge,
  onClashPlan,
  onNavigate,
  onSelectGame,
}) => {
  const clash = state.clash!;
  const s = clashSeries(state)!;
  const me = clubKey(state.userTid);
  const blue = s.blueId === me;
  const [us, them] = blue ? [s.blueWins, s.redWins] : [s.redWins, s.blueWins];
  const foe = worldClub(state, blue ? s.redId : s.blueId)!;
  const rank = worldRanking(state).findIndex((r) => r.club.id === foe.id) + 1;
  const visitor = state.internationalRivals?.find((r) => r.id === foe.id);
  const star = visitor?.star && starOf(visitor);
  const plan = clashPlan(state, s.id);
  const started = s.gids.length > 0;
  const opening = s.round === 0 && !started;
  const [win, lose] = s.final
    ? ['you win the Clash', 'you finish second']
    : [s.round === 0 ? 'you are in the semifinals' : 'you are in the final', 'your Clash is over'];

  return (
    <Hero
      title={opening ? 'The Midseason Clash' : s.roundName}
      sub={opening ? 'Eight clubs from five leagues, three rounds. You are in it because you are in your league’s top two.' : `Best of ${s.bestOf} · Game ${us + them + 1}`}
    >
      {opening && (
        <ul className="clash-stakes">
          <li>
            <strong>An extra Worlds place</strong> for the winner’s league
          </li>
          <li>
            <strong>A top seed at Worlds</strong> for the winner
          </li>
          <li>
            <strong>A first look</strong> at clubs you may meet there
          </li>
        </ul>
      )}
      <Matchup us={worldClub(state, me)!} them={foe} score={[us, them]} onNavigate={onNavigate} />
      <p className="preview-sub">
        {foe.name} are #{rank} in the world, {foe.ovr} OVR, from the {foe.league} ({LEAGUE_PLACES[foe.league]}).
        {star && ` Their star is ${star.ign}, ${star.role}, ${star.ratings.ovr} OVR.`}
      </p>
      <p>{stakesLine(us, them, s.bestOf, win, lose)}</p>
      <div className="home-plan">
        <strong>How do you play this one?</strong>
        {PLANS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`choice clash-choice${plan === p.id ? ' picked' : ''}`}
            aria-pressed={plan === p.id}
            disabled={started}
            onClick={() => onClashPlan(s.id, p.id)}
          >
            <span>
              <strong>{p.title}</strong>
              <br />
              {p.text}
            </span>
            {!started && <span className="clash-chance">{clashChance(state, s.id, p.id)}%</span>}
          </button>
        ))}
        {!started && <span className="preview-sub">The percentages are your chances of winning the series.</span>}
      </div>
      <PlayNow play={play} badge={badge} dayLabel={`Play game ${us + them + 1}`} />
      <details open={opening}>
        <summary>
          The whole Clash <span className="clash-crests">{clash.clubs.map((id) => <Crest key={id} club={worldClub(state, id)!} size={18} />)}</span>
        </summary>
        <ClashBracket state={state} clash={clash} onNavigate={onNavigate} onSelectGame={onSelectGame} />
      </details>
    </Hero>
  );
};
