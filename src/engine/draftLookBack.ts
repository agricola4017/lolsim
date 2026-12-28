import { LeagueState, Player } from '../types';
import { isYouthRound } from './draft';

/** Looking back on a draft: who you took, who you passed over, and what became of them. */

/** Seasons before a class is worth judging. */
export const JUDGE_AFTER = 3;

export interface LookBackRow {
  /** Place in the draft. Unknown for drafts from before they were kept. */
  pick?: number;
  tid: number;
  player: Player;
  mine: boolean;
  /** Taken after your first pick, so you could have had them. */
  passedOver: boolean;
  then: number;
}

export interface LookBack {
  /** The season the class first played. */
  season: number;
  played: number;
  rows: LookBackRow[];
  verdict: string;
}

/** Seasons this class has finished. */
const seasonsPlayed = (state: LeagueState, first: number) =>
  state.season - first + (state.phase === 'RESIGNING' || state.phase === 'FREE_AGENCY' ? 1 : 0);

function verdictOf(rows: LookBackRow[]): string {
  const mine = rows.filter((r) => r.mine);
  if (mine.length === 0) return 'You took nobody in the first round.';
  const best = (all: LookBackRow[]) => all.reduce((a, b) => (b.player.peakOvr > a.player.peakOvr ? b : a));
  const top = best(mine);
  const passed = rows.filter((r) => r.passedOver);
  if (passed.length === 0) return `${top.player.ign} was the last pick of the round.`;
  const missed = best(passed);
  const gap = missed.player.peakOvr - top.player.peakOvr;
  if (gap <= 0) return `You got it right. Nobody taken after ${top.player.ign} has been better, at a peak of ${top.player.peakOvr} OVR.`;
  if (gap <= 3) return `Close call. ${missed.player.ign} has peaked at ${missed.player.peakOvr} OVR, and ${top.player.ign} at ${top.player.peakOvr}.`;
  return `${missed.player.ign} is the one that got away: a peak of ${missed.player.peakOvr} OVR, against ${top.player.peakOvr} for ${top.player.ign}.`;
}

/** Every first round on record whose class has played a season, the newest first. */
export function listLookBacks(state: LeagueState): LookBack[] {
  const byPid = new Map(state.players.map((p) => [p.pid, p]));
  const found = new Map<number, { pick?: number; tid: number; pid: number }[]>();
  // Drafts from before they were kept can still be read from the news
  for (const e of state.events) {
    if (e.pids?.length !== 1 || !e.tids || e.id !== `draft-${e.season}-${e.pids[0]}` || !e.text.includes(' drafted ')) continue;
    found.set(e.season, [...(found.get(e.season) ?? []), { tid: e.tids[0], pid: e.pids[0] }]);
  }
  for (const d of [...(state.draftLog ?? []), ...(state.draft ? [state.draft] : [])]) {
    found.set(
      d.season,
      d.picks.flatMap((p, i) => (p.pid === undefined || p.heldOut || isYouthRound(p) ? [] : [{ pick: i + 1, tid: p.tid, pid: p.pid }]))
    );
  }
  return [...found]
    .map(([year, picks]) => {
      const first = year + 1;
      const firstMine = picks.findIndex((p) => p.tid === state.userTid);
      const rows = picks.flatMap((p, i): LookBackRow[] => {
        const player = byPid.get(p.pid);
        if (!player) return [];
        const mine = p.tid === state.userTid;
        const debut = player.ratingsHistory.find((r) => r.season === first) ?? player.ratingsHistory[0] ?? player.ratings;
        return [{ ...p, player, mine, passedOver: !mine && firstMine >= 0 && i > firstMine, then: debut.ovr }];
      });
      return { season: first, played: seasonsPlayed(state, first), rows, verdict: verdictOf(rows) };
    })
    .filter((l) => l.played >= 1 && l.rows.length > 0)
    .sort((a, b) => b.season - a.season);
}

/** The class that has just finished its third season, for the offseason. */
export function dueLookBack(state: LeagueState): LookBack | undefined {
  if (!['RESIGNING', 'FREE_AGENCY', 'PRESEASON'].includes(state.phase)) return undefined;
  return listLookBacks(state).find((l) => l.played === JUDGE_AFTER && l.rows.some((r) => r.mine));
}

