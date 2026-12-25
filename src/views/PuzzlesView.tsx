import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Eye,
  Grid3X3,
  HelpCircle,
  Lightbulb,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import {
  evaluateMysteryGuess,
  generateImmaculateGrid,
  generateSaveTrivia,
  getHistorianRank,
  MysteryClueResult,
  pickMysteryPlayer,
  PUZZLE_UNLOCK_SEASONS,
  puzzleRewardKey,
  seasonsUntilPuzzles,
} from '../engine/puzzles';
import { formatTokenPieces, getTokens } from '../engine/quests';
import { LeagueState, Player, Role } from '../types';
import { formatMoney, getRatingColor } from '../utils/format';

export interface PuzzlesViewProps {
  state: LeagueState;
  onRecordPuzzleReward: (
    puzzleId: string,
    points: number,
    cashK: number,
    pieces: number
  ) => void;
  onSelectPlayer: (pid: number) => void;
}

type PuzzleTab = 'grid' | 'mystery' | 'trivia';

const MAX_MYSTERY_GUESSES = 6;

const ROLE_COLORS: Record<Role, string> = {
  TOP: '#d97706',
  JGL: '#059669',
  MID: '#2563eb',
  ADC: '#dc2626',
  SUP: '#7c3aed',
};

function getPlayerDebutSeason(p: Player): number {
  return p.ratingsHistory[0]?.season ?? p.bornYear + p.age;
}

function getTeamLabel(p: Player, teamAbbrevMap: Map<number, string>): string {
  if (p.tid >= 0) return teamAbbrevMap.get(p.tid) ?? `T${p.tid}`;
  if (p.tid === -2) return 'Retired';
  return p.tid === -3 ? 'Academy' : 'Free Agent';
}

