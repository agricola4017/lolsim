import React from 'react';
import { ChevronLeft, Trophy } from 'lucide-react';
import { avgStarterOvr, ERA_TEXT, OvrChange } from '../components/ClubForm';
import { AcademyWorldsTab } from '../components/world/AcademyWorldsTab';
import { ClashBracket } from '../components/world/ClashBracket';
import { ClubRow, Crest, FollowStar, FormDots, Navigate, openWorldClub } from '../components/world/ClubRow';
import { PlacesNow } from '../components/world/PlacesNow';
import { TransferMarketTab } from '../components/world/TransferMarketTab';
import { RegionPill } from '../components/RegionPill';
import { abroadBuyoutFee, abroadTransferProblem, isAbroadTargetAvailable } from '../engine/transfers';
import { formatMoney, getRatingColor, ordinal } from '../utils/format';
import { LEAGUE_PLACES } from '../data/rivals';
import { clashGrudge, thisClash } from '../engine/clash';
import { isFollowing, MAX_FOLLOWS, toggleFollow } from '../engine/following';
import {
  ABROAD,
  abroadDay,
  clubNews,
  clubResults,
  HOME_LEAGUE,
  leagueOfClub,
  placesFor,
  worldClub,
  worldRanking,
  worldTable,
} from '../engine/worldLeagues';
import { grudgeLine, starLine, yearLines } from '../engine/worldsStory';
import { LeagueState, ROLES } from '../types';

export interface WorldViewProps {
  state: LeagueState;
  /** What the address asks for: a league, "ranking", "clash", "academy", "transfers" or a visiting club's id. */
  path?: string;
  onNavigate: Navigate;
  onSelectGame: (gid: number) => void;
  onChange: (make: (prev: LeagueState) => LeagueState) => void;
  onBuyoutAbroad?: (clubId: string, rivalPid: number) => void;
  onSellAbroad?: (pid: number, clubId: string) => void;
  onSelectPlayer?: (pid: number) => void;
}

const RESULTS = 5;

/** The user's league and the four abroad: tables, the world ranking and the Midseason Clash. */
export const WorldView: React.FC<WorldViewProps> = (props) => {
  const { state, path, onNavigate, onSelectGame } = props;
  if (path && state.internationalRivals?.some((r) => r.id === path)) return <ClubPage {...props} id={path} />;

  const clash = thisClash(state);
  const leagues = [HOME_LEAGUE, ...ABROAD];
  const league = leagues.find((l) => l === path) ?? leagues[1];
  const tab =
    path === 'ranking' || path === 'clash' || path === 'academy' || path === 'transfers' ? path : 'leagues';
  const playing = state.abroad?.season === state.season;
  const day = abroadDay(state);
  const tabs = [
    { id: 'leagues', label: 'Leagues', to: 'world' },
    { id: 'ranking', label: 'World ranking', to: 'world/ranking' },
    { id: 'clash', label: 'Midseason Clash', to: 'world/clash' },
    { id: 'academy', label: 'Academy Worlds', to: 'world/academy' },
    { id: 'transfers', label: 'Moves', to: 'world/transfers' },
  ];
  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">World</h1>
          <p className="page-subtitle">
            {playing && day > 0
              ? `Five leagues after match day ${day}. The best clubs of each go to Worlds.`
              : 'Four other leagues play alongside yours, and the best clubs of each go to Worlds.'}
          </p>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="World">
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`tab-btn ${tab === t.id ? 'active' : ''}`} onClick={() => onNavigate(t.to)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'transfers' ? (
        <TransferMarketTab state={state} onNavigate={onNavigate} onSelectPlayer={props.onSelectPlayer} />
      ) : tab === 'academy' ? (
        <AcademyWorldsTab state={state} onNavigate={onNavigate} onSelectPlayer={props.onSelectPlayer} />
      ) : tab === 'clash' ? (
        <ClashPage state={state} onNavigate={onNavigate} onSelectGame={onSelectGame} />
      ) : !playing ? (
        <div className="card">
          <p>
            {state.phase === 'PRESEASON'
              ? 'The new season starts everywhere on the same day. Tables and the world ranking fill in from match day 1.'
              : 'This save is from before the other leagues played. They catch up on the next match day.'}
          </p>
        </div>
      ) : tab === 'ranking' ? (
        <Ranking state={state} onNavigate={onNavigate} />
      ) : (
        <>
          <div className="world-leagues" role="group" aria-label="League">
            {leagues.map((l) => (
              <button key={l} type="button" className={`btn btn-sm${l === league ? ' btn-primary' : ''}`} aria-pressed={l === league} onClick={() => onNavigate(`world/${l}`)}>
                {l}
              </button>
            ))}
          </div>
          <LeagueTable state={state} league={league} onNavigate={onNavigate} />
        </>
      )}
      {clash?.championId && tab === 'leagues' && (
        <div className="card">
          <div className="card-title">Worlds places</div>
          <PlacesNow state={state} />
          <p className="preview-sub">The extra place belongs to the league that won the Midseason Clash.</p>
        </div>
      )}
    </div>
  );
};

