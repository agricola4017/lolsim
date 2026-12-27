import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Palette,
  Save,
  Search,
  Sliders,
  Sparkles,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { Flash, FlashBanner } from '../components/FlashBanner';
import { Stepper } from '../components/Stepper';
import { TeamLogo } from '../components/TeamLogo';
import { DEFAULT_GOD_MODE_SETTINGS } from '../engine/league';
import {
  ARCHETYPE_LABELS,
  GodModeSettings,
  LeagueState,
  Player,
  PlayerArchetype,
  Region,
  Role,
  ROLES,
  TEAM_ICON_LABELS,
  TeamIconId,
} from '../types';
import {
  changedBranding,
  changedSettings,
  defaultsPatch,
  describeRuleReset,
  GROWTH_KEYS,
  hasReleaseFilter,
  ReleaseFilter,
  releaseTargets,
  RULE_KEYS,
  SettingKey,
  settingText,
  teamPreset,
} from '../utils/godModeDefaults';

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
  onBulkRelease: (filter: ReleaseFilter) => number;
  /** Open a player's page with its editor showing. */
  onOpenPlayer: (pid: number) => void;
  onSwitchTeam: (tid: number) => void;
  /** Controls for the storyline, shown with the simulation tools. */
  storyTools?: React.ReactNode;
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

const SECTIONS = [
  { id: 'rules', label: 'League rules', note: 'Salary cap, contracts, trades', icon: Sliders },
  { id: 'growth', label: 'Player growth', note: 'How fast players improve', icon: TrendingUp },
  { id: 'players', label: 'Players', note: 'Edit, add or release', icon: Users },
  { id: 'teams', label: 'Teams', note: 'Branding, money, switch team', icon: Palette },
  { id: 'simulation', label: 'Simulation', note: 'Auto-play and storyline', icon: FastForward },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];
type BlockId = 'find' | 'add' | 'release';

/** Kept in the browser history entry, so Back closes a section and returning restores it. */
interface NavState {
  godSection?: SectionId | null;
  godPushed?: boolean;
  godBlock?: BlockId | null;
  godQuery?: string;
}

const readNav = (): NavState => (window.history.state ?? {}) as NavState;
const writeNav = (patch: NavState, push = false) => {
  const next = { ...readNav(), ...patch };
  if (push) window.history.pushState(next, '');
  else window.history.replaceState(next, '');
};
const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });

/** A button that asks for a second tap, and forgets the first if `what` changes. */
const ConfirmButton: React.FC<{
  label: React.ReactNode;
  confirmLabel: React.ReactNode;
  what: string;
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
}> = ({ label, confirmLabel, what, onConfirm, disabled, className = '' }) => {
  const [armed, setArmed] = useState<string | null>(null);
  const asking = armed === what && !disabled;
  return (
    <span className="row-wrap confirm-button">
      <button
        type="button"
        className={`btn ${asking ? 'btn-danger' : className}`}
        disabled={disabled}
        onClick={() => {
          setArmed(asking ? null : what);
          if (asking) onConfirm();
        }}
      >
        {asking ? confirmLabel : label}
      </button>
      {asking && (
        <button type="button" className="btn" onClick={() => setArmed(null)}>
          Cancel
        </button>
      )}
    </span>
  );
};

const SectionHead: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="god-section-head">
    <h2>{title}</h2>
    {children}
  </div>
);

const ChangedMark: React.FC<{ settings: GodModeSettings; k: SettingKey }> = ({ settings, k }) =>
  (settings[k] ?? DEFAULT_GOD_MODE_SETTINGS[k]) === DEFAULT_GOD_MODE_SETTINGS[k] ? null : (
    <span className="changed-mark">Changed (default {settingText(k, DEFAULT_GOD_MODE_SETTINGS[k])})</span>
  );

type Notify = (flash: Flash) => void;

/* ---------- League rules ---------- */

