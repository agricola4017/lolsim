import React from 'react';
import { ANALYSTS, countRightPicks, countSeriesPicks } from '../engine/analysts';
import { getStandings } from '../engine/league';
import { activePressReaction } from '../engine/pressQuotes';
import { placeBet } from '../engine/round2/upgrades';
import { LeagueState } from '../types';
import { ordinal } from '../utils/format';

/** The five analysts, what they trust and how often their match picks have been right. */
export const AnalystsPanel: React.FC<{
  state: LeagueState;
  onChange?: (change: (state: LeagueState) => LeagueState) => void;
}> = ({ state, onChange }) => {
  const now = countRightPicks(state.games.filter((g) => g.season === state.season));
  const series = countSeriesPicks(state);
  const past = (state.seasonPreviews ?? []).filter((p) => p.season < state.season && p.record);
  const last = past[past.length - 1];
  const percent = (right: number, total: number) => Math.round((right / total) * 100);

  const preview = state.seasonPreviews?.find((p) => p.season === state.season);
  const standings = getStandings(state);
  const champion = state.awards.find((a) => a.season === state.season)?.championTid;
  const pressReact = activePressReaction(state);

  /** What an analyst says today about their preseason pick. */
  const comment = (id: string): string | undefined => {
    const tid = preview?.analysts.find((a) => a.id === id)?.championTid;
    const place = standings.findIndex((t) => t.tid === tid) + 1;
    const team = standings[place - 1];
    if (!team) return undefined;
    const name = team.abbrev;
    if (champion !== undefined) {
      return champion === tid ? `I said ${name}, and ${name} won it.` : `I said ${name}. I was wrong.`;
    }
    if (team.wins + team.losses === 0) return `${name} are my pick to win it all.`;
    const where = `${name} are ${ordinal(place)} at ${team.wins}–${team.losses}.`;
    const says = ANALYSTS.find((a) => a.id === id)!.says;
    return `${where} ${says[place <= 2 ? 0 : place <= 6 ? 1 : 2]}`;
  };

  const pickAbbrev = (id: string): string | undefined => {
    const tid = preview?.analysts.find((a) => a.id === id)?.championTid;
    return tid === undefined ? undefined : standings.find((t) => t.tid === tid)?.abbrev;
  };

  const bet = state.r2?.bet?.season === state.season ? state.r2.bet : undefined;
  const canBet = (id: string) => {
    const tid = preview?.analysts.find((a) => a.id === id)?.championTid;
    return Boolean(onChange && !bet && !state.settings.spectatorMode && state.day === 0 && tid !== undefined && tid !== state.userTid);
  };

  return (
    <div className="preview-grid">
      {ANALYSTS.map((analyst, i) => (
        <div key={analyst.id} className="preview-tile">
          <strong>{analyst.name}</strong>
          <span className="preview-sub">{analyst.type}</span>
          <em>“{analyst.voice}”</em>
          <span className="preview-sub">
            Trusts {analyst.trusts}. Often {analyst.mistake}.
          </span>
          {comment(analyst.id) && <span>{comment(analyst.id)}</span>}
          {pressReact?.analystId === analyst.id && (
            <div className="press-analyst-take">
              <strong>On the desk:</strong> “{pressReact.analystTake}”
            </div>
          )}
          {canBet(analyst.id) && (
            <button
              type="button"
              className="btn btn-sm"
              title="Bet your club finishes higher than their champion pick"
              onClick={() => onChange!((s) => placeBet(s, analyst.id))}
            >
              Bet to finish above {pickAbbrev(analyst.id) ?? 'their pick'}
            </button>
          )}
          {bet?.analyst === analyst.id && <span>{bet.result ?? 'You have a bet on with them.'}</span>}
          {Boolean(state.r2?.betWins?.[analyst.id]) && (
            <span className="preview-sub">You have beaten them {state.r2!.betWins![analyst.id]}×.</span>
          )}
          <span>
            {now.total > 0
              ? `${percent(now.right[i], now.total)}% of picks right this season`
              : 'No matches called yet this season'}
          </span>
          {series[i].total > 0 && (
            <span>
              Series: {series[i].right} of {series[i].total} winners, {series[i].exact} exact score
              {series[i].exact === 1 ? '' : 's'}
            </span>
          )}
          {last?.record && last.record.total > 0 && (
            <span className="preview-sub">
              Season {last.season}: {percent(last.record.right[i], last.record.total)}%
            </span>
          )}
        </div>
      ))}
    </div>
  );
};
