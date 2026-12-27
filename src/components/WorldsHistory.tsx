import React from 'react';
import { History, Trophy } from 'lucide-react';
import { getWorldsFinal } from '../engine/international';
import { isSwissRound } from '../engine/worldsFormat';
import { Region, WorldsTournament } from '../types';
import { RegionPill } from './RegionPill';

/** How far the league's teams got, such as "Runner-Up (ABC, 3–1)" or "Lower Final (ABC)". */
function describeLeagueBest(w: WorldsTournament): string {
  const league = new Map(w.participants.filter((p) => p.tid !== undefined).map((p) => [p.id, p]));
  const champion = w.championId && league.get(w.championId);
  if (champion) return `Champion (${champion.abbrev})`;

  const final = getWorldsFinal(w);
  const runnerUp = final && (league.get(final.blueId) ?? league.get(final.redId));
  if (final && runnerUp) {
    const [high, low] = [final.blueWins, final.redWins].sort((a, b) => b - a);
    return `Runner-Up (${runnerUp.abbrev}, ${high}–${low})`;
  }

  // Everyone else went out in the series that had nowhere further to drop
  const exits = w.series.flatMap((s) => {
    if (!s.winnerId || s.loserSeriesId || isSwissRound(w, s)) return [];
    const loser = league.get(s.winnerId === s.blueId ? s.redId : s.blueId);
    return loser ? [{ round: s.round, roundName: s.roundName, abbrev: loser.abbrev }] : [];
  });
  if (exits.length === 0 && league.size > 0) return `Swiss rounds (${[...league.values()].map((p) => p.abbrev).join(', ')})`;
  const last = Math.max(...exits.map((e) => e.round));
  const best = exits.filter((e) => e.round === last);
  if (best.length === 0) return '—';
  return `${best[0].roundName.replace(/^Worlds /, '')} (${best.map((e) => e.abbrev).join(', ')})`;
}