const RulesSection: React.FC<{
  settings: GodModeSettings;
  onUpdateSettings: GodModeViewProps['onUpdateSettings'];
  notify: Notify;
}> = ({ settings, onUpdateSettings, notify }) => {
  const changes = describeRuleReset(settings);

  const money = (label: string, k: 'salaryCap' | 'minContract' | 'maxContract', step: number) => (
    <Stepper
      label={`${label} ($K)`}
      value={settings[k]}
      min={0}
      step={step}
      typedStep={1}
      onChange={(v) => onUpdateSettings({ [k]: v })}
      mark={<ChangedMark settings={settings} k={k} />}
    />
  );

  const toggle = (
    label: string,
    k: 'forceTrades' | 'disableFiring' | 'noReleasePenalty' | 'spectatorMode'
  ) => (
    <label className="check-row">
      <input
        type="checkbox"
        checked={settings[k]}
        onChange={(e) => onUpdateSettings({ [k]: e.target.checked })}
      />
      <span>{label}</span>
      <ChangedMark settings={settings} k={k} />
    </label>
  );

  return (
    <>
      <SectionHead title="League rules">
        <ConfirmButton
          label="Set to default"
          confirmLabel={`Tap again to reset ${changes.join('; ')}`}
          what={changes.join()}
          disabled={changes.length === 0}
          onConfirm={() => {
            onUpdateSettings(defaultsPatch(RULE_KEYS));
            notify({ ok: true, text: 'League rules are back to default.' });
          }}
        />
      </SectionHead>

      <div className="card stack">
        <div className="grid-2">
          {money('Salary cap', 'salaryCap', 50)}
          <label className="stepper">
            <span className="stepper-label">
              Cap type
              <ChangedMark settings={settings} k="capType" />
            </span>
            <select
              className="select stepper-select"
              value={settings.capType}
              onChange={(e) =>
                onUpdateSettings({ capType: e.target.value as GodModeSettings['capType'] })
              }
            >
              <option value="soft">Soft cap</option>
              <option value="hard">Hard cap</option>
              <option value="none">No cap</option>
            </select>
          </label>
          {money('Min contract', 'minContract', 5)}
          {money('Max contract', 'maxContract', 25)}
          <label className="stepper">
            <span className="stepper-label">
              Import limit (starters)
              <ChangedMark settings={settings} k="importLimit" />
            </span>
            <select
              className="select stepper-select"
              value={settings.importLimit ?? 2}
              onChange={(e) => onUpdateSettings({ importLimit: Number(e.target.value) })}
            >
              <option value={0}>0 (No imports)</option>
              <option value={1}>1 import</option>
              <option value={2}>2 imports (default)</option>
              <option value={3}>3 imports</option>
              <option value={4}>4 imports</option>
              <option value={5}>Unlimited</option>
            </select>
          </label>
        </div>
        <div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={settings.languageRamp ?? true}
              onChange={(e) => onUpdateSettings({ languageRamp: e.target.checked })}
            />
            <span>Language / comms ramp-up for new imports</span>
            <ChangedMark settings={settings} k="languageRamp" />
          </label>
          {toggle('Force trades (other teams can’t refuse)', 'forceTrades')}
          {toggle("Owner can't fire you", 'disableFiring')}
          {toggle('No-penalty releases', 'noReleasePenalty')}
          {toggle('Spectator mode (AI controls all teams)', 'spectatorMode')}
          <label className="check-row">
            <input
              type="checkbox"
              checked={Boolean(settings.toughRivals)}
              onChange={(e) => onUpdateSettings({ toughRivals: e.target.checked })}
            />
            <span>Competitive rivals (harder trades and free agency)</span>
          </label>
        </div>
      </div>
    </>
  );
};

/* ---------- Player growth ---------- */

const GrowthSection: React.FC<{
  state: LeagueState;
  onUpdateSettings: GodModeViewProps['onUpdateSettings'];
  notify: Notify;
}> = ({ state, onUpdateSettings, notify }) => {
  const { settings } = state;
  const dial = (
    label: string,
    help: string,
    k: (typeof GROWTH_KEYS)[number],
    min: number,
    max: number,
    step: number
  ) => (
    <div className="card">
      <Stepper
        label={label}
        help={help}
        value={settings[k]}
        min={min}
        max={max}
        step={step}
        suffix="x"
        picks={[0.5, 1, 1.5, 2]}
        onChange={(v) => onUpdateSettings({ [k]: v })}
        mark={<ChangedMark settings={settings} k={k} />}
      />
    </div>
  );

  return (
    <>
      <SectionHead title="Player growth">
        <button
          type="button"
          className="btn"
          disabled={changedSettings(settings, GROWTH_KEYS).length === 0}
          onClick={() => {
            onUpdateSettings(defaultsPatch(GROWTH_KEYS));
            notify({ ok: true, text: 'Player growth is back to 1x.' });
          }}
        >
          Set to default
        </button>
      </SectionHead>
      {state.world === 'fixed' && (
        <p className="preview-sub">This league has fixed careers, so these have no effect.</p>
      )}
      {dial(
        'Progression',
        'Higher means bigger offseason rating gains and smaller losses. POT still limits gains.',
        'progressionMultiplier',
        0.5,
        2.5,
        0.05
      )}
      {dial(
        'Regression cushion',
        'For players 26 and older: higher means a good season does more to prevent a down year.',
        'regressionCushionMultiplier',
        0.5,
        2.5,
        0.05
      )}
      {dial(
        'POT breakthroughs',
        'Higher means a better offseason chance that a player’s POT goes up.',
        'breakthroughRate',
        0,
        3,
        0.1
      )}
    </>
  );
};

