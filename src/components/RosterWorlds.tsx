import React, { useMemo, useState } from 'react';
import { SeasonPicker, Section, Table, Tiles } from './report/parts';
import { hasPicks, MAX_ROSTERS, seasonOver } from '../engine/rosterLock';
import { canPick, clearRoster, planRoster, RosterSlotPlan, setRosterPick } from '../engine/rosterWorlds';
import { importCap, isResident, UNLIMITED_IMPORTS } from '../engine/imports';
import { LeagueState, Player, Role, ROLE_LABELS, RosterSeason, WhatIfRoster } from '../types';

interface Props {
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
  onSelectPlayer: (pid: number) => void;
}

const IDS = Array.from({ length: MAX_ROSTERS }, (_, i) => i + 1);

const averageOvr = (players: (Player | undefined)[]) => {
  const five = players.filter((p): p is Player => Boolean(p));
  return five.length > 0 ? Math.round(five.reduce((sum, p) => sum + p.ratings.ovr, 0) / five.length) : 0;
};

/** The season a change made now would first be played in. */
const nextSeason = (state: LeagueState) => (state.phase === 'PRESEASON' ? state.season : state.season + 1);

export const RosterWorlds: React.FC<Props> = ({ state, onChange, onSelectPlayer }) => {
  const [id, setId] = useState(1);
  const roster: WhatIfRoster = state.whatIfRosters?.find((r) => r.id === id) ?? { id, picks: {}, seasons: [] };
  return (
    <>
      <p className="preview-sub" style={{ margin: 0 }}>
        Pick up to {MAX_ROSTERS} fives. Each season, another you fields each one in a copy of the league where every other club
        starts with its real roster. Borrow a club’s player and they get yours for that role.
      </p>
      <div className="world-switch roster-switch" role="group" aria-label="Which roster">
        {IDS.map((n) => {
          const used = state.whatIfRosters?.some((r) => r.id === n && hasPicks(r));
          return (
            <button key={n} type="button" className={`btn ${n === id ? 'other' : ''}`} aria-pressed={n === id} onClick={() => setId(n)}>
              Roster {n}
              {used ? ' ●' : ''}
            </button>
          );
        })}
      </div>
      <Picker state={state} roster={roster} onChange={onChange} />
      <Results state={state} roster={roster} onSelectPlayer={onSelectPlayer} />
    </>
  );
};

const Picker: React.FC<Pick<Props, 'state' | 'onChange'> & { roster: WhatIfRoster }> = ({ state, roster, onChange }) => {
  const plan = planRoster(state, roster.picks);
  // Sorting every player for five menus is only worth doing when the league changes
  const groups = useMemo(() => {
    const clubs = [...state.teams].sort(
      (a, b) => Number(b.tid === state.userTid) - Number(a.tid === state.userTid) || a.name.localeCompare(b.name)
    );
    return [
      ...clubs.map((t) => ({ tid: t.tid, label: t.tid === state.userTid ? 'Your squad' : t.name })),
      { tid: -1, label: 'Free agents' },
    ];
  }, [state.teams, state.userTid]);
  const playing = roster.locked && !seasonOver(state, roster.locked.season) ? roster.locked : undefined;
  const changed = playing && JSON.stringify(playing.picks) !== JSON.stringify(roster.picks);

  return (
    <div className="card">
      {plan.map((slot) => (
        <SlotPick
          key={slot.role}
          state={state}
          slot={slot}
          groups={groups}
          picked={roster.picks[slot.role]}
          onPick={(pid) => onChange((s) => setRosterPick(s, roster.id, slot.role, pid))}
        />
      ))}
      <div className="row-wrap" style={{ justifyContent: 'space-between', gap: 8, marginTop: 10 }}>
        <span>
          Average OVR <strong>{averageOvr(plan.map((s) => s.player))}</strong>
          <span className="preview-sub"> · yours {averageOvr(plan.map((s) => s.own))}</span>
        </span>
        {hasPicks(roster) && (
          <button type="button" className="btn btn-sm" onClick={() => onChange((s) => clearRoster(s, roster.id))}>
            Clear roster {roster.id}
          </button>
        )}
      </div>
      <p className="preview-sub" style={{ margin: '8px 0 0' }}>
        {playing
          ? `Season ${playing.season} is being played there with the picks it started with.${
              changed ? ` Your changes count from season ${nextSeason(state)}.` : ' You can read it when your own is over.'
            }`
          : hasPicks(roster)
            ? `Locks in when season ${nextSeason(state)} starts. You can read it when your own season is over.`
            : 'Pick at least one player to have this roster played.'}{' '}
        Your coaches run it, and money and the salary cap don’t apply there.
      </p>
    </div>
  );
};

