import { CompactTable } from '../components/CompactTable';
import { PlayerChip } from '../components/PlayerChip';
import { useNarrow } from '../utils/useNarrow';
import { Who } from '../components/story/Who';
import React, { useState } from 'react';
import { RaisedRookies } from '../components/RaisedRookies';
import { RegionPill } from '../components/RegionPill';
import { ACADEMY_SIZE, academySalary, getAcademy, getProspects } from '../engine/academy';
import { availableRookies, holdoutChance, isDraftOpen, isYouthRound, rookieSalary, userPick } from '../engine/draft';
import { importsUnlimited, isResident } from '../engine/imports';
import { fitsCap } from '../engine/league';
import { ARCHETYPE_LABELS, LeagueState, Player, Role, ROLES } from '../types';
import { formatMoney, getRatingColor } from '../utils/format';
import { potMid, potText } from '../engine/scouting';
import { isUnseenProspect } from '../engine/origin';
import { styleName } from '../engine/playstyle';

interface Props {
  state: LeagueState;
  onDraft: (pid?: number) => void;
  onReleaseKid: (pid: number) => void;
  onSelectPlayer: (pid: number) => void;
}

type Sort = 'pot' | 'ovr' | 'age' | 'upgrade' | 'signs';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'pot', label: 'Highest POT' },
  { id: 'ovr', label: 'Highest OVR' },
  { id: 'upgrade', label: 'Closest to your starter' },
  { id: 'age', label: 'Youngest' },
  { id: 'signs', label: 'Least likely to refuse' },
];
const POT_FLOORS = [0, 55, 65, 75];

