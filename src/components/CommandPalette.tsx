import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Layers, Search, User, Users, X, Zap } from 'lucide-react';
import { LeagueState } from '../types';
import {
  buildPaletteIndex,
  loadRecentJumps,
  PaletteItem,
  PaletteItemKind,
  PaletteQuickAction,
  recordRecentJump,
  searchPalette,
} from '../utils/paletteSearch';

export interface CommandPaletteProps {
  open: boolean;
  state: LeagueState;
  quickActions: PaletteQuickAction[];
  onClose: () => void;
  onNavigate: (target: string, teamId?: number) => void;
  onOpenPlayer: (pid: number) => void;
  onQuickScout: (pid: number) => void;
  onComparePlayer: (pid: number) => void;
}

const KIND_META: Record<PaletteItemKind, { label: string; icon: typeof Search }> = {
  action: { label: 'Action', icon: Zap },
  page: { label: 'Page', icon: Layers },
  team: { label: 'Team', icon: Users },
  player: { label: 'Player', icon: User },
  world: { label: 'World', icon: Globe },
};

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  state,
  quickActions,
  onClose,
  onNavigate,
  onOpenPlayer,
  onQuickScout,
  onComparePlayer,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentJumps());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    setRecentIds(loadRecentJumps());
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const index = useMemo(
    () =>
      open
        ? buildPaletteIndex(state, quickActions, {
            navigate: onNavigate,
            openPlayer: onOpenPlayer,
            quickScout: onQuickScout,
            comparePlayer: onComparePlayer,
          })
        : [],
    [open, state, quickActions, onNavigate, onOpenPlayer, onQuickScout, onComparePlayer]
  );

  const results = useMemo(
    () => (open ? searchPalette(index, query, recentIds, 20) : []),
    [open, index, query, recentIds]
  );

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const choose = (item: PaletteItem) => {
    setRecentIds(recordRecentJump(item.id));
    onClose();
    item.run?.();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault();
      choose(results[activeIdx]);
    }
  };

  return (
    <div
      className="cmd-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="cmd-sheet" onKeyDown={onKeyDown}>
        <div className="cmd-head">
          <Search size={17} className="cmd-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cmd-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to player, team, page or action…"
            aria-label="Jump to player, team, page or action"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <button type="button" className="btn-icon cmd-close" onClick={onClose} aria-label="Close quick jump">
            <X size={17} />
          </button>
        </div>

        <div className="cmd-list" role="listbox" aria-label="Results">
          {!query.trim() && (
            <div className="cmd-group-hint">
              {recentIds.length > 0 ? 'Recent jumps, actions & pages' : 'Quick actions & pages'}
            </div>
          )}
          {results.length === 0 ? (
            <div className="cmd-empty">No matches for “{query}”.</div>
          ) : (
            results.map((item, idx) => {
              const meta = KIND_META[item.kind];
              const Icon = meta.icon;
              const active = idx === activeIdx;
              return (
                <div key={item.id} className={`cmd-row${active ? ' active' : ''}`} role="option" aria-selected={active}>
                  <button
                    type="button"
                    className="cmd-row-main"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => choose(item)}
                  >
                    <Icon size={15} className="cmd-row-icon" aria-hidden="true" />
                    <span className="cmd-row-text">
                      <strong>{item.title}</strong>
                      <span className="preview-sub">{item.subtitle}</span>
                    </span>
                    <span className="cmd-kind">{item.badge ?? meta.label}</span>
                  </button>
                  {item.secondary && item.secondary.length > 0 && (
                    <div className="cmd-row-actions">
                      {item.secondary.map((sec) => (
                        <button
                          key={sec.id}
                          type="button"
                          className="btn btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRecentIds(recordRecentJump(item.id));
                            onClose();
                            sec.run();
                          }}
                        >
                          {sec.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="cmd-foot hint-mouse">
          <span>↑↓ Navigate</span>
          <span>↵ Open</span>
          <span>Esc Close</span>
        </div>
      </div>
    </div>
  );
};
