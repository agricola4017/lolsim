import { AwardBallot, LeagueState, Player, Team } from '../types';

/**
 * The five analysts who vote for MVP. Each has a fixed taste, so every ballot can be explained: they
 * all start from Impact and then add what they care about.
 */

export interface AwardCandidate {
  player: Player;
  tid: number;
  team?: Team;
  impact: number;
  winPct: number;
}

export const BALLOT_POINTS = [10, 6, 3];
/** MVP votes won by this little are called controversial. */
export const CLOSE_VOTE = 3;
/** Only players this high in Impact get a look from the voters. */
const BALLOT_POOL = 12;
const REIGNING_MARKDOWN = 8;

type VoterId = AwardBallot['analyst'];
const VOTERS: VoterId[] = ['numbers', 'star', 'form', 'historian', 'loyalist'];

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

const HONOURS: Record<string, number> = {
  'Regular Season MVP': 3,
  'Outstanding Player': 2,
  'Finals MVP': 2,
  '1st Team All-League': 1.5,
  Champion: 1,
};

/** How much one voter likes a candidate. Higher is better; only the order matters. */
function createTaste(state: LeagueState, field: AwardCandidate[]) {
  const reigning = state.awards.find((a) => a.season === state.season - 1)?.mvp?.pid;
  const honours = (p: Player) =>
    p.awards.filter((a) => a.season < state.season).reduce((sum, a) => sum + (HONOURS[a.type] ?? 0.5), 0);
  const titles = (t?: Team) => t?.history.filter((h) => h.playoffResult === 'Champion').length ?? 0;
  const teammates = (c: AwardCandidate) => {
    const others = field.filter((x) => x.tid === c.tid && x.player.pid !== c.player.pid);
    return others.length > 0 ? average(others.map((x) => x.impact)) : 100;
  };

  // Recent form is for the regular season. Once playoff games are on a player's record, count it from the matches
  const playoffsPlayed = state.games.some((g) => g.playoffs && g.season === state.season);
  const recentForm = (p: Player): number[] => {
    if (!playoffsPlayed) return p.recentImpact ?? [];
    return state.games
      .filter((g) => !g.playoffs && g.season === state.season)
      .flatMap((g) => [...g.blue.players, ...g.red.players].filter((b) => b.pid === p.pid && b.impact !== undefined))
      .slice(-5)
      .map((b) => b.impact!);
  };

  return (voter: VoterId, c: AwardCandidate): number => {
    const tired = c.player.pid === reigning ? REIGNING_MARKDOWN : 0;
    switch (voter) {
      case 'numbers':
        return c.impact;
      case 'star': {
        const starHonours = c.player.awards.filter(
          (a) =>
            a.season < state.season &&
            /^(regular season mvp|mvp|finals mvp|worlds mvp|worlds finals mvp|outstanding player|1st team all-league|all-worlds)$/i.test(
              a.type
            )
        ).length;
        return c.impact + 0.6 * (c.impact - teammates(c)) + 2 * Math.min(4, starHonours) - tired;
      }
      case 'form': {
        const last = recentForm(c.player);
        const recent = last.length ? average(last) : c.impact;
        return (c.impact + recent) / 2 + 40 * (c.winPct - 0.5) - tired;
      }
      case 'historian':
        return c.impact + 3 * Math.min(8, honours(c.player)) + 20 * (c.winPct - 0.5);
      case 'loyalist':
        return 0.6 * c.impact + 60 * c.winPct + 3 * Math.min(3, titles(c.team));
    }
  };
}

export interface MvpVote {
  /** Candidates from first to last: ballot points, then Impact. */
  order: AwardCandidate[];
  points: Map<number, number>;
  ballots: AwardBallot[];
  controversial: boolean;
}

export function voteMvp(state: LeagueState, field: AwardCandidate[]): MvpVote {
  const byImpact = [...field].sort((a, b) => b.impact - a.impact);
  const pool = byImpact.slice(0, BALLOT_POOL);
  const taste = createTaste(state, field);
  const points = new Map<number, number>();
  const ballots = VOTERS.map((analyst) => {
    const picks = [...pool]
      .sort((a, b) => taste(analyst, b) - taste(analyst, a) || b.impact - a.impact)
      .slice(0, BALLOT_POINTS.length)
      .map((c, i) => {
        points.set(c.player.pid, (points.get(c.player.pid) ?? 0) + BALLOT_POINTS[i]);
        return c.player.pid;
      });
    return { analyst, picks };
  });
  const of = (c: AwardCandidate) => points.get(c.player.pid) ?? 0;
  const order = [...byImpact].sort((a, b) => of(b) - of(a) || b.impact - a.impact);
  return {
    order,
    points,
    ballots,
    controversial: order.length > 1 && of(order[0]) - of(order[1]) <= CLOSE_VOTE,
  };
}

/** Order by Impact; where two neighbours are within 3 points, the voters decide between them. */
export function rankByImpact(
  state: LeagueState,
  field: AwardCandidate[],
  pool: AwardCandidate[]
): AwardCandidate[] {
  const taste = createTaste(state, field);
  const order = [...pool].sort((a, b) => b.impact - a.impact);
  for (let i = 0; i + 1 < order.length; i++) {
    const [a, b] = [order[i], order[i + 1]];
    if (a.impact - b.impact > 3) continue;
    const forSecond = VOTERS.filter((v) => taste(v, b) > taste(v, a)).length;
    if (forSecond * 2 > VOTERS.length) [order[i], order[i + 1]] = [b, a];
  }
  return order;
}
