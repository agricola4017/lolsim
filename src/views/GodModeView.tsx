import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FastForward,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { TeamLogo } from '../components/TeamLogo';
import { calcOvr, limitRating, RATING_GROUPS, RATING_KEYS } from '../engine/ratings';
import {
  ARCHETYPE_LABELS,
  GodModeSettings,
  LeagueState,
  Player,
  PlayerArchetype,
  RatingKey,
  Region,
  Role,
  ROLES,
  TEAM_ICON_LABELS,
  TeamIconId,
  WorldKind,
} from '../types';
import { formatMoney } from '../utils/format';

export interface GodModeViewProps {
  state: LeagueState;
  onUpdateSettings: (patch: Partial<GodModeSettings>) => void;
  onBulkAddFreeAgents: (opts: {
    count: number;
    role: Role | 'ANY';
    minAge: number;
    maxAge: number;
    minOvr: number;
    maxOvr: number;
    minPot: number;
    maxPot: number;
    region: Region | 'ANY';
    archetype: PlayerArchetype | 'ANY';
  }) => void;
  onBulkRelease: (filter: {
    tid: number | 'ALL';
    role: Role | 'ANY';
    maxOvr?: number;
    minAge?: number;
    minSalary?: number;
    noPenalty: boolean;
  }) => number;
  onEditPlayer: (
    pid: number,
    patch: {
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
  ) => void;
  onSwitchTeam: (tid: number) => void;
  onExportLeague: () => void;
  onImportLeague: (json: string) => { ok: boolean; error?: string };
  onResetLeague: (userTid: number, world: WorldKind) => void;
  /** Controls for the storyline, shown with the league tools. */
  storyTools?: React.ReactNode;
  onRebalanceRatings?: () => void;
  onSendToFreeAgency?: (pid: number) => void;
  activeSlotId?: string;
  leagueSlots?: { id: string; name: string; season: number; teamAbbrev: string; updatedAt: number }[];
  /** Resolves to false if the user stayed in the current league */
  onSwitchLeagueSlot?: (slotId: string) => Promise<boolean>;
  onCreateLeagueSlot?: (name: string, userTid: number, world: WorldKind) => Promise<boolean>;
  onCloneLeagueSlot?: () => void;
  onDeleteLeagueSlot?: (slotId: string) => void;
  onEditTeam?: (
    tid: number,
    patch: {
      city?: string;
      mascot?: string;
      name?: string;
      abbrev?: string;
      color?: string;
      secondaryColor?: string;
      icon?: TeamIconId;
      cash?: number;
      hype?: number;
    }
  ) => void;
  onAutoPlaySeasons?: (count: number) => void;
}

const ALL_REGIONS: Region[] = [
  'NA',
  'EU',
  'KR',
  'CN',
  'TW',
  'VN',
  'BR',
  'JP',
  'OCE',
  'TR',
  'LATAM',
];

const ALL_ARCHETYPES = Object.keys(ARCHETYPE_LABELS) as PlayerArchetype[];

interface PlayerFields {
  pid: number;
  ign: string;
  age: number;
  role: Role;
  archetype: PlayerArchetype;
  tid: number;
  contractAmount: number;
  contractExp: number;
  pot: number;
  locked: boolean;
  ratings: Record<RatingKey, number>;
}

/** Unsaved edits, plus the player's values when the editing started. */
interface PlayerDraft extends PlayerFields {
  base: PlayerFields;
}

function readPlayerFields(p: Player): PlayerFields {
  const ratings = {} as Record<RatingKey, number>;
  for (const k of RATING_KEYS) {
    ratings[k] = p.ratings[k];
  }
  return {
    pid: p.pid,
    ign: p.ign,
    age: p.age,
    role: p.role,
    archetype: p.archetype,
    tid: p.tid,
    contractAmount: p.contract.amount,
    contractExp: p.contract.exp,
    pot: p.ratings.pot,
    locked: Boolean(p.locked),
    ratings,
  };
}

function buildDraftFromPlayer(p: Player): PlayerDraft {
  const fields = readPlayerFields(p);
  return { ...fields, base: fields };
}

/**
 * Bring a draft up to date with the player. Anything that changed in the league since the editing
 * started (age, ratings, team, contract) wins, and the other unsaved edits stay.
 */
function refreshDraft(draft: PlayerDraft, p: Player): PlayerDraft {
  const now = readPlayerFields(p);
  const { base } = draft;
  const pick = <T,>(edited: T, before: T, current: T): T => (current === before ? edited : current);
  const ratings = {} as Record<RatingKey, number>;
  for (const k of RATING_KEYS) {
    ratings[k] = pick(draft.ratings[k], base.ratings[k], now.ratings[k]);
  }
  return {
    pid: now.pid,
    ign: pick(draft.ign, base.ign, now.ign),
    age: pick(draft.age, base.age, now.age),
    role: pick(draft.role, base.role, now.role),
    archetype: pick(draft.archetype, base.archetype, now.archetype),
    tid: pick(draft.tid, base.tid, now.tid),
    contractAmount: pick(draft.contractAmount, base.contractAmount, now.contractAmount),
    contractExp: pick(draft.contractExp, base.contractExp, now.contractExp),
    pot: pick(draft.pot, base.pot, now.pot),
    locked: pick(draft.locked, base.locked, now.locked),
    ratings,
    base: now,
  };
}

export function GodModeView({
  state,
  onUpdateSettings,
  onBulkAddFreeAgents,
  onBulkRelease,
  onEditPlayer,
  onSwitchTeam,
  onExportLeague,
  onImportLeague,
  onResetLeague,
  storyTools,
  onRebalanceRatings,
  onSendToFreeAgency,
  activeSlotId,
  leagueSlots,
  onSwitchLeagueSlot,
  onCreateLeagueSlot,
  onCloneLeagueSlot,
  onDeleteLeagueSlot,
  onEditTeam,
  onAutoPlaySeasons,
}: GodModeViewProps) {
  const { settings } = state;
  const isGod = settings.enabled;

  const [banner, setBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Section 2: Bulk Add Free Agents state
  const [faCount, setFaCount] = useState(15);
  const [faRole, setFaRole] = useState<Role | 'ANY'>('ANY');
  const [faRegion, setFaRegion] = useState<Region | 'ANY'>('ANY');
  const [faArchetype, setFaArchetype] = useState<PlayerArchetype | 'ANY'>('ANY');
  const [faMinAge, setFaMinAge] = useState(17);
  const [faMaxAge, setFaMaxAge] = useState(25);
  const [faMinOvr, setFaMinOvr] = useState(42);
  const [faMaxOvr, setFaMaxOvr] = useState(65);
  const [faMinPot, setFaMinPot] = useState(54);
  const [faMaxPot, setFaMaxPot] = useState(80);

  // Section 3: Filtered Bulk Release state
  const [relTid, setRelTid] = useState<number | 'ALL'>('ALL');
  const [relRole, setRelRole] = useState<Role | 'ANY'>('ANY');
  const [relMaxOvr, setRelMaxOvr] = useState<string>('');
  const [relMinAge, setRelMinAge] = useState<string>('');
  const [relMinSalary, setRelMinSalary] = useState<string>('');
  const [relNoPenalty, setRelNoPenalty] = useState(true);

  // Section 4: Quick Player Editor state
  const [playerSearch, setPlayerSearch] = useState('');
  const defaultPlayer = useMemo(
    () =>
      state.players.find((p) => p.tid === state.userTid) ??
      state.players[0],
    [state.players, state.userTid]
  );
  const [selectedPid, setSelectedPid] = useState<number>(() => defaultPlayer?.pid ?? 1);
  const [draft, setDraft] = useState<PlayerDraft | null>(() =>
    defaultPlayer ? buildDraftFromPlayer(defaultPlayer) : null
  );

  // Section 5: Switch Team & Save Management state
  const [switchTid, setSwitchTid] = useState<number>(state.userTid);
  const [importJson, setImportJson] = useState('');
  const [resetTid, setResetTid] = useState<number>(state.userTid);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmAutoPlay, setConfirmAutoPlay] = useState<number | null>(null);
  const [confirmDeleteSlotId, setConfirmDeleteSlotId] = useState<string | null>(null);
  const [confirmImport, setConfirmImport] = useState(false);
  const [newSlotName, setNewSlotName] = useState('');
  const [world, setWorld] = useState<WorldKind>('storyline');
  const [newSlotTid, setNewSlotTid] = useState<number>(state.userTid);

  // Section 4B: Franchise Editor state
  const initialEditTeam = state.teams.find((t) => t.tid === state.userTid) ?? state.teams[0];
  const [editTeamTid, setEditTeamTid] = useState<number>(initialEditTeam?.tid ?? 0);
  const [editTeamCity, setEditTeamCity] = useState<string>(initialEditTeam?.city ?? '');
  const [editTeamMascot, setEditTeamMascot] = useState<string>(initialEditTeam?.mascot ?? '');
  const [editTeamName, setEditTeamName] = useState<string>(initialEditTeam?.name ?? '');
  const [editTeamAbbrev, setEditTeamAbbrev] = useState<string>(initialEditTeam?.abbrev ?? '');
  const [editTeamColor, setEditTeamColor] = useState<string>(initialEditTeam?.color ?? '#2563eb');
  const [editTeamSecColor, setEditTeamSecColor] = useState<string>(
    initialEditTeam?.secondaryColor ?? '#1e293b'
  );
  const [editTeamIcon, setEditTeamIcon] = useState<TeamIconId>(
    initialEditTeam?.icon ?? 'storm'
  );
  const [editTeamCash, setEditTeamCash] = useState<number>(initialEditTeam?.cash ?? 1000);
  const [editTeamHype, setEditTeamHype] = useState<number>(initialEditTeam?.hype ?? 0.5);

  // Cash and hype change as the league sims, so don't let a later save restore old values
  const editTeam = state.teams.find((t) => t.tid === editTeamTid);
  const liveCash = editTeam?.cash;
  const liveHype = editTeam?.hype;
  useEffect(() => {
    if (liveCash !== undefined) setEditTeamCash(liveCash);
  }, [liveCash, editTeamTid]);
  useEffect(() => {
    if (liveHype !== undefined) setEditTeamHype(liveHype);
  }, [liveHype, editTeamTid]);

  const handleSelectEditTeam = (tid: number) => {
    setEditTeamTid(tid);
    const t = state.teams.find((x) => x.tid === tid);
    if (t) {
      setEditTeamCity(t.city ?? '');
      setEditTeamMascot(t.mascot ?? '');
      setEditTeamName(t.name);
      setEditTeamAbbrev(t.abbrev);
      setEditTeamColor(t.color);
      setEditTeamSecColor(t.secondaryColor ?? '#1e293b');
      setEditTeamIcon(t.icon ?? 'storm');
      setEditTeamCash(t.cash);
      setEditTeamHype(t.hype);
    }
  };

  const handleSaveTeamBranding = () => {
    if (!onEditTeam) return;
    const composedName =
      editTeamName.trim() ||
      [editTeamCity.trim(), editTeamMascot.trim()].filter(Boolean).join(' ') ||
      'Franchise';
    onEditTeam(editTeamTid, {
      city: editTeamCity.trim(),
      mascot: editTeamMascot.trim(),
      name: composedName,
      abbrev: editTeamAbbrev.trim().toUpperCase().slice(0, 5) || 'TM',
      color: editTeamColor,
      secondaryColor: editTeamSecColor,
      icon: editTeamIcon,
      cash: Math.max(0, Math.round(editTeamCash || 0)),
      hype: Math.max(0, Math.min(1, Number(editTeamHype) || 0)),
    });
    setBanner({
      ok: true,
      text: `Saved franchise branding & finances for ${composedName}.`,
    });
  };

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );

