import React, { useEffect, useState } from 'react';
import { SeasonPicker, Table } from '../components/report/parts';
import { JUDGE_AFTER, listLookBacks } from '../engine/draftLookBack';
import { LeagueState } from '../types';

interface Props {
  state: LeagueState;
  onSelectPlayer: (pid: number) => void;
  initialSeason?: number;
}

export const DraftLookBackView: React.FC<Props> = ({ state, onSelectPlayer, initialSeason }) => {
  const all = listLookBacks(state);
  const [picked, setPicked] = useState<number | undefined>(initialSeason);
  useEffect(() => {
    if (initialSeason !== undefined) setPicked(initialSeason);
  }, [initialSeason]);
  // Open on the newest class that has had time to show what it is
  const draft = all.find((d) => d.season === picked) ?? all.find((d) => d.played >= JUDGE_AFTER) ?? all[0];
  if (!draft) {
    return (
      <div className="stack">
        <h1 className="page-title">Draft look-back</h1>
        <div className="card">After your first draft class has played a season, you can see here who you passed over and what became of them.</div>
      </div>
    );
  }
  const club = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? (tid === -2 ? 'Retired' : tid === -3 ? 'Academy' : tid === -4 ? 'Abroad' : 'No club');
  const best = Math.max(...draft.rows.map((r) => r.player.peakOvr));
  const numbered = draft.rows.some((r) => r.pick !== undefined);
  return (
    <div className="stack report">
      <div className="page-header">
        <div>
          <h1 className="page-title">The {draft.season} draft, looking back</h1>
          <p className="page-subtitle">
            {draft.played} {draft.played === 1 ? 'season' : 'seasons'} on
            {draft.played < JUDGE_AFTER ? '. It’s early, so most of them can still change your mind.' : '.'}
          </p>
        </div>
        <SeasonPicker seasons={all.map((d) => d.season)} season={draft.season} onPick={setPicked} />
      </div>
      <div className="card">
        <strong>{draft.verdict}</strong>
      </div>
      <Table
        head={['Rookie', ...(numbered ? ['Pick'] : []), 'Drafted by', 'Then', 'Now', 'Peak', 'Club now']}
        text={numbered ? [2, 6] : [1, 5]}
        rows={draft.rows.map((r) => ({
          key: r.player.pid,
          mine: r.mine,
          cells: [
            <button type="button" className="player-link" data-pid={r.player.pid} onClick={() => onSelectPlayer(r.player.pid)}>
              {r.player.ign}
            </button>,
            ...(numbered ? [r.pick ?? '—'] : []),
            club(r.tid),
            r.then,
            r.player.ratings.ovr,
            r.player.peakOvr === best ? <strong style={{ color: 'var(--accent-green)' }}>{r.player.peakOvr}</strong> : r.player.peakOvr,
            club(r.player.tid),
          ],
        }))}
      />
      <p className="preview-sub">The numbers are OVR. Your picks are highlighted, and the best peak is green.</p>
    </div>
  );
};
