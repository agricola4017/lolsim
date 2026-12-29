import React, { useEffect, useMemo, useState } from 'react';
import { GameRecord, PlayByPlayEvent } from '../types';
import { useNarrow } from '../utils/useNarrow';

type Objective = 'tower' | 'dragon' | 'herald' | 'baron' | 'inhibitor';
const OBJECTIVES: Record<Objective, { letter: string; name: string }> = {
  tower: { letter: 'T', name: 'tower' },
  dragon: { letter: 'D', name: 'dragon' },
  herald: { letter: 'H', name: 'herald' },
  baron: { letter: 'B', name: 'Baron' },
  inhibitor: { letter: 'I', name: 'inhibitor' },
};
const isObjective = (t: PlayByPlayEvent['type']): t is Objective => t in OBJECTIVES;

const BLUE = 'var(--accent-blue)';
const RED = 'var(--accent-red)';

interface WinPoint {
  min: number;
  win: number;
  event?: number;
}

/** Blue's chance of winning over the match: one point per event and one per two minutes. */
function winPoints(game: GameRecord, lastEvent: number): WinPoint[] {
  const events = game.playByPlay
    .slice(0, lastEvent + 1)
    .flatMap((e, i): WinPoint[] => (e.win === undefined ? [] : [{ min: e.minute, win: e.win, event: i }]));
  const minute = game.playByPlay[lastEvent]?.minute ?? 0;
  const finished = lastEvent >= game.playByPlay.length - 1;
  const samples = game.goldTimeline.flatMap((p): WinPoint[] =>
    p.win !== undefined && (finished || p.min < minute) ? [{ min: p.min, win: p.win }] : []
  );
  // A sample is taken at the end of its minute, after that minute's events
  return [...events, ...samples].sort(
    (a, b) => a.min - b.min || Number(a.event === undefined) - Number(b.event === undefined)
  );
}

/** The events that moved the win chance most, in the order they happened. */
function biggestSwings(points: WinPoint[], count: number): { point: WinPoint; change: number }[] {
  return points
    .map((point, i) => ({ point, change: point.win - (points[i - 1]?.win ?? point.win) }))
    .filter((s) => s.point.event !== undefined && s.point.win > 0 && s.point.win < 100)
    .filter((s) => Math.abs(s.change) >= 6)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, count)
    .sort((a, b) => a.point.min - b.point.min);
}

/** The value of a stepped-through series at a minute, joining the points with straight lines. */
function valueAt(series: { min: number; v: number }[], min: number): number {
  if (series.length === 0) return 0;
  let prev = series[0];
  for (const p of series) {
    if (p.min >= min) {
      if (p.min === prev.min) return p.v;
      return prev.v + ((p.v - prev.v) * (min - prev.min)) / (p.min - prev.min);
    }
    prev = p;
  }
  return prev.v;
}

const goldText = (diff: number) => `${(Math.abs(diff) / 1000).toFixed(1)}k`;

interface Props {
  game: GameRecord;
  blueName: string;
  redName: string;
  /** Last event to show. Everything after it stays hidden while a match is watched live. */
  lastEvent: number;
  axisMinutes: number;
  selectedEvent: number | null;
  onSelectEvent: (idx: number | null) => void;
}

/**
 * The whole match on one time line: a gold or win chance chart, what each side took under it, the
 * swings in words, and who was killing and dying when.
 */
