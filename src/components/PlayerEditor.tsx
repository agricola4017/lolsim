import React, { useState } from 'react';
import { Check, RotateCcw, Sparkles } from 'lucide-react';
import { calcOvr, limitRating, RATING_GROUPS, RATING_KEYS } from '../engine/ratings';
import {
  ARCHETYPE_LABELS,
  LeagueState,
  Player,
  PlayerArchetype,
  RatingKey,
  Role,
  ROLES,
} from '../types';
import { buildDraftFromPlayer, PlayerDraft, refreshDraft } from '../utils/playerDraft';

export interface PlayerEditPatch {
  ign?: string;
  age?: number;
  role?: Role;
  archetype?: PlayerArchetype;
  tid?: number;
  contractAmount?: number;
  contractExp?: number;
  ratings?: Partial<Record<RatingKey, number>>;
  pot?: number;
  locked?: boolean;
}

interface Props {
  state: LeagueState;
  player: Player;
  onApply: (patch: PlayerEditPatch, message: string) => void;
  onClose: () => void;
}

const PRESETS = [100, 250, 999, 9999];

/** Edit a player's profile and ratings. Without God Mode, ratings stop at 100. */
export const PlayerEditor: React.FC<Props> = ({ state, player, onApply, onClose }) => {
  const isGod = state.settings.enabled;
  const [edits, setDraft] = useState<PlayerDraft>(() => buildDraftFromPlayer(player));
  // The league may have moved on since the editing started
  const draft = refreshDraft(edits, player);
  const set = (patch: Partial<PlayerDraft>) => setDraft({ ...draft, ...patch });
  const previewOvr = calcOvr(draft.ratings, draft.role);
  /** Keeps to 100 without God Mode, but leaves a higher value the player already had. */
  const limit = (value: number, current: number) =>
    limitRating(value, isGod || value === current);

  const applyPreset = (value: number | 'plus25') => {
    const ratings = { ...draft.ratings };
    for (const k of RATING_KEYS) {
      ratings[k] = value === 'plus25' ? limitRating(ratings[k] + 25, isGod) : value;
    }
    set({ ratings, pot: value === 'plus25' ? limitRating(draft.pot + 25, isGod) : value });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ratings = {} as Record<RatingKey, number>;
    for (const k of RATING_KEYS) {
      ratings[k] = limit(draft.ratings[k], player.ratings[k]);
    }
    const ovr = calcOvr(ratings, draft.role);
    const pot = limit(Math.max(ovr, draft.pot), player.ratings.pot);
    const ign = draft.ign.trim() || player.ign;
    onApply(
      {
        ign,
        age: Math.max(15, Math.min(60, Math.round(draft.age) || player.age)),
        role: draft.role,
        archetype: draft.archetype,
        tid: draft.tid,
        contractAmount: Math.max(0, Math.round(draft.contractAmount) || 0),
        contractExp: Math.max(state.season, Math.round(draft.contractExp) || state.season),
        ratings,
        pot,
        locked: draft.locked,
      },
      `Saved ${ign} (OVR ${ovr} / POT ${Math.max(ovr, pot)}).`
    );
  };

  const numberField = (
    label: string,
    value: number,
    onChange: (v: number) => void,
    min: number,
    max?: number
  ) => (
    <label className="stack" style={{ gap: 4 }}>
      <span className="kpi-label">{label}</span>
      <input
        className="input"
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );

  return (
    <form className={`card stack player-editor ${isGod ? 'god-card' : ''}`} onSubmit={handleSubmit} noValidate>
      <div className="card-title" style={{ flexWrap: 'wrap', margin: 0 }}>
        <span className="row-wrap" style={{ color: 'var(--god-purple)' }}>
          <Sparkles size={16} />
          Edit {player.ign}
        </span>
        <span className="badge god-badge">Preview OVR: {previewOvr}</span>
      </div>
      {!isGod && (
        <p className="preview-sub" style={{ margin: 0 }}>
          Ratings stop at 100. Turn on God Mode to go higher.
        </p>
      )}

      <div className="row-wrap editor-presets" role="group" aria-label="Set all 15 attributes">
        <button type="button" className="btn" onClick={() => applyPreset('plus25')}>
          +25 All
        </button>
        {PRESETS.map((value) => (
          <button
            key={value}
            type="button"
            className={`btn ${value > 100 ? 'btn-god' : ''}`}
            disabled={value > 100 && !isGod}
            title={value > 100 && !isGod ? 'Turn on God Mode first' : undefined}
            onClick={() => applyPreset(value)}
          >
            Set {value}
          </button>
        ))}
      </div>

      <div className="grid-4">
        <label className="stack" style={{ gap: 4 }}>
          <span className="kpi-label">IGN</span>
          <input
            className="input"
            type="text"
            value={draft.ign}
            onChange={(e) => set({ ign: e.target.value })}
          />
        </label>
        {numberField('Age', draft.age, (age) => set({ age }), 15, 60)}
        <label className="stack" style={{ gap: 4 }}>
          <span className="kpi-label">Role</span>
          <select
            className="select"
            value={draft.role}
            onChange={(e) => set({ role: e.target.value as Role })}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <span className="kpi-label">Archetype</span>
          <select
            className="select"
            value={draft.archetype}
            onChange={(e) => set({ archetype: e.target.value as PlayerArchetype })}
          >
            {(Object.keys(ARCHETYPE_LABELS) as PlayerArchetype[]).map((arch) => (
              <option key={arch} value={arch}>
                {ARCHETYPE_LABELS[arch]}
              </option>
            ))}
          </select>
        </label>
        <label className="stack" style={{ gap: 4 }}>
          <span className="kpi-label">Team</span>
          <select
            className="select"
            value={draft.tid}
            onChange={(e) => set({ tid: Number(e.target.value) })}
          >
            <option value={-1}>Free Agent</option>
            <option value={-2}>Retired</option>
            {player.tid === -3 && <option value={-3}>Academy</option>}
            {player.tid === -4 && <option value={-4}>Abroad</option>}
            {state.teams.map((t) => (
              <option key={t.tid} value={t.tid}>
                {t.abbrev} — {t.name}
              </option>
            ))}
          </select>
        </label>
        {numberField('Salary ($K/yr)', draft.contractAmount, (contractAmount) => set({ contractAmount }), 0)}
        {numberField('Contract ends (season)', draft.contractExp, (contractExp) => set({ contractExp }), state.season)}
        {numberField(isGod ? 'POT (uncapped)' : 'POT (max 100)', draft.pot, (pot) => set({ pot }), 0, isGod ? undefined : 100)}
      </div>

      <div className="editor-groups">
        {RATING_GROUPS.map((grp) => (
          <fieldset key={grp.title} className="editor-group">
            <legend className="kpi-label">{grp.title}</legend>
            <div className="editor-attrs">
              {grp.keys.map((k) => (
                <label key={k.key} className="editor-attr">
                  <span>{k.label}</span>
                  <input
                    className="input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={isGod ? undefined : 100}
                    value={draft.ratings[k.key]}
                    onChange={(e) =>
                      set({ ratings: { ...draft.ratings, [k.key]: Number(e.target.value) || 0 } })
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <label className="check-row">
        <input
          type="checkbox"
          checked={draft.locked}
          onChange={(e) => set({ locked: e.target.checked })}
        />
        <span>Lock ratings (no offseason progression or decline)</span>
      </label>
      <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => setDraft(buildDraftFromPlayer(player))}>
          <RotateCcw size={13} />
          Reset
        </button>
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-god">
          <Check size={14} />
          Apply Changes
        </button>
      </div>
    </form>
  );
};