/** Every finished Worlds, newest first. */
export const WorldsHistory: React.FC<{
  historyList: WorldsTournament[];
  season: number;
  onSelectTeam: (tid: number) => void;
  onOpenSeason: (season: number) => void;
  onNavigate?: (view: string) => void;
  reviewSeasons?: Set<number>;
}> = ({ historyList, season, onSelectTeam, onOpenSeason, onNavigate, reviewSeasons }) => {
  if (historyList.length === 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '32px 16px' }}>
        <History size={28} style={{ color: 'var(--text-muted)', marginBottom: 8 }} />
        <div style={{ fontWeight: 800, fontSize: 16 }}>No Completed Worlds Tournaments Yet</div>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '6px auto 0', maxWidth: 440 }}>
          Complete the regional Playoffs and finish the Season {season} Worlds Championship to
          record history in the global trophy ledger.
        </p>
      </div>
    );
  }

  // Region title tally
  const regionCounts = new Map<Region, number>();
  for (const w of historyList) {
    const champ = w.participants.find((p) => p.id === w.championId);
    if (champ) {
      regionCounts.set(champ.region, (regionCounts.get(champ.region) ?? 0) + 1);
    }
  }

  return (
    <div className="stack">
      {/* Region Title Tally */}
      <div className="card">
        <div className="card-title">
          <span>Worlds Titles by Region</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>
            {historyList.length} {historyList.length === 1 ? 'Tournament' : 'Tournaments'}
          </span>
        </div>
        <div className="row-wrap" style={{ gap: 10 }}>
          {Array.from(regionCounts.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([region, count]) => (
              <div
                key={region}
                className="kpi-tile"
                style={{
                  minWidth: 110,
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <RegionPill region={region} />
                <span style={{ fontSize: 18, fontWeight: 800 }}>{count}</span>
              </div>
            ))}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="desktop-only-table table-wrap">
        <table className="z-table">
          <thead>
            <tr>
              <th className="sticky-col">Season</th>
              <th>Worlds Champion</th>
              <th>Region</th>
              <th>Finals MVP</th>
              <th>Worlds MVP</th>
              <th>PRL Best Finish</th>
              <th className="num">Bracket</th>
            </tr>
          </thead>
          <tbody>
            {historyList.map((w) => {
              const champ = w.participants.find((p) => p.id === w.championId);
              const isPrlChamp = Boolean(champ && champ.tid !== undefined);
              const prlFinish = describeLeagueBest(w);

              return (
                <tr key={w.season}>
                  <td className="sticky-col" style={{ fontWeight: 800 }}>
                    Season {w.season}
                  </td>
                  <td>
                    <div className="row-wrap" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      {champ && <span className="team-dot" style={{ background: champ.color }} />}
                      {isPrlChamp && champ?.tid !== undefined ? (
                        <button
                          type="button"
                          className="player-link"
                          onClick={() => onSelectTeam(champ.tid!)}
                        >
                          {champ.name}
                        </button>
                      ) : champ && onNavigate && champ.id.startsWith('intl-') ? (
                        <button
                          type="button"
                          className="player-link"
                          onClick={() => onNavigate(`world/${champ.id}`)}
                        >
                          {champ.name}
                        </button>
                      ) : (
                        <span style={{ fontWeight: 700 }}>
                          {champ?.name ?? w.championName ?? '—'}
                        </span>
                      )}
                      {champ && (
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          ({champ.seedLabel})
                        </span>
                      )}
                    </div>
                  </td>
                  <td>{champ ? <RegionPill region={champ.region} /> : '—'}</td>
                  <td style={{ fontWeight: 700 }}>{w.finalsMvpIgn ?? '—'}</td>
                  <td style={{ fontWeight: 700 }}>{w.awards ? `${w.awards.mvp.ign} (${w.awards.mvp.abbrev})` : '—'}</td>
                  <td style={{ fontWeight: isPrlChamp ? 800 : 600, color: isPrlChamp ? 'var(--accent-green)' : undefined }}>
                    {prlFinish}
                  </td>
                  <td className="num">
                    <div className="row-wrap" style={{ gap: 4, justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onOpenSeason(w.season)}
                      >
                        Bracket
                      </button>
                      {onNavigate && reviewSeasons?.has(w.season) && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onNavigate(`playoffs/review?season=${w.season}`)}
                        >
                          Review
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="mobile-only-cards">
        {historyList.map((w) => {
          const champ = w.participants.find((p) => p.id === w.championId);
          const isPrlChamp = Boolean(champ && champ.tid !== undefined);
          const prlFinish = describeLeagueBest(w);

          return (
            <div key={w.season} className="card">
              <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontWeight: 800, fontSize: 15 }}>Season {w.season}</span>
                {champ && <RegionPill region={champ.region} />}
              </div>
              <div className="row-wrap" style={{ gap: 6, marginBottom: 6 }}>
                <Trophy size={15} style={{ color: 'var(--accent-amber)' }} />
                {champ && <span className="team-dot" style={{ background: champ.color }} />}
                {isPrlChamp && champ?.tid !== undefined ? (
                  <button
                    type="button"
                    className="player-link"
                    style={{ fontSize: 14 }}
                    onClick={() => onSelectTeam(champ.tid!)}
                  >
                    {champ.name}
                  </button>
                ) : champ && onNavigate && champ.id.startsWith('intl-') ? (
                  <button
                    type="button"
                    className="player-link"
                    style={{ fontSize: 14 }}
                    onClick={() => onNavigate(`world/${champ.id}`)}
                  >
                    {champ.name}
                  </button>
                ) : (
                  <strong style={{ fontSize: 14 }}>{champ?.name ?? w.championName ?? '—'}</strong>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                Finals MVP: <strong style={{ color: 'var(--text-main)' }}>{w.finalsMvpIgn ?? '—'}</strong>
              </div>
              {w.awards && (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  Worlds MVP:{' '}
                  <strong style={{ color: 'var(--text-main)' }}>
                    {w.awards.mvp.ign} ({w.awards.mvp.abbrev})
                  </strong>
                </div>
              )}
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                PRL Best Finish:{' '}
                <strong style={{ color: isPrlChamp ? 'var(--accent-green)' : 'var(--text-main)' }}>
                  {prlFinish}
                </strong>
              </div>
              <div className="row-wrap" style={{ marginTop: 8, gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenSeason(w.season)}
                >
                  View Bracket
                </button>
                {onNavigate && reviewSeasons?.has(w.season) && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onNavigate(`playoffs/review?season=${w.season}`)}
                  >
                    Review
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
