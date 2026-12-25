import React from 'react';
import {
  answerNickname,
  endNight,
  nameProphecy,
  oldestGhost,
  prophecyCandidates,
  prophecyOpen,
  riddleFor,
  riddleLine,
  weather,
} from '../../engine/round2/extras';
import {
  ghostCount,
  ghosts,
  layToRest,
  PLACES,
  planTrip,
  playScrim,
  scrimOpen,
  skipScrim,
  tripOpen,
  tripStop,
  visit,
} from '../../engine/round2/features';
import { LeagueState } from '../../types';

interface Props {
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
  onSelectPlayer: (pid: number) => void;
}

const Card: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="card">
    <div className="card-title">{title}</div>
    {children}
  </div>
);

const text = { margin: '0 0 8px', fontSize: 13 } as const;

export const Round2Cards: React.FC<Props> = ({ state, onChange, onSelectPlayer }) => {
  if (state.settings.spectatorMode) return null;
  const r = state.r2;
  const ign = (pid: number) => state.players.find((p) => p.pid === pid)?.ign ?? 'They';
  const sky = state.phase === 'REGULAR_SEASON' || state.phase === 'PLAYOFFS' ? weather(state) : undefined;
  const trip = r?.trip?.season === state.season ? r.trip : undefined;
  const stop = tripStop(state);
  const bet = r?.bet?.season === state.season ? r.bet : undefined;
  const scrim = r?.scrim?.season === state.season ? r.scrim : undefined;
  const prophecy = r?.prophecy?.season === state.season ? r.prophecy : undefined;
  const night = r?.lastNights?.[0];
  const nick = r?.nickOffer;

  return (
    <>
      {sky && (
        <Card title={`Weather in the building: ${sky.sky}`}>
          <p style={{ ...text, margin: 0 }}>{sky.line}</p>
        </Card>
      )}

      {night && (
        <Card title={`The last night with ${night.ign}`}>
          <p style={text}>Ten seasons. Nothing to decide tonight. You sit with them on the stage with the lights off.</p>
          {night.lines.map((line) => (
            <p key={line} style={text}>
              “{line}”
            </p>
          ))}
          {state.openedLetters
            ?.filter((l) => l.pid === night.pid)
            .map((l) => (
              <p key={l.season} style={text}>
                Then you open the letter: <em>“{l.text}”</em> {l.happened}
              </p>
            ))}
          <button type="button" className="btn btn-sm" onClick={() => onChange((s) => endNight(s, night.pid))}>
            Turn off the lights
          </button>
        </Card>
      )}

      {tripOpen(state) && (
        <Card title="Road Trip">
          <p style={text}>Your bootcamp is a trip with three stops. You pick a place at each one.</p>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onChange(planTrip)}>
            Set off
          </button>
        </Card>
      )}
      {trip && (
        <Card title="Road Trip">
          {trip.notes.map((note) => (
            <p key={note} style={text}>
              {note}
            </p>
          ))}
          {stop && (
            <>
              <p className="preview-sub">Stop {trip.notes.length + 1} of 3</p>
              <ul className="preview-list">
                {stop.map((id) => (
                  <li key={id} style={{ flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-sm" onClick={() => onChange((s) => visit(s, id))}>
                      {PLACES[id].name}
                    </button>
                    <span className="preview-sub">{PLACES[id].detail}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      {state.phase === 'PRESEASON' && ghostCount(state) > 0 && ghostCount(state) < 5 && (
        <Card title="The Midnight Scrim">
          <p style={{ ...text, margin: 0 }}>{ghostCount(state)} of 5 ghosts. Retire a number in every role and they will want a game.</p>
        </Card>
      )}
      {scrimOpen(state) && (
        <Card title="The Midnight Scrim">
          <p style={text}>
            Every role has a retired number now. Tonight the ghosts want a game: your five against your club’s all-time
            five, best of three.
          </p>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onChange(playScrim)}>
              Play them
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onChange(skipScrim)}>
              Not this year
            </button>
          </div>
        </Card>
      )}
      {scrim?.result && (
        <Card title="The Midnight Scrim">
          <p style={{ ...text, margin: 0 }}>{scrim.result}</p>
          {scrim.choose && (
            <div className="row-wrap" style={{ marginTop: 8 }}>
              {ghosts(state).map(
                (g) =>
                  g && (
                    <button key={g.number.number} type="button" className="btn btn-sm" onClick={() => onChange((s) => layToRest(s, g.number.number))}>
                      #{g.number.number} {g.number.ign}
                    </button>
                  )
              )}
            </div>
          )}
        </Card>
      )}

      {prophecyOpen(state) && (
        <Card title={`${oldestGhost(state)!.ign}’s riddle`}>
          <p style={text}>“{riddleFor(state).line}” Who do you think it means?</p>
          <div className="row-wrap">
            {prophecyCandidates(state).map((p) => (
              <button key={p.pid} type="button" className="btn btn-sm" onClick={() => onChange((s) => nameProphecy(s, p.pid))}>
                {p.ign}
              </button>
            ))}
            <button type="button" className="btn btn-sm" onClick={() => onChange((s) => nameProphecy(s))}>
              Ignore it
            </button>
          </div>
        </Card>
      )}
      {prophecy?.pid !== undefined && (
        <Card title="The riddle">
          <p style={{ ...text, margin: 0 }}>
            {prophecy.result ?? `“${riddleLine(prophecy.kind)}” You said it means ${ign(prophecy.pid)}.`}
          </p>
        </Card>
      )}

      {bet?.result && (
        <Card title="The bet">
          <p style={{ ...text, margin: 0 }}>{bet.result}</p>
        </Card>
      )}

      {nick && (
        <Card title="The analysts have a name">
          <p style={text}>
            <button type="button" className="player-link" data-pid={nick.pid} onClick={() => onSelectPlayer(nick.pid)}>
              {ign(nick.pid)}
            </button>{' '}
            {nick.why}. On air they called them <strong>“{nick.nick}”</strong>.
          </p>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onChange((s) => answerNickname(s, true))}>
              Embrace it
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onChange((s) => answerNickname(s, false))}>
              Shrug it off
            </button>
          </div>
        </Card>
      )}
    </>
  );
};
