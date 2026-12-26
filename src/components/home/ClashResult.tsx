import React from 'react';
import { CLASH_DAY, clashPrize, MET_EDGE, myClashRun, plansShown, SHOWN_COST, thisClash } from '../../engine/clash';
import { clubKey } from '../../engine/following';
import { HOME_LEAGUE, worldClub } from '../../engine/worldLeagues';
import { LeagueState } from '../../types';
import { formatMoney } from '../../utils/format';
import { Crest, Navigate } from '../world/ClubRow';
import { PlacesNow } from '../world/PlacesNow';

/** What the Clash changed, on Home until the next match day. */
export const ClashResult: React.FC<{ state: LeagueState; onNavigate: Navigate }> = ({ state, onNavigate }) => {
  const clash = thisClash(state);
  if (state.phase !== 'REGULAR_SEASON' || state.day !== CLASH_DAY || !clash?.championId) return null;
  const champion = worldClub(state, clash.championId)!;
  const me = clubKey(state.userTid);
  const run = myClashRun(state);
  const won = champion.id === me && run.length > 0;
  const lostFinal = !won && run.some((s) => s.final);
  const shown = plansShown(state);
  const visitors = run.filter((s) => worldClub(state, s.blueId === me ? s.redId : s.blueId)!.tid === undefined);
  const extra =
    champion.league === HOME_LEAGUE
      ? 'Your league gets a fourth Worlds place.'
      : `The ${champion.league} sends one more club to Worlds, so no wildcard goes this year.`;
  return (
    <section className="card clash-result" aria-label="Midseason Clash result">
      <div className="clash-champion">
        <Crest club={champion} size={48} />
        <div>
          <h2>{won ? 'You won the Midseason Clash' : `${champion.name} won the Midseason Clash`}</h2>
          <p>
            {extra} {won ? 'You are' : 'They are'} the top seed if {won ? 'you' : 'they'} reach Worlds.
          </p>
        </div>
      </div>
      <PlacesNow state={state} />
      {run.map((s) => {
        const blue = s.blueId === me;
        const foe = worldClub(state, blue ? s.redId : s.blueId)!;
        const score = blue ? `${s.blueWins}–${s.redWins}` : `${s.redWins}–${s.blueWins}`;
        return (
          <div key={s.id} className="home-row">
            <Crest club={foe} />
            <span className="home-row-text">
              {s.winnerId === me ? 'Beat' : 'Lost to'} {foe.name} in the {s.roundName.replace('Clash ', '').toLowerCase()}
            </span>
            <strong>{score}</strong>
          </div>
        );
      })}
      {run.length > 0 && (
        <p className="preview-sub">
          {(won || lostFinal) && `You earned ${formatMoney(clashPrize(state, won ? 0 : 1))} and new fans. `}
          {visitors.length > 0 && `You know how ${visitors.length === 1 ? 'that visiting club plays' : 'those visiting clubs play'}: +${MET_EDGE} win chance if you meet at Worlds. `}
          {shown > 0
            ? `Clubs at Worlds have seen your best plans: +${shown * SHOWN_COST} for each of them against you.`
            : 'You kept your best plans hidden, so nobody at Worlds has seen them.'}
        </p>
      )}
      <button type="button" className="btn btn-sm" onClick={() => onNavigate('world/clash')}>
        See the bracket
      </button>
    </section>
  );
};