export const DraftView: React.FC<Props> = ({ state, onDraft, onReleaseKid, onSelectPlayer }) => {
  const [role, setRole] = useState<Role | 'ALL'>('ALL');
  const [sort, setSort] = useState<Sort>('pot');
  const [minPot, setMinPot] = useState(0);
  const [upgradesOnly, setUpgradesOnly] = useState(false);
  const narrow = useNarrow();
  const draft = state.draft;
  if (!draft) {
    return (
      <div className="stack">
        <h1 className="page-title">Draft</h1>
        <div className="card">The draft is held each offseason, when free agency opens.</div>
      </div>
    );
  }

  const open = isDraftOpen(state) && state.phase === 'FREE_AGENCY';
  const myTurn = open ? userPick(state) : undefined;
  const youth = isYouthRound(open ? draft.picks[draft.next] : undefined);
  const capFull = !fitsCap(state, state.userTid, youth ? academySalary(state) : rookieSalary(state));
  const academy = getAcademy(state, state.userTid);
  const academyFull = academy.length >= ACADEMY_SIZE;
  const blocked = capFull || (youth && academyFull);
  const teamById = new Map(state.teams.map((t) => [t.tid, t]));
  const userTeam = teamById.get(state.userTid);
  const unlimitedImports = importsUnlimited(state);
  const playerById = new Map(state.players.map((p) => [p.pid, p]));
  // Your own prospect goes on top, with no ratings, so the order gives nothing away
  const rookies = (youth ? getProspects(state) : availableRookies(state)).sort(
    (a, b) =>
      Number(isUnseenProspect(state, b)) - Number(isUnseenProspect(state, a)) ||
      potMid(state, b) - potMid(state, a) ||
      b.ratings.ovr - a.ratings.ovr
  );
  const starterFor = (p: Player) =>
    state.players.find((o) => o.tid === state.userTid && o.rosterSlot === ROLES.indexOf(p.role));
  const gap = (p: Player) => p.ratings.ovr - (starterFor(p)?.ratings.ovr ?? 0);
  const refusal = (p: Player) => holdoutChance(state, state.userTid, p);
  const order: Record<Sort, (a: Player, b: Player) => number> = {
    pot: () => 0,
    ovr: (a, b) => b.ratings.ovr - a.ratings.ovr,
    upgrade: (a, b) => gap(b) - gap(a),
    age: (a, b) => a.age - b.age,
    signs: (a, b) => refusal(a) - refusal(b),
  };
  // Your own prospect has no ratings to filter or sort by, so only the role applies to them
  const hidden = (p: Player) => isUnseenProspect(state, p);
  const shown = rookies
    .filter(
      (p) =>
        (role === 'ALL' || p.role === role) &&
        (hidden(p) || (potMid(state, p) >= minPot && (!upgradesOnly || gap(p) > 0)))
    )
    .sort((a, b) => Number(hidden(b)) - Number(hidden(a)) || (hidden(a) ? 0 : order[sort](a, b)));
  const filtered = role !== 'ALL' || minPot > 0 || upgradesOnly;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">Season {draft.season + 1} Draft</h1>
          <p className="page-subtitle">
            {myTurn
              ? `Your pick: number ${draft.next + 1}, ${youth ? 'round 2, for your academy' : 'round 1, for your roster'}.${capFull ? ' There isn’t the cash or cap room for their salary, so pass or clear space.' : ''}`
              : open
                ? 'Waiting for the other teams.'
                : 'The draft is over. Undrafted rookies are free agents.'}
          </p>
        </div>
        {myTurn && (
          <div className="row-wrap">
            <button type="button" className="btn btn-primary" disabled={blocked} onClick={() => onDraft((rookies.find((p) => !isUnseenProspect(state, p)) ?? rookies[0])?.pid)}>
              Draft best available
            </button>
            <button type="button" className="btn" onClick={() => onDraft()}>
              Pass
            </button>
          </div>
        )}
      </div>

      {myTurn && youth && (
        <div className="card">
          <p style={{ margin: 0 }}>
            These kids are 15 and 16. They train in your academy for {formatMoney(academySalary(state))} a season and can play from 17. Academy graduates earn homegrown residency for your club.
          </p>
          {academyFull && (
            <>
              <p style={{ margin: '8px 0' }}>
                <strong>Your academy is full.</strong> Release someone to make room, or pass.
              </p>
              <ul className="preview-list">
                {academy.map((p) => (
                  <li key={p.pid}>
                    <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                      {p.ign}
                    </button>
                    <Who player={p} />
                    <span className="preview-sub">
                      {p.role} · age {p.age} · {p.ratings.ovr} OVR · {potText(state, p)} POT
                    </span>
                    <button type="button" className="btn btn-sm" style={{ marginLeft: 'auto' }} onClick={() => onReleaseKid(p.pid)}>
                      Release
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <RaisedRookies state={state} onSelectPlayer={onSelectPlayer} thisSeasonOnly />

      {open && (
        <div className="card">
          <div className="row-wrap" role="group" aria-label="Role">
            {(['ALL', ...ROLES] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`btn btn-sm ${role === r ? 'btn-primary' : ''}`}
                aria-pressed={role === r}
                onClick={() => setRole(r)}
              >
                {r === 'ALL' ? 'All' : r} {r === 'ALL' ? rookies.length : rookies.filter((p) => p.role === r).length}
              </button>
            ))}
          </div>
          <div className="row-wrap" style={{ marginTop: 8, fontSize: 13 }}>
            <label>
              Sort{' '}
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {SORTS.filter((s) => !youth || s.id !== 'signs').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              POT{' '}
              <select value={minPot} onChange={(e) => setMinPot(Number(e.target.value))}>
                {POT_FLOORS.map((f) => (
                  <option key={f} value={f}>
                    {f ? `${f}+` : 'Any'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={upgradesOnly} onChange={(e) => setUpgradesOnly(e.target.checked)} /> Beats my
              starter now
            </label>
          </div>
          {filtered && (
            <p className="preview-sub" style={{ margin: '8px 0 0' }}>
              Showing {shown.length} of {rookies.length}.{' '}
              <button
                type="button"
                className="player-link"
                onClick={() => {
                  setRole('ALL');
                  setMinPot(0);
                  setUpgradesOnly(false);
                }}
              >
                Clear filters
              </button>
            </p>
          )}
        </div>
      )}

      {open && narrow && (
        <CompactTable
          rows={shown}
          id={(p) => p.pid}
          leadLabel={youth ? 'Kid' : 'Rookie'}
          onOpen={(p) => onSelectPlayer(p.pid)}
          count={40}
          sets={[
            {
              name: 'Ratings',
              columns: [
                { key: 'ovr', label: 'OVR', value: (p) => (hidden(p) ? 0 : p.ratings.ovr), show: (p) => (hidden(p) ? '?' : p.ratings.ovr), shade: 'high' as const },
                { key: 'pot', label: 'POT', value: (p) => (hidden(p) ? 0 : potMid(state, p)), show: (p) => (hidden(p) ? '?' : potText(state, p)), shade: 'high' as const },
                { key: 'mine', label: 'Yours', value: (p) => starterFor(p)?.ratings.ovr ?? 0, show: (p) => starterFor(p)?.ratings.ovr ?? '—', help: 'Your starter in that role' },
              ],
            },
            {
              name: 'Details',
              columns: [
                { key: 'age', label: 'Age', value: (p) => p.age, show: (p) => p.age },
                { key: 'region', label: 'Reg', value: (p) => Number(Boolean(userTeam && isResident(p, userTeam))), show: (p) => p.region },
                ...(youth ? [] : [{ key: 'refuse', label: 'Refuse', value: (p: Player) => refusal(p), show: (p: Player) => `${Math.round(refusal(p) * 100)}%`, help: 'Chance they refuse to sign' }]),
              ],
            },
          ]}
          lead={(p) => (
            <>
              <PlayerChip player={p} size={34} />
              <span className="ctable-name" data-press-pid={p.pid}>
                <strong>{p.ign}</strong>
                <span className="preview-sub">{p.role} · {hidden(p) ? 'you raised them' : styleName(p)}</span>
              </span>
            </>
          )}
          action={
            myTurn
              ? (p) => (
                  <button type="button" className="btn btn-sm btn-primary" disabled={blocked} onClick={() => onDraft(p.pid)}>
                    Draft
                  </button>
                )
              : undefined
          }
        />
      )}
      {open && !narrow && (
        <div className="table-wrap">
          <table className="z-table">
            <thead>
              <tr>
                <th className="sticky-col">{youth ? 'Kid' : 'Rookie'}</th>
                <th />
                <th>Role</th>
                <th>Reg</th>
                <th className="num">Age</th>
                <th className="num">OVR</th>
                <th className="num">POT</th>
                <th className="num">Your starter</th>
                {!youth && <th className="num">May refuse</th>}
                <th>Style</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const starter = starterFor(p);
                return (
                  <tr key={p.pid}>
                    <td className="sticky-col">
                      <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                        {p.ign}
                      </button>
                      <Who player={p} />
                      {isUnseenProspect(state, p) && <span className="preview-sub"> you raised them</span>}
                    </td>
                    <td>
                      {myTurn && (
                        <button type="button" className="btn btn-sm btn-primary" disabled={blocked} onClick={() => onDraft(p.pid)}>
                          Draft
                        </button>
                      )}
                    </td>
                    <td>{p.role}</td>
                    <td>
                      <span className="cell-inline" style={{ gap: 4 }}>
                        <RegionPill region={p.region} />
                        {!youth && !unlimitedImports && userTeam && !isResident(p, userTeam) && (
                          <span className="player-mark amber">IMP</span>
                        )}
                      </span>
                    </td>
                    <td className="num">{p.age}</td>
                    {isUnseenProspect(state, p) ? (
                      <>
                        <td className="num">?</td>
                        <td className="num">?</td>
                      </>
                    ) : (
                      <>
                        <td className={`num ${getRatingColor(p.ratings.ovr)}`}>{p.ratings.ovr}</td>
                        <td className={`num ${getRatingColor(Math.round(potMid(state, p)))}`}>{potText(state, p)}</td>
                      </>
                    )}
                    <td className="num">{starter ? starter.ratings.ovr : '—'}</td>
                    {!youth && <td className="num">{Math.round(refusal(p) * 100)}%</td>}
                    <td>
                      {hidden(p) ? '?' : styleName(p)}
                      {!hidden(p) && <div className="preview-sub">{ARCHETYPE_LABELS[p.archetype]}</div>}
                    </td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={youth ? 9 : 10}>Nobody left in this class matches those filters.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="card">
        <div className="card-title">Picks</div>
        <ul className="preview-list">
          {draft.picks.map((pick, i) => {
            const team = teamById.get(pick.tid);
            const player = pick.pid === undefined ? undefined : playerById.get(pick.pid);
            return (
              <li key={i} style={pick.tid === state.userTid ? { fontWeight: 700 } : undefined}>
                <span className="preview-role">{i + 1}</span>
                <span style={{ width: 42 }}>{team?.abbrev}</span>
                {player ? (
                  <>
                    <button type="button" className="player-link" data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}>
                      {player.ign}
                    </button>
                    <Who player={player} />
                    <span className="preview-sub">
                      {player.role} · {player.ratings.ovr} OVR{pick.heldOut ? ' · refused to sign' : ''}
                    </span>
                  </>
                ) : (
                  <span className="preview-sub">
                    {i < draft.next ? 'Passed' : i === draft.next && open ? 'On the clock' : ''}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