  // Matching count preview for Section 3
  const releaseFilter = useMemo(() => {
    const parsedMaxOvr = relMaxOvr.trim() !== '' ? Number(relMaxOvr) : undefined;
    const parsedMinAge = relMinAge.trim() !== '' ? Number(relMinAge) : undefined;
    const parsedMinSalary = relMinSalary.trim() !== '' ? Number(relMinSalary) : undefined;
    return {
      tid: relTid,
      role: relRole,
      maxOvr: parsedMaxOvr !== undefined && Number.isFinite(parsedMaxOvr) ? parsedMaxOvr : undefined,
      minAge: parsedMinAge !== undefined && Number.isFinite(parsedMinAge) ? parsedMinAge : undefined,
      minSalary:
        parsedMinSalary !== undefined && Number.isFinite(parsedMinSalary)
          ? parsedMinSalary
          : undefined,
      noPenalty: relNoPenalty,
    };
  }, [relTid, relRole, relMaxOvr, relMinAge, relMinSalary, relNoPenalty]);

  const matchingReleaseCount = useMemo(() => {
    return state.players.filter((p) => {
      if (p.tid < 0) return false;
      if (releaseFilter.tid !== 'ALL' && p.tid !== releaseFilter.tid) return false;
      if (releaseFilter.role !== 'ANY' && p.role !== releaseFilter.role) return false;
      if (releaseFilter.maxOvr !== undefined && p.ratings.ovr > releaseFilter.maxOvr) return false;
      if (releaseFilter.minAge !== undefined && p.age < releaseFilter.minAge) return false;
      if (releaseFilter.minSalary !== undefined && p.contract.amount < releaseFilter.minSalary)
        return false;
      return true;
    }).length;
  }, [state.players, releaseFilter]);