/* ---------- Players ---------- */

const Block: React.FC<{
  title: string;
  icon: typeof Search;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, icon: Icon, open, onToggle, children }) => (
  <div className="card god-block">
    <button type="button" className="god-block-head" aria-expanded={open} onClick={onToggle}>
      <Icon size={16} />
      <span>{title}</span>
      {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
    </button>
    {open && <div className="god-block-body">{children}</div>}
  </div>
);

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <label className="stack" style={{ gap: 4 }}>
    <span className="kpi-label">{label}</span>
    {children}
  </label>
);

const RESULT_LIMIT = 30;

const NEW_PLAYERS = {
  count: 15,
  role: 'ANY' as Role | 'ANY',
  region: 'ANY' as Region | 'ANY',
  archetype: 'ANY' as PlayerArchetype | 'ANY',
  minAge: 17,
  maxAge: 25,
  minOvr: 42,
  maxOvr: 65,
  minPot: 54,
  maxPot: 80,
};

const NEW_RELEASE = {
  tid: 'ALL' as number | 'ALL',
  role: 'ANY' as Role | 'ANY',
  maxOvr: '',
  minAge: '',
  minSalary: '',
  noPenalty: true,
};

const optionalNumber = (text: string): number | undefined =>
  text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : undefined;

function playerTeamLabel(state: LeagueState, p: Player): string {
  if (p.tid >= 0) return state.teams.find((t) => t.tid === p.tid)?.abbrev ?? '';
  if (p.tid === -4) return 'Abroad';
  return p.tid === -3 ? 'Academy' : 'Free agent';
}

