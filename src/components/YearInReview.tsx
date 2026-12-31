import React, { useState } from 'react';
import { playerLineOp } from '../engine/opggRatings';
import { getSeasonRetirements, RetirementEntry } from '../engine/retirements';
import { getSeasonSummary } from '../engine/seasonSummary';
import { getWorldsReport } from '../engine/worldsReport';
import { LeagueState } from '../types';
import { ordinal } from '../utils/format';

interface Props {
  state: LeagueState;
  /** The season being looked back on. */
  season: number;
  onClose: () => void;
  onSelectPlayer: (pid: number) => void;
  initialPage?: number;
}

export const YEAR_PAGES = ['Season', 'Worlds', 'Players of the year', 'Farewells'];
const MIN_GAMES = 10;

/** The year as its own scene, shown when the next one begins. */
export const YearInReview: React.FC<Props> = ({ state, season, onClose, onSelectPlayer, initialPage = 0 }) => {
  const [page, setPage] = useState(initialPage);
  const summary = getSeasonSummary(state, season);
  const worlds = getWorldsReport(state, season);
  const awards = state.awards.find((a) => a.season === season);
  const retired = getSeasonRetirements(state, season);
  const best = [...summary.players.regular]
    .filter((p) => p.gp >= MIN_GAMES)
    .sort((a, b) => playerLineOp(b) - playerLineOp(a))
    .slice(0, 10);

  const player = (pid: number, ign: string) => (
    <button type="button" className="player-link" data-pid={pid} onClick={() => onSelectPlayer(pid)}>
      {ign}
    </button>
  );
  const farewell = (r: RetirementEntry) => (
    <li key={r.pid}>
      {player(r.pid, r.ign)}
      <span className="preview-sub">
        {r.role} · age {r.age} · peak {r.peakOvr} OVR · {r.gp} GP
        {r.worldsTitles > 0 && ` · ${r.worldsTitles}× Worlds`}
        {r.titles > 0 && ` · ${r.titles}× league title`}
      </span>
      {r.blurb && <span className="year-blurb">{r.blurb}</span>}
    </li>
  );

  const honours = awards
    ? ([
        ['MVP', awards.mvp],
        ['Finals MVP', awards.finalsMvp],
        ['Rookie of the Year', awards.roy],
        ['Most Improved', awards.mip],
        ['Sixth Player', awards.sixthMan],
      ] as const).flatMap(([label, r]) => (r ? [{ label, r }] : []))
    : [];

  return (
    <div className="year-review" role="dialog" aria-label={`Season ${season} year in review`}>
      <div className="year-review-inner">
        <header>
          <h2>Season {season} in review</h2>
          <nav className="row-wrap" style={{ gap: 6 }}>
            {YEAR_PAGES.map((label, i) => (
              <button key={label} type="button" className={`btn btn-sm${i === page ? ' btn-primary' : ''}`} aria-pressed={i === page} onClick={() => setPage(i)}>
                {label}
              </button>
            ))}
          </nav>
        </header>

        {page === 0 && (
          <div className="card">
            <p><strong>{summary.champion ?? 'Nobody'}</strong> won the league.</p>
            {summary.userFinish && (
              <p>
                You finished {ordinal(summary.userFinish.place)} at {summary.userFinish.wins}–{summary.userFinish.losses}.{' '}
                {summary.userFinish.playoffs}.
              </p>
            )}
            <ul className="preview-list">
              {summary.records.map((r) => (
                <li key={r.label}>
                  <span className="preview-sub">{r.label}</span>
                  <strong>{r.value}</strong>
                  {player(r.pid, r.ign)}
                  <span className="preview-sub">{r.team} vs {r.opponent}</span>
                </li>
              ))}
              {summary.upsets.slice(0, 3).map((u) => (
                <li key={u.gid}>
                  <span className="preview-sub">Upset</span>
                  {u.winner} beat {u.loser}
                  <span className="preview-sub">{u.stage}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {page === 1 && (
          <div className="card">
            {!worlds && <p>No Worlds was played this season.</p>}
            {worlds && (
              <>
                <p>
                  <strong>{worlds.champion}</strong> ({worlds.championRegion}) are world champions.
                  {worlds.finalsMvp && ` Finals MVP: ${worlds.finalsMvp}.`}
                </p>
                <p className="preview-sub">{worlds.championFive.map((p) => p.ign).join(' · ')}</p>
                <p>{worlds.you ? `Your run: ${worlds.you.label}.` : 'You did not make it to Worlds.'}</p>
                {worlds.story.map((line) => (
                  <p key={line} className="preview-sub">{line}</p>
                ))}
              </>
            )}
          </div>
        )}

        {page === 2 && (
          <div className="card">
            <ul className="preview-list">
              {honours.map(({ label, r }) => (
                <li key={label}>
                  <span className="preview-sub">{label}</span>
                  {player(r.pid, r.ign)}
                </li>
              ))}
            </ul>
            <div className="card-title" style={{ marginTop: 10 }}>Ten best of the regular season</div>
            <ol className="year-best">
              {best.map((p) => (
                <li key={p.pid}>
                  {player(p.pid, p.ign)}
                  <span className="preview-sub"> {p.role} · {p.team} · {playerLineOp(p).toFixed(1)} OP · {p.gp} GP</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {page === 3 && (
          <div className="card">
            <p>
              {retired.total === 0 ? 'Nobody retired this year.' : `${retired.total} ${retired.total === 1 ? 'player' : 'players'} retired.`}
            </p>
            {retired.hofClass.length > 0 && (
              <>
                <div className="card-title">Hall of Fame</div>
                <ul className="preview-list">{retired.hofClass.map(farewell)}</ul>
              </>
            )}
            {retired.notable.length + retired.others.length > 0 && (
              <ul className="preview-list">{[...retired.notable, ...retired.others].map(farewell)}</ul>
            )}
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary"
          style={{ minHeight: 44 }}
          onClick={() => (page < YEAR_PAGES.length - 1 ? setPage(page + 1) : onClose())}
        >
          {page < YEAR_PAGES.length - 1 ? `Next: ${YEAR_PAGES[page + 1]}` : `Start Season ${state.season}`}
        </button>
        {page < YEAR_PAGES.length - 1 && (
          <button type="button" className="btn btn-sm" onClick={onClose}>Skip</button>
        )}
      </div>
    </div>
  );
};

/** A way back into last year's review from the home page before the new season starts. */
export const LastYearReview: React.FC<{ state: LeagueState; onSelectPlayer: (pid: number) => void }> = ({ state, onSelectPlayer }) => {
  const [open, setOpen] = useState(false);
  const season = state.season - 1;
  if (state.phase !== 'PRESEASON' || !state.seasonSummaries?.some((s) => s.season === season)) return null;
  return (
    <>
      <button type="button" className="btn" style={{ minHeight: 44 }} onClick={() => setOpen(true)}>
        Season {season} year in review
      </button>
      {open && (
        <YearInReview
          state={state}
          season={season}
          onClose={() => setOpen(false)}
          onSelectPlayer={(pid) => {
            setOpen(false);
            onSelectPlayer(pid);
          }}
        />
      )}
    </>
  );
};