const LeagueTable: React.FC<{ state: LeagueState; league: string; onNavigate: Navigate }> = ({ state, league, onNavigate }) => {
  const table = worldTable(state, league);
  const places = placesFor(state, league);
  const home = league === HOME_LEAGUE;
  const cut = home
    ? 'The champion goes to Worlds, and the next seven clubs play a qualifier'
    : places === 1
      ? 'Only the winner goes to Worlds'
      : `The top ${places} go to Worlds`;
  return (
    <div className="card home-lines">
      <div className="card-title">
        {league}, {LEAGUE_PLACES[league]}
      </div>
      {table.map((row, i) => (
        <React.Fragment key={row.id}>
          <ClubRow state={state} club={worldClub(state, row.id)!} place={i + 1} onNavigate={onNavigate}>
            <FormDots form={row.form} />
            <strong className="world-record">
              {row.wins}–{row.losses}
            </strong>
          </ClubRow>
          {i + 1 === (home ? 1 : places) && <div className="world-cut">{cut}</div>}
        </React.Fragment>
      ))}
    </div>
  );
};

const Ranking: React.FC<{ state: LeagueState; onNavigate: Navigate }> = ({ state, onNavigate }) => {
  const ranked = worldRanking(state);
  return (
    <div className="card home-lines">
      <div className="card-title">All {ranked.length} clubs, by rating, results and form</div>
      {ranked.map(({ club, rank, row, moved }) => (
        <ClubRow key={club.id} state={state} club={club} place={rank} onNavigate={onNavigate}>
          <span className="preview-sub">{club.league}</span>
          <span className="world-record">
            {row.wins}–{row.losses}
          </span>
          <strong className={getRatingColor(club.ovr)}>{club.ovr}</strong>
          <span className={`world-moved ${moved > 0 ? 'ovr-up' : moved < 0 ? 'ovr-down' : ''}`}>{moved > 0 ? `▲${moved}` : moved < 0 ? `▼${-moved}` : '–'}</span>
        </ClubRow>
      ))}
    </div>
  );
};

