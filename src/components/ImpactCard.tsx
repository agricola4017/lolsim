import { Gauge } from 'lucide-react';
import { getFormTag, isStuckStar } from '../engine/form';
import { summarizeImpact } from '../engine/impact';
import { getStandings } from '../engine/league';
import { getKnownTraits, getRumor, SITUATION_LABELS } from '../engine/traits';
import { LeagueState, Player, Situation } from '../types';
import { Term } from './Term';

const ordinal = (n: number) => {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${tail}`;
};

/** The team's season on its own line, so it is never mistaken for how well the player played. */
function teamResult(state: LeagueState, tid: number): string | undefined {
  const standings = getStandings(state);
  const place = standings.findIndex((t) => t.tid === tid) + 1;
  const team = standings[place - 1];
  if (!team || team.wins + team.losses === 0) return undefined;
  const finish = team.history.find((h) => h.season === state.season)?.playoffResult;
  return `${team.abbrev}: ${team.wins}–${team.losses}, ${ordinal(place)}${finish ? `, ${finish.toLowerCase()}` : ''}`;
}

/** Splits shown to a reader hunting for hidden traits. Every match has a start, so that one is left out. */
const SPLITS: Situation[] = [
  'playoffs', 'decider', 'late_series', 'behind', 'ahead', 'long_game', 'stronger', 'former', 'season_end', 'new_style',
];

export function ImpactCard({ state, player }: { state: LeagueState; player: Player }) {
  const season = summarizeImpact(player.stats.filter((s) => s.season === state.season && !s.playoffs));
  const career = summarizeImpact(player.stats);
  const known = getKnownTraits(player);
  const rumor = getRumor(player);
  const tag = getFormTag(player, state.season);
  const result = player.tid >= 0 ? teamResult(state, player.tid) : undefined;
  const splits = SPLITS.flatMap((s) => {
    const [n, total] = player.splits?.[s] ?? [0, 0];
    return n >= 3 ? [{ situation: s, n, impact: total / n }] : [];
  });

  const tile = (label: React.ReactNode, value: number | undefined, sub: string) => (
    <div className="kpi-tile" style={{ background: 'var(--bg-surface-alt)' }}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-val">{value === undefined ? '—' : value.toFixed(0)}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );

  return (
    <div className="card">
      <div className="card-title" style={{ flexWrap: 'wrap' }}>
        <span className="row-wrap" style={{ gap: 7 }}>
          <Gauge size={16} color="var(--accent-blue)" />
          <span>Impact · Season {state.season}</span>
        </span>
        <span className="row-wrap" style={{ gap: 6 }}>
          {tag && <span className="badge">{tag === 'hot' ? '🔥 Hot' : '🧊 Cold'}</span>}
          {isStuckStar(state, player) && (
            <span className="badge" title="A very good player on a weak, losing team">Stuck star</span>
          )}
          {player.signature && (
            <span className="badge" title="A small boost when picked, and rivals try to ban it">
              Signature: {player.signature.champ}
            </span>
          )}
        </span>
      </div>

      <div className="impact-kpi-grid">
        {tile(<Term of="impact">Impact</Term>, season?.impact, career ? `Career ${career.impact.toFixed(0)} · 100 is average` : '100 is average for the role')}
        {tile('Laning', season?.laning, 'Against the lane opponent')}
        {tile('Fighting', season?.fighting, 'Damage and takedowns, minus deaths')}
        {tile('Vision', season?.vision, 'Ward and vision work')}
      </div>
      {result && <p className="page-subtitle" style={{ marginTop: 10 }}>Team result — {result}</p>}

      <div style={{ marginTop: 12 }}>
        <div className="kpi-label" style={{ marginBottom: 6 }}>Hidden traits</div>
        {known.length > 0 ? (
          <div className="stack" style={{ gap: 4 }}>
            {known.map((t) => (
              <div key={t.id}>
                <strong style={{ color: t.good ? 'var(--accent-green)' : 'var(--accent-red)' }}>{t.name}</strong>
                <span className="page-subtitle"> — {t.desc}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="page-subtitle">
            {player.age >= 26
              ? 'No special traits.'
              : rumor
                ? `Nothing confirmed. An analyst rumour says “${rumor.name}” (rumours are right about two times in three).`
                : 'Nothing confirmed yet. Traits show up with match play, and everything is known by age 26.'}
          </p>
        )}
      </div>

      {splits.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="kpi-label" style={{ marginBottom: 6 }}>Impact by situation (career)</div>
          <div className="impact-splits-grid">
            {splits.map((s) => (
              <div key={s.situation} className="impact-split-pill" title={`${s.n} matches`}>
                <span className="impact-split-label">{SITUATION_LABELS[s.situation]}</span>
                <span className="impact-split-val">
                  <strong
                    style={{
                      color:
                        s.impact >= 108
                          ? 'var(--accent-green)'
                          : s.impact <= 92
                            ? 'var(--accent-red)'
                            : undefined,
                    }}
                  >
                    {s.impact.toFixed(0)}
                  </strong>
                  <span className="preview-sub">({s.n})</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
