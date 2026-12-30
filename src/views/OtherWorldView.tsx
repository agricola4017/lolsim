import React, { useEffect, useState } from 'react';
import { SeasonPicker, Section, Table, Tiles } from '../components/report/parts';
import { RosterWorlds } from '../components/RosterWorlds';
import { canPlayMirror, lifeLine, listOtherWorlds, playMirror, seenYears } from '../engine/otherWorld';
import { choiceSplit, otherRunning } from '../engine/otherWorldSplit';
import { LeagueState, MirrorMatch, OtherWorld, OtherYear } from '../types';

interface Props {
  state: LeagueState;
  onChange: (change: (state: LeagueState) => LeagueState) => void;
  onSelectPlayer: (pid: number) => void;
  initialWorldId?: string;
  initialSeason?: number;
}

export const OtherWorldView: React.FC<Props> = (props) => {
  const { initialWorldId } = props;
  const [tab, setTab] = useState<'rosters' | 'choices'>(initialWorldId !== undefined ? 'choices' : 'rosters');
  useEffect(() => {
    if (initialWorldId !== undefined) setTab('choices');
  }, [initialWorldId]);
  return (
    <div className="stack report">
      <h1 className="page-title">The other world</h1>
      <div className="tabs" role="tablist" aria-label="The other world">
        {(
          [
            ['rosters', 'Your rosters'],
            ['choices', 'After your choices'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`tab-btn${tab === key ? ' active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'rosters' ? (
        <RosterWorlds state={props.state} onChange={props.onChange} onSelectPlayer={props.onSelectPlayer} />
      ) : (
        <Choices {...props} />
      )}
    </div>
  );
};

/** The worlds that open by themselves after a big trade, departure or draft. */
const Choices: React.FC<Props> = ({ state, onChange, onSelectPlayer, initialWorldId, initialSeason }) => {
  const worlds = listOtherWorlds(state);
  const [id, setId] = useState<string | undefined>(initialWorldId);
  useEffect(() => {
    if (initialWorldId !== undefined) setId(initialWorldId);
  }, [initialWorldId]);
  const world = worlds.find((w) => w.id === id) ?? worlds[0];

  if (!world) {
    return (
      <div className="card">
        <p style={{ marginTop: 0 }}>
          When you trade a star, lose one at the end of a contract or draft one rookie over another, the game plays a second
          league where it went the other way.
        </p>
        <p style={{ marginBottom: 0 }}>You can visit it here at the end of each season, for {choiceSplit.SEASONS} seasons. None is open yet.</p>
      </div>
    );
  }
  return (
    <>
      <div className="page-header">
        <div>
          <h2 style={{ margin: 0 }}>{world.label}</h2>
          <p className="page-subtitle">
            In your world, {world.did} ({world.season}).
          </p>
        </div>
        {worlds.length > 1 && (
          <select className="select" aria-label="Which world" value={world.id} onChange={(e) => setId(e.target.value)}>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                {w.season}: {w.label}
              </option>
            ))}
          </select>
        )}
      </div>
      <World
        key={world.id}
        state={state}
        world={world}
        initialSeason={initialSeason}
        onChange={onChange}
        onSelectPlayer={onSelectPlayer}
      />
    </>
  );
};

const World: React.FC<Props & { world: OtherWorld }> = ({ state, world, initialSeason, onChange, onSelectPlayer }) => {
  const years = seenYears(state, world);
  const [picked, setPicked] = useState<number | undefined>(initialSeason);
  useEffect(() => {
    if (initialSeason !== undefined) setPicked(initialSeason);
  }, [initialSeason]);
  const [here, setHere] = useState(false);
  const running = otherRunning(state)?.id === world.id;
  const last = world.first + choiceSplit.SEASONS - 1;
  const waiting = running && years.length < choiceSplit.SEASONS ? world.first + years.length : undefined;
  const year = years.find((y) => y.season === picked) ?? years[years.length - 1];
  const wait = waiting !== undefined && (
    <p className="preview-sub" style={{ margin: 0 }}>
      {state.season > waiting || (state.season === waiting && (state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY'))
        ? `Season ${waiting} is still being played there. It will appear here in a moment.`
        : `Season ${waiting} is being played there too. You can read it when your own is over.`}{' '}
      This world is followed until the end of {last}.
    </p>
  );
  if (!year) return <div className="card">{wait}</div>;

  return (
    <>
      <div className="row-wrap" style={{ gap: 8 }}>
        <div className="world-switch" role="group" aria-label="Which world">
          <button type="button" className={`btn ${here ? '' : 'other'}`} aria-pressed={!here} onClick={() => setHere(false)}>
            Other world
          </button>
          <button type="button" className={`btn ${here ? 'btn-primary' : ''}`} aria-pressed={here} onClick={() => setHere(true)}>
            Your world
          </button>
        </div>
        <SeasonPicker seasons={years.map((y) => y.season).reverse()} season={year.season} onPick={setPicked} />
      </div>
      <Season state={state} world={world} year={year} here={here} />
      <Lives state={state} world={world} year={year} onSelectPlayer={onSelectPlayer} />
      <Mirror state={state} world={world} onChange={onChange} />
      {wait && <div className="card">{wait}</div>}
      {world.over && <p className="preview-sub">This world ended early, because its league isn’t saved on this device.</p>}
    </>
  );
};

/** The same facts for the user's own season, read from the league. */
function ownYear(state: LeagueState, world: OtherWorld, season: number) {
  const lines = state.teams.flatMap((t) => {
    const h = t.history.find((x) => x.season === season);
    return h ? [{ tid: t.tid, wins: h.wins, losses: h.losses, result: h.playoffResult }] : [];
  });
  const mine = lines.find((l) => l.tid === world.tid);
  const award = state.awards.find((a) => a.season === season);
  const worlds = [state.worlds, ...(state.worldsHistory ?? [])].find((w) => w?.season === season && w.completed);
  return {
    wins: mine?.wins ?? 0,
    losses: mine?.losses ?? 0,
    result: mine?.result ?? '—',
    championTid: award?.championTid,
    mvp: award?.mvp,
    worldsChampion: worlds?.championName,
    table: lines.sort((a, b) => b.wins - a.wins || a.tid - b.tid),
  };
}

const Season: React.FC<{ state: LeagueState; world: OtherWorld; year: OtherYear; here: boolean }> = ({ state, world, year, here }) => {
  const team = (tid?: number) => state.teams.find((t) => t.tid === tid);
  const own = ownYear(state, world, year.season);
  const shown = here ? own : year;
  const gap = year.wins - own.wins;
  // The estimate has no luck in it, so it says how much of the difference was the choice
  const estimate = state.timelines
    ?.find((t) => t.tid === world.tid && t.season === world.season && t.out.join() === world.out.join())
    ?.reports.find((r) => r.season === year.season);
  const edge = estimate ? estimate.otherWins - estimate.actualWins : 0;
  return (
    <Section id="ow-season" title={`Season ${year.season}`}>
      <Tiles
        tiles={[
          ['Record', `${shown.wins}–${shown.losses}`],
          ['Finish', shown.result],
          ['League champion', team(shown.championTid)?.abbrev ?? '—', team(shown.championTid)?.name],
          ['World champion', shown.worldsChampion ?? '—'],
          ['MVP', shown.mvp?.ign ?? '—', shown.mvp && team(shown.mvp.tid)?.abbrev],
        ]}
      />
      <div className="card">
        <p style={{ margin: 0 }}>
          {gap === 0
            ? 'Both of your teams won the same number of matches.'
            : `The other you won ${Math.abs(gap)} ${gap > 0 ? 'more' : 'fewer'} ${Math.abs(gap) === 1 ? 'match' : 'matches'}.`}{' '}
          {estimate
            ? edge === 0
              ? 'On strength alone the two sides were level, so any gap was luck and other moves.'
              : `On strength alone, the choice was worth about ${Math.abs(edge)} ${edge > 0 ? 'more' : 'fewer'} there. The rest was luck and other moves.`
            : 'One season holds plenty of luck, so don’t put it all down to the choice.'}
        </p>
      </div>
      <Table
        head={['Club', 'W', 'L']}
        rows={shown.table.map((t) => ({
          key: t.tid,
          mine: t.tid === world.tid,
          cells: [`${team(t.tid)?.name ?? '?'}${t.tid === shown.championTid ? ' 🏆' : ''}`, t.wins, t.losses],
        }))}
      />
    </Section>
  );
};

const Lives: React.FC<{ state: LeagueState; world: OtherWorld; year: OtherYear; onSelectPlayer: (pid: number) => void }> = ({
  state,
  world,
  year,
  onSelectPlayer,
}) => {
  const club = (tid: number) => state.teams.find((t) => t.tid === tid)?.abbrev ?? (tid === -2 ? 'Retired' : 'No club');
  const chosen = [...world.out, ...world.in];
  const rows = year.lives
    .flatMap((there) => {
      const player = state.players.find((p) => p.pid === there.pid);
      if (!player) return [];
      const here = lifeLine(player, year.season);
      const main = chosen.includes(there.pid);
      if (!main && there.tid !== world.tid && here.tid !== world.tid) return [];
      return [{ player, here, there, main }];
    })
    .sort((a, b) => Number(b.main) - Number(a.main) || b.there.ovr - a.there.ovr);
  return (
    <Section id="ow-lives" title="The same players, twice" sub="Everyone who played for you in either world, after that season.">
      <Table
        head={['Player', 'OVR here', 'OVR there', 'Club here', 'Club there']}
        text={[3, 4]}
        rows={rows.map(({ player, here, there, main }) => ({
          key: player.pid,
          mine: main,
          cells: [
            <button type="button" className="player-link" data-pid={player.pid} onClick={() => onSelectPlayer(player.pid)}>
              {player.ign}
            </button>,
            here.ovr,
            <strong style={{ color: there.ovr > here.ovr ? 'var(--accent-green)' : there.ovr < here.ovr ? 'var(--accent-red)' : undefined }}>
              {there.ovr}
            </strong>,
            club(here.tid),
            club(there.tid),
          ],
        }))}
      />
    </Section>
  );
};

const Mirror: React.FC<Pick<Props, 'state' | 'onChange'> & { world: OtherWorld }> = ({ state, world, onChange }) => {
  const [shown, setShown] = useState<number>();
  const played = world.mirrors ?? [];
  const open = canPlayMirror(state, world);
  if (!open && played.length === 0) return null;
  const all = (state.otherWorlds ?? []).flatMap((w) => w.mirrors ?? []);
  const wins = all.filter((m) => m.won).length;
  const latest = played[played.length - 1];
  // Only the match just started is shown game by game
  const games = shown === undefined ? undefined : latest.games.slice(0, shown);
  const more = shown !== undefined && shown < latest.games.length;
  return (
    <Section id="ow-mirror" title="Mirror match" sub="Your club against the club you would have had, best of five. Only pride is at stake.">
      <div className="card">
        {open ? (
          <button
            type="button"
            className="btn other"
            onClick={() => {
              setShown(1);
              onChange((s) => playMirror(s, world.id));
            }}
          >
            Play the first game
          </button>
        ) : (
          <>
            <MirrorResult match={latest} games={games ?? latest.games} done={!more} />
            {more && (
              <button type="button" className="btn other" onClick={() => setShown(shown + 1)}>
                Play game {shown + 1}
              </button>
            )}
          </>
        )}
        {all.length > 0 && !more && (
          <p className="preview-sub" style={{ margin: '10px 0 0' }}>
            Against yourself so far: {wins} won, {all.length - wins} lost.
          </p>
        )}
      </div>
    </Section>
  );
};

const MirrorResult: React.FC<{ match: MirrorMatch; games: MirrorMatch['games']; done: boolean }> = ({ match, games, done }) => {
  const won = games.filter((g) => g.won).length;
  const side = (title: string, score: number, squad: MirrorMatch['ours']) => (
    <div>
      <div className="kpi-label">{title}</div>
      <div className="kpi-val">{score}</div>
      {squad.map((p) => (
        <div key={p.ign} className="mirror-player">
          <span>{p.ign}</span>
          <span>{p.ovr}</span>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <div className="mirror-sides">
        {side('Your world', won, match.ours)}
        {side('Other world', games.length - won, match.theirs)}
      </div>
      <ul className="preview-list" style={{ margin: '10px 0' }}>
        {games.map((g, i) => (
          <li key={i}>
            <span>Game {i + 1}</span>
            <span className="preview-sub">{g.minutes} min</span>
            <span style={{ marginLeft: 'auto' }}>
              {g.kills}–{g.foeKills} <strong className={`pick-result ${g.won ? 'right' : 'wrong'}`}>{g.won ? 'Won' : 'Lost'}</strong>
            </span>
          </li>
        ))}
      </ul>
      {done && (
        <p style={{ margin: 0 }}>
          <strong>{match.won ? 'You beat the other you.' : 'The other you won.'}</strong> {match.mvp} was the best player on the
          winning side ({match.season}).
        </p>
      )}
    </>
  );
};
