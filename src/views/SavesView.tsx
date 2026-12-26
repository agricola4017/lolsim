import { useState, type FormEvent } from 'react';
import { Copy, Download, FilePlus2, Layers, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { Flash, FlashBanner } from '../components/FlashBanner';
import { LeagueState, WorldKind } from '../types';

export interface SavesViewProps {
  state: LeagueState;
  onExportLeague: () => void;
  onImportLeague: (json: string) => { ok: boolean; error?: string };
  onResetLeague: (userTid: number, world: WorldKind, competitive: boolean) => void;
  onRebalanceRatings?: () => void;
  activeSlotId?: string;
  leagueSlots?: { id: string; name: string; season: number; teamAbbrev: string; updatedAt: number }[];
  /** Resolves to false if the user stayed in the current league */
  onSwitchLeagueSlot?: (slotId: string) => Promise<boolean>;
  onCreateLeagueSlot?: (name: string, userTid: number, world: WorldKind, competitive: boolean) => Promise<boolean>;
  onCloneLeagueSlot?: () => void;
  onDeleteLeagueSlot?: (slotId: string) => void;
}

export function SavesView({
  state,
  onExportLeague,
  onImportLeague,
  onResetLeague,
  onRebalanceRatings,
  activeSlotId,
  leagueSlots,
  onSwitchLeagueSlot,
  onCreateLeagueSlot,
  onCloneLeagueSlot,
  onDeleteLeagueSlot,
}: SavesViewProps) {
  const [banner, setBanner] = useState<Flash | null>(null);
  const [importJson, setImportJson] = useState('');
  const [resetTid, setResetTid] = useState<number>(state.userTid);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDeleteSlotId, setConfirmDeleteSlotId] = useState<string | null>(null);
  const [confirmImport, setConfirmImport] = useState(false);
  const [newSlotName, setNewSlotName] = useState('');
  const [world, setWorld] = useState<WorldKind>('storyline');
  const [competitive, setCompetitive] = useState(true);
  const [newSlotTid, setNewSlotTid] = useState<number>(state.userTid);

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportJson(reader.result);
        setConfirmImport(false);
      }
    };
    reader.readAsText(file);
  };

  const handleImportSubmit = () => {
    if (!importJson.trim()) {
      setBanner({ ok: false, text: 'Paste or upload a League JSON file first.' });
      return;
    }
    // Importing replaces the league in this save slot, so ask first
    if (!confirmImport) {
      setConfirmImport(true);
      return;
    }
    setConfirmImport(false);
    const res = onImportLeague(importJson);
    if (res.ok) {
      setImportJson('');
      setBanner({ ok: true, text: 'League imported successfully!' });
    } else {
      setBanner({ ok: false, text: res.error ?? 'Invalid league JSON.' });
    }
  };

  const currentTeamAbbrev =
    state.teams.find((t) => t.tid === state.userTid)?.abbrev ?? 'PRL';
  const effectiveSlots =
    leagueSlots && leagueSlots.length > 0
      ? leagueSlots
      : [
          {
            id: activeSlotId ?? 'slot-1',
            name: state.name,
            season: state.season,
            teamAbbrev: currentTeamAbbrev,
            updatedAt: Date.now(),
          },
        ];
  const resolvedActiveSlotId = activeSlotId ?? effectiveSlots[0]?.id ?? 'slot-1';

  const handleCreateSlotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCreateLeagueSlot) return;
    const trimmed = newSlotName.trim() || `LoLSim League ${effectiveSlots.length + 1}`;
    if (!(await onCreateLeagueSlot(trimmed, newSlotTid, world, competitive))) return;
    setNewSlotName('');
    setBanner({
      ok: true,
      text: `Created and switched to new league slot "${trimmed}".`,
    });
  };

  const teamOptions = state.teams.map((t) => (
    <option key={t.tid} value={t.tid}>
      {t.name} ({t.abbrev})
    </option>
  ));

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Saves</h1>
          <p className="page-subtitle">Save slots, backups and new leagues.</p>
        </div>
      </div>

      <FlashBanner flash={banner} onDismiss={() => setBanner(null)} />

      {/* Export & Import */}
      <div className="card stack" style={{ gap: 10 }}>
        <div className="card-title" style={{ margin: 0 }}>
          <span>Backup</span>
          <button className="btn btn-primary" onClick={onExportLeague}>
            <Download size={14} />
            Export JSON
          </button>
        </div>

        <textarea
          className="input"
          rows={3}
          placeholder="Paste exported league JSON here, or choose a .json file below..."
          aria-label="League JSON to import"
          value={importJson}
          onChange={(e) => { setImportJson(e.target.value); setConfirmImport(false); }}
          style={{ width: '100%', resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }}
        />

        <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => handleImportFile(e.target.files?.[0])}
            style={{ fontSize: 12, maxWidth: '100%' }}
          />
          <button className="btn btn-success" onClick={handleImportSubmit}>
            <Upload size={14} />
            {confirmImport ? 'Replace this league? Tap again' : 'Import League'}
          </button>
        </div>
      </div>

      {/* Save slots */}
      <div className="card stack" style={{ gap: 10 }}>
        <div className="card-title" style={{ margin: 0, flexWrap: 'wrap' }}>
          <span className="row-wrap" style={{ gap: 6 }}>
            <Layers size={15} />
            Save slots
            <span className="badge archetype-badge">{effectiveSlots.length}</span>
          </span>
          <button
            type="button"
            className="btn btn-god"
            disabled={!onCloneLeagueSlot}
            onClick={() => {
              if (!onCloneLeagueSlot) return;
              onCloneLeagueSlot();
              setBanner({
                ok: true,
                text: `Cloned "${state.name}" into a new save slot.`,
              });
            }}
            title="Duplicate the active save into a separate slot for testing trades or experiments"
          >
            <Copy size={13} />
            Clone Current Save
          </button>
        </div>

        <div className="stack" style={{ gap: 6 }}>
          {effectiveSlots.map((slot) => {
            const isActive = slot.id === resolvedActiveSlotId;
            const updatedLabel = new Date(slot.updatedAt).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
            return (
              <div
                key={slot.id}
                className="save-slot"
                style={{
                  border: isActive ? '1px solid var(--accent-blue)' : '1px solid var(--border)',
                  background: isActive ? 'var(--row-user)' : 'var(--bg-surface)',
                }}
              >
                <div className="row-wrap" style={{ gap: 8, flex: '1 1 220px' }}>
                  <span style={{ fontWeight: 700, fontSize: 13 }}>{slot.name}</span>
                  {isActive && (
                    <span
                      className="badge"
                      style={{ backgroundColor: 'var(--accent-green)', color: '#fff', fontSize: 10 }}
                    >
                      Active
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Season {slot.season} · {slot.teamAbbrev} · Updated {updatedLabel}
                  </span>
                </div>

                <div className="row-wrap" style={{ gap: 6 }}>
                  {!isActive && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={!onSwitchLeagueSlot}
                      onClick={async () => {
                        if (!onSwitchLeagueSlot || !(await onSwitchLeagueSlot(slot.id))) return;
                        setBanner({ ok: true, text: `Switched to league slot "${slot.name}".` });
                      }}
                    >
                      Switch
                    </button>
                  )}
                  {confirmDeleteSlotId === slot.id && (
                    <button type="button" className="btn" onClick={() => setConfirmDeleteSlotId(null)}>
                      Cancel
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={effectiveSlots.length <= 1 || !onDeleteLeagueSlot}
                    title={
                      effectiveSlots.length <= 1
                        ? 'At least 1 save slot must remain'
                        : `Delete save slot "${slot.name}"`
                    }
                    onClick={() => {
                      if (!onDeleteLeagueSlot || effectiveSlots.length <= 1) return;
                      if (confirmDeleteSlotId !== slot.id) {
                        setConfirmDeleteSlotId(slot.id);
                        return;
                      }
                      setConfirmDeleteSlotId(null);
                      onDeleteLeagueSlot(slot.id);
                      setBanner({ ok: true, text: `Deleted save slot "${slot.name}".` });
                    }}
                  >
                    <Trash2 size={13} />
                    {confirmDeleteSlotId === slot.id ? 'Delete forever' : 'Delete'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* New league, in a new slot or over this one */}
      <div className="card stack" style={{ gap: 10 }}>
        <div className="card-title" style={{ margin: 0 }}>
          <span className="row-wrap" style={{ gap: 6 }}>
            <FilePlus2 size={15} />
            New league
          </span>
        </div>

        <label className="stack" style={{ gap: 4 }}>
          <span className="kpi-label">World (used for both choices below)</span>
          <select
            className="select"
            value={world}
            onChange={(e) => setWorld(e.target.value as WorldKind)}
          >
            <option value="storyline">Storyline (recommended): written legends</option>
            <option value="random">Random: everyone generated</option>
            <option value="fixed">Fixed history: every career set</option>
          </select>
        </label>

        <label className="stack" style={{ gap: 4 }}>
          <span className="kpi-label">Rivals (used for both choices below)</span>
          <select
            className="select"
            value={competitive ? 'competitive' : 'classic'}
            onChange={(e) => setCompetitive(e.target.value === 'competitive')}
          >
            <option value="competitive">Competitive (recommended): rivals fight for players</option>
            <option value="classic">Classic: easier trades and signings</option>
          </select>
        </label>

        <form className="row-wrap" onSubmit={handleCreateSlotSubmit}>
          <input
            type="text"
            className="input"
            placeholder="New league slot name..."
            aria-label="New league slot name"
            value={newSlotName}
            onChange={(e) => setNewSlotName(e.target.value)}
            style={{ flex: '1 1 180px' }}
          />
          <select
            className="select"
            value={newSlotTid}
            onChange={(e) => setNewSlotTid(Number(e.target.value))}
            aria-label="Starting team for new league slot"
            style={{ flex: '1 1 170px' }}
          >
            {teamOptions}
          </select>
          <button type="submit" className="btn btn-success" disabled={!onCreateLeagueSlot}>
            <Plus size={14} />
            Create New League Slot
          </button>
        </form>

        <div className="row-wrap" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
          <strong style={{ flex: '1 0 100%', fontSize: 13 }}>Or wipe this slot and start over</strong>
          <select
            className="select"
            value={resetTid}
            onChange={(e) => {
              setResetTid(Number(e.target.value));
              setConfirmReset(false);
            }}
            aria-label="Team for the reset league"
            style={{ flex: '1 1 170px' }}
          >
            {teamOptions}
          </select>
          {!confirmReset ? (
            <button className="btn btn-danger" onClick={() => setConfirmReset(true)}>
              <RotateCcw size={14} />
              Reset League
            </button>
          ) : (
            <div className="row-wrap">
              <button
                className="btn btn-danger"
                onClick={() => {
                  onResetLeague(resetTid, world, competitive);
                  setConfirmReset(false);
                  setBanner({ ok: true, text: 'Started a fresh league!' });
                }}
              >
                Confirm Wipe & Start
              </button>
              <button className="btn" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Old saves */}
      <div className="card stack" style={{ gap: 8 }}>
        <div className="card-title" style={{ margin: 0 }}>
          Old save ratings
        </div>
        <p className="preview-sub" style={{ margin: 0 }}>
          Rescales ratings in an older save to today&apos;s scale (50s average, 70s star, 80s
          superstar). League history and ratings edited in God Mode stay as they are.
        </p>
        <button
          type="button"
          className="btn"
          disabled={!onRebalanceRatings}
          onClick={() => {
            if (!onRebalanceRatings) return;
            onRebalanceRatings();
            setBanner({ ok: true, text: 'Old ratings rescaled.' });
          }}
        >
          Rescale old ratings
        </button>
      </div>
    </div>
  );
}