export const MatchStory: React.FC<Props> = ({
  game,
  blueName,
  redName,
  lastEvent,
  axisMinutes,
  selectedEvent,
  onSelectEvent,
}) => {
  const [measure, setMeasure] = useState<'gold' | 'win'>('gold');
  const [picked, setPicked] = useState<number | null>(null);
  const narrow = useNarrow();
  const finished = lastEvent >= game.playByPlay.length - 1;
  const seen = game.playByPlay.slice(0, lastEvent + 1);
  const lastMinute = finished ? game.durationMin : (seen[seen.length - 1]?.minute ?? 0);
  useEffect(() => setPicked(null), [game.gid]);
  useEffect(() => {
    if (selectedEvent !== null) setPicked(game.playByPlay[selectedEvent]?.minute ?? null);
  }, [selectedEvent, game]);
  const at = Math.min(picked ?? lastMinute, lastMinute);

  const gold = useMemo(() => {
    const now = game.playByPlay[lastEvent];
    const past = finished || !now ? game.goldTimeline : [...game.goldTimeline.filter((p) => p.min < now.minute), { min: now.minute, diff: now.goldDiff }];
    return past.map((p) => ({ min: p.min, v: p.diff }));
  }, [game, lastEvent, finished]);
  const wins = winPoints(game, lastEvent);
  const winSeries = wins.map((p) => ({ min: p.min, v: p.win - 50 }));
  const series = measure === 'gold' ? gold : winSeries;

  const W = narrow ? 360 : 860;
  const H = narrow ? 150 : 210;
  const left = 34;
  const right = 6;
  const span = Math.max(1, axisMinutes);
  const x = (min: number) => left + (min / span) * (W - left - right);
  const top = measure === 'gold' ? Math.max(5000, Math.ceil(Math.max(0, ...gold.map((p) => Math.abs(p.v))) / 5000) * 5000) : 50;
  const y = (v: number) => H / 2 - (v / top) * (H / 2 - 8);
  const line = series.map((p) => `${x(p.min).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = series.length > 0 ? `${x(series[0].min)},${H / 2} ${line} ${x(series[series.length - 1].min)},${H / 2}` : '';
  const ticks = measure === 'gold'
    ? [top, top / 2, 0, -top / 2, -top].map((v) => ({ v, text: v === 0 ? '0' : `${Math.abs(v) / 1000}k` }))
    : [50, 25, 0, -25, -50].map((v) => ({ v, text: `${50 + Math.abs(v)}%` }));
  const clip = `story-${game.gid}`;

  // Objectives: a lane a side, dropping to a second or third row when they crowd together
  const side = (tid: number) => (tid === game.blue.tid ? 0 : 1);
  const rows: number[][] = [[], []];
  const marks = seen.flatMap((e, i) => {
    if (!isObjective(e.type) || e.tid < 0) return [];
    const lane = side(e.tid);
    const px = x(e.minute);
    let row = rows[lane].findIndex((last) => px - last >= 12);
    if (row < 0) row = rows[lane].length;
    rows[lane][row] = px;
    return [{ e, i, lane, row, px }];
  });
  const depth = [Math.max(1, rows[0].length), Math.max(1, rows[1].length)];
  const laneY = [H + 12, H + 12 + depth[0] * 12 + 8];
  const height = laneY[1] + depth[1] * 12 + 14;

  const scoreAt = [...seen].reverse().find((e) => e.minute <= at && e.score)?.score ?? [0, 0];
  const goldNow = valueAt(gold, at);
  const winNow = Math.round(valueAt(winSeries, at) + 50);
  const here = seen.filter((e) => e.minute === at && e.type !== 'draft');
  const call = here.length > 0 ? here : seen.filter((e) => e.minute < at && e.type !== 'draft').slice(-1);
  const swings = biggestSwings(wins, 3);

  const pointTo = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const min = ((((e.clientX - box.left) / box.width) * W - left) / (W - left - right)) * span;
    setPicked(Math.max(0, Math.min(lastMinute, Math.round(min))));
  };

  const kills = seen.some((e) => e.kills?.length);
  const fighters = [...game.blue.players.slice(0, 5), ...game.red.players.slice(0, 5)];
  const nameW = 66;
  const fx = (min: number) => nameW + (min / span) * (W - nameW - right);
  const rowY = (i: number) => 11 + i * 17 + (i >= 5 ? 8 : 0);
  const fightH = rowY(9) + 12;

  return (
    <div className="card match-story">
      <div className="card-title">
        <span>Match story</span>
        <span className="match-story-switch">
          {(['gold', 'win'] as const).map((m) => (
            <button key={m} type="button" className={`btn btn-sm${measure === m ? ' btn-primary' : ''}`} aria-pressed={measure === m} onClick={() => setMeasure(m)}>
              {m === 'gold' ? 'Gold' : 'Win chance'}
            </button>
          ))}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', touchAction: 'pan-y', cursor: 'crosshair' }}
        role="img"
        aria-label={`${measure === 'gold' ? 'Gold lead' : 'Win chance'} over the match, with objectives taken`}
        onPointerDown={pointTo}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons > 0) pointTo(e);
        }}
      >
        <clipPath id={`${clip}-up`}>
          <rect x={left} y={0} width={W - left} height={H / 2} />
        </clipPath>
        <clipPath id={`${clip}-down`}>
          <rect x={left} y={H / 2} width={W - left} height={H / 2} />
        </clipPath>
        {ticks.map((t) => (
          <g key={t.v}>
            <line x1={left} x2={W - right} y1={y(t.v)} y2={y(t.v)} stroke={t.v === 0 ? 'var(--border-strong)' : 'var(--border)'} />
            <text x={left - 4} y={y(t.v) + 3.5} textAnchor="end" fontSize="9.5" fill="var(--text-muted)">
              {t.text}
            </text>
          </g>
        ))}
        {area && (
          <>
            <polygon points={area} fill={BLUE} fillOpacity={0.32} clipPath={`url(#${clip}-up)`} />
            <polygon points={area} fill={RED} fillOpacity={0.32} clipPath={`url(#${clip}-down)`} />
            <polyline points={line} fill="none" stroke="var(--text-main)" strokeWidth={1.8} strokeLinejoin="round" />
          </>
        )}
        <text x={left + 5} y={14} fontSize="10.5" fontWeight={800} fill={BLUE}>{blueName} ahead</text>
        <text x={left + 5} y={H - 6} fontSize="10.5" fontWeight={800} fill={RED}>{redName} ahead</text>
        {[blueName, redName].map((name, lane) => (
          <g key={lane}>
            <text x={left - 4} y={laneY[lane] + 3.5} textAnchor="end" fontSize="9.5" fontWeight={800} fill={lane === 0 ? BLUE : RED}>
              {name}
            </text>
            <line x1={left} x2={W - right} y1={laneY[lane]} y2={laneY[lane]} stroke="var(--border)" />
          </g>
        ))}
        {marks.map(({ e, i, lane, row, px }) => (
          <g key={i} transform={`translate(${px} ${laneY[lane] + row * 12})`}>
            <circle r={5.8} fill={lane === 0 ? BLUE : RED} stroke={i === selectedEvent ? 'var(--accent-amber)' : 'var(--bg-surface)'} strokeWidth={i === selectedEvent ? 2.5 : 1} />
            <text y={2.8} textAnchor="middle" fontSize="7.5" fontWeight={800} fill="#fff">
              {OBJECTIVES[e.type as Objective].letter}
            </text>
          </g>
        ))}
        {Array.from({ length: Math.floor(span / 5) + 1 }, (_, i) => i * 5).map((m) => (
          <text key={m} x={x(m)} y={height - 3} textAnchor="middle" fontSize="9.5" fill="var(--text-muted)">
            {m}m
          </text>
        ))}
        <line x1={x(at)} x2={x(at)} y1={2} y2={height - 14} stroke="var(--accent-amber)" strokeWidth={1.6} />
        {series.length > 0 && <circle cx={x(at)} cy={y(valueAt(series, at))} r={4.5} fill="var(--accent-amber)" stroke="var(--bg-surface)" strokeWidth={2} />}
      </svg>

      <input
        type="range"
        className="match-story-scrub"
        min={0}
        max={Math.max(1, lastMinute)}
        value={at}
        aria-label="Minute of the match"
        onChange={(e) => setPicked(Number(e.target.value))}
      />
      <div className="match-story-now">
        <strong>{at}m</strong>
        <span>
          Kills <b style={{ color: BLUE }}>{scoreAt[0]}</b>–<b style={{ color: RED }}>{scoreAt[1]}</b>
        </span>
        <span>
          {Math.abs(goldNow) < 50 ? 'Gold even' : `${goldNow > 0 ? blueName : redName} +${goldText(goldNow)}`}
        </span>
        {wins.length > 0 && <span>{winNow >= 50 ? `${blueName} ${winNow}%` : `${redName} ${100 - winNow}%`}</span>}
      </div>
      <div className="match-story-call">
        {call.length === 0 ? (
          <span className="preview-sub">Both sides are farming.</span>
        ) : (
          call.slice(-3).map((e, i) => (
            <div key={i}>
              <span className="preview-sub">{e.minute}m</span> {e.text}
            </div>
          ))
        )}
      </div>
      <p className="preview-sub match-story-key">T tower · D dragon · H herald · B Baron · I inhibitor</p>

      {swings.length > 0 && (
        <>
          <strong className="match-story-head">Biggest swings</strong>
          {swings.map(({ point, change }) => (
            <button
              type="button"
              key={point.event}
              className={`swing-row${point.event === selectedEvent ? ' on' : ''}`}
              aria-pressed={point.event === selectedEvent}
              onClick={() => {
                onSelectEvent(point.event === selectedEvent ? null : point.event!);
                setPicked(point.min);
              }}
            >
              <b>{point.min}m</b>
              <span className="swing-size" style={{ color: change > 0 ? BLUE : RED }}>
                {change > 0 ? blueName : redName} +{Math.abs(change)}
              </span>
              <span>{game.playByPlay[point.event!].text}</span>
            </button>
          ))}
        </>
      )}

      {kills && (
        <>
          <strong className="match-story-head">
            Fights <span className="preview-sub">dot kill · ring assist · cross death</span>
          </strong>
          <svg viewBox={`0 0 ${W} ${fightH}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Kills, assists and deaths for each player over time">
            {fighters.map((p, i) => (
              <g key={p.pid}>
                <text x={0} y={rowY(i) + 3.5} fontSize="10.5" fontWeight={700} fill={i < 5 ? BLUE : RED} data-hover-pid={p.pid}>
                  {p.ign}
                </text>
                <line x1={nameW} x2={W - right} y1={rowY(i)} y2={rowY(i)} stroke="var(--border)" />
              </g>
            ))}
            {seen.flatMap((e, ei) =>
              (e.kills ?? []).flatMap(([killer, victim, ...assists], k) => {
                const px = fx(e.minute) + k * 3;
                const colour = (i: number) => (i < 5 ? BLUE : RED);
                return [
                  ...assists.map((a) => <circle key={`${ei}-${k}-a${a}`} cx={px} cy={rowY(a)} r={2.8} fill="none" stroke={colour(a)} strokeWidth={1.3} />),
                  <circle key={`${ei}-${k}-k`} cx={px} cy={rowY(killer)} r={4} fill={colour(killer)} />,
                  <path key={`${ei}-${k}-d`} d={`M${px - 3.5} ${rowY(victim) - 3.5}l7 7m0-7l-7 7`} stroke="var(--text-muted)" strokeWidth={1.8} />,
                ];
              })
            )}
            <line x1={fx(at)} x2={fx(at)} y1={0} y2={fightH} stroke="var(--accent-amber)" strokeWidth={1.4} />
          </svg>
        </>
      )}
    </div>
  );
};