const PlayersSection: React.FC<{
  state: LeagueState;
  onOpenPlayer: GodModeViewProps['onOpenPlayer'];
  onBulkAddFreeAgents: GodModeViewProps['onBulkAddFreeAgents'];
  onBulkRelease: GodModeViewProps['onBulkRelease'];
  notify: Notify;
}> = ({ state, onOpenPlayer, onBulkAddFreeAgents, onBulkRelease, notify }) => {
  const [block, setBlock] = useState<BlockId | null>(() => readNav().godBlock ?? null);
  const [query, setQuery] = useState(() => readNav().godQuery ?? '');
  const [fa, setFa] = useState(NEW_PLAYERS);
  const [rel, setRel] = useState(NEW_RELEASE);
  const dirty =
    query !== '' ||
    JSON.stringify(fa) !== JSON.stringify(NEW_PLAYERS) ||
    JSON.stringify(rel) !== JSON.stringify(NEW_RELEASE);

  const toggle = (id: BlockId) => {
    const next = block === id ? null : id;
    writeNav({ godBlock: next });
    setBlock(next);
  };

  const q = query.trim().toLowerCase();
  const matches = state.players
    .filter((p) => {
      if (p.tid === -2) return false;
      // Before a search, show your own squad
      if (!q) return p.tid === state.userTid;
      const team = state.teams.find((t) => t.tid === p.tid);
      return [p.ign, `${p.firstName} ${p.lastName}`, team?.name, playerTeamLabel(state, p), p.role, p.tid === -1 ? 'fa' : '']
        .some((text) => text?.toLowerCase().includes(q));
    })
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr);

  const filter: ReleaseFilter = {
    tid: rel.tid,
    role: rel.role,
    maxOvr: optionalNumber(rel.maxOvr),
    minAge: optionalNumber(rel.minAge),
    minSalary: optionalNumber(rel.minSalary),
    noPenalty: rel.noPenalty,
  };
  const filtered = hasReleaseFilter(filter);
  const targets = filtered ? releaseTargets(state.players, filter) : [];

  const faNumber = (label: string, k: 'count' | 'minAge' | 'maxAge' | 'minOvr' | 'maxOvr' | 'minPot' | 'maxPot') => (
    <Field label={label}>
      <input
        type="number"
        inputMode="numeric"
        className="input"
        min={1}
        value={fa[k]}
        onChange={(e) => setFa({ ...fa, [k]: Number(e.target.value) })}
      />
    </Field>
  );

  const relNumber = (label: string, k: 'maxOvr' | 'minAge' | 'minSalary', example: string) => (
    <Field label={label}>
      <input
        type="number"
        inputMode="numeric"
        className="input"
        placeholder={`e.g. ${example}`}
        value={rel[k]}
        onChange={(e) => setRel({ ...rel, [k]: e.target.value })}
      />
    </Field>
  );

  return (
    <>
      <SectionHead title="Players">
        <button
          type="button"
          className="btn"
          disabled={!dirty}
          onClick={() => {
            setQuery('');
            writeNav({ godQuery: '' });
            setFa(NEW_PLAYERS);
            setRel(NEW_RELEASE);
          }}
        >
          Clear forms
        </button>
      </SectionHead>

      <Block title="Find a player to edit" icon={Search} open={block === 'find'} onToggle={() => toggle('find')}>
        <input
          type="search"
          className="input"
          placeholder="Name or team"
          aria-label="Search players by name or team"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="preview-sub" style={{ margin: 0 }}>
          {q ? `${matches.length} found` : 'Your squad. Search to find anyone else.'}
        </p>
        <ul className="god-results">
          {matches.slice(0, RESULT_LIMIT).map((p) => (
            <li key={p.pid}>
              <button
                type="button"
                className="god-result"
                onClick={() => {
                  writeNav({ godQuery: query });
                  onOpenPlayer(p.pid);
                }}
              >
                <strong>{p.ign}</strong>
                <span>
                  {p.role} · {playerTeamLabel(state, p)} · {p.ratings.ovr} OVR
                </span>
                <ChevronRight size={16} />
              </button>
            </li>
          ))}
        </ul>
        {matches.length > RESULT_LIMIT && (
          <p className="preview-sub" style={{ margin: 0 }}>
            And {matches.length - RESULT_LIMIT} more. Type more to narrow it down.
          </p>
        )}
      </Block>

      <Block title="Bulk add free agents" icon={UserPlus} open={block === 'add'} onToggle={() => toggle('add')}>
        <div className="grid-4">
          {faNumber('How many (1–200)', 'count')}
          <Field label="Role">
            <select className="select" value={fa.role} onChange={(e) => setFa({ ...fa, role: e.target.value as Role | 'ANY' })}>
              <option value="ANY">Any (balanced)</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Region">
            <select className="select" value={fa.region} onChange={(e) => setFa({ ...fa, region: e.target.value as Region | 'ANY' })}>
              <option value="ANY">Any region</option>
              {ALL_REGIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Archetype">
            <select
              className="select"
              value={fa.archetype}
              onChange={(e) => setFa({ ...fa, archetype: e.target.value as PlayerArchetype | 'ANY' })}
            >
              <option value="ANY">Any archetype</option>
              {ALL_ARCHETYPES.map((a) => (
                <option key={a} value={a}>
                  {ARCHETYPE_LABELS[a]}
                </option>
              ))}
            </select>
          </Field>
          {faNumber('Min age', 'minAge')}
          {faNumber('Max age', 'maxAge')}
          {faNumber('Min OVR', 'minOvr')}
          {faNumber('Max OVR', 'maxOvr')}
          {faNumber('Min POT', 'minPot')}
          {faNumber('Max POT', 'maxPot')}
        </div>
        <p className="preview-sub" style={{ margin: 0 }}>
          OVR and POT can go above 100.
        </p>
        <button
          type="button"
          className="btn btn-god"
          onClick={() => {
            const count = Math.max(1, Math.min(200, Math.round(fa.count || 1)));
            onBulkAddFreeAgents({ ...fa, count });
            notify({
              ok: true,
              text: `Generated ${count} free agent${count === 1 ? '' : 's'} (${fa.minOvr}–${fa.maxOvr} OVR).`,
            });
          }}
        >
          <UserPlus size={15} />
          Generate Free Agents
        </button>
      </Block>

      <Block title="Bulk release" icon={Trash2} open={block === 'release'} onToggle={() => toggle('release')}>
        <div className="grid-2">
          <Field label="Team">
            <select
              className="select"
              value={String(rel.tid)}
              onChange={(e) => setRel({ ...rel, tid: e.target.value === 'ALL' ? 'ALL' : Number(e.target.value) })}
            >
              <option value="ALL">All teams</option>
              {state.teams.map((t) => (
                <option key={t.tid} value={t.tid}>
                  {t.name} ({t.abbrev})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Role">
            <select className="select" value={rel.role} onChange={(e) => setRel({ ...rel, role: e.target.value as Role | 'ANY' })}>
              <option value="ANY">Any role</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Field>
          {relNumber('OVR at most', 'maxOvr', '55')}
          {relNumber('Age at least', 'minAge', '27')}
          {relNumber('Salary at least ($K)', 'minSalary', '400')}
        </div>
        <label className="check-row">
          <input type="checkbox" checked={rel.noPenalty} onChange={(e) => setRel({ ...rel, noPenalty: e.target.checked })} />
          <span>No cap or cash penalty</span>
        </label>

        {!filtered ? (
          <p className="preview-sub" style={{ margin: 0 }}>
            Choose at least one filter first.
          </p>
        ) : targets.length === 0 ? (
          <p className="preview-sub" style={{ margin: 0 }}>
            No rostered players match.
          </p>
        ) : (
          <div className="god-release-list">
            <strong>Will release {targets.length}:</strong>
            <ul>
              {targets.slice(0, 10).map((p) => (
                <li key={p.pid}>
                  {p.ign} ({p.role} · {playerTeamLabel(state, p)} · {p.ratings.ovr} OVR)
                </li>
              ))}
            </ul>
            {targets.length > 10 && <span>and {targets.length - 10} more</span>}
          </div>
        )}

        <ConfirmButton
          className="btn-danger"
          label={`Release matching players (${targets.length})`}
          confirmLabel={`Tap again to release ${targets.length}`}
          what={`${JSON.stringify(filter)} ${targets.map((p) => p.pid).join()}`}
          disabled={targets.length === 0}
          onConfirm={() => {
            const released = onBulkRelease(filter);
            notify({
              ok: true,
              text: `Released ${released} player${released === 1 ? '' : 's'} to free agency${filter.noPenalty ? ' (no penalty)' : ''}.`,
            });
          }}
        />
      </Block>
    </>
  );
};

/* ---------- Teams ---------- */

const TeamsSection: React.FC<{
  state: LeagueState;
  onEditTeam: GodModeViewProps['onEditTeam'];
  onSwitchTeam: GodModeViewProps['onSwitchTeam'];
  notify: Notify;
}> = ({ state, onEditTeam, onSwitchTeam, notify }) => {
  const [switchTid, setSwitchTid] = useState<number>(state.userTid);
  const [tid, setTid] = useState<number>(() => (state.teams.find((t) => t.tid === state.userTid) ?? state.teams[0]).tid);
  const team = state.teams.find((t) => t.tid === tid) ?? state.teams[0];

  const formOf = (t: typeof team) => ({
    city: t.city ?? '',
    mascot: t.mascot ?? '',
    name: t.name,
    abbrev: t.abbrev,
    color: t.color,
    secondaryColor: t.secondaryColor ?? '#1e293b',
    icon: (t.icon ?? 'storm') as TeamIconId,
    cash: t.cash,
    hype: t.hype,
  });
  const [form, setForm] = useState(() => formOf(team));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  // Cash and hype change as the league sims, so don't let a later save restore old values
  useEffect(() => set({ cash: team.cash }), [team.cash, tid]);
  useEffect(() => set({ hype: team.hype }), [team.hype, tid]);

  const preset = teamPreset(team, state.teams);
  const savedChanges = changedBranding(team, preset);
  const changed = new Set([...savedChanges, ...changedBranding(form, preset)]);
  const mark = (k: Parameters<typeof changed.has>[0]) =>
    changed.has(k) ? <span className="changed-mark">Changed</span> : null;

  const text = (label: string, k: 'city' | 'mascot' | 'name' | 'abbrev', onChange: (v: string) => void, maxLength?: number) => (
    <label className="stack" style={{ gap: 4 }}>
      <span className="kpi-label">
        {label} {mark(k)}
      </span>
      <input type="text" className="input" maxLength={maxLength} value={form[k]} onChange={(e) => onChange(e.target.value)} />
    </label>
  );

  const colour = (label: string, k: 'color' | 'secondaryColor') => (
    <div className="stack" style={{ gap: 4 }}>
      <span className="kpi-label">
        {label} {mark(k)}
      </span>
      <div style={{ display: 'flex', gap: 6 }}>
        <input type="color" className="god-colour" aria-label={`${label} picker`} value={form[k]} onChange={(e) => set({ [k]: e.target.value })} />
        <input type="text" className="input" aria-label={label} value={form[k]} onChange={(e) => set({ [k]: e.target.value })} style={{ flex: 1, minWidth: 0 }} />
      </div>
    </div>
  );

  const save = () => {
    if (!onEditTeam) return;
    const name = form.name.trim() || [form.city.trim(), form.mascot.trim()].filter(Boolean).join(' ') || 'Franchise';
    onEditTeam(tid, {
      city: form.city.trim(),
      mascot: form.mascot.trim(),
      name,
      abbrev: form.abbrev.trim().toUpperCase().slice(0, 5) || 'TM',
      color: form.color,
      secondaryColor: form.secondaryColor,
      icon: form.icon,
      cash: Math.max(0, Math.round(form.cash || 0)),
      hype: Math.max(0, Math.min(1, Number(form.hype) || 0)),
    });
    notify({ ok: true, text: `Saved ${name}.` });
  };

  return (
    <>
      <SectionHead title="Teams">
        <ConfirmButton
          label="Set to default"
          confirmLabel={`Tap again to restore the original ${preset?.name}`}
          what={`${tid} ${[...changed].join()}`}
          disabled={!onEditTeam || changed.size === 0}
          onConfirm={() => {
            if (!preset || !onEditTeam) return;
            onEditTeam(tid, preset);
            set(preset);
            notify({ ok: true, text: `Restored ${preset.name}. Cash and hype are unchanged.` });
          }}
        />
      </SectionHead>

      <div className="card stack" style={{ gap: 12 }}>
        <div className="card-title" style={{ margin: 0 }}>
          <span>Franchise editor</span>
          <TeamLogo abbrev={form.abbrev || 'TM'} color={form.color} secondaryColor={form.secondaryColor} icon={form.icon} size={32} />
        </div>
        <label className="stack" style={{ gap: 4 }}>
          <span className="kpi-label">Team</span>
          <select
            className="select"
            value={tid}
            onChange={(e) => {
              const next = state.teams.find((t) => t.tid === Number(e.target.value));
              if (!next) return;
              setTid(next.tid);
              setForm(formOf(next));
            }}
          >
            {state.teams.map((t) => (
              <option key={t.tid} value={t.tid}>
                {t.name} ({t.abbrev}) — ${t.cash}K · Hype {Math.round(t.hype * 100)}%
              </option>
            ))}
          </select>
        </label>
        {!preset && (
          <p className="preview-sub" style={{ margin: 0 }}>
            This club has no original look to restore.
          </p>
        )}
        <div className="grid-2">
          {text('City', 'city', (city) =>
            set({ city, ...(form.mascot.trim() && { name: `${city.trim()} ${form.mascot.trim()}`.trim() }) })
          )}
          {text('Mascot', 'mascot', (mascot) =>
            set({ mascot, ...(form.city.trim() && { name: `${form.city.trim()} ${mascot.trim()}`.trim() }) })
          )}
          {text('Full name', 'name', (name) => set({ name }))}
          {text('Short name (2–5)', 'abbrev', (abbrev) => set({ abbrev: abbrev.toUpperCase() }), 5)}
          <label className="stack" style={{ gap: 4 }}>
            <span className="kpi-label">Crest {mark('icon')}</span>
            <select className="select" value={form.icon} onChange={(e) => set({ icon: e.target.value as TeamIconId })}>
              {(Object.keys(TEAM_ICON_LABELS) as TeamIconId[]).map((ic) => (
                <option key={ic} value={ic}>
                  {TEAM_ICON_LABELS[ic]}
                </option>
              ))}
            </select>
          </label>
          <label className="stack" style={{ gap: 4 }}>
            <span className="kpi-label">Cash ($K)</span>
            <input type="number" inputMode="numeric" className="input" min={0} step={50} value={form.cash} onChange={(e) => set({ cash: Number(e.target.value) })} />
          </label>
          {colour('Primary colour', 'color')}
          {colour('Secondary colour', 'secondaryColor')}
          <Stepper
            label="Fan hype"
            value={form.hype}
            min={0}
            max={1}
            step={0.05}
            typedStep={0.01}
            scale={100}
            suffix="%"
            picks={[0.25, 0.5, 0.75, 1]}
            onChange={(hype) => set({ hype })}
          />
        </div>
        <button type="button" className="btn btn-god" disabled={!onEditTeam} onClick={save}>
          <Save size={15} />
          Save team
        </button>
      </div>

      <div className="card stack" style={{ gap: 10 }}>
        <div className="card-title" style={{ margin: 0 }}>
          Switch team
        </div>
        <div className="row-wrap">
          <select className="select" aria-label="Team to control" value={switchTid} onChange={(e) => setSwitchTid(Number(e.target.value))} style={{ flex: '1 1 180px' }}>
            {state.teams.map((t) => (
              <option key={t.tid} value={t.tid}>
                {t.name} ({t.abbrev}) — {t.wins}-{t.losses}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-primary"
            disabled={switchTid === state.userTid}
            onClick={() => {
              onSwitchTeam(switchTid);
              const name = state.teams.find((t) => t.tid === switchTid)?.name ?? 'selected team';
              notify({ ok: true, text: `You now run ${name}.` });
            }}
          >
            Switch Team
          </button>
        </div>
      </div>
    </>
  );
};

/* ---------- Simulation ---------- */

const SimulationSection: React.FC<{
  season: number;
  onAutoPlaySeasons: GodModeViewProps['onAutoPlaySeasons'];
  storyTools: React.ReactNode;
  notify: Notify;
}> = ({ season, onAutoPlaySeasons, storyTools, notify }) => {
  const [confirm, setConfirm] = useState<number | null>(null);
  return (
    <>
      <SectionHead title="Simulation">
        <span className="badge god-badge">Season {season}</span>
      </SectionHead>
      <div className="card stack" style={{ gap: 10 }}>
        <div className="card-title" style={{ margin: 0 }}>
          Auto-play seasons
        </div>
        <p className="preview-sub" style={{ margin: 0 }}>
          Plays whole years for you, offseasons included. The AI runs your team meanwhile, so it
          may sign and release players.
        </p>
        {confirm === null ? (
          <div className="grid-4">
            {[1, 3, 5, 10].map((n) => (
              <button key={n} type="button" className="btn btn-god" disabled={!onAutoPlaySeasons} onClick={() => setConfirm(n)}>
                {n} season{n > 1 ? 's' : ''}
              </button>
            ))}
          </div>
        ) : (
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setConfirm(null);
                if (!onAutoPlaySeasons) return;
                onAutoPlaySeasons(confirm);
                notify({ ok: true, text: `Auto-played ${confirm} full season${confirm > 1 ? 's' : ''}!` });
              }}
            >
              Confirm: let the AI play {confirm} season{confirm > 1 ? 's' : ''}
            </button>
            <button type="button" className="btn" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <span className="preview-sub">This can&apos;t be undone.</span>
          </div>
        )}
      </div>
      {storyTools}
    </>
  );
};

/* ---------- Page ---------- */

export function GodModeView({
  state,
  onUpdateSettings,
  onBulkAddFreeAgents,
  onBulkRelease,
  onOpenPlayer,
  onSwitchTeam,
  storyTools,
  onEditTeam,
  onAutoPlaySeasons,
}: GodModeViewProps) {
  const { settings } = state;
  const isGod = settings.enabled;
  const [section, setSection] = useState<SectionId | null>(() => readNav().godSection ?? null);
  const [banner, setBanner] = useState<Flash | null>(null);
  // Wide screens show the list and a section side by side, so one is always showing
  const shown = section ?? 'rules';

  useEffect(() => {
    const onPop = () => {
      setSection(readNav().godSection ?? null);
      setBanner(null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openSection = (id: SectionId) => {
    // Only a phone adds a history step, so that Back returns to the list
    const push = window.matchMedia('(max-width: 960px)').matches && !readNav().godSection;
    writeNav({ godSection: id, ...(push && { godPushed: true }) }, push);
    setSection(id);
    setBanner(null);
    scrollToTop();
  };

  const back = () => {
    if (readNav().godPushed) {
      window.history.back();
      return;
    }
    writeNav({ godSection: null });
    setSection(null);
  };

  const teamsChanged = state.teams.filter(
    (t) => changedBranding(t, teamPreset(t, state.teams)).length > 0
  ).length;
  const changes: Partial<Record<SectionId, string>> = {};
  const rules = changedSettings(settings, RULE_KEYS).length;
  const growth = changedSettings(settings, GROWTH_KEYS).length;
  if (rules) changes.rules = `${rules} changed`;
  if (growth) changes.growth = `${growth} changed`;
  if (teamsChanged) changes.teams = `${teamsChanged} changed`;

  return (
    <div className="stack">
      <div className={`page-header ${section ? 'god-title-hidden' : ''}`}>
        <div>
          <h1 className="page-title">God Mode</h1>
          <p className="page-subtitle">Change the rules, the players and the teams.</p>
        </div>
      </div>

      <div className={`god-layout ${section ? 'open' : ''}`}>
        <div className="stack god-list">
          <div className="card god-card">
            <label className="check-row god-enable">
              <input
                type="checkbox"
                checked={isGod}
                onChange={(e) => {
                  onUpdateSettings({ enabled: e.target.checked });
                  setBanner({ ok: true, text: e.target.checked ? 'God Mode enabled!' : 'God Mode disabled.' });
                }}
              />
              <Sparkles size={18} color="var(--god-purple)" />
              <strong>Enable God Mode</strong>
              <span className={`badge ${isGod ? 'god-badge' : 'archetype-badge'}`}>{isGod ? 'ON' : 'OFF'}</span>
            </label>
            <p className="preview-sub" style={{ margin: 0 }}>
              Ratings above 100, and more.
              {settings.godModeInPast && !isGod && ' Used earlier in this save.'}
            </p>
          </div>
          {/* The list is where the switch is used on a phone, so its message shows here too */}
          {!section && (
            <div className="god-list-flash">
              <FlashBanner flash={banner} onDismiss={() => setBanner(null)} />
            </div>
          )}
          <nav className="card god-nav" aria-label="God Mode sections">
            {SECTIONS.map(({ id, label, note, icon: Icon }) => (
              <button
                key={id}
                type="button"
                className={shown === id ? 'active' : ''}
                aria-current={shown === id ? 'page' : undefined}
                onClick={() => openSection(id)}
              >
                <Icon size={18} />
                <span className="god-nav-text">
                  <strong>{label}</strong>
                  <span>{note}</span>
                </span>
                {changes[id] && <span className="changed-mark">{changes[id]}</span>}
                <ChevronRight size={16} />
              </button>
            ))}
          </nav>
        </div>

        <div className="stack god-panel">
          <button type="button" className="btn god-back" onClick={back}>
            <ChevronLeft size={16} />
            Back
          </button>
          <FlashBanner flash={banner} onDismiss={() => setBanner(null)} />
          {shown === 'rules' && (
            <RulesSection settings={settings} onUpdateSettings={onUpdateSettings} notify={setBanner} />
          )}
          {shown === 'growth' && (
            <GrowthSection state={state} onUpdateSettings={onUpdateSettings} notify={setBanner} />
          )}
          {shown === 'players' && (
            <PlayersSection
              state={state}
              onOpenPlayer={onOpenPlayer}
              onBulkAddFreeAgents={onBulkAddFreeAgents}
              onBulkRelease={onBulkRelease}
              notify={setBanner}
            />
          )}
          {shown === 'teams' && (
            <TeamsSection state={state} onEditTeam={onEditTeam} onSwitchTeam={onSwitchTeam} notify={setBanner} />
          )}
          {shown === 'simulation' && (
            <SimulationSection
              season={state.season}
              onAutoPlaySeasons={onAutoPlaySeasons}
              storyTools={storyTools}
              notify={setBanner}
            />
          )}
        </div>
      </div>
    </div>
  );
}