const SlotPick: React.FC<{
  state: LeagueState;
  slot: RosterSlotPlan;
  groups: { tid: number; label: string }[];
  picked: number | undefined;
  onPick: (pid: number | undefined) => void;
}> = ({ state, slot, groups, picked, onPick }) => {
  const { role, own, from } = slot;
  const options = state.players
    .filter((p) => canPick(p, role) && p.pid !== own?.pid)
    .sort((a, b) => b.ratings.ovr - a.ratings.ovr);
  const chosen = picked === undefined ? undefined : state.players.find((p) => p.pid === picked);
  const team = state.teams.find((t) => t.tid === state.userTid)!;
  // Said in the menu, so a pick over the limit doesn't come as a surprise
  const mark = (p: Player) =>
    importCap(state) < UNLIMITED_IMPORTS && !isResident(p.tid === team.tid ? p : { ...p, tid: team.tid, yearsWithTeam: 0 }, team)
      ? ' · import'
      : '';
  const club = from === undefined ? undefined : state.teams.find((t) => t.tid === from);
  const stands = slot.player ? slot.player.ign : 'an open slot';
  const note =
    slot.blocked === 'gone'
      ? `${chosen?.ign ?? 'That player'} can’t be picked now, so ${stands} plays.`
      : slot.blocked === 'import'
        ? `${chosen?.ign} would break the limit of ${importCap(state)} imports, so ${stands} plays.`
        : club
          ? own
            ? `${club.abbrev} gets your ${own.ign}.`
            : `Borrowed from ${club.abbrev}.`
          : chosen && chosen.pid === own?.pid
            ? `${chosen.ign} is your own starter now.`
            : undefined;
  return (
    <div className="roster-slot">
      <label htmlFor={`roster-${role}`} className="kpi-label">
        {ROLE_LABELS[role as Role]}
      </label>
      <select
        id={`roster-${role}`}
        className="select"
        value={chosen && chosen.pid !== own?.pid && options.some((p) => p.pid === chosen.pid) ? chosen.pid : ''}
        onChange={(e) => onPick(e.target.value === '' ? undefined : Number(e.target.value))}
      >
        <option value="">{own ? `Your starter: ${own.ign} · ${own.ratings.ovr}${mark(own)}` : 'Your starter (open now)'}</option>
        {groups.map((g) => {
          const mine = options.filter((p) => p.tid === g.tid);
          return mine.length === 0 ? null : (
            <optgroup key={g.tid} label={g.label}>
              {mine.map((p) => (
                <option key={p.pid} value={p.pid}>
                  {p.ign} · {p.ratings.ovr}
                  {mark(p)}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
      {note && <p className={`roster-note${slot.blocked ? ' blocked' : ''}`}>{note}</p>}
    </div>
  );
};

/** The user's own record in a season, read from the league. */
const ownRecord = (state: LeagueState, tid: number, season: number) =>
  state.teams.find((t) => t.tid === tid)?.history.find((h) => h.season === season);

const Results: React.FC<Pick<Props, 'state' | 'onSelectPlayer'> & { roster: WhatIfRoster }> = ({ state, roster, onSelectPlayer }) => {
  const [picked, setPicked] = useState<number>();
  const shown = (r: WhatIfRoster) => r.seasons.filter((s) => seasonOver(state, s.season));
  const played = (state.whatIfRosters ?? []).filter((r) => shown(r).length > 0);
  if (played.length === 0) return null;
  const seasons = [...new Set(played.flatMap((r) => shown(r).map((s) => s.season)))].sort((a, b) => b - a);
  const line = (x?: { wins: number; losses: number }, result?: string) =>
    x ? (
      <>
        <strong>
          {x.wins}–{x.losses}
        </strong>
        <div className="preview-sub">{result}</div>
      </>
    ) : (
      '—'
    );
  const mine = shown(roster);
  const year: RosterSeason | undefined = mine.find((s) => s.season === picked) ?? mine[mine.length - 1];
  const team = (tid?: number) => state.teams.find((t) => t.tid === tid);

  return (
    <>
      <Section id="rw-compare" title="Season by season" sub="Your season next to each roster’s.">
        <Table
          head={['Season', 'You', ...played.map((r) => `Roster ${r.id}`)]}
          rows={seasons.map((season) => {
            const tid = played.flatMap((r) => r.seasons).find((s) => s.season === season)!.tid;
            const own = ownRecord(state, tid, season);
            return {
              key: season,
              cells: [
                season,
                line(own, own?.playoffResult),
                ...played.map((r) => {
                  const s = shown(r).find((x) => x.season === season);
                  return line(s, s?.result);
                }),
              ],
            };
          })}
        />
      </Section>
      {year && (
        <Section id="rw-season" title={`Roster ${roster.id}, season ${year.season}`}>
          <SeasonPicker seasons={mine.map((s) => s.season).reverse()} season={year.season} onPick={setPicked} />
          <Tiles
            tiles={[
              ['Record', `${year.wins}–${year.losses}`],
              ['Finish', year.result],
              ['League champion', team(year.championTid)?.abbrev ?? '—', team(year.championTid)?.name],
              ['World champion', year.worldsChampion ?? '—'],
              ['MVP', year.mvp?.ign ?? '—', year.mvp && team(year.mvp.tid)?.abbrev],
            ]}
          />
          <Table
            head={['Player', 'From', 'OVR', 'Games', 'KDA']}
            text={[1]}
            rows={year.lineup.map((p) => ({
              key: p.pid,
              mine: p.from !== undefined,
              cells: [
                <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                  {p.ign}
                </button>,
                p.from === undefined ? 'You' : (team(p.from)?.abbrev ?? '—'),
                p.ovr,
                p.gp,
                p.kda,
              ],
            }))}
          />
          <details className="card fold">
            <summary>
              <strong>Standings there</strong>
            </summary>
            <Table
              head={['Club', 'W', 'L']}
              rows={year.table.map((t) => ({
                key: t.tid,
                mine: t.tid === year.tid,
                cells: [`${team(t.tid)?.name ?? '?'}${t.tid === year.championTid ? ' 🏆' : ''}`, t.wins, t.losses],
              }))}
            />
          </details>
          <p className="preview-sub" style={{ margin: 0 }}>
            One season holds plenty of luck, so don’t put it all down to the roster.
          </p>
        </Section>
      )}
    </>
  );
};
