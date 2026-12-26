import React from 'react';
import { userSeries } from '../../engine/elimination';
import { qualifierStatus } from '../../engine/qualifier';
import { canSkipToFinal, finalName, waitingForMatch } from '../../engine/skips';
import { QualifierLadder } from './QualifierLadder';
import { Hero, HeroProps, Matchup, PlayNow, stakesLine, teamOf } from './shared';

/** The Worlds qualifier: your series, or how the others are getting on. */
export const QualifierHero: React.FC<HeroProps & { planRow?: React.ReactNode; onToMyMatch: () => void; onSkipToFinal: () => void }> = ({
  state,
  play,
  badge,
  planRow,
  onToMyMatch,
  onSkipToFinal,
  onNavigate,
}) => {
  const qualifier = state.qualifier!;
  const ladder = <QualifierLadder state={state} qualifier={qualifier} />;
  const mine = userSeries(state);
  // With a fourth place, everyone who wins a round 2 series or finished second goes
  const extra = Boolean(qualifier.extraPlace);
  if (!mine) {
    const status = state.settings.spectatorMode ? 'watching' : qualifierStatus(qualifier, state.userTid);
    const played = qualifier.places.includes(state.userTid);
    const [title, sub] = {
      watching: ['Worlds qualifier', `Seven clubs, ${extra ? 'three' : 'two'} places.`],
      through: ['You are going to Worlds', 'The qualifier decides who from the league comes with you.'],
      waiting: ['Worlds qualifier', 'Your opponent comes out of the round being played now.'],
      playing: ['Worlds qualifier', ''],
      out: ['The qualifier goes on without you', played ? 'You were knocked out, so your season is over.' : 'You finished outside the top eight, so your season is over.'],
    }[status];
    return (
      <Hero title={title} sub={sub}>
        {ladder}
        <PlayNow play={play} badge={badge} dayLabel="Play one day" />
        {waitingForMatch(state) && (
          <button type="button" className="btn btn-sm" onClick={onToMyMatch}>
            To my next match
          </button>
        )}
        {canSkipToFinal(state) && (
          <button type="button" className="btn btn-sm" onClick={onSkipToFinal}>
            Skip to {finalName(state)}
          </button>
        )}
      </Hero>
    );
  }

  const s = qualifier.series.find((x) => x.id === mine.id)!;
  const [us, them] = s.highSeedTid === state.userTid ? [s.highWins, s.lowWins] : [s.lowWins, s.highWins];
  const forSeed = s.id.endsWith('-seed');
  const forLast = s.id.endsWith('-last');
  const going = forSeed || forLast || (extra && /-[cd]$/.test(s.id));
  const win = !going ? 'you go through' : extra && forSeed ? 'you are the second seed at Worlds' : extra && forLast ? 'you are the third seed at Worlds' : 'you are going to Worlds';
  const lose = extra && forSeed ? 'you play for the third seed' : forSeed ? 'you get one more chance' : extra && forLast ? 'you still go, as the fourth seed' : 'your season is over';
  return (
    <Hero title={s.roundName} sub={`Best of ${s.bestOf} · Game ${us + them + 1}`}>
      <Matchup us={teamOf(state, state.userTid)} them={teamOf(state, mine.them.tid)} score={[us, them]} onNavigate={onNavigate} />
      <p>{stakesLine(us, them, s.bestOf, win, lose)}</p>
      {planRow}
      <PlayNow play={play} badge={badge} dayLabel={`Play game ${us + them + 1}`} />
      <details>
        <summary>The whole qualifier</summary>
        {ladder}
      </details>
    </Hero>
  );
};
