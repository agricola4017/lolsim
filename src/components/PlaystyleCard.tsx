import { LEAN_LABELS, leanBonus, playstyleOf } from '../engine/playstyle';
import { LeagueState, Player } from '../types';

/** What this player will do in a match, so you know what you're signing. */
export function PlaystyleCard({ state, player }: { state: LeagueState; player: Player }) {
  const read = playstyleOf(player);
  const lines = player.stats.filter((s) => s.season === state.season);
  const games = lines.reduce((n, s) => n + (s.styleGp ?? 0), 0);
  const moments = lines.reduce((n, s) => n + (s.styleMoments ?? 0), 0);
  const fit = leanBonus(player, player.role);
  const suits = fit >= 1 ? 'suits it, a small edge' : fit <= -1 ? 'goes against it, a small cost' : 'is about even';

  return (
    <div className="persona">
      <strong>Playstyle: {read?.style.name ?? 'All-rounder'}</strong>
      {read ? (
        <>
          <span>
            {read.style.does}
            {read.strength >= 0.8 ? ', and does it a lot' : ''}.
          </span>
          <span className="preview-sub">Price: {read.style.price}.</span>
          {games > 0 && (
            <span className="preview-sub">
              This season: {(moments / games).toFixed(1)} {read.style.moment} a game, over {games}{' '}
              {games === 1 ? 'game' : 'games'}.
            </span>
          )}
        </>
      ) : (
        <span>No rating stands out enough to shape how they play.</span>
      )}
      <span className="preview-sub">
        {player.role} favours {LEAN_LABELS[player.role].toLowerCase()}. This player {suits}.
      </span>
    </div>
  );
}