const ClashPage: React.FC<{ state: LeagueState; onNavigate: Navigate; onSelectGame: (gid: number) => void }> = ({ state, onNavigate, onSelectGame }) => {
  const clash = thisClash(state);
  const past = [...(state.clashHistory ?? [])].filter((c) => c.season !== clash?.season).reverse();
  return (
    <>
      <div className="card">
        <div className="card-title">Midseason Clash {state.season}</div>
        <p className="preview-sub">
          After match day 11, eight clubs meet: the top two of the PRL, LCK and LPL, and the leaders of the LEC and PCS. The winner’s league sends one more club to Worlds, and the winner is the top seed there.
        </p>
        {clash && <ClashBracket state={state} clash={clash} onNavigate={onNavigate} onSelectGame={onSelectGame} />}
        {!clash && <p>{state.phase === 'PRESEASON' || state.day < 11 ? 'The clubs are drawn halfway through the season.' : 'It was not played this season.'}</p>}
      </div>
      {past.length > 0 && (
        <div className="card home-lines">
          <div className="card-title">Past winners</div>
          {past.map((c) => (
            <div key={c.season} className="home-row">
              <span className="home-mark">{c.season}</span>
              <span className="home-row-text">
                <strong>{c.champion}</strong> <span className="preview-sub">{c.league}</span>
                {c.mine.length > 0 && <span className="preview-sub"> · You won {c.mine.filter((m) => m.won).length} of {c.mine.length} series</span>}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

/** One visiting club: how its season is going, its story with the user and its five. */
const ClubPage: React.FC<WorldViewProps & { id: string }> = ({
  state,
  id,
  onNavigate,
  onChange,
  onBuyoutAbroad,
  onSelectPlayer,
}) => {
  const rival = state.internationalRivals!.find((r) => r.id === id)!;
  const league = leagueOfClub(id);
  const table = worldTable(state, league);
  const place = table.findIndex((r) => r.id === id) + 1;
  const row = table[place - 1];
  const rank = worldRanking(state).find((r) => r.club.id === id)!.rank;
  const watching = state.settings.spectatorMode;
  const lines = [starLine(state, rival), ...(watching ? [] : [clashGrudge(state, id), grudgeLine(state, id, 'past')]), ...yearLines(rival)].filter(Boolean);
  const news = clubNews(state, id);
  const results = clubResults(state, id).slice(0, RESULTS);
  const following = isFollowing(state, id);
  const full = !following && (state.following?.length ?? 0) >= MAX_FOLLOWS;
  const hostedLoans = state.players.filter(
    (p) => p.loan?.clubId === id && p.loan.season === state.season
  );
  return (
    <div className="stack">
      <button type="button" className="btn btn-sm world-back" onClick={() => onNavigate(`world/${league}`)}>
        <ChevronLeft size={14} /> {league} table
      </button>
      <section className="world-club" style={{ borderTopColor: rival.color }}>
        <div className="clash-champion">
          <Crest club={rival} size={56} />
          <div>
            <h1>{rival.name}</h1>
            <p>
              {row.wins + row.losses > 0 ? `${ordinal(place)} in the ${league}` : `${league}, ${LEAGUE_PLACES[league]}`}
              {rival.era && ` · ${ERA_TEXT[rival.era.phase]}`}
            </p>
          </div>
        </div>
        <dl>
          <div>
            <dd>
              {row.wins}–{row.losses}
            </dd>
            <dt>Record</dt>
          </div>
          <div>
            <dd>
              {avgStarterOvr(rival)} <OvrChange club={rival} />
            </dd>
            <dt>OVR</dt>
          </div>
          <div>
            <dd>#{rank}</dd>
            <dt>In the world</dt>
          </div>
          <div>
            <dd>
              {rival.worldsTitles} <Trophy size={15} aria-hidden="true" />
            </dd>
            <dt>Worlds titles</dt>
          </div>
        </dl>
      </section>
      <button type="button" className={`btn${following ? ' btn-primary' : ''}`} aria-pressed={following} onClick={() => onChange((prev) => toggleFollow(prev, id))}>
        {following ? '★ Following' : '☆ Follow'}
      </button>
      <p className="preview-sub world-note">
        Clubs you follow come first in the news on Home.
        {full && ` You can follow ${MAX_FOLLOWS}, so this replaces ${worldClub(state, state.following![0])?.name ?? 'the first'}.`}
      </p>
      {lines.length > 0 && (
        <div className="card world-lines">
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      <div className="grid-2">
        <div className="card home-lines">
          <div className="card-title">Their season so far</div>
          {news.length === 0 && <p className="preview-sub">Nothing notable yet. Stories collect here as the season goes on.</p>}
          {news.map((n) => (
            <div key={`${n.day}-${n.text}`} className="home-row">
              <span className="home-mark">Day {n.day}</span>
              <span className="home-row-text">{n.text}</span>
            </div>
          ))}
        </div>
        <div className="stack">
          <div className="card home-lines">
            <div className="card-title">Starting five</div>
            {rival.starters.map((p, i) => {
              const avail = isAbroadTargetAvailable(state, rival, p);
              const fee = abroadBuyoutFee(state, rival, p);
              const problem =
                state.phase === 'FREE_AGENCY' && !watching
                  ? abroadTransferProblem(state, state.userTid, rival.id, p.pid)
                  : undefined;
              return (
                <div key={p.pid} className="home-row" style={{ flexWrap: 'wrap' }}>
                  <span className="home-mark">{ROLES[i] ?? p.role}</span>
                  <span className="home-row-text">
                    <strong data-hover-pid={p.pid}>{p.ign}</strong>
                    {rival.star?.pid === p.pid && <span className="world-star"> ★ Star</span>}{' '}
                    <RegionPill region={p.region} />
                    <span className="preview-sub"> · {p.age}</span>
                  </span>
                  <span className="preview-sub">POT {p.ratings.pot}</span>
                  <strong className={getRatingColor(p.ratings.ovr)}>{p.ratings.ovr}</strong>
                  {state.phase === 'FREE_AGENCY' && !watching && onBuyoutAbroad && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={Boolean(problem)}
                      title={problem ?? avail.reason}
                      onClick={() => onBuyoutAbroad(rival.id, p.pid)}
                    >
                      {avail.available ? `Buy out ${formatMoney(fee)}` : 'Locked'}
                    </button>
                  )}
                </div>
              );
            })}
            {hostedLoans.map((p) => {
              const parent = state.teams.find((t) => t.tid === p.academyTid);
              return (
                <div key={p.pid} className="home-row">
                  <span className="player-mark blue">LOAN</span>
                  <span className="home-row-text">
                    On loan from {parent?.abbrev ?? 'PRL'}:{' '}
                    {onSelectPlayer ? (
                      <button type="button" className="player-link" data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}>
                        {p.ign}
                      </button>
                    ) : (
                      <strong data-hover-pid={p.pid}>{p.ign}</strong>
                    )}
                  </span>
                  <span className="preview-sub">
                    {p.loan!.matchesPlayed} GP ({p.loan!.wins}–{p.loan!.losses})
                  </span>
                </div>
              );
            })}
          </div>
          {results.length > 0 && (
            <div className="card home-lines">
              <div className="card-title">Last results</div>
              {results.map((r) => {
                const foe = worldClub(state, r.foe)!;
                return (
                  <button key={r.day} type="button" className="home-row" onClick={() => openWorldClub(onNavigate, foe)}>
                    <span className="home-mark">Day {r.day}</span>
                    <Crest club={foe} size={20} />
                    <span className="home-row-text">
                      {r.won ? 'Beat' : 'Lost to'} {foe.name}
                      <FollowStar state={state} id={foe.id} />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
