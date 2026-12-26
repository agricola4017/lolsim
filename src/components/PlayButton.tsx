import React, { useState } from 'react';
import { ChevronDown, Play } from 'lucide-react';

const DEFAULT_KEY = 'lolsim_play_default_v1';

export interface PlayAction {
  id: string;
  label: string;
  /** Shorter name for the button on phones. */
  short: string;
  hint?: string;
  run: () => void;
}

/** The player's default action. Not every action exists in every phase, so fall back to the first. */
export function usePlayDefault(): [(actions: PlayAction[]) => PlayAction, (id: string) => void] {
  const [defaultId, setDefaultId] = useState(() => localStorage.getItem(DEFAULT_KEY) ?? 'day');
  const choose = (id: string) => {
    localStorage.setItem(DEFAULT_KEY, id);
    setDefaultId(id);
  };
  return [(actions) => actions.find((a) => a.id === defaultId) ?? actions[0], choose];
}

/**
 * The main part runs the player's default action and the arrow opens the menu. `menuLabel` is for
 * the offseason, where moving on can lose players, so the button only opens the menu.
 */
export const PlayButton: React.FC<{
  actions: PlayAction[];
  /** The action the button runs. */
  main: PlayAction;
  onChooseDefault: (id: string) => void;
  /** Menu entries that can't be the default, such as opening a page. */
  links: { label: string; run: () => void }[];
  menuLabel?: string;
  spectator: boolean;
  open: boolean;
  onToggle: () => void;
}> = ({ actions, main, onChooseDefault, links, menuLabel, spectator, open, onToggle }) => {
  return (
    <>
      <div className="play-split">
        <button
          type="button"
          className={`btn-play play-main ${spectator ? 'spectator' : ''}`}
          onClick={menuLabel ? onToggle : main.run}
          title={menuLabel ?? main.label}
        >
          <Play size={14} fill="currentColor" />
          <span className="play-label-full">{menuLabel ?? main.label}</span>
          <span className="play-label-short">{menuLabel ?? main.short}</span>
        </button>
        <button
          type="button"
          className={`btn-play play-arrow ${spectator ? 'spectator' : ''}`}
          onClick={onToggle}
          aria-label="More play options"
          aria-expanded={open}
          title="More play options (Alt+P)"
        >
          <ChevronDown size={14} />
        </button>
      </div>

      {open && (
        <div className="play-dropdown">
          {actions.map((a) => (
            <div key={a.id} className="play-row">
              <button type="button" onClick={a.run}>
                <span>{a.label}</span>
                {a.hint && <span className="hint-mouse play-hint">[{a.hint}]</span>}
              </button>
              {!menuLabel && actions.length > 1 && (
                <button
                  type="button"
                  className="play-default"
                  aria-pressed={a.id === main.id}
                  onClick={() => onChooseDefault(a.id)}
                >
                  {a.id === main.id ? '✓ Default' : 'Set as default'}
                </button>
              )}
            </div>
          ))}
          {links.map((l) => (
            <button key={l.label} type="button" onClick={l.run}>
              {l.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
};