  // Filtered player list for Section 4
  const filteredEditorPlayers = useMemo(() => {
    const q = playerSearch.trim().toLowerCase();
    return state.players
      .filter((p) => p.tid !== -2)
      .filter((p) => {
        if (!q) return true;
        const teamName = p.tid >= 0 ? (teamMap.get(p.tid)?.abbrev ?? '') : 'FA';
        return (
          p.ign.toLowerCase().includes(q) ||
          teamName.toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  }, [state.players, playerSearch, teamMap]);

  const activeEditorPlayer = useMemo(() => {
    return (
      state.players.find((p) => p.pid === selectedPid) ??
      filteredEditorPlayers[0] ??
      state.players[0]
    );
  }, [state.players, selectedPid, filteredEditorPlayers]);

  const currentDraft = useMemo(() => {
    if (!activeEditorPlayer) return null;
    if (draft && draft.pid === activeEditorPlayer.pid) {
      return refreshDraft(draft, activeEditorPlayer);
    }
    return buildDraftFromPlayer(activeEditorPlayer);
  }, [activeEditorPlayer, draft]);

  const previewOvr = useMemo(() => {
    if (!currentDraft) return 0;
    return calcOvr(currentDraft.ratings, currentDraft.role);
  }, [currentDraft]);

  const handleSelectEditorPlayer = (pid: number) => {
    setSelectedPid(pid);
    const found = state.players.find((p) => p.pid === pid);
    if (found) setDraft(buildDraftFromPlayer(found));
  };

  const handleBulkAdd = () => {
    const count = Math.max(1, Math.min(200, Math.round(faCount || 1)));
    onBulkAddFreeAgents({
      count,
      role: faRole,
      minAge: faMinAge,
      maxAge: faMaxAge,
      minOvr: faMinOvr,
      maxOvr: faMaxOvr,
      minPot: faMinPot,
      maxPot: faMaxPot,
      region: faRegion,
      archetype: faArchetype,
    });
    setBanner({
      ok: true,
      text: `Generated ${count} free agent${count === 1 ? '' : 's'} (${faMinOvr}–${faMaxOvr} OVR).`,
    });
  };

  const handleBulkRelease = () => {
    const released = onBulkRelease(releaseFilter);
    setBanner({
      ok: true,
      text: `Released ${released} player${released === 1 ? '' : 's'} to Free Agency${
        releaseFilter.noPenalty ? ' (no penalty)' : ''
      }.`,
    });
  };

  const applyQuickPreset = (mode: 'plus25' | 'set100' | 'set250' | 'set999' | 'set9999') => {
    if (!currentDraft) return;
    if (!isGod && mode !== 'set100' && mode !== 'plus25') {
      setBanner({
        ok: false,
        text: 'Enable God Mode above to set attributes above 100.',
      });
      return;
    }
    const nextRatings = { ...currentDraft.ratings };
    for (const k of RATING_KEYS) {
      if (mode === 'plus25') {
        nextRatings[k] = limitRating(nextRatings[k] + 25, isGod);
      } else if (mode === 'set100') {
        nextRatings[k] = 100;
      } else if (mode === 'set250') {
        nextRatings[k] = 250;
      } else if (mode === 'set999') {
        nextRatings[k] = 999;
      } else if (mode === 'set9999') {
        nextRatings[k] = 9999;
      }
    }
    const nextOvr = calcOvr(nextRatings, currentDraft.role);
    const nextPot = limitRating(Math.max(currentDraft.pot, nextOvr), isGod);
    const updated: PlayerDraft = {
      ...currentDraft,
      ratings: nextRatings,
      pot: nextPot,
    };
    setDraft(updated);
    onEditPlayer(currentDraft.pid, {
      ratings: nextRatings,
      pot: nextPot,
    });
    setBanner({
      ok: true,
      text: `Updated ${currentDraft.ign}'s attributes (New OVR: ${nextOvr}).`,
    });
  };

  const handleSavePlayer = () => {
    if (!currentDraft) return;
    const sanitizedRatings = {} as Record<RatingKey, number>;
    for (const k of RATING_KEYS) {
      sanitizedRatings[k] = limitRating(currentDraft.ratings[k], isGod);
    }
    const newOvr = calcOvr(sanitizedRatings, currentDraft.role);
    const newPot = limitRating(Math.max(newOvr, currentDraft.pot), isGod);

    onEditPlayer(currentDraft.pid, {
      ign: currentDraft.ign,
      age: currentDraft.age,
      role: currentDraft.role,
      archetype: currentDraft.archetype,
      tid: currentDraft.tid,
      contractAmount: currentDraft.contractAmount,
      contractExp: currentDraft.contractExp,
      ratings: sanitizedRatings,
      pot: newPot,
      locked: currentDraft.locked,
    });

    // Show the player as saved, since saving can adjust values such as age or contract end
    setSelectedPid(currentDraft.pid);
    setDraft(null);
    setBanner({
      ok: true,
      text: `Saved ${currentDraft.ign} (OVR ${newOvr} / POT ${newPot}).`,
    });
  };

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
    if (!(await onCreateLeagueSlot(trimmed, newSlotTid, world))) return;
    setNewSlotName('');
    setBanner({
      ok: true,
      text: `Created and switched to new league slot "${trimmed}".`,
    });
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">God Mode & League Tools</h1>
          <p className="page-subtitle">
            Customize simulation rules, generate uncapped prospects, edit players, and manage saves.
          </p>
        </div>
      </div>

      {/* Master God Mode Banner */}
      <div className="card god-card">
        <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 12 }}>
          <div className="row-wrap" style={{ gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 8,
                background: 'var(--god-purple)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Sparkles size={20} />
            </div>
            <div>
              <div className="row-wrap" style={{ gap: 8 }}>
                <strong style={{ fontSize: 16 }}>God Mode</strong>
                <span className={`badge ${isGod ? 'god-badge' : 'archetype-badge'}`}>
                  {isGod ? 'ENABLED' : 'DISABLED'}
                </span>
                {settings.godModeInPast && !isGod && (
                  <span className="badge archetype-badge">Used Earlier This Save</span>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                Unlocks uncapped (&gt;100) player attributes, Force Trades, and instant
                sandbox controls.
              </div>
            </div>
          </div>

          <label
            className="btn btn-god"
            style={{ cursor: 'pointer', userSelect: 'none' }}
          >
            <input
              type="checkbox"
              checked={isGod}
              onChange={(e) => {
                onUpdateSettings({ enabled: e.target.checked });
                setBanner({
                  ok: true,
                  text: e.target.checked ? 'God Mode enabled!' : 'God Mode disabled.',
                });
              }}
              style={{ accentColor: '#fff', marginRight: 4 }}
            />
            Enable God Mode
          </label>
        </div>
      </div>

      {/* Status Feedback Banner */}
      {banner && (
        <div
          className="card"
          style={{
            background: banner.ok ? 'var(--row-success)' : 'var(--row-danger)',
            borderColor: banner.ok ? 'var(--accent-green)' : 'var(--accent-red)',
            padding: '10px 14px',
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <div className="row-wrap">
              {banner.ok ? (
                <CheckCircle2 size={16} color="var(--accent-green)" />
              ) : (
                <AlertCircle size={16} color="var(--accent-red)" />
              )}
              <span style={{ fontWeight: 600 }}>{banner.text}</span>
            </div>
            <button className="btn btn-sm" onClick={() => setBanner(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Section 1 — League Economy & Simulation Rules */}
      <div className="card">
        <div className="card-title">
          <div className="row-wrap">
            <Sliders size={16} />
            <span>1. League Economy & Simulation Rules</span>
          </div>
        </div>

        <div className="grid-4" style={{ marginBottom: 14 }}>
          <label className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Salary Cap ($K)
            </span>
            <input
              type="number"
              className="input"
              min={0}
              step={50}
              value={settings.salaryCap}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) onUpdateSettings({ salaryCap: v });
              }}
            />
          </label>

          <label className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Cap Type
            </span>
            <select
              className="select"
              value={settings.capType}
              onChange={(e) =>
                onUpdateSettings({ capType: e.target.value as GodModeSettings['capType'] })
              }
            >
              <option value="soft">Soft Cap</option>
              <option value="hard">Hard Cap</option>
              <option value="none">No Cap</option>
            </select>
          </label>

          <label className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Min Contract ($K)
            </span>
            <input
              type="number"
              className="input"
              min={0}
              step={5}
              value={settings.minContract}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) onUpdateSettings({ minContract: v });
              }}
            />
          </label>

          <label className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Max Contract ($K)
            </span>
            <input
              type="number"
              className="input"
              min={0}
              step={25}
              value={settings.maxContract}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 0) onUpdateSettings({ maxContract: v });
              }}
            />
          </label>
        </div>

        <div className="row-wrap" style={{ gap: 18, marginBottom: 14 }}>
          <label className="row-wrap" style={{ gap: 6, cursor: 'pointer', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={settings.forceTrades}
              onChange={(e) => onUpdateSettings({ forceTrades: e.target.checked })}
            />
            Force Trades
          </label>
          {/* Nothing reads disableFiring yet: the game has no owner/firing system */}
          <label className="row-wrap" style={{ gap: 6, fontWeight: 600, color: 'var(--text-muted)' }}>
            <input type="checkbox" checked={settings.disableFiring} disabled readOnly />
            Disable Firing (no effect yet, you can&apos;t be fired)
          </label>
          <label className="row-wrap" style={{ gap: 6, cursor: 'pointer', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={settings.noReleasePenalty}
              onChange={(e) => onUpdateSettings({ noReleasePenalty: e.target.checked })}
            />
            No-Penalty Releases
          </label>
          <label className="row-wrap" style={{ gap: 6, cursor: 'pointer', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={settings.spectatorMode}
              onChange={(e) => onUpdateSettings({ spectatorMode: e.target.checked })}
            />
            Spectator Mode (AI controls all teams)
          </label>
        </div>

        <div className="grid-3">
          <label className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Progression Multiplier: {settings.progressionMultiplier.toFixed(2)}x
            </span>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={settings.progressionMultiplier}
              onChange={(e) =>
                onUpdateSettings({ progressionMultiplier: Number(e.target.value) })
              }
            />
          </label>

          <label className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              Regression Cushion Multiplier: {settings.regressionCushionMultiplier.toFixed(2)}x
            </span>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.05}
              value={settings.regressionCushionMultiplier}
              onChange={(e) =>
                onUpdateSettings({ regressionCushionMultiplier: Number(e.target.value) })
              }
            />
          </label>

          <label className="stack" style={{ gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
              POT Breakthrough Rate: {settings.breakthroughRate.toFixed(2)}x
            </span>
            <input
              type="range"
              min={0}
              max={3.0}
              step={0.1}
              value={settings.breakthroughRate}
              onChange={(e) => onUpdateSettings({ breakthroughRate: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>

      {/* Section 2 & Section 3 side-by-side on PC, stacked on Mobile */}
      <div className="grid-2">
        {/* Section 2 — Bulk Add Free Agents */}
        <div className="card">
          <div className="card-title">
            <div className="row-wrap">
              <UserPlus size={16} />
              <span>2. Bulk Add Free Agents</span>
            </div>
            <span className="badge god-badge">Uncapped OVR/POT</span>
          </div>

          <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Count (1–200)
              </span>
              <input
                type="number"
                className="input"
                min={1}
                max={200}
                value={faCount}
                onChange={(e) => setFaCount(Number(e.target.value))}
              />
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Role
              </span>
              <select
                className="select"
                value={faRole}
                onChange={(e) => setFaRole(e.target.value as Role | 'ANY')}
              >
                <option value="ANY">Any Role (Balanced)</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Region
              </span>
              <select
                className="select"
                value={faRegion}
                onChange={(e) => setFaRegion(e.target.value as Region | 'ANY')}
              >
                <option value="ANY">Any Region</option>
                {ALL_REGIONS.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Archetype
              </span>
              <select
                className="select"
                value={faArchetype}
                onChange={(e) => setFaArchetype(e.target.value as PlayerArchetype | 'ANY')}
              >
                <option value="ANY">Any Archetype</option>
                {ALL_ARCHETYPES.map((a) => (
                  <option key={a} value={a}>
                    {ARCHETYPE_LABELS[a]}
                  </option>
                ))}
              </select>
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Min Age
              </span>
              <input
                type="number"
                className="input"
                min={15}
                max={60}
                value={faMinAge}
                onChange={(e) => setFaMinAge(Number(e.target.value))}
              />
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Max Age
              </span>
              <input
                type="number"
                className="input"
                min={15}
                max={60}
                value={faMaxAge}
                onChange={(e) => setFaMaxAge(Number(e.target.value))}
              />
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Min OVR (uncapped)
              </span>
              <input
                type="number"
                className="input"
                min={1}
                value={faMinOvr}
                onChange={(e) => setFaMinOvr(Number(e.target.value))}
              />
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Max OVR (uncapped)
              </span>
              <input
                type="number"
                className="input"
                min={1}
                value={faMaxOvr}
                onChange={(e) => setFaMaxOvr(Number(e.target.value))}
              />
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Min POT (uncapped)
              </span>
              <input
                type="number"
                className="input"
                min={1}
                value={faMinPot}
                onChange={(e) => setFaMinPot(Number(e.target.value))}
              />
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Max POT (uncapped)
              </span>
              <input
                type="number"
                className="input"
                min={1}
                value={faMaxPot}
                onChange={(e) => setFaMaxPot(Number(e.target.value))}
              />
            </label>
          </div>

          <button className="btn btn-god" onClick={handleBulkAdd} style={{ width: '100%' }}>
            <UserPlus size={15} />
            Generate Free Agents
          </button>
        </div>

        {/* Section 3 — Filtered Bulk Release Players */}
        <div className="card">
          <div className="card-title">
            <div className="row-wrap">
              <Trash2 size={16} />
              <span>3. Filtered Bulk Release Players</span>
            </div>
            <span className="badge" style={{ background: 'var(--row-danger)', color: 'var(--accent-red)' }}>
              {matchingReleaseCount} Matching
            </span>
          </div>

          <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Target Team
              </span>
              <select
                className="select"
                value={relTid === 'ALL' ? 'ALL' : String(relTid)}
                onChange={(e) =>
                  setRelTid(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                }
              >
                <option value="ALL">All Teams</option>
                {state.teams.map((t) => (
                  <option key={t.tid} value={t.tid}>
                    {t.name} ({t.abbrev})
                  </option>
                ))}
              </select>
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Role
              </span>
              <select
                className="select"
                value={relRole}
                onChange={(e) => setRelRole(e.target.value as Role | 'ANY')}
              >
                <option value="ANY">Any Role</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Max OVR (optional)
              </span>
              <input
                type="number"
                className="input"
                placeholder="e.g. 55"
                value={relMaxOvr}
                onChange={(e) => setRelMaxOvr(e.target.value)}
              />
            </label>

            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Min Age (optional)
              </span>
              <input
                type="number"
                className="input"
                placeholder="e.g. 27"
                value={relMinAge}
                onChange={(e) => setRelMinAge(e.target.value)}
              />
            </label>

            <label className="stack" style={{ gap: 4, gridColumn: '1 / -1' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Min Salary $K (optional)
              </span>
              <input
                type="number"
                className="input"
                placeholder="e.g. 400"
                value={relMinSalary}
                onChange={(e) => setRelMinSalary(e.target.value)}
              />
            </label>
          </div>

          <label
            className="row-wrap"
            style={{ gap: 6, cursor: 'pointer', fontWeight: 600, marginBottom: 12 }}
          >
            <input
              type="checkbox"
              checked={relNoPenalty}
              onChange={(e) => setRelNoPenalty(e.target.checked)}
            />
            No Cap/Cash Penalty
          </label>

          <button
            className="btn btn-danger"
            disabled={matchingReleaseCount === 0}
            onClick={handleBulkRelease}
            style={{ width: '100%' }}
          >
            <Trash2 size={15} />
            Release Matching Players ({matchingReleaseCount})
          </button>
        </div>
      </div>

      {/* Section 4 — Quick Player Editor (Uncapped Stats >100) */}
      <div className={`card ${isGod ? 'god-card' : ''}`}>
        <div className="card-title">
          <div className="row-wrap">
            <ShieldAlert size={16} />
            <span>4. Quick Player Editor {isGod ? '(Uncapped Stats >100)' : '(Cap 100 — Enable God Mode for >100)'}</span>
          </div>
          {currentDraft && (
            <span
              className={`ovr-pill ${previewOvr > 100 ? 'ovr-transcendent' : ''}`}
              style={
                previewOvr <= 100
                  ? { background: 'var(--bg-surface-alt)', border: '1px solid var(--border-strong)' }
                  : undefined
              }
            >
              Preview OVR: {previewOvr}
            </span>
          )}
        </div>

        {/* Player Selector */}
        <div className="row-wrap" style={{ marginBottom: 12 }}>
          <input
            type="text"
            className="input"
            placeholder="Search player IGN / team..."
            value={playerSearch}
            onChange={(e) => setPlayerSearch(e.target.value)}
            style={{ flex: '1 1 200px', maxWidth: 260 }}
          />
          <select
            className="select"
            value={activeEditorPlayer?.pid ?? ''}
            onChange={(e) => handleSelectEditorPlayer(Number(e.target.value))}
            style={{ flex: '2 1 260px' }}
          >
            {filteredEditorPlayers.map((p) => {
              const t = p.tid >= 0 ? teamMap.get(p.tid)?.abbrev : 'FA';
              return (
                <option key={p.pid} value={p.pid}>
                  {p.ign} ({p.role} · {t} · {p.ratings.ovr} OVR)
                </option>
              );
            })}
          </select>
        </div>

        {currentDraft && activeEditorPlayer && (
          <div className="stack">
            {/* Quick Stat Preset Buttons & Bio Header */}
            <div
              className="row-wrap"
              style={{
                justifyContent: 'space-between',
                padding: '10px 12px',
                background: 'var(--bg-surface)',
                borderRadius: 'var(--radius)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="row-wrap" style={{ gap: 10 }}>
                <PlayerAvatar
                  avatar={activeEditorPlayer.avatar}
                  primaryColor={teamMap.get(currentDraft.tid)?.color}
                  secondaryColor={teamMap.get(currentDraft.tid)?.secondaryColor}
                  size={42}
                />
                <div>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{currentDraft.ign}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {activeEditorPlayer.firstName} {activeEditorPlayer.lastName} ·{' '}
                    {activeEditorPlayer.region} · {formatMoney(currentDraft.contractAmount)}/yr
                  </div>
                </div>
              </div>

              <div className="row-wrap" style={{ gap: 6 }}>
                <button className="btn btn-sm" onClick={() => applyQuickPreset('plus25')}>
                  +25 All
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => applyQuickPreset('set100')}>
                  Set 100
                </button>
                <button
                  className="btn btn-sm btn-god"
                  disabled={!isGod}
                  onClick={() => applyQuickPreset('set250')}
                  title={!isGod ? 'Enable God Mode first' : 'Set all 15 attributes to 250'}
                >
                  Set 250
                </button>
                <button
                  className="btn btn-sm btn-god"
                  disabled={!isGod}
                  onClick={() => applyQuickPreset('set999')}
                  title={!isGod ? 'Enable God Mode first' : 'Set all 15 attributes to 999'}
                >
                  Set 999
                </button>
                <button
                  className="btn btn-sm btn-god"
                  disabled={!isGod}
                  onClick={() => applyQuickPreset('set9999')}
                  title={!isGod ? 'Enable God Mode first' : 'Set all 15 attributes to 9999'}
                >
                  Set 9999
                </button>
                {onSendToFreeAgency && (
                  <button
                    className="btn btn-sm btn-danger"
                    disabled={!isGod || activeEditorPlayer.tid < 0}
                    onClick={() => {
                      onSendToFreeAgency(activeEditorPlayer.pid);
                      setDraft({ ...currentDraft, tid: -1 });
                      setBanner({
                        ok: true,
                        text: `Sent ${activeEditorPlayer.ign} to Free Agency (no release penalty).`,
                      });
                    }}
                    title={
                      !isGod
                        ? 'Enable God Mode first'
                        : activeEditorPlayer.tid < 0
                          ? 'Player is already in Free Agency or Retired'
                          : 'Immediately move player to Free Agency with zero cash/cap penalty'
                    }
                  >
                    Send to Free Agency (No Penalty)
                  </button>
                )}
              </div>
            </div>

            {/* Editable Profile Fields */}
            <div className="grid-4" style={{ gap: 10 }}>
              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  IGN
                </span>
                <input
                  type="text"
                  className="input"
                  value={currentDraft.ign}
                  onChange={(e) => setDraft({ ...currentDraft, ign: e.target.value })}
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Age
                </span>
                <input
                  type="number"
                  className="input"
                  min={15}
                  max={60}
                  value={currentDraft.age}
                  onChange={(e) => setDraft({ ...currentDraft, age: Number(e.target.value) })}
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Role
                </span>
                <select
                  className="select"
                  value={currentDraft.role}
                  onChange={(e) => setDraft({ ...currentDraft, role: e.target.value as Role })}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Archetype
                </span>
                <select
                  className="select"
                  value={currentDraft.archetype}
                  onChange={(e) =>
                    setDraft({ ...currentDraft, archetype: e.target.value as PlayerArchetype })
                  }
                >
                  {ALL_ARCHETYPES.map((a) => (
                    <option key={a} value={a}>
                      {ARCHETYPE_LABELS[a]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Team
                </span>
                <select
                  className="select"
                  value={currentDraft.tid}
                  onChange={(e) => setDraft({ ...currentDraft, tid: Number(e.target.value) })}
                >
                  <option value={-1}>Free Agent</option>
                  {state.teams.map((t) => (
                    <option key={t.tid} value={t.tid}>
                      {t.name} ({t.abbrev})
                    </option>
                  ))}
                </select>
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Salary ($K)
                </span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  step={5}
                  value={currentDraft.contractAmount}
                  onChange={(e) =>
                    setDraft({ ...currentDraft, contractAmount: Number(e.target.value) })
                  }
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Contract Exp (Season)
                </span>
                <input
                  type="number"
                  className="input"
                  min={state.season}
                  value={currentDraft.contractExp}
                  onChange={(e) =>
                    setDraft({ ...currentDraft, contractExp: Number(e.target.value) })
                  }
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  POT {isGod ? '(uncapped)' : '(max 100)'}
                </span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={isGod ? undefined : 100}
                  value={currentDraft.pot}
                  onChange={(e) => setDraft({ ...currentDraft, pot: Number(e.target.value) })}
                />
              </label>
            </div>

            <label className="row-wrap" style={{ gap: 6, cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={currentDraft.locked}
                onChange={(e) => setDraft({ ...currentDraft, locked: e.target.checked })}
              />
              Lock Player Ratings (Prevent natural progression/regression changes)
            </label>

            {/* All 15 Attributes Grouped */}
            <div className="grid-2" style={{ gap: 12 }}>
              {RATING_GROUPS.map((group) => (
                <div
                  key={group.title}
                  style={{
                    background: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius)',
                    padding: 10,
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                      marginBottom: 8,
                    }}
                  >
                    {group.title}
                  </div>
                  <div className="grid-2" style={{ gap: 8 }}>
                    {group.keys.map(({ key, label }) => (
                      <label key={key} className="stack" style={{ gap: 3 }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>{label}</span>
                        <input
                          type="number"
                          className="input"
                          min={0}
                          max={isGod ? undefined : 100}
                          value={currentDraft.ratings[key]}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDraft({
                              ...currentDraft,
                              ratings: {
                                ...currentDraft.ratings,
                                [key]: Number.isFinite(val) ? val : 0,
                              },
                            });
                          }}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn-primary" onClick={handleSavePlayer}>
                <Save size={15} />
                Save Player Changes
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Section 4B — Franchise Editor & Auto-Play Seasons */}
      <div className="grid-2">
        <div className={`card ${isGod ? 'god-card' : ''}`}>
          <div className="card-title">
            <div className="row-wrap">
              <Palette size={16} />
              <span>Franchise Editor (Custom Branding &amp; Finances)</span>
            </div>
            <TeamLogo
              abbrev={editTeamAbbrev || 'TM'}
              color={editTeamColor}
              secondaryColor={editTeamSecColor}
              icon={editTeamIcon}
              size={28}
            />
          </div>

          <div className="stack" style={{ gap: 10 }}>
            <label className="stack" style={{ gap: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                Select Franchise
              </span>
              <select
                className="select"
                value={editTeamTid}
                onChange={(e) => handleSelectEditTeam(Number(e.target.value))}
              >
                {state.teams.map((t) => (
                  <option key={t.tid} value={t.tid}>
                    {t.name} ({t.abbrev}) — ${t.cash}K · Hype {Math.round(t.hype * 100)}%
                  </option>
                ))}
              </select>
            </label>

            <div className="grid-2" style={{ gap: 10 }}>
              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  City
                </span>
                <input
                  type="text"
                  className="input"
                  value={editTeamCity}
                  onChange={(e) => {
                    const nextCity = e.target.value;
                    setEditTeamCity(nextCity);
                    if (editTeamMascot.trim()) {
                      setEditTeamName(`${nextCity.trim()} ${editTeamMascot.trim()}`.trim());
                    }
                  }}
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Mascot / Nickname
                </span>
                <input
                  type="text"
                  className="input"
                  value={editTeamMascot}
                  onChange={(e) => {
                    const nextMascot = e.target.value;
                    setEditTeamMascot(nextMascot);
                    if (editTeamCity.trim()) {
                      setEditTeamName(`${editTeamCity.trim()} ${nextMascot.trim()}`.trim());
                    }
                  }}
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Full Franchise Name
                </span>
                <input
                  type="text"
                  className="input"
                  value={editTeamName}
                  onChange={(e) => setEditTeamName(e.target.value)}
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Abbrev (2–5 chars)
                </span>
                <input
                  type="text"
                  className="input"
                  maxLength={5}
                  value={editTeamAbbrev}
                  onChange={(e) => setEditTeamAbbrev(e.target.value.toUpperCase())}
                />
              </label>

              <label className="stack" style={{ gap: 4, gridColumn: '1 / -1' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Crest Icon / Emblem
                </span>
                <select
                  className="select"
                  value={editTeamIcon}
                  onChange={(e) => setEditTeamIcon(e.target.value as TeamIconId)}
                >
                  {(Object.keys(TEAM_ICON_LABELS) as TeamIconId[]).map((ic) => (
                    <option key={ic} value={ic}>
                      {TEAM_ICON_LABELS[ic]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Primary Color
                </span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <input
                    type="color"
                    value={editTeamColor}
                    onChange={(e) => setEditTeamColor(e.target.value)}
                    style={{ width: 38, height: 34, padding: 2, border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer' }}
                  />
                  <input
                    type="text"
                    className="input"
                    value={editTeamColor}
                    onChange={(e) => setEditTeamColor(e.target.value)}
                    style={{ flex: 1 }}
                  />
                </div>
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Secondary Color
                </span>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <input
                    type="color"
                    value={editTeamSecColor}
                    onChange={(e) => setEditTeamSecColor(e.target.value)}
                    style={{ width: 38, height: 34, padding: 2, border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer' }}
                  />
                  <input
                    type="text"
                    className="input"
                    value={editTeamSecColor}
                    onChange={(e) => setEditTeamSecColor(e.target.value)}
                    style={{ flex: 1 }}
                  />
                </div>
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Org Cash ($K)
                </span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  step={50}
                  value={editTeamCash}
                  onChange={(e) => setEditTeamCash(Number(e.target.value))}
                />
              </label>

              <label className="stack" style={{ gap: 4 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  Fan Hype: {Math.round(editTeamHype * 100)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={editTeamHype}
                  onChange={(e) => setEditTeamHype(Number(e.target.value))}
                />
              </label>
            </div>

            <button
              type="button"
              className="btn btn-god"
              disabled={!onEditTeam}
              onClick={handleSaveTeamBranding}
            >
              <Save size={15} />
              Save Franchise Branding &amp; Finances
            </button>
          </div>
        </div>

        <div className={`card ${isGod ? 'god-card' : ''}`}>
          <div className="card-title">
            <div className="row-wrap">
              <FastForward size={16} />
              <span>Auto-Play Seasons (Fast-Forward History)</span>
            </div>
            <span className="badge god-badge">Season {state.season}</span>
          </div>

          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 0, marginBottom: 12 }}>
            Simulate multiple complete years hands-free—Regular Season, Playoffs, Worlds, Awards,
            Offseason Progression, Retirements, Hall of Fame, and AI Free Agency—to test long-term
            eras or fast-forward league lore. The AI runs your team while this plays, so it may
            re-sign, release or sign players for you.
          </p>

          {confirmAutoPlay === null ? (
            <div className="grid-2" style={{ gap: 8 }}>
              {[1, 3, 5, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="btn btn-god"
                  disabled={!onAutoPlaySeasons}
                  onClick={() => setConfirmAutoPlay(n)}
                >
                  <FastForward size={14} />
                  Auto-Play {n} Season{n > 1 ? 's' : ''}
                </button>
              ))}
            </div>
          ) : (
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  const n = confirmAutoPlay;
                  setConfirmAutoPlay(null);
                  if (!onAutoPlaySeasons) return;
                  onAutoPlaySeasons(n);
                  setBanner({
                    ok: true,
                    text: `Auto-played ${n} full season${n > 1 ? 's' : ''}!`,
                  });
                }}
              >
                Confirm: let the AI play {confirmAutoPlay} season{confirmAutoPlay > 1 ? 's' : ''}
              </button>
              <button type="button" className="btn" onClick={() => setConfirmAutoPlay(null)}>
                Cancel
              </button>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>This can't be undone.</span>
            </div>
          )}
        </div>
      </div>

      {/* Section 5 — Switch Team & Save Management */}
      <div className="card">
        <div className="card-title">
          <div className="row-wrap">
            <Users size={16} />
            <span>5. Switch Team & Save Management</span>
          </div>
        </div>

        <div className="grid-2" style={{ gap: 14 }}>
          {/* Left: Switch Team + Start New League */}
          <div className="stack">
            <div
              style={{
                padding: 12,
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                background: 'var(--bg-surface-alt)',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Switch User Team</div>
              <div className="row-wrap">
                <select
                  className="select"
                  value={switchTid}
                  onChange={(e) => setSwitchTid(Number(e.target.value))}
                  style={{ flex: 1 }}
                >
                  {state.teams.map((t) => (
                    <option key={t.tid} value={t.tid}>
                      {t.name} ({t.abbrev}) — {t.wins}-{t.losses}
                    </option>
                  ))}
                </select>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    onSwitchTeam(switchTid);
                    const t = teamMap.get(switchTid);
                    setBanner({
                      ok: true,
                      text: `Switched user control to ${t?.name ?? 'selected team'}.`,
                    });
                  }}
                >
                  Switch Team
                </button>
              </div>
            </div>

            <div
              style={{
                padding: 12,
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius)',
                background: 'var(--bg-surface-alt)',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Start Fresh New League</div>
              <div className="row-wrap">
                <select
                  className="select"
                  value={resetTid}
                  onChange={(e) => {
                    setResetTid(Number(e.target.value));
                    setConfirmReset(false);
                  }}
                  style={{ flex: 1 }}
                >
                  {state.teams.map((t) => (
                    <option key={t.tid} value={t.tid}>
                      {t.name} ({t.abbrev})
                    </option>
                  ))}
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
                        onResetLeague(resetTid, world);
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
          </div>

          {/* Right: Export & Import League JSON */}
          <div
            className="stack"
            style={{
              padding: 12,
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius)',
              background: 'var(--bg-surface-alt)',
            }}
          >
            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontWeight: 700 }}>Export / Import League JSON</span>
              <button className="btn btn-sm btn-primary" onClick={onExportLeague}>
                <Download size={14} />
                Export JSON
              </button>
            </div>

            <textarea
              className="input"
              rows={4}
              placeholder="Paste exported league JSON here, or choose a .json file below..."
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
              <button className="btn btn-sm btn-success" onClick={handleImportSubmit}>
                <Upload size={14} />
                {confirmImport ? 'Replace this league? Click again' : 'Import League'}
              </button>
            </div>
          </div>
        </div>

        {/* Multi-League Save Manager */}
        <div
          className="stack"
          style={{
            marginTop: 14,
            padding: 12,
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            background: 'var(--bg-surface-alt)',
            gap: 10,
          }}
        >
          <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8 }}>
            <div className="row-wrap" style={{ gap: 6 }}>
              <Layers size={15} />
              <span style={{ fontWeight: 700 }}>Multi-League Save Manager</span>
              <span className="badge archetype-badge">
                {effectiveSlots.length} {effectiveSlots.length === 1 ? 'Slot' : 'Slots'}
              </span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-god"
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
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius)',
                    border: isActive
                      ? '1px solid var(--accent-blue)'
                      : '1px solid var(--border)',
                    background: isActive ? 'var(--row-user)' : 'var(--bg-surface)',
                  }}
                >
                  <div className="row-wrap" style={{ gap: 8, flex: '1 1 220px' }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{slot.name}</span>
                    {isActive && (
                      <span
                        className="badge"
                        style={{
                          backgroundColor: 'var(--accent-green)',
                          color: '#fff',
                          fontSize: 10,
                        }}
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
                        className="btn btn-sm btn-primary"
                        disabled={!onSwitchLeagueSlot}
                        onClick={async () => {
                          if (!onSwitchLeagueSlot || !(await onSwitchLeagueSlot(slot.id))) return;
                          setBanner({
                            ok: true,
                            text: `Switched to league slot "${slot.name}".`,
                          });
                        }}
                      >
                        Switch
                      </button>
                    )}
                    {confirmDeleteSlotId === slot.id && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setConfirmDeleteSlotId(null)}
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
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
                        setBanner({
                          ok: true,
                          text: `Deleted save slot "${slot.name}".`,
                        });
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

          <form
            onSubmit={handleCreateSlotSubmit}
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              paddingTop: 6,
              borderTop: '1px solid var(--border)',
            }}
          >
            <input
              type="text"
              className="input"
              placeholder="New league slot name..."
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
              {state.teams.map((t) => (
                <option key={t.tid} value={t.tid}>
                  {t.name} ({t.abbrev})
                </option>
              ))}
            </select>
            <select
              className="select"
              value={world}
              onChange={(e) => setWorld(e.target.value as WorldKind)}
              aria-label="World for new leagues"
              title="Also used when you reset the league"
              style={{ flex: '1 1 170px' }}
            >
              <option value="storyline">Storyline (recommended): written legends</option>
              <option value="random">Random: everyone generated</option>
              <option value="fixed">Fixed history: every career set</option>
            </select>
            <button
              type="submit"
              className="btn btn-sm btn-success"
              disabled={!onCreateLeagueSlot}
            >
              <Plus size={14} />
              Create New League Slot
            </button>
          </form>
        </div>

        {storyTools}

        <div
          style={{
            marginTop: 14,
            padding: 12,
            border: '1px solid var(--god-purple-border)',
            borderRadius: 'var(--radius)',
            background: 'var(--god-purple-bg)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ flex: '1 1 320px' }}>
            <div style={{ fontWeight: 700, marginBottom: 3 }}>
              BBGM Rating Scale Migration (Existing Saves)
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Rescales older saves to the BBGM scale (50s avg / 60s great / 70s star / 80s
              superstar) without resetting league history or touching &gt;100 God Mode edits.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-god"
            disabled={!onRebalanceRatings}
            onClick={() => {
              if (!onRebalanceRatings) return;
              onRebalanceRatings();
              setBanner({
                ok: true,
                text: 'Rebalanced existing league ratings to the BBGM scale (50s avg) while preserving history and >100 God Mode edits.',
              });
            }}
          >
            <Sparkles size={15} />
            Rebalance Existing League to BBGM Scale (50s Avg)
          </button>
        </div>
      </div>
    </div>
  );
}