export const PuzzlesView: React.FC<PuzzlesViewProps> = ({
  state,
  onRecordPuzzleReward,
  onSelectPlayer,
}) => {
  const [activeTab, setActiveTab] = useState<PuzzleTab>('grid');

  // Seeds for regenerating each puzzle dynamically
  const [gridSeed, setGridSeed] = useState(0);
  const [mysterySeed, setMysterySeed] = useState(0);
  const [triviaSeed, setTriviaSeed] = useState(0);

  const lore = state.loreProgress ?? {
    points: 0,
    solvedPuzzleIds: [],
    triviaCorrect: 0,
    triviaAttempted: 0,
    streak: 0,
  };
  const claimedRewards = useMemo(
    () => new Set(lore.solvedPuzzleIds.map(puzzleRewardKey)),
    [lore.solvedPuzzleIds]
  );
  const rank = useMemo(() => getHistorianRank(lore.points), [lore.points]);
  const rankPct = useMemo(
    () => Math.min(100, Math.round((lore.points / Math.max(1, rank.nextAt)) * 100)),
    [lore.points, rank.nextAt]
  );

  const teamMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t])),
    [state.teams]
  );
  const teamAbbrevMap = useMemo(
    () => new Map(state.teams.map((t) => [t.tid, t.abbrev])),
    [state.teams]
  );
  const playerMap = useMemo(
    () => new Map(state.players.map((p) => [p.pid, p])),
    [state.players]
  );

  // =========================================================================
  // TAB 1: 3x3 Immaculate League Grid
  // =========================================================================
  const gridPuzzle = useMemo(
    () => generateImmaculateGrid(state, gridSeed),
    [state, gridSeed]
  );
  const [solvedCells, setSolvedCells] = useState<Record<string, number>>({});
  const [activeCell, setActiveCell] = useState<{ r: number; c: number } | null>(null);
  const [gridSearch, setGridSearch] = useState('');
  const [wrongCellKey, setWrongCellKey] = useState<string | null>(null);
  const [wrongMsg, setWrongMsg] = useState<string | null>(null);
  const [showHints, setShowHints] = useState(false);
  const [gridJustWon, setGridJustWon] = useState(false);
  const [gridPaid, setGridPaid] = useState(false);

  // Reset local grid progress if season changes and yields a different puzzle id
  useEffect(() => {
    setSolvedCells({});
    setActiveCell(null);
    setGridSearch('');
    setWrongCellKey(null);
    setWrongMsg(null);
    setGridJustWon(false);
    setGridPaid(false);
  }, [gridPuzzle.id]);

  const solvedCellCount = Object.keys(solvedCells).length;
  const gridAlreadyRewarded = claimedRewards.has(puzzleRewardKey(gridPuzzle.id));

  const gridSearchResults = useMemo(() => {
    if (!activeCell) return [];
    const q = gridSearch.trim().toLowerCase();
    const pool = q
      ? state.players.filter(
          (p) =>
            p.ign.toLowerCase().includes(q) ||
            `${p.firstName} ${p.lastName}`.toLowerCase().includes(q)
        )
      : state.players;
    return [...pool]
      .sort((a, b) => b.peakOvr - a.peakOvr || b.ratings.ovr - a.ratings.ovr)
      .slice(0, 14);
  }, [activeCell, gridSearch, state.players]);

  const handleGridPick = (player: Player) => {
    if (!activeCell) return;
    const { r, c } = activeCell;
    const cellKey = `${r}-${c}`;
    if (solvedCells[cellKey] !== undefined) return;

    const validPids = gridPuzzle.validPidsByCell[r]?.[c] ?? [];
    if (validPids.includes(player.pid)) {
      const nextSolved = { ...solvedCells, [cellKey]: player.pid };
      setSolvedCells(nextSolved);
      setWrongCellKey(null);
      setWrongMsg(null);
      setGridSearch('');
      setActiveCell(null);

      if (Object.keys(nextSolved).length === 9) {
        setGridJustWon(true);
        if (!gridAlreadyRewarded) {
          setGridPaid(true);
          onRecordPuzzleReward(gridPuzzle.id, 30, 150, 1);
        }
      }
    } else {
      setWrongCellKey(cellKey);
      setWrongMsg(
        `${player.ign} does not match "${gridPuzzle.rows[r].label}" + "${gridPuzzle.cols[c].label}".`
      );
      window.setTimeout(() => {
        setWrongCellKey((prev) => (prev === cellKey ? null : prev));
      }, 500);
    }
  };

  const handleNewGrid = () => {
    setGridSeed((s) => s + 1);
    setShowHints(false);
  };

  const activeCellHint = useMemo(() => {
    if (!showHints || !activeCell) return null;
    const valid = gridPuzzle.validPidsByCell[activeCell.r]?.[activeCell.c] ?? [];
    const samplePid = valid[0];
    const sample = samplePid !== undefined ? playerMap.get(samplePid) : undefined;
    if (!sample) return null;
    return `${valid.length} eligible player${valid.length === 1 ? '' : 's'} · e.g. starts with "${sample.ign[0]}" (${sample.role}, ${getTeamLabel(sample, teamAbbrevMap)})`;
  }, [showHints, activeCell, gridPuzzle, playerMap, teamAbbrevMap]);

  // =========================================================================
  // TAB 2: Guess the Legend (Mystery Player)
  // =========================================================================
  const mysteryPuzzleId = `mystery-s${state.season}-${mysterySeed}`;
  const mysteryAlreadyRewarded = claimedRewards.has(puzzleRewardKey(mysteryPuzzleId));

  // The answer is picked once per puzzle. Simming a day must not swap it while clues are showing.
  const [mysteryPick, setMysteryPick] = useState(() => ({
    puzzleId: mysteryPuzzleId,
    pid: pickMysteryPlayer(state, mysterySeed).pid,
  }));
  let mysteryPid = mysteryPick.pid;
  if (mysteryPick.puzzleId !== mysteryPuzzleId) {
    mysteryPid = pickMysteryPlayer(state, mysterySeed).pid;
    setMysteryPick({ puzzleId: mysteryPuzzleId, pid: mysteryPid });
  }
  const mysteryTarget = playerMap.get(mysteryPid) ?? state.players[0];

  const [mysteryGuesses, setMysteryGuesses] = useState<MysteryClueResult[]>([]);
  const [mysterySearch, setMysterySearch] = useState('');
  const [mysteryGaveUp, setMysteryGaveUp] = useState(false);
  const [mysteryPaid, setMysteryPaid] = useState(false);

  useEffect(() => {
    setMysteryGuesses([]);
    setMysterySearch('');
    setMysteryGaveUp(false);
    setMysteryPaid(false);
  }, [mysteryPuzzleId]);

  const mysteryWon = mysteryGuesses.some((g) => g.correct);
  const mysteryFinished =
    mysteryWon || mysteryGaveUp || mysteryGuesses.length >= MAX_MYSTERY_GUESSES;

  const guessedPidSet = useMemo(
    () => new Set(mysteryGuesses.map((g) => g.guess.pid)),
    [mysteryGuesses]
  );

  const mysteryDropdownPlayers = useMemo(() => {
    if (mysteryFinished) return [];
    const q = mysterySearch.trim().toLowerCase();
    if (!q) return [];
    return state.players
      .filter(
        (p) =>
          !guessedPidSet.has(p.pid) &&
          (p.ign.toLowerCase().includes(q) ||
            `${p.firstName} ${p.lastName}`.toLowerCase().includes(q))
      )
      .sort((a, b) => b.peakOvr - a.peakOvr || b.ratings.ovr - a.ratings.ovr)
      .slice(0, 10);
  }, [mysteryFinished, mysterySearch, state.players, guessedPidSet]);

  const handleMysteryGuess = (guessPlayer: Player) => {
    if (mysteryFinished || guessedPidSet.has(guessPlayer.pid)) return;
    const result = evaluateMysteryGuess(mysteryTarget, guessPlayer);
    const nextGuesses = [...mysteryGuesses, result];
    setMysteryGuesses(nextGuesses);
    setMysterySearch('');

    if (result.correct && !mysteryAlreadyRewarded) {
      setMysteryPaid(true);
      onRecordPuzzleReward(mysteryPuzzleId, 25, 120, 1);
    }
  };

  // =========================================================================
  // TAB 3: Save-History Trivia
  // =========================================================================
  const triviaQuestions = useMemo(
    () => generateSaveTrivia(state, triviaSeed),
    [state, triviaSeed]
  );
  const [triviaSelections, setTriviaSelections] = useState<Record<string, number>>({});
  const [triviaPaid, setTriviaPaid] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    setTriviaSelections({});
    setTriviaPaid(new Set());
  }, [triviaSeed, state.season]);

  const handleTriviaAnswer = (qId: string, optionIdx: number, correctIdx: number) => {
    if (triviaSelections[qId] !== undefined) return;
    setTriviaSelections((prev) => ({ ...prev, [qId]: optionIdx }));
    if (optionIdx === correctIdx && !claimedRewards.has(puzzleRewardKey(qId))) {
      setTriviaPaid((prev) => new Set(prev).add(qId));
      onRecordPuzzleReward(qId, 10, 50, 0);
    }
  };

  const seasonsLeft = seasonsUntilPuzzles(state);
  if (seasonsLeft > 0) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '32px 18px' }}>
        <BookOpen size={28} color="var(--text-muted)" />
        <h1 className="page-title" style={{ marginTop: 8 }}>
          History puzzles open after {PUZZLE_UNLOCK_SEASONS} seasons
        </h1>
        <p className="page-subtitle" style={{ marginTop: 6 }}>
          They use your own league&apos;s champions and stars, so there needs to be some history
          first. {seasonsLeft} more season{seasonsLeft === 1 ? '' : 's'} to go.
        </p>
      </div>
    );
  }

  return (
    <div className="stack">
      <style>{`
        @keyframes lolsim-shake {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-6px); }
          40% { transform: translateX(6px); }
          60% { transform: translateX(-4px); }
          80% { transform: translateX(4px); }
        }
        .lolsim-shake {
          animation: lolsim-shake 0.38s ease-in-out;
        }
      `}</style>

      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={22} color="var(--accent-blue)" />
            League History Puzzles &amp; Lore Trivia
          </h1>
          <p className="page-subtitle">
            Test your knowledge of your own save&apos;s champions, stars, and franchises to earn cash and pieces of a development token.
          </p>
        </div>
      </div>

      {/* Header KPI Strip */}
      <div className="grid-4">
        <div className="kpi-tile">
          <div className="kpi-label">Historian Rank</div>
          <div
            className="kpi-val"
            style={{
              fontSize: 19,
              color: 'var(--accent-blue)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Award size={18} />
            {rank.title}
          </div>
          <div className="kpi-sub">Next tier at {rank.nextAt} pts</div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Lore Points</div>
          <div
            className="kpi-val"
            style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}
          >
            <span>{lore.points}</span>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-muted)' }}>
              / {rank.nextAt}
            </span>
          </div>
          <div className="rating-bar-track" style={{ height: 6, marginTop: 6 }}>
            <div
              className="rating-bar-fill"
              style={{ width: `${rankPct}%`, background: 'var(--accent-blue)' }}
            />
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Solved Puzzles</div>
          <div
            className="kpi-val"
            style={{ color: 'var(--accent-green)', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Trophy size={18} />
            {lore.solvedPuzzleIds.length}
          </div>
          <div className="kpi-sub">
            Lore Streak: {lore.streak}
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-label">Development Tokens</div>
          <div
            className="kpi-val"
            style={{
              color:
                getTokens(state) > 0
                  ? 'var(--accent-amber)'
                  : 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Zap size={18} />
            {formatTokenPieces(state.devTokenPieces ?? 0)}
          </div>
          <div className="kpi-sub">Spend in Rivalry &amp; Quests Hub</div>
        </div>
      </div>

      {/* Interactive Mode Tabs */}
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'grid' ? 'active' : ''}`}
          onClick={() => setActiveTab('grid')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Grid3X3 size={14} />
          3×3 Immaculate League Grid
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'mystery' ? 'active' : ''}`}
          onClick={() => setActiveTab('mystery')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <HelpCircle size={14} />
          Guess the Legend
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'trivia' ? 'active' : ''}`}
          onClick={() => setActiveTab('trivia')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Sparkles size={14} />
          Save-History Trivia
        </button>
      </div>

      {/* =====================================================================
          TAB 1: 3x3 IMMACULATE LEAGUE GRID
         ===================================================================== */}
      {activeTab === 'grid' && (
        <div className="stack">
          <div className="card">
            <div className="card-title" style={{ flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>3×3 Immaculate League Grid</span>
                  <span
                    className="badge"
                    style={{
                      background:
                        solvedCellCount === 9
                          ? 'rgba(34, 160, 85, 0.16)'
                          : 'var(--bg-surface-alt)',
                      color:
                        solvedCellCount === 9 ? 'var(--accent-green)' : 'var(--text-muted)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    {solvedCellCount} / 9 Solved
                  </span>
                  {gridAlreadyRewarded && (
                    <span
                      className="badge"
                      style={{
                        background: 'rgba(34, 160, 85, 0.16)',
                        color: 'var(--accent-green)',
                        border: '1px solid rgba(34, 160, 85, 0.4)',
                      }}
                    >
                      Season Reward Claimed
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', marginTop: 2 }}>
                  Fill all 9 cells with players matching both row &amp; column criteria to earn +30 Lore Pts, +$150K Cash &amp; +¼ token. Pays once per season.
                </div>
              </div>

              <div className="row-wrap">
                <button
                  type="button"
                  className={`btn btn-sm ${showHints ? 'btn-primary' : ''}`}
                  onClick={() => setShowHints((v) => !v)}
                >
                  <Lightbulb size={13} />
                  {showHints ? 'Hide Hints' : 'Reveal Hints'}
                </button>
                <button type="button" className="btn btn-sm" onClick={handleNewGrid}>
                  <RefreshCw size={13} />
                  New Grid
                </button>
              </div>
            </div>

            {/* Celebration Banner */}
            {(gridJustWon || solvedCellCount === 9) && (
              <div
                style={{
                  marginBottom: 12,
                  padding: '10px 14px',
                  borderRadius: 'var(--radius)',
                  background: 'var(--row-success)',
                  border: '1px solid var(--accent-green)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: 'var(--accent-green)' }}>
                  <Trophy size={18} />
                  {gridPaid
                    ? 'Immaculate Grid Completed! +30 Lore Pts · +$150K Cash · +¼ token!'
                    : "Immaculate Grid Completed! You already claimed this season's grid reward."}
                </div>
                <button type="button" className="btn btn-sm btn-success" onClick={handleNewGrid}>
                  <RefreshCw size={13} />
                  Play Another Grid
                </button>
              </div>
            )}

            {/* Wrong Guess Feedback */}
            {wrongMsg && (
              <div
                style={{
                  marginBottom: 10,
                  padding: '8px 12px',
                  borderRadius: 'var(--radius)',
                  background: 'var(--row-danger)',
                  border: '1px solid rgba(220, 53, 69, 0.45)',
                  color: 'var(--accent-red)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span>{wrongMsg}</span>
                <button
                  type="button"
                  onClick={() => setWrongMsg(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 2,
                    color: 'inherit',
                  }}
                  aria-label="Dismiss hint"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Responsive 3x3 Grid Matrix */}
            <div style={{ overflowX: 'auto' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(92px, 145px) repeat(3, minmax(92px, 1fr))',
                  gap: 8,
                  minWidth: 375,
                }}
              >
                {/* Top-Left Corner */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: 0.4,
                    padding: 6,
                  }}
                >
                  Season {state.season}
                </div>

                {/* Column Criteria Headers */}
                {gridPuzzle.cols.map((col) => (
                  <div
                    key={col.id}
                    style={{
                      background: 'var(--bg-surface-alt)',
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius)',
                      padding: '8px 6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      textAlign: 'center',
                      fontWeight: 800,
                      fontSize: 12.5,
                    }}
                  >
                    {col.label}
                  </div>
                ))}

                {/* 3 Rows */}
                {gridPuzzle.rows.map((row, r) => (
                  <React.Fragment key={row.id}>
                    {/* Row Header */}
                    <div
                      style={{
                        background: 'var(--bg-surface-alt)',
                        border: '1px solid var(--border-strong)',
                        borderRadius: 'var(--radius)',
                        padding: '8px 8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        fontWeight: 800,
                        fontSize: 12.5,
                      }}
                    >
                      {row.label}
                    </div>

                    {/* 3 Cells */}
                    {gridPuzzle.cols.map((col, c) => {
                      const key = `${r}-${c}`;
                      const solvedPid = solvedCells[key];
                      const solvedPlayer =
                        solvedPid !== undefined ? playerMap.get(solvedPid) : undefined;
                      const solvedTeam =
                        solvedPlayer && solvedPlayer.tid >= 0
                          ? teamMap.get(solvedPlayer.tid)
                          : undefined;
                      const isSelected = activeCell?.r === r && activeCell?.c === c;
                      const isShaking = wrongCellKey === key;
                      const validCount = gridPuzzle.validPidsByCell[r]?.[c]?.length ?? 0;

                      if (solvedPlayer) {
                        return (
                          <div
                            key={`${key}-${col.id}`}
                            style={{
                              minHeight: 88,
                              borderRadius: 'var(--radius)',
                              border: '2px solid var(--accent-green)',
                              background: 'var(--row-success)',
                              padding: '8px 6px',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 5,
                              textAlign: 'center',
                            }}
                          >
                            <PlayerAvatar
                              avatar={solvedPlayer.avatar}
                              primaryColor={solvedTeam?.color}
                              secondaryColor={solvedTeam?.secondaryColor}
                              size={36}
                            />
                            <button
                              type="button"
                              className="player-link"
                              data-pid={solvedPlayer.pid} onClick={() => onSelectPlayer(solvedPlayer.pid)}
                              style={{
                                fontSize: 12.5,
                                fontWeight: 800,
                                color: 'var(--accent-green)',
                                textAlign: 'center',
                              }}
                            >
                              {solvedPlayer.ign}
                            </button>
                            <span style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              {solvedPlayer.role} · {getTeamLabel(solvedPlayer, teamAbbrevMap)}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <button
                          key={`${key}-${col.id}`}
                          type="button"
                          className={isShaking ? 'lolsim-shake' : undefined}
                          onClick={() => {
                            setActiveCell({ r, c });
                            setGridSearch('');
                            setWrongMsg(null);
                          }}
                          style={{
                            minHeight: 88,
                            borderRadius: 'var(--radius)',
                            border: isShaking
                              ? '2px solid var(--accent-red)'
                              : isSelected
                                ? '2px solid var(--accent-blue)'
                                : '1px dashed var(--border-strong)',
                            background: isShaking
                              ? 'var(--row-danger)'
                              : isSelected
                                ? 'var(--row-user)'
                                : 'var(--bg-surface)',
                            padding: '8px 6px',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 4,
                            cursor: 'pointer',
                            transition: 'border-color 0.12s, background 0.12s',
                          }}
                        >
                          <span
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: isSelected ? 'var(--accent-blue)' : 'var(--text-muted)',
                            }}
                          >
                            {isSelected ? 'Searching...' : '+ Pick Player'}
                          </span>
                          {showHints && (
                            <span
                              className="badge"
                              style={{
                                background: 'var(--bg-surface-alt)',
                                color: 'var(--text-muted)',
                                border: '1px solid var(--border)',
                                fontSize: 10,
                              }}
                            >
                              {validCount} valid
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>

            {/* Inline Player Search Picker for Active Cell */}
            {activeCell && (
              <div
                style={{
                  marginTop: 14,
                  padding: 12,
                  borderRadius: 'var(--radius)',
                  border: '1px solid var(--accent-blue)',
                  background: 'var(--bg-surface-alt)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: 13 }}>
                    Cell ({activeCell.r + 1}, {activeCell.c + 1}):{' '}
                    <span style={{ color: 'var(--accent-blue)' }}>
                      {gridPuzzle.rows[activeCell.r].label}
                    </span>{' '}
                    ×{' '}
                    <span style={{ color: 'var(--accent-blue)' }}>
                      {gridPuzzle.cols[activeCell.c].label}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setActiveCell(null)}
                  >
                    <X size={13} />
                    Close Picker
                  </button>
                </div>

                {activeCellHint && (
                  <div
                    style={{
                      marginBottom: 8,
                      fontSize: 12,
                      color: 'var(--accent-amber)',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Lightbulb size={13} />
                    {activeCellHint}
                  </div>
                )}

                <div style={{ position: 'relative', marginBottom: 8 }}>
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    type="text"
                    className="input"
                    autoFocus
                    placeholder="Type a player IGN to search..."
                    value={gridSearch}
                    onChange={(e) => setGridSearch(e.target.value)}
                    style={{ width: '100%', paddingLeft: 32 }}
                  />
                </div>

                {gridSearchResults.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '6px 2px' }}>
                    No matching players found.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                      gap: 6,
                      maxHeight: 240,
                      overflowY: 'auto',
                    }}
                  >
                    {gridSearchResults.map((p) => {
                      const pTeam = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
                      return (
                        <button
                          key={p.pid}
                          type="button"
                          onClick={() => handleGridPick(p)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            padding: '6px 8px',
                            borderRadius: 'var(--radius)',
                            border: '1px solid var(--border)',
                            background: 'var(--bg-surface)',
                            cursor: 'pointer',
                            textAlign: 'left',
                          }}
                        >
                          <PlayerAvatar
                            avatar={p.avatar}
                            primaryColor={pTeam?.color}
                            secondaryColor={pTeam?.secondaryColor}
                            size={30}
                          />
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: 12.5,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {p.ign}
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                              <span
                                className="badge role-badge"
                                style={{
                                  background: ROLE_COLORS[p.role],
                                  fontSize: 9.5,
                                  minWidth: 26,
                                  padding: '0 4px',
                                }}
                              >
                                {p.role}
                              </span>
                              <span>{getTeamLabel(p, teamAbbrevMap)}</span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: GUESS THE LEGEND (POELTL-STYLE MYSTERY PLAYER)
         ===================================================================== */}
      {activeTab === 'mystery' && (
        <div className="stack">
          <div className="card">
            <div className="card-title" style={{ flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span>Guess the Legend</span>
                  <span
                    className="badge"
                    style={{
                      background: mysteryWon
                        ? 'rgba(34, 160, 85, 0.16)'
                        : 'var(--bg-surface-alt)',
                      color: mysteryWon ? 'var(--accent-green)' : 'var(--text-muted)',
                      border: '1px solid var(--border-strong)',
                    }}
                  >
                    Guess {Math.min(mysteryGuesses.length, MAX_MYSTERY_GUESSES)} / {MAX_MYSTERY_GUESSES}
                  </span>
                  {mysteryAlreadyRewarded && (
                    <span
                      className="badge"
                      style={{
                        background: 'rgba(34, 160, 85, 0.16)',
                        color: 'var(--accent-green)',
                        border: '1px solid rgba(34, 160, 85, 0.4)',
                      }}
                    >
                      Season Reward Claimed
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', marginTop: 2 }}>
                  Identify the mystery league player in 6 tries! Solve to earn +25 Lore Pts, +$120K Cash &amp; +¼ token. Pays once per season.
                </div>
              </div>

              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={mysteryFinished}
                  onClick={() => setMysteryGaveUp(true)}
                >
                  <Eye size={13} />
                  Give Up &amp; Reveal
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setMysterySeed((s) => s + 1)}
                >
                  <RefreshCw size={13} />
                  New Mystery Player
                </button>
              </div>
            </div>

            {/* Search Dropdown */}
            {!mysteryFinished && (
              <div style={{ position: 'relative', marginBottom: 14 }}>
                <div style={{ position: 'relative' }}>
                  <Search
                    size={15}
                    style={{
                      position: 'absolute',
                      left: 10,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'var(--text-muted)',
                    }}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Search a player IGN to submit guess..."
                    value={mysterySearch}
                    onChange={(e) => setMysterySearch(e.target.value)}
                    style={{ width: '100%', paddingLeft: 34 }}
                  />
                </div>

                {mysterySearch.trim().length > 0 && (
                  <div
                    style={{
                      marginTop: 6,
                      border: '1px solid var(--border-strong)',
                      borderRadius: 'var(--radius)',
                      background: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-md)',
                      maxHeight: 240,
                      overflowY: 'auto',
                    }}
                  >
                    {mysteryDropdownPlayers.length === 0 ? (
                      <div style={{ padding: '10px 12px', fontSize: 12.5, color: 'var(--text-muted)' }}>
                        No eligible players match &ldquo;{mysterySearch}&rdquo;.
                      </div>
                    ) : (
                      mysteryDropdownPlayers.map((p) => {
                        const pTeam = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
                        return (
                          <button
                            key={p.pid}
                            type="button"
                            onClick={() => handleMysteryGuess(p)}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                              padding: '8px 12px',
                              background: 'transparent',
                              border: 'none',
                              borderBottom: '1px solid var(--border)',
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <PlayerAvatar
                                avatar={p.avatar}
                                primaryColor={pTeam?.color}
                                secondaryColor={pTeam?.secondaryColor}
                                size={28}
                              />
                              <span style={{ fontWeight: 700 }}>{p.ign}</span>
                              <span
                                className="badge role-badge"
                                style={{ background: ROLE_COLORS[p.role], fontSize: 10, minWidth: 28 }}
                              >
                                {p.role}
                              </span>
                            </div>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                              {getTeamLabel(p, teamAbbrevMap)} · {p.region} ·{' '}
                              <span className={getRatingColor(p.peakOvr)}>Peak {p.peakOvr}</span>
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Revealed Target Banner (Win, Give Up, or Out of Tries) */}
            {mysteryFinished && (
              <div
                style={{
                  marginBottom: 14,
                  padding: 12,
                  borderRadius: 'var(--radius)',
                  border: `1px solid ${mysteryWon ? 'var(--accent-green)' : 'var(--accent-amber)'}`,
                  background: mysteryWon ? 'var(--row-success)' : 'var(--row-warning)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <PlayerAvatar
                    avatar={mysteryTarget.avatar}
                    primaryColor={teamMap.get(mysteryTarget.tid)?.color}
                    secondaryColor={teamMap.get(mysteryTarget.tid)?.secondaryColor}
                    size={48}
                  />
                  <div>
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: 14.5,
                        color: mysteryWon ? 'var(--accent-green)' : 'var(--accent-amber)',
                      }}
                    >
                      {mysteryWon
                        ? `Solved in ${mysteryGuesses.length}/${MAX_MYSTERY_GUESSES} guesses! ${mysteryPaid ? '(+25 Lore Pts · +$120K · +¼ token)' : "(You already claimed this season's reward)"}`
                        : mysteryGaveUp
                          ? 'Mystery Legend Revealed'
                          : 'Out of Guesses! The Mystery Legend was:'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 3 }}>
                      <button
                        type="button"
                        className="player-link"
                        data-pid={mysteryTarget.pid} onClick={() => onSelectPlayer(mysteryTarget.pid)}
                        style={{ fontSize: 15 }}
                      >
                        {mysteryTarget.ign}
                      </button>
                      <span
                        className="badge role-badge"
                        style={{ background: ROLE_COLORS[mysteryTarget.role], fontSize: 10 }}
                      >
                        {mysteryTarget.role}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {getTeamLabel(mysteryTarget, teamAbbrevMap)} · {mysteryTarget.region} · Age {mysteryTarget.age} · Peak{' '}
                        <span className={getRatingColor(mysteryTarget.peakOvr)}>
                          {mysteryTarget.peakOvr}
                        </span>{' '}
                        · Debut S{getPlayerDebutSeason(mysteryTarget)}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setMysterySeed((s) => s + 1)}
                >
                  <RefreshCw size={13} />
                  Play Again
                </button>
              </div>
            )}

            {/* Clue Legend */}
            <div
              className="row-wrap"
              style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 10 }}
            >
              <span
                className="badge"
                style={{ background: 'rgba(34, 160, 85, 0.16)', color: 'var(--accent-green)' }}
              >
                ✓ Exact Match
              </span>
              <span
                className="badge"
                style={{ background: 'rgba(245, 158, 11, 0.16)', color: 'var(--accent-amber)' }}
              >
                ↑ Target is Higher
              </span>
              <span
                className="badge"
                style={{ background: 'rgba(37, 99, 235, 0.16)', color: 'var(--accent-blue)' }}
              >
                ↓ Target is Lower
              </span>
              <span
                className="badge"
                style={{ background: 'rgba(220, 53, 69, 0.14)', color: 'var(--accent-red)' }}
              >
                ✗ No Match
              </span>
            </div>

            {/* Guesses Table */}
            {mysteryGuesses.length === 0 ? (
              <div
                style={{
                  padding: '22px 12px',
                  textAlign: 'center',
                  color: 'var(--text-muted)',
                  fontSize: 13,
                  border: '1px dashed var(--border-strong)',
                  borderRadius: 'var(--radius)',
                }}
              >
                Search any player above to make your first guess!
              </div>
            ) : (
              <div className="table-wrap">
                <table className="z-table">
                  <thead>
                    <tr>
                      <th className="sticky-col">Guess</th>
                      <th>Role</th>
                      <th>Region</th>
                      <th>Age</th>
                      <th>Peak OVR</th>
                      <th>Debut</th>
                      <th>Shared Team</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mysteryGuesses.map((res, idx) => {
                      const p = res.guess;
                      const pTeam = p.tid >= 0 ? teamMap.get(p.tid) : undefined;
                      const debut = getPlayerDebutSeason(p);

                      const cmpStyle = (cmp: 'exact' | 'higher' | 'lower') => {
                        if (cmp === 'exact') {
                          return {
                            background: 'rgba(34, 160, 85, 0.18)',
                            color: 'var(--accent-green)',
                            border: '1px solid rgba(34, 160, 85, 0.4)',
                          };
                        }
                        if (cmp === 'higher') {
                          return {
                            background: 'rgba(245, 158, 11, 0.16)',
                            color: 'var(--accent-amber)',
                            border: '1px solid rgba(245, 158, 11, 0.4)',
                          };
                        }
                        return {
                          background: 'rgba(37, 99, 235, 0.15)',
                          color: 'var(--accent-blue)',
                          border: '1px solid rgba(37, 99, 235, 0.4)',
                        };
                      };

                      const cmpArrow = (cmp: 'exact' | 'higher' | 'lower') =>
                        cmp === 'exact' ? '✓' : cmp === 'higher' ? '↑' : '↓';

                      const boolStyle = (ok: boolean) =>
                        ok
                          ? {
                              background: 'rgba(34, 160, 85, 0.18)',
                              color: 'var(--accent-green)',
                              border: '1px solid rgba(34, 160, 85, 0.4)',
                            }
                          : {
                              background: 'rgba(220, 53, 69, 0.14)',
                              color: 'var(--accent-red)',
                              border: '1px solid rgba(220, 53, 69, 0.35)',
                            };

                      return (
                        <tr key={`${p.pid}-${idx}`} className={res.correct ? 'row-success' : undefined}>
                          <td className="sticky-col">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <PlayerAvatar
                                avatar={p.avatar}
                                primaryColor={pTeam?.color}
                                secondaryColor={pTeam?.secondaryColor}
                                size={26}
                              />
                              <button
                                type="button"
                                className="player-link"
                                data-pid={p.pid} onClick={() => onSelectPlayer(p.pid)}
                              >
                                {p.ign}
                              </button>
                            </div>
                          </td>
                          <td>
                            <span className="badge" style={boolStyle(res.roleMatch)}>
                              {p.role} {res.roleMatch ? '✓' : '✗'}
                            </span>
                          </td>
                          <td>
                            <span className="badge" style={boolStyle(res.regionMatch)}>
                              {p.region} {res.regionMatch ? '✓' : '✗'}
                            </span>
                          </td>
                          <td>
                            <span className="badge" style={cmpStyle(res.ageCmp)}>
                              {p.age} {cmpArrow(res.ageCmp)}
                            </span>
                          </td>
                          <td>
                            <span className="badge" style={cmpStyle(res.ovrCmp)}>
                              {p.peakOvr} {cmpArrow(res.ovrCmp)}
                            </span>
                          </td>
                          <td>
                            <span className="badge" style={cmpStyle(res.debutCmp)}>
                              S{debut} {cmpArrow(res.debutCmp)}
                            </span>
                          </td>
                          <td>
                            <span className="badge" style={boolStyle(res.sharedTeam)}>
                              {res.sharedTeam ? '✓ Yes' : '✗ No'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: SAVE-HISTORY TRIVIA
         ===================================================================== */}
      {activeTab === 'trivia' && (
        <div className="stack">
          <div className="card">
            <div className="card-title" style={{ flexWrap: 'wrap' }}>
              <div>
                <span>Save-History Trivia</span>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)', marginTop: 2 }}>
                  Generated live from your league&apos;s champions, MVPs, VORP/DPM leaders, and roster stars. Each correct answer awards +10 Lore Pts &amp; +{formatMoney(50)} Cash, once per season for each type of question!
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setTriviaSeed((s) => s + 1)}
              >
                <RefreshCw size={13} />
                New Trivia Set
              </button>
            </div>

            {triviaQuestions.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '16px 4px' }}>
                Simulate a few games or complete a season to unlock rich Save-History Trivia questions!
              </div>
            ) : (
              <div className="grid-2">
                {triviaQuestions.map((q, qIdx) => {
                  const chosen = triviaSelections[q.id];
                  const isAnswered = chosen !== undefined;
                  const isCorrect = isAnswered && chosen === q.correctIndex;
                  const previouslySolved =
                    claimedRewards.has(puzzleRewardKey(q.id)) && !triviaPaid.has(q.id);

                  return (
                    <div
                      key={q.id}
                      style={{
                        border: `1px solid ${
                          isAnswered
                            ? isCorrect
                              ? 'var(--accent-green)'
                              : 'var(--accent-red)'
                            : 'var(--border-strong)'
                        }`,
                        background: isAnswered
                          ? isCorrect
                            ? 'var(--row-success)'
                            : 'var(--row-danger)'
                          : 'var(--bg-surface-alt)',
                        borderRadius: 'var(--radius)',
                        padding: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <span
                          className="badge"
                          style={{
                            background: 'var(--bg-surface)',
                            color: 'var(--text-muted)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          Q{qIdx + 1} · +10 Pts · +$50K
                        </span>
                        {previouslySolved && !isAnswered && (
                          <span
                            className="badge"
                            style={{
                              background: 'rgba(34, 160, 85, 0.16)',
                              color: 'var(--accent-green)',
                              border: '1px solid rgba(34, 160, 85, 0.35)',
                              gap: 4,
                            }}
                          >
                            <CheckCircle2 size={11} />
                            Claimed
                          </span>
                        )}
                      </div>

                      <div style={{ fontWeight: 800, fontSize: 14 }}>{q.prompt}</div>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                          gap: 8,
                        }}
                      >
                        {q.options.map((opt, oIdx) => {
                          const isOptCorrect = oIdx === q.correctIndex;
                          const isOptChosen = oIdx === chosen;
                          let btnStyle: React.CSSProperties = {
                            justifyContent: 'flex-start',
                            textAlign: 'left',
                            whiteSpace: 'normal',
                            height: 'auto',
                            padding: '8px 10px',
                          };

                          if (isAnswered) {
                            if (isOptCorrect) {
                              btnStyle = {
                                ...btnStyle,
                                background: 'var(--accent-green)',
                                borderColor: 'var(--accent-green)',
                                color: '#fff',
                              };
                            } else if (isOptChosen) {
                              btnStyle = {
                                ...btnStyle,
                                background: 'var(--accent-red)',
                                borderColor: 'var(--accent-red)',
                                color: '#fff',
                              };
                            }
                          }

                          return (
                            <button
                              key={`${q.id}-opt-${oIdx}`}
                              type="button"
                              className="btn"
                              disabled={isAnswered}
                              onClick={() => handleTriviaAnswer(q.id, oIdx, q.correctIndex)}
                              style={btnStyle}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>

                      {isAnswered && (
                        <div
                          style={{
                            fontSize: 12.5,
                            paddingTop: 6,
                            borderTop: '1px solid var(--border)',
                            color: isCorrect ? 'var(--accent-green)' : 'var(--accent-red)',
                            fontWeight: 600,
                          }}
                        >
                          {isCorrect
                            ? previouslySolved
                              ? `Correct! (Reward already claimed) — ${q.explanation}`
                              : `Correct! +10 Lore Pts & +$50K Cash — ${q.explanation}`
                            : `Incorrect — ${q.explanation}`}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
