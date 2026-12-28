import { HomeHighlight, LeagueState, ROLES } from '../types';
import { ordinal } from '../utils/format';
import { computeLiveAwardRaces, StatLeaderKey } from './awards';
import { getStandings } from './league';

const STAT_KEYS: StatLeaderKey[] = ['kda', 'dpm', 'gd15', 'csm', 'vision', 'kp', 'kills'];
const STAT_LABEL: Record<StatLeaderKey, string> = {
  kda: 'KDA',
  dpm: 'DPM',
  gd15: 'GD@15',
  csm: 'CS/m',
  vision: 'Vision',
  kp: 'KP%',
  kills: 'Kills',
};

const MAX_NEW_PER_DAY = 2;
const MAX_STORED = 12;
const MAX_VISIBLE = 3;
const VISIBLE_DAYS = 2;

interface Candidate {
  priority: number;
  category: 'stat' | 'award' | 'other';
  key: string;
  alsoMark?: string[];
  item: HomeHighlight;
}

/**
 * Compute and record rate-limited, milestone-deduped cross-page highlights for Home.
 * Purely deterministic (zero Math.random() calls). Mutates state.homeHighlights.
 */
export function updateHomeHighlights(state: LeagueState): void {
  if (state.settings.spectatorMode || Boolean(state.owner?.jobOffers) || state.phase !== 'REGULAR_SEASON') {
    return;
  }

  if (!state.homeHighlights || state.homeHighlights.season !== state.season) {
    state.homeHighlights = {
      season: state.season,
      seen: [],
      prevStatRanks: {},
      items: [],
    };
  }
  const hl = state.homeHighlights;
  const seen = new Set(hl.seen);
  const prevRanks = hl.prevStatRanks ?? {};
  const userTeam = state.teams.find((t) => t.tid === state.userTid);
  const teamGp = userTeam ? userTeam.wins + userTeam.losses : 0;

  const candidates: Candidate[] = [];
  const needRaces = teamGp >= 4;
  const races = needRaces ? computeLiveAwardRaces(state) : undefined;

  // 1. Stat leaders (top 3 only, 2-day cooldown per player, milestone deduped)
  if (races && teamGp >= 4) {
    const nextStatRanks: Record<string, number> = {};
    for (const key of STAT_KEYS) {
      const list = races.statLeaders[key] ?? [];
      list.forEach((r, idx) => {
        if (r.tid !== state.userTid) return;
        const rank = idx + 1;
        const rankKey = `${r.pid}:${key}`;
        nextStatRanks[rankKey] = rank;
        if (rank > 3) return;
        const onCooldown = hl.items.some(
          (it) => it.source === 'Stats' && it.pid === r.pid && state.day - it.day <= 2
        );
        if (onCooldown) return;
        const metric = r.summary.split(' (')[0];
        const prev = prevRanks[rankKey];
        if (rank === 1 && !seen.has(`stat:${r.pid}:${key}:top1`)) {
          candidates.push({
            priority: 90,
            category: 'stat',
            key: `stat:${r.pid}:${key}:top1`,
            alsoMark: [`stat:${r.pid}:${key}:top3`],
            item: {
              id: `hl-s${state.season}-d${state.day}-stat1-${r.pid}-${key}`,
              day: state.day,
              source: 'Stats',
              text: `${r.ign} took #1 in the league in ${STAT_LABEL[key]} (${metric})`,
              target: 'stats/players',
              pid: r.pid,
            },
          });
        } else if (
          rank <= 3 &&
          !seen.has(`stat:${r.pid}:${key}:top3`) &&
          (prev === undefined || rank < prev)
        ) {
          candidates.push({
            priority: 72 - rank,
            category: 'stat',
            key: `stat:${r.pid}:${key}:top3`,
            item: {
              id: `hl-s${state.season}-d${state.day}-stat3-${r.pid}-${key}`,
              day: state.day,
              source: 'Stats',
              text: `${r.ign} is now ${ordinal(rank)} in ${STAT_LABEL[key]} (${metric})`,
              target: 'stats/players',
              pid: r.pid,
            },
          });
        }
      });
    }
    hl.prevStatRanks = nextStatRanks;
  }

  // 2. Award races (MVP top 3, All-League role leader, ROY leader)
  const mvpLeaderPids = new Set<number>();
  if (races && teamGp >= 6) {
    races.mvpRace.slice(0, 3).forEach((r, idx) => {
      if (r.tid !== state.userTid) return;
      const rank = idx + 1;
      if (rank === 1) {
        mvpLeaderPids.add(r.pid);
        if (!seen.has(`mvp:${r.pid}:top1`)) {
          candidates.push({
            priority: 95,
            category: 'award',
            key: `mvp:${r.pid}:top1`,
            alsoMark: [`mvp:${r.pid}:top3`],
            item: {
              id: `hl-s${state.season}-d${state.day}-mvp1-${r.pid}`,
              day: state.day,
              source: 'Awards',
              text: `${r.ign} now leads the MVP race (Impact ${Math.round(r.score)})`,
              target: 'awards',
              pid: r.pid,
            },
          });
        }
      } else if (!seen.has(`mvp:${r.pid}:top3`)) {
        candidates.push({
          priority: 80 - rank,
          category: 'award',
          key: `mvp:${r.pid}:top3`,
          item: {
            id: `hl-s${state.season}-d${state.day}-mvp3-${r.pid}`,
            day: state.day,
            source: 'Awards',
            text: `${r.ign} climbed to ${ordinal(rank)} in the MVP race`,
            target: 'awards',
            pid: r.pid,
          },
        });
      }
    });

    for (const role of ROLES) {
      const lead = races.allLeagueByRole[role]?.[0];
      if (!lead || lead.tid !== state.userTid) continue;
      if (mvpLeaderPids.has(lead.pid)) continue;
      const key = `allleague:${lead.pid}:${role}`;
      if (seen.has(key)) continue;
      candidates.push({
        priority: 64,
        category: 'award',
        key,
        item: {
          id: `hl-s${state.season}-d${state.day}-al-${lead.pid}-${role}`,
          day: state.day,
          source: 'Awards',
          text: `${lead.ign} leads all ${role}s for 1st Team All-League`,
          target: 'awards',
          pid: lead.pid,
        },
      });
    }

    const royLead = races.royRace[0];
    if (royLead && royLead.tid === state.userTid && !seen.has(`roy:${royLead.pid}`)) {
      candidates.push({
        priority: 68,
        category: 'award',
        key: `roy:${royLead.pid}`,
        item: {
          id: `hl-s${state.season}-d${state.day}-roy-${royLead.pid}`,
          day: state.day,
          source: 'Awards',
          text: `${royLead.ign} leads the Rookie of the Year race`,
          target: 'awards',
          pid: royLead.pid,
        },
      });
    }
  }

  // 3. Watch List (Scouting)
  if (teamGp >= 4) {
    const teamById = new Map(state.teams.map((t) => [t.tid, t]));
    const mvpTop3 = new Map<number, number>();
    races?.mvpRace.slice(0, 3).forEach((r, idx) => mvpTop3.set(r.pid, idx + 1));
    for (const p of state.players) {
      if (!p.watch || p.tid === state.userTid || p.tid < 0) continue;
      const abbrev = teamById.get(p.tid)?.abbrev ?? 'FA';
      const rank = mvpTop3.get(p.pid);
      if (rank !== undefined && !seen.has(`watch:${p.pid}:mvp`)) {
        candidates.push({
          priority: 58,
          category: 'other',
          key: `watch:${p.pid}:mvp`,
          item: {
            id: `hl-s${state.season}-d${state.day}-wm-${p.pid}`,
            day: state.day,
            source: 'Scouting',
            text: `Watched target ${p.ign} (${abbrev}) is ${ordinal(rank)} in the MVP race`,
            target: 'compare/watch',
            pid: p.pid,
          },
        });
      } else if (p.streak?.hot && !seen.has(`watch:${p.pid}:hot`)) {
        candidates.push({
          priority: 48,
          category: 'other',
          key: `watch:${p.pid}:hot`,
          item: {
            id: `hl-s${state.season}-d${state.day}-wh-${p.pid}`,
            day: state.day,
            source: 'Scouting',
            text: `Watched target ${p.ign} (${abbrev}) is on a hot streak`,
            target: 'compare/watch',
            pid: p.pid,
          },
        });
      }
    }
  }

  // 4. Academy & Overseas Loans
  for (const p of state.players) {
    if (p.academyTid !== state.userTid) continue;
    if (
      p.loan?.season === state.season &&
      p.loan.matchesPlayed >= 8 &&
      p.loan.wins > p.loan.losses &&
      !seen.has(`loan:${p.pid}`)
    ) {
      candidates.push({
        priority: 56,
        category: 'other',
        key: `loan:${p.pid}`,
        item: {
          id: `hl-s${state.season}-d${state.day}-loan-${p.pid}`,
          day: state.day,
          source: 'Academy',
          text: `On loan in ${p.loan.league}: ${p.ign} is ${p.loan.wins}–${p.loan.losses} with ${p.loan.clubName}`,
          target: 'world/transfers',
          pid: p.pid,
        },
      });
    } else if (
      p.tid === -3 &&
      !p.loan &&
      p.ratings.ovr >= 52 &&
      !seen.has(`acad:${p.pid}`)
    ) {
      candidates.push({
        priority: 52,
        category: 'other',
        key: `acad:${p.pid}`,
        item: {
          id: `hl-s${state.season}-d${state.day}-acad-${p.pid}`,
          day: state.day,
          source: 'Academy',
          text: `Academy ${p.role} ${p.ign} reached ${p.ratings.ovr} OVR — ready for a pro look`,
          target: 'roster/academy',
          pid: p.pid,
        },
      });
    }
  }

  // 5. Off-Role Adaptation & Midseason Expiring Contracts (Roster)
  for (const p of state.players) {
    if (p.tid !== state.userTid || p.rosterSlot >= 5) continue;
    if (p.roleAdapt?.season === state.season) {
      for (const role of ROLES) {
        const gpAt = p.roleAdapt.games[role] ?? 0;
        if (gpAt < 12) continue;
        const key = `adapt:${p.pid}:${role}`;
        if (!seen.has(key)) {
          candidates.push({
            priority: 54,
            category: 'other',
            key,
            item: {
              id: `hl-s${state.season}-d${state.day}-adapt-${p.pid}-${role}`,
              day: state.day,
              source: 'Roster',
              text: `${p.ign} hit ${gpAt} games at ${role} — on track for role mastery`,
              target: 'roster',
              pid: p.pid,
            },
          });
        }
      }
    }
  }

  if (state.day >= 12 && !seen.has('expiring:midseason')) {
    const expiringCount = state.players.filter(
      (p) =>
        p.tid === state.userTid &&
        p.rosterSlot < 5 &&
        p.ratings.ovr >= 58 &&
        p.contract.exp === state.season
    ).length;
    if (expiringCount >= 1) {
      candidates.push({
        priority: 44,
        category: 'other',
        key: 'expiring:midseason',
        item: {
          id: `hl-s${state.season}-d${state.day}-expiring`,
          day: state.day,
          source: 'Roster',
          text: `${expiringCount} key ${expiringCount === 1 ? 'starter is' : 'starters are'} on expiring deals ahead of offseason`,
          target: 'roster',
        },
      });
    }
  }

  // 6. Big Standings Surge (Rankings)
  const prevRank = state.prevStandingsRanks?.[state.userTid];
  if (teamGp >= 5 && prevRank !== undefined) {
    const curRank = getStandings(state).findIndex((t) => t.tid === state.userTid) + 1;
    const jump = prevRank - curRank;
    const recentSurge = hl.items.some(
      (it) => it.source === 'Rankings' && state.day - it.day <= 4
    );
    if (jump >= 3 && curRank > 0 && !recentSurge && !seen.has(`surge:${state.day}`)) {
      candidates.push({
        priority: 62,
        category: 'other',
        key: `surge:${state.day}`,
        item: {
          id: `hl-s${state.season}-d${state.day}-surge`,
          day: state.day,
          source: 'Rankings',
          text: `Your club jumped ▲${jump} to ${ordinal(curRank)} in the standings`,
          target: 'standings',
        },
      });
    }
  }

  // Strict anti-spam selection: max 2/day, max 1 'stat'/day, max 1/player/day
  candidates.sort((a, b) => b.priority - a.priority);
  const picked: HomeHighlight[] = [];
  const usedPids = new Set<number>();
  let statPicked = false;

  for (const c of candidates) {
    if (picked.length >= MAX_NEW_PER_DAY) break;
    if (c.category === 'stat' && statPicked) continue;
    if (c.item.pid !== undefined && usedPids.has(c.item.pid)) continue;
    picked.push(c.item);
    seen.add(c.key);
    for (const extra of c.alsoMark ?? []) seen.add(extra);
    if (c.category === 'stat') statPicked = true;
    if (c.item.pid !== undefined) usedPids.add(c.item.pid);
  }

  hl.seen = [...seen];
  if (picked.length > 0) {
    hl.items = [...picked, ...hl.items].slice(0, MAX_STORED);
  }
}

/** Up to 3 recent cross-page highlights from the last 2 match days of the current regular season. */
export function getVisibleHomeHighlights(state: LeagueState): HomeHighlight[] {
  if (state.settings.spectatorMode || Boolean(state.owner?.jobOffers) || state.phase !== 'REGULAR_SEASON') {
    return [];
  }
  const hl = state.homeHighlights;
  if (!hl || hl.season !== state.season) return [];
  return hl.items
    .filter((it) => state.day - it.day <= VISIBLE_DAYS)
    .slice(0, MAX_VISIBLE);
}
