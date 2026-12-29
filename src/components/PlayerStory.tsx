import { FriendThread } from './OriginExtras';
import React from 'react';
import { WISH_TEXT } from '../data/originDeck';
import { LETTER_SEALED } from '../engine/letters';
import { isUnseenProspect } from '../engine/origin';
import { classmates } from '../engine/round2/upgrades';
import { TRAITS } from '../engine/traits';
import { LeagueState, Player } from '../types';

interface Props {
  state: LeagueState;
  player: Player;
  onSelectPlayer: (pid: number) => void;
}

/** What a player carries with them: memories, a partner, a number, a childhood. No scores. */
export const PlayerStory: React.FC<Props> = ({ state, player, onSelectPlayer }) => {
  const parent = state.players.find((p) => p.pid === player.parentPid);
  const heirloom = state.heirlooms?.find((h) => h.id === player.heirloom?.id);
  const opened = (state.openedLetters ?? []).filter((l) => l.pid === player.pid);
  const sealed = player.letter && player.tid !== -2;
  const origin = player.origin;
  const memories = [...(player.memories ?? [])].reverse();
  const nickname = state.r2?.nicknames?.[player.pid];
  const year = state.r2?.classOf?.[player.pid];
  const class_ = classmates(state, player.pid).slice(0, 6);
  const school = state.r2?.schools?.find((s) => s.pids.includes(player.pid));
  const grewUpWith = state.players.some((p) => p.origin?.friendPid === player.pid);
  const has =
    grewUpWith || parent || heirloom || opened.length || sealed || origin || memories.length || player.duo || player.ghost || nickname || school || class_.length;
  if (!has) return null;

  return (
    <div className="card">
      <div className="card-title">Story</div>
      <ul className="preview-list">
        {parent && (
          <li>
            Child of{' '}
            <button type="button" className="player-link" data-pid={parent.pid} onClick={() => onSelectPlayer(parent.pid)}>
              {parent.ign}
            </button>
          </li>
        )}
        {nickname && <li>Known as “{nickname}”</li>}
        {school && <li>Of {school.name.replace(/^The /, 'the ')}</li>}
        {class_.length > 0 && (
          <li>
            <span>
              Class of {year}, with{' '}
              {class_.map((p, i) => (
                <React.Fragment key={p.pid}>
                  {i > 0 && ', '}
                  <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                    {p.ign}
                  </button>
                </React.Fragment>
              ))}
            </span>
          </li>
        )}
        {player.duo && (
          <li>
            The {player.duo.play}, with{' '}
            <button type="button" className="player-link" data-pid={player.duo!.pid} onClick={() => onSelectPlayer(player.duo!.pid)}>
              {player.duo.ign}
            </button>
          </li>
        )}
        {player.ghost && (
          <li>
            Wears {player.ghost.ign}’s #{player.ghost.number}
            <span className="preview-sub">
              gift: {TRAITS[player.ghost.gift].name}
              {player.ghost.atPeace ? ' · at rest, no flaw' : ` · flaw: ${TRAITS[player.ghost.flaw].name}`}
            </span>
          </li>
        )}
        {heirloom && <li>Carries {heirloom.name}</li>}
        {sealed && !isUnseenProspect(state, player) && (
          <li>
            Wrote a letter in {player.letter!.season}.<span className="preview-sub">{LETTER_SEALED}</span>
          </li>
        )}
        {opened.map((l) => (
          <li key={l.season}>
            <span>
              <em>“{l.text}”</em> <span className="preview-sub">{l.happened}</span>
            </span>
          </li>
        ))}
      </ul>
      {memories.length > 0 && (
        <>
          <p className="preview-sub" style={{ margin: '8px 0 2px' }}>Remembers</p>
          <ul className="preview-list">
            {memories.map((m) => (
              <li key={m.id} style={{ fontSize: 13 }}>“{m.text}”</li>
            ))}
          </ul>
        </>
      )}
      {(origin || grewUpWith) && <FriendThread state={state} player={player} onSelectPlayer={onSelectPlayer} />}
      {origin?.keepsake && <p style={{ margin: '8px 0 0', fontSize: 13 }}>Keepsake: {origin.keepsake}</p>}
      {origin?.diary?.map((line) => (
        <p key={line} className="preview-sub" style={{ margin: '4px 0 0' }}>{line}</p>
      ))}
      {origin && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13 }}>
            Grew up in {origin.hometown}
            {origin.champion && `, started on ${origin.champion}`}. Wish: {WISH_TEXT[origin.wish].toLowerCase()}
            {origin.granted !== undefined && ` (came true in ${origin.granted})`}
          </summary>
          <ul className="preview-list">
            {origin.story.map((line) => (
              <li key={line} className="preview-sub">{line}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};
