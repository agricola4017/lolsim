import React, { useState } from 'react';
import { ANALYSTS } from '../engine/analysts';
import { LeagueState, SeasonPreview, Team } from '../types';
import { ordinal } from '../utils/format';
import { TeamLogo } from './TeamLogo';

interface Props {
  state: LeagueState;
  onSelectTeam: (tid: number) => void;
  onSelectPlayer: (pid: number) => void;
}

/** A tick or cross once the season is over, saying whether a pick came true. */
const Result: React.FC<{ right: boolean | undefined }> = ({ right }) =>
  right === undefined ? null : (
    <span className={`pick-result ${right ? 'right' : 'wrong'}`}>{right ? '✓ Right' : '✗ Wrong'}</span>
  );

export const SeasonPreviewPanel: React.FC<Props> = ({ state, onSelectTeam, onSelectPlayer }) => {
  const previews = [...(state.seasonPreviews ?? [])].sort((a, b) => b.season - a.season);
  const [season, setSeason] = useState<number>();
  const preview: SeasonPreview | undefined = previews.find((p) => p.season === season) ?? previews[0];
  if (!preview) {
    return (
      <div className="card">
        Analysts make their picks before a season's first match. Yours start next season.
      </div>
    );
  }

  const teamById = new Map(state.teams.map((t) => [t.tid, t]));
  const awards = state.awards.find((a) => a.season === preview.season);
  const came = (picked: number | undefined, actual: number | undefined) =>
    awards && actual !== undefined ? picked === actual : undefined;

  const teamName = (tid: number) => {
    const team: Team | undefined = teamById.get(tid);
    if (!team) return <span>Former team</span>;
    return (
      <span className="preview-team">
        <TeamLogo abbrev={team.abbrev} color={team.color} secondaryColor={team.secondaryColor} icon={team.icon} size={18} />
        <button type="button" className="player-link" onClick={() => onSelectTeam(tid)}>
          {team.name}
        </button>
      </span>
    );
  };
  const playerName = (p: { pid: number; ign: string }) => (
    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
      {p.ign}
    </button>
  );
  const abbrev = (tid: number) => teamById.get(tid)?.abbrev ?? 'FA';
  const allStarPids = new Set(
    awards ? [...awards.allStarBlue, ...awards.allStarRed].map((r) => r.pid) : []
  );

  return (
    <div className="stack">
      {previews.length > 1 && (
        <select
          className="select"
          aria-label="Season"
          value={preview.season}
          onChange={(e) => setSeason(Number(e.target.value))}
        >
          {previews.map((p) => (
            <option key={p.season} value={p.season}>
              Season {p.season}
            </option>
          ))}
        </select>
      )}

      <div className="card">
        <div className="card-title">Who wins the league</div>
        <div className="preview-grid">
          {preview.analysts.map((pick) => {
            const analyst = ANALYSTS.find((a) => a.id === pick.id);
            return (
              <div key={pick.id} className="preview-tile">
                <strong>{analyst?.name}</strong>
                <span className="preview-sub">{analyst?.type}</span>
                {teamName(pick.championTid)}
                <span className="preview-sub">
                  {pick.titleChance}% to win. {pick.reason}
                </span>
                <Result right={came(pick.championTid, awards?.championTid)} />
              </div>
            );
          })}
        </div>
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="z-table">
            <thead>
              <tr>
                <th className="num">Rank</th>
                <th>Team</th>
                <th className="num">Title</th>
                <th className="num">Playoffs</th>
              </tr>
            </thead>
            <tbody>
              {preview.teams.map((t, i) => (
                <tr key={t.tid} className={t.tid === preview.user.tid ? 'row-user' : ''}>
                  <td className="num">{i + 1}</td>
                  <td>{teamName(t.tid)}</td>
                  <td className="num">{t.title}%</td>
                  <td className="num">{t.playoffs}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-title">Your team</div>
        <p>
          Analysts rank {teamName(preview.user.tid)} {ordinal(preview.user.rank)} of {preview.teams.length}.
        </p>
        <p><strong>Strength:</strong> {preview.user.strength}</p>
        <p><strong>Worry:</strong> {preview.user.worry}</p>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-title">MVP favourites</div>
          <ul className="preview-list">
            {preview.mvpFavourites.map((p) => (
              <li key={p.pid}>
                {playerName(p)}
                <span className="preview-sub">
                  {p.role} · {abbrev(p.tid)}
                  {p.votes > 0 ? ` · ${p.votes} of 5 analysts` : ''}
                </span>
                <Result right={p.pid === awards?.mvp?.pid ? true : undefined} />
              </li>
            ))}
          </ul>
          {awards?.mvp && <p className="preview-sub">{awards.mvp.ign} won MVP.</p>}
        </div>
        <div className="card">
          <div className="card-title">Projected All-Stars</div>
          <ul className="preview-list">
            {preview.allStars.map((p) => (
              <li key={p.pid}>
                <span className="preview-role">{p.role}</span>
                {playerName(p)}
                <span className="preview-sub">{abbrev(p.tid)}</span>
                <Result right={awards ? allStarPids.has(p.pid) : undefined} />
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <div className="card-title">Promising rookies</div>
          <ul className="preview-list">
            {preview.rookies.length === 0 && <li>No standouts this year.</li>}
            {preview.rookies.map((p) => {
              const ceiling = Math.round((p.low + p.high) / 2);
              const upside =
                ceiling >= 78
                  ? 'Franchise upside'
                  : ceiling >= 70
                    ? 'All-League upside'
                    : 'Starter upside';
              return (
                <li key={p.pid}>
                  {playerName(p)}
                  <span className="preview-sub">
                    {p.role} · {p.age} · {abbrev(p.tid)} · {upside}
                  </span>
                  <Result right={awards?.roy?.pid === p.pid ? true : undefined} />
                </li>
              );
            })}
          </ul>
        </div>
        <div className="card">
          <div className="card-title">Teams to watch</div>
          <ul className="preview-list">
            {preview.watch.map((w) => (
              <li key={w.tid}>
                {teamName(w.tid)}
                <span className="preview-sub">{w.reason}</span>
              </li>
            ))}
          </ul>
          <div className="card-title" style={{ marginTop: 14 }}>Dark horse</div>
          {teamName(preview.darkHorse.tid)}
          <p className="preview-sub">
            {preview.darkHorse.chance}% to win the title. {preview.darkHorse.reason}
          </p>
          <Result right={came(preview.darkHorse.tid, awards?.championTid)} />
        </div>
      </div>
    </div>
  );
};
