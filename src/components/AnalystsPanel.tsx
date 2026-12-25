import React from 'react';
import { ANALYSTS, countRightPicks } from '../engine/analysts';
import { getStandings } from '../engine/league';
import { LeagueState } from '../types';
import { ordinal } from '../utils/format';

/** The five analysts, what they trust and how often their match picks have been right. */
export const AnalystsPanel: React.FC<{ state: LeagueState }> = ({ state }) => {
  const now = countRightPicks(state.games.filter((g) => g.season === state.season));
  const past = (state.seasonPreviews ?? []).filter((p) => p.season < state.season && p.record);
  const last = past[past.length - 1];
  const percent = (right: number, total: number) => Math.round((right / total) * 100);

  const preview = state.seasonPreviews?.find((p) => p.season === state.season);
  const standings = getStandings(state);
  const champion = state.awards.find((a) => a.season === state.season)?.championTid;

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
          <span>
            {now.total > 0
              ? `${percent(now.right[i], now.total)}% of picks right this season`
              : 'No matches called yet this season'}
          </span>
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