export interface LookBackMilestone {
  label: string;
  tone: 'gold' | 'blue' | 'green' | 'muted';
}

export interface LookBackPlayerMeta {
  gp: number;
  clubLabel: string;
  placement: string;
  milestones: LookBackMilestone[];
}

const PLAYOFF_SHORT: Record<string, string> = {
  Champion: 'Champ',
  Finals: 'Finals',
  Semifinals: 'SF',
  Quarterfinals: 'QF',
};

function labelCount(n: number, single: string, plural = single): string {
  return n > 1 ? `${n}× ${plural}` : single;
}

/** Pure selector summarizing a drafted player's current placement and career milestones. */
export function summarizeLookBackPlayer(
  state: LeagueState,
  p: Player
): LookBackPlayerMeta {
  const refSeason =
    state.phase === 'PRESEASON' && state.awards.length > 0
      ? state.season - 1
      : state.season;
  const gp = (p.stats ?? []).reduce((sum, s) => sum + s.gp, 0);

  let clubLabel = 'Free Agent';
  let placement = '';
  if (p.tid >= 0) {
    const team = state.teams.find((t) => t.tid === p.tid);
    clubLabel = team?.abbrev ?? '—';
    if (team) {
      const hist = team.history.find((h) => h.season === refSeason);
      let rank: number | undefined;
      let wins = 0;
      let losses = 0;
      if (refSeason === state.season && team.wins + team.losses > 0) {
        wins = team.wins;
        losses = team.losses;
        const ranked = [...state.teams].sort(
          (a, b) =>
            b.wins / Math.max(1, b.wins + b.losses) -
              a.wins / Math.max(1, a.wins + a.losses) || b.wins - a.wins
        );
        rank = ranked.findIndex((t) => t.tid === team.tid) + 1;
      } else if (hist) {
        wins = hist.wins;
        losses = hist.losses;
        const ranked = state.teams
          .map((t) => ({ tid: t.tid, h: t.history.find((x) => x.season === refSeason) }))
          .filter((x): x is { tid: number; h: NonNullable<typeof x.h> } => Boolean(x.h))
          .sort(
            (a, b) =>
              b.h.wins / Math.max(1, b.h.wins + b.h.losses) -
                a.h.wins / Math.max(1, a.h.wins + a.h.losses) || b.h.wins - a.h.wins
          );
        const idx = ranked.findIndex((x) => x.tid === team.tid);
        if (idx >= 0) rank = idx + 1;
      }
      const parts: string[] = [];
      if (wins + losses > 0) {
        parts.push(rank ? `#${rank} (${wins}–${losses}` : `${wins}–${losses}`);
      }
      const extraTags: string[] = [];
      if (hist?.playoffResult && PLAYOFF_SHORT[hist.playoffResult]) {
        extraTags.push(PLAYOFF_SHORT[hist.playoffResult]);
      }
      const reachedWorlds = [state.worlds, ...(state.worldsHistory ?? [])]
        .find((w) => w?.season === refSeason)
        ?.participants.some((c) => c.tid === p.tid);
      if (reachedWorlds) extraTags.push('Worlds');

      if (wins + losses > 0) {
        placement = `${parts[0]}${extraTags.length > 0 ? ` · ${extraTags.join(' · ')}` : ''}${rank ? ')' : ''}`;
      } else if (extraTags.length > 0) {
        placement = extraTags.join(' · ');
      } else if (state.phase === 'PRESEASON') {
        placement = 'Preseason';
      }
    }
  } else if (p.tid === -2) {
    clubLabel = p.retiredYear ? `Retired S${p.retiredYear}` : 'Retired';
  } else if (p.tid === -3) {
    const acAbbrev =
      p.academyTid !== undefined
        ? state.teams.find((t) => t.tid === p.academyTid)?.abbrev
        : undefined;
    clubLabel = acAbbrev ? `${acAbbrev} Academy` : 'Academy';
  } else if (p.tid === -4) {
    clubLabel = 'Abroad';
  }

  let worldsTitles = 0;
  let leagueTitles = 0;
  let mvps = 0;
  let fmvps = 0;
  let worldsMvps = 0;
  let worldsFmvps = 0;
  let outstanding = 0;
  let allLeague = 0;
  let allWorlds = 0;
  let allStar = 0;
  let roys = 0;
  let mips = 0;
  for (const aw of p.awards ?? []) {
    const t = aw.type.toLowerCase().trim();
    if (t === 'worlds champion') worldsTitles += 1;
    else if (t === 'worlds finals mvp') worldsFmvps += 1;
    else if (t === 'worlds mvp') worldsMvps += 1;
    else if (t === 'all-worlds') allWorlds += 1;
    else if (t === 'champion' || t === 'championship' || t === 'title' || t === 'worlds') {
      leagueTitles += 1;
    } else if (t === 'finals_mvp' || t === 'finalsmvp' || t === 'finals mvp') fmvps += 1;
    else if (
      t === 'mvp' ||
      t === 'season_mvp' ||
      t === 'regular_season_mvp' ||
      t === 'regular season mvp'
    ) {
      mvps += 1;
    } else if (t === 'outstanding player') outstanding += 1;
    else if (t.includes('all-league') || t.includes('all_league') || t.includes('allleague')) {
      allLeague += 1;
    } else if (t === 'all-star' || t === 'all_star' || t === 'allstar') allStar += 1;
    else if (t === 'roy' || t === 'rookie_of_the_year' || t === 'rookie of the year') roys += 1;
    else if (t === 'mip' || t === 'most_improved' || t === 'most improved player') mips += 1;
  }

  const worldsSeasons = new Set<number>();
  for (const w of [state.worlds, ...(state.worldsHistory ?? [])]) {
    if (!w) continue;
    const inParticipant = w.participants.some(
      (c) =>
        c.rosterPids?.includes(p.pid) || c.starters.some((s) => s.pid === p.pid)
    );
    const inGame = w.games.some((g) =>
      [...g.blue.players, ...g.red.players].some((bp) => bp.pid === p.pid)
    );
    if (inParticipant || inGame) worldsSeasons.add(w.season);
  }
  const playoffSeasons = new Set(
    (p.stats ?? []).filter((s) => s.playoffs && s.gp > 0).map((s) => s.season)
  );

  const milestones: LookBackMilestone[] = [];
  if (p.hof) milestones.push({ label: 'HOF', tone: 'gold' });
  if (worldsTitles > 0) {
    milestones.push({ label: labelCount(worldsTitles, 'Worlds Champ'), tone: 'gold' });
  }
  if (leagueTitles > 0) {
    milestones.push({ label: labelCount(leagueTitles, 'Champ'), tone: 'gold' });
  }
  if (worldsFmvps > 0) {
    milestones.push({ label: labelCount(worldsFmvps, 'Worlds FMVP'), tone: 'gold' });
  }
  if (worldsMvps > 0) {
    milestones.push({ label: labelCount(worldsMvps, 'Worlds MVP'), tone: 'gold' });
  }
  if (mvps > 0) milestones.push({ label: labelCount(mvps, 'MVP'), tone: 'gold' });
  if (fmvps > 0) milestones.push({ label: labelCount(fmvps, 'FMVP'), tone: 'gold' });
  if (outstanding > 0) {
    milestones.push({ label: labelCount(outstanding, 'Outstanding'), tone: 'gold' });
  }
  if (allLeague > 0) {
    milestones.push({ label: labelCount(allLeague, 'All-League'), tone: 'blue' });
  }
  if (allWorlds > 0) {
    milestones.push({ label: labelCount(allWorlds, 'All-Worlds'), tone: 'blue' });
  }
  if (roys > 0) milestones.push({ label: 'ROY', tone: 'green' });
  if (mips > 0) milestones.push({ label: 'MIP', tone: 'green' });
  if (allStar > 0) {
    milestones.push({ label: labelCount(allStar, 'All-Star'), tone: 'blue' });
  }
  if (worldsSeasons.size > 0 && worldsTitles === 0) {
    milestones.push({ label: labelCount(worldsSeasons.size, 'Worlds'), tone: 'blue' });
  }
  if (playoffSeasons.size > 0 && leagueTitles === 0) {
    milestones.push({ label: labelCount(playoffSeasons.size, 'Playoffs'), tone: 'muted' });
  }

  return { gp, clubLabel, placement, milestones };
}
