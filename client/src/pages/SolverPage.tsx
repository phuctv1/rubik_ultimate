import React, { useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Gauge,
  Clock,
  Layers,
  GitCompare,
  XCircle,
} from 'lucide-react';
import { RubiksCube3D } from '../three/RubiksCube3D';
import { useCubeStore } from '../stores/useCubeStore';
import {
  isSolved,
  MoveMetric,
  OptimizationGoal,
  PuzzleType,
  SolverMethod,
  SolverResult,
} from '../cube-engine';
import {
  cancelPendingWorkerTasks,
  compareSolutionsAsync,
  generateRandomStateScrambleAsync,
  solvePuzzleAsync,
} from '../solver/solveDispatcher';

const METHODS_BY_PUZZLE: Record<PuzzleType, { id: SolverMethod; label: string }[]> = {
  '2x2': [
    { id: 'optimal', label: 'IDA* Optimal' },
    { id: 'ortega', label: 'Ortega' },
    { id: 'cll', label: 'CLL' },
    { id: 'eg1', label: 'EG-1' },
    { id: 'eg2', label: 'EG-2' },
    { id: 'beginner', label: 'Beginner' },
  ],
  '3x3': [
    { id: 'kociemba', label: 'Kociemba Two-Phase' },
    { id: 'cfop', label: 'Advanced CFOP (Full OLL/PLL)' },
    { id: 'cfop_2look', label: '2-Look CFOP' },
    { id: 'roux', label: 'Roux' },
    { id: 'beginner', label: 'Beginner (LBL)' },
  ],
  '4x4': [
    { id: 'reduction', label: 'Reduction Method' },
    { id: 'yau', label: 'Yau Method' },
  ],
  '5x5': [
    { id: 'reduction', label: '5×5 Reduction Method' },
    { id: 'freeslice', label: 'Freeslice Reduction' },
  ],
  megaminx: [
    { id: 'westlund', label: 'Westlund S2L + 4-Look LL' },
    { id: 'lbl', label: 'Layer-by-Layer (D-Star -> LL)' },
  ],
};

const MODES: { id: OptimizationGoal; label: string; desc: string }[] = [
  { id: 'shortest', label: 'Mode A: Shortest', desc: 'Minimize moves (HTM/QTM/STM)' },
  { id: 'fastest', label: 'Mode B: Speedcubing', desc: 'Minimize regrips & rotations' },
  { id: 'beginner', label: 'Mode C: Beginner', desc: 'Easy step-by-step phases' },
  { id: 'cfop', label: 'Mode D: Advanced CFOP', desc: 'Cross, F2L, OLL, PLL + algs' },
];

export const SolverPage: React.FC = () => {
  const puzzle = useCubeStore((s) => s.puzzle);
  const cubeState = useCubeStore((s) => s.cubeState);
  const activeSolution = useCubeStore((s) => s.activeSolution);
  const comparisonResults = useCubeStore((s) => s.comparisonResults);
  const playbackCursor = useCubeStore((s) => s.playbackCursor);
  const playbackBaseState = useCubeStore((s) => s.playbackBaseState);
  const isPlayingSolution = useCubeStore((s) => s.isPlayingSolution);
  const animationSpeedMs = useCubeStore((s) => s.animationSpeedMs);

  const flushAnimations = useCubeStore((s) => s.flushAnimations);
  const setActiveSolution = useCubeStore((s) => s.setActiveSolution);
  const setComparisonResults = useCubeStore((s) => s.setComparisonResults);
  const setIsPlayingSolution = useCubeStore((s) => s.setIsPlayingSolution);
  const jumpToSolutionStep = useCubeStore((s) => s.jumpToSolutionStep);
  const setAnimationSpeedMs = useCubeStore((s) => s.setAnimationSpeedMs);
  const applyCustomScramble = useCubeStore((s) => s.applyCustomScramble);
  const resetCube = useCubeStore((s) => s.resetCube);

  const methods = METHODS_BY_PUZZLE[puzzle];
  const [method, setMethod] = useState<SolverMethod>(methods[0].id);
  const [goal, setGoal] = useState<OptimizationGoal>('shortest');
  const [metric, setMetric] = useState<MoveMetric>('HTM');
  const [solving, setSolving] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveMethod = useMemo(() => {
    if (methods.some((m) => m.id === method)) return method;
    return methods[0].id;
  }, [method, methods]);

  const handleSolve = async () => {
    setError(null);
    flushAnimations();
    const stateSnapshot = useCubeStore.getState().cubeState;
    setSolving(true);
    try {
      const result = await solvePuzzleAsync(
        puzzle,
        stateSnapshot,
        effectiveMethod,
        goal,
        metric
      );
      setActiveSolution(result, stateSnapshot);
    } catch (err) {
      if (err instanceof Error && err.message === 'Cancelled') return;
      setError(err instanceof Error ? err.message : 'Solver failed');
    } finally {
      setSolving(false);
    }
  };

  const handleCompare = async () => {
    setError(null);
    flushAnimations();
    const stateSnapshot = useCubeStore.getState().cubeState;
    setComparing(true);
    try {
      const results = await compareSolutionsAsync(puzzle, stateSnapshot, metric);
      setComparisonResults(results);
      if (!useCubeStore.getState().activeSolution && results[0]) {
        setActiveSolution(results[0], stateSnapshot);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'Cancelled') return;
      setError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setComparing(false);
    }
  };

  const handleCancel = () => {
    cancelPendingWorkerTasks();
    setSolving(false);
    setComparing(false);
  };

  const handleRandomScramble = async () => {
    const scr = await generateRandomStateScrambleAsync(puzzle);
    applyCustomScramble(scr);
  };

  const phaseOffsets = useMemo(() => {
    if (!activeSolution) return [];
    let offset = 0;
    return activeSolution.phases.map((p) => {
      const start = offset;
      offset += p.moves.length;
      return { phase: p, start, end: offset - 1 };
    });
  }, [activeSolution]);

  const totalMoves = activeSolution?.moves.length ?? 0;
  const completedMoves = playbackCursor + 1;
  const remainingMoves = Math.max(0, totalMoves - completedMoves);
  const progressPct = totalMoves > 0 ? Math.round((completedMoves / totalMoves) * 100) : 0;

  const currentPhaseInfo = useMemo(() => {
    if (!activeSolution || phaseOffsets.length === 0) return null;
    if (playbackCursor < 0) return phaseOffsets[0].phase;
    return (
      phaseOffsets.find((po) => playbackCursor >= po.start && playbackCursor <= po.end)?.phase ??
      phaseOffsets[phaseOffsets.length - 1].phase
    );
  }, [activeSolution, phaseOffsets, playbackCursor]);

  const currentMoveNotation =
    activeSolution && playbackCursor >= 0 ? activeSolution.moves[playbackCursor] : 'Start';

  // Playback keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!activeSolution || totalMoves === 0) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlayingSolution(!useCubeStore.getState().isPlayingSolution);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        jumpToSolutionStep(useCubeStore.getState().playbackCursor + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        jumpToSolutionStep(useCubeStore.getState().playbackCursor - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpToSolutionStep(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSolution, jumpToSolutionStep, setIsPlayingSolution, totalMoves]);

  const selectCandidate = (res: SolverResult) => {
    const base = playbackBaseState ?? useCubeStore.getState().cubeState;
    setActiveSolution(res, base);
    jumpToSolutionStep(-1);
  };

  const getMetricCount = (r: SolverResult) =>
    metric === 'HTM' ? r.moveCount.htm : metric === 'QTM' ? r.moveCount.qtm : r.moveCount.stm;

  return (
    <div className="flex flex-col md:flex-row h-full w-full overflow-hidden">
      {/* 3D Cube Viewport */}
      <div className="h-[48vh] md:h-full flex-1 relative bg-canvas">
        <RubiksCube3D interactive={!isPlayingSolution} />

        <div className="absolute top-3 left-3 flex items-center gap-2">
          <button
            onClick={handleRandomScramble}
            className="px-3 py-1.5 rounded-lg bg-panel/90 hover:bg-elevated border border-subtle text-xs font-medium text-ink-primary"
          >
            Random Scramble
          </button>
          <button
            onClick={resetCube}
            className="px-3 py-1.5 rounded-lg bg-panel/90 hover:bg-elevated border border-subtle text-xs font-medium text-ink-secondary"
          >
            Reset Solved
          </button>
        </div>

        {/* Playback Status & Controls */}
        {activeSolution && totalMoves > 0 && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-xl bg-panel/95 border border-strong rounded-xl px-4 py-3 space-y-2.5 shadow-panel">
            <div className="flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-bold text-accent px-2 py-0.5 rounded bg-accent/15">
                  {currentMoveNotation}
                </span>
                <span className="text-ink-secondary truncate">
                  {currentPhaseInfo ? currentPhaseInfo.name : 'Ready'}
                </span>
              </div>
              <div className="font-mono text-ink-muted shrink-0">
                {completedMoves}/{totalMoves} ({progressPct}%) • {remainingMoves} left
              </div>
            </div>

            {/* Scrubbable Timeline */}
            <input
              type="range"
              min={-1}
              max={totalMoves - 1}
              value={playbackCursor}
              onChange={(e) => jumpToSolutionStep(Number(e.target.value))}
              aria-label="Solution playback timeline"
              className="w-full accent-cyan-500 h-1.5 cursor-pointer"
            />

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => jumpToSolutionStep(-1)}
                  title="Restart (Home)"
                  className="p-1.5 rounded-lg hover:bg-elevated text-ink-secondary hover:text-ink-primary"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => jumpToSolutionStep(playbackCursor - 1)}
                  disabled={playbackCursor < 0}
                  title="Previous Move (Left Arrow)"
                  className="p-1.5 rounded-lg hover:bg-elevated text-ink-secondary hover:text-ink-primary disabled:opacity-30"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setIsPlayingSolution(!isPlayingSolution)}
                  data-testid="btn-play-pause"
                  className="px-3.5 py-1.5 rounded-lg bg-accent text-white font-semibold text-xs flex items-center gap-1.5 hover:opacity-90"
                >
                  {isPlayingSolution ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />{' '}
                      {playbackCursor >= 0 && playbackCursor < totalMoves - 1 ? 'Resume' : 'Play'}
                    </>
                  )}
                </button>
                <button
                  onClick={() => jumpToSolutionStep(playbackCursor + 1)}
                  disabled={playbackCursor >= totalMoves - 1}
                  title="Next Move (Right Arrow)"
                  className="p-1.5 rounded-lg hover:bg-elevated text-ink-secondary hover:text-ink-primary disabled:opacity-30"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {/* Phase Quick Jump */}
              <div className="hidden sm:flex items-center gap-1 overflow-x-auto max-w-[260px]">
                {phaseOffsets.map((po, idx) => (
                  <button
                    key={idx}
                    onClick={() => jumpToSolutionStep(po.start - 1)}
                    title={`Jump to start of ${po.phase.name}`}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium whitespace-nowrap border ${
                      playbackCursor >= po.start && playbackCursor <= po.end
                        ? 'bg-accent/15 border-accent/40 text-accent'
                        : 'bg-elevated border-subtle text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    P{idx + 1}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Solver Controls, Comparison & Phase Breakdown */}
      <div className="w-full md:w-[460px] shrink-0 bg-panel border-t md:border-t-0 md:border-l border-subtle flex flex-col h-full overflow-y-auto">
        <div className="p-4 border-b border-subtle space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink-primary flex items-center gap-2">
              <Cpu className="w-4 h-4 text-accent" />
              Solver Engine ({puzzle})
            </h2>
            <span
              className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
                isSolved(cubeState)
                  ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
              }`}
            >
              {isSolved(cubeState) ? 'Solved' : 'Unsolved'}
            </span>
          </div>

          {/* Solver Mode Selector (Modes A-D) */}
          <div className="grid grid-cols-2 gap-1.5">
            {MODES.filter((m) => puzzle === '3x3' || m.id !== 'cfop').map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setGoal(m.id);
                  if (m.id === 'cfop' && puzzle === '3x3') setMethod('cfop');
                  if (m.id === 'beginner') setMethod('beginner' as SolverMethod);
                }}
                className={`text-left px-2.5 py-2 rounded-lg border transition ${
                  goal === m.id
                    ? 'bg-accent/12 border-accent/40 text-ink-primary'
                    : 'bg-canvas border-subtle text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <div className="text-[11px] font-semibold">{m.label}</div>
                <div className="text-[10px] text-ink-muted truncate">{m.desc}</div>
              </button>
            ))}
          </div>

          {/* Specific Algorithm Method + Metric */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-ink-muted mb-1">
                Method
              </label>
              <select
                value={effectiveMethod}
                onChange={(e) => setMethod(e.target.value as SolverMethod)}
                data-testid="solver-method-select"
                className="w-full bg-canvas border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
              >
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-ink-muted mb-1">
                Metric
              </label>
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value as MoveMetric)}
                className="w-full bg-canvas border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
              >
                <option value="HTM">HTM (Half Turn)</option>
                <option value="QTM">QTM (Quarter Turn)</option>
                <option value="STM">STM (Slice Turn)</option>
              </select>
            </div>
          </div>

          {/* Playback Speed */}
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-ink-secondary">
              <span className="flex items-center gap-1">
                <Gauge className="w-3.5 h-3.5 text-accent" /> Playback Speed
              </span>
              <span className="font-mono text-ink-primary">{animationSpeedMs} ms/move</span>
            </div>
            <input
              type="range"
              min={50}
              max={600}
              step={10}
              value={animationSpeedMs}
              onChange={(e) => setAnimationSpeedMs(Number(e.target.value))}
              className="w-full accent-cyan-500"
            />
          </div>

          {/* Solve + Compare + Cancel */}
          <div className="flex gap-2">
            <button
              onClick={handleSolve}
              disabled={solving || comparing}
              data-testid="btn-solve"
              className="flex-1 py-2 rounded-lg bg-accent hover:opacity-90 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {solving ? 'Solving...' : 'SOLVE'}
            </button>

            <button
              onClick={handleCompare}
              disabled={solving || comparing}
              data-testid="btn-compare"
              className="px-3 py-2 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs font-semibold text-ink-primary flex items-center gap-1.5 disabled:opacity-50"
            >
              <GitCompare className="w-3.5 h-3.5 text-accent" />
              {comparing ? 'Comparing...' : 'Compare'}
            </button>

            {(solving || comparing) && (
              <button
                onClick={handleCancel}
                title="Cancel Worker"
                className="px-2.5 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-500 text-xs flex items-center gap-1"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-500">
              {error}
            </div>
          )}
        </div>

        {/* Comparison Table */}
        {comparisonResults.length > 0 && (
          <div className="p-4 border-b border-subtle space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Method Comparison ({metric})
              </h3>
              <span className="text-[10px] text-ink-muted">Measured vs Est. heuristic</span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-subtle bg-canvas">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-elevated text-ink-muted uppercase text-[10px]">
                  <tr>
                    <th className="px-2 py-1.5">Method</th>
                    <th className="px-2 py-1.5">Moves</th>
                    <th className="px-2 py-1.5">Rot/Reg</th>
                    <th className="px-2 py-1.5">Est. Diff</th>
                    <th className="px-2 py-1.5">Search</th>
                    <th className="px-2 py-1.5"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {comparisonResults.map((cand, idx) => {
                    const isSelected = activeSolution?.method === cand.method;
                    return (
                      <tr
                        key={idx}
                        className={isSelected ? 'bg-accent/10' : 'hover:bg-elevated/50'}
                      >
                        <td className="px-2 py-1.5 font-medium text-ink-primary">
                          <div>{cand.method}</div>
                          <div className="text-[10px] text-ink-muted">
                            {cand.optimality.isProvenOptimal ? 'Proven optimal' : 'Heuristic'}
                          </div>
                        </td>
                        <td className="px-2 py-1.5 font-mono font-bold text-accent">
                          {getMetricCount(cand)}
                        </td>
                        <td className="px-2 py-1.5 font-mono text-ink-secondary">
                          {cand.rotationCount}/{cand.regripCount}
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-elevated text-ink-secondary text-[10px]">
                            {cand.executionDifficulty} (~{(cand.estimatedExecutionMs / 1000).toFixed(1)}s)
                          </span>
                        </td>
                        <td className="px-2 py-1.5 font-mono text-ink-muted">
                          {cand.computeTimeMs}ms
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <button
                            onClick={() => selectCandidate(cand)}
                            className="px-2 py-0.5 rounded bg-elevated hover:bg-accent hover:text-white border border-subtle text-[10px] font-semibold"
                          >
                            Use
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Active Solution Breakdown */}
        {activeSolution && (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-canvas border border-subtle rounded-lg p-2.5">
                <div className="text-[10px] uppercase text-ink-muted">Measured ({metric})</div>
                <div className="text-lg font-bold font-mono text-accent">
                  {getMetricCount(activeSolution)}
                </div>
                <div className="text-[10px] text-ink-muted font-mono">
                  HTM {activeSolution.moveCount.htm} • QTM {activeSolution.moveCount.qtm}
                </div>
              </div>
              <div className="bg-canvas border border-subtle rounded-lg p-2.5">
                <div className="text-[10px] uppercase text-ink-muted flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Measured Compute
                </div>
                <div className="text-lg font-bold font-mono text-emerald-500">
                  {activeSolution.computeTimeMs} ms
                </div>
                <div className="text-[10px] text-ink-muted font-mono">
                  Est. exec {(activeSolution.estimatedExecutionMs / 1000).toFixed(2)}s
                </div>
              </div>
              <div className="bg-canvas border border-subtle rounded-lg p-2.5">
                <div className="text-[10px] uppercase text-ink-muted">Est. Ergonomics</div>
                <div className="text-sm font-bold font-mono text-amber-500">
                  {activeSolution.executionDifficulty}
                </div>
                <div className="text-[10px] text-ink-muted font-mono">
                  {activeSolution.regripCount} regrips • {activeSolution.rotationCount} rot
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  <CheckCircle2 className="w-3 h-3" />
                  {activeSolution.verifiedSolved ? 'Verified Solved' : 'Verification Failed'}
                </span>
                <span className="px-2 py-0.5 rounded bg-accent/15 text-accent border border-accent/30">
                  {activeSolution.method}
                </span>
                {activeSolution.optimality.isProvenOptimal && (
                  <span className="px-2 py-0.5 rounded bg-violet-500/15 text-violet-500 border border-violet-500/30">
                    Proven Optimal
                  </span>
                )}
              </div>

              <p className="text-[11px] text-ink-secondary bg-canvas rounded p-2 border border-subtle">
                {activeSolution.optimality.note}
              </p>

              {activeSolution.parityDetected && (
                <div className="flex gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      activeSolution.parityDetected.ollParity
                        ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                        : 'bg-canvas text-ink-muted border-subtle'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    OLL Parity: {activeSolution.parityDetected.ollParity ? 'Detected & Fixed' : 'None'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border ${
                      activeSolution.parityDetected.pllParity
                        ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                        : 'bg-canvas text-ink-muted border-subtle'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    PLL Parity: {activeSolution.parityDetected.pllParity ? 'Detected & Fixed' : 'None'}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-accent" />
                Phase Breakdown ({activeSolution.phases.length} phases)
              </h3>

              {activeSolution.moves.length === 0 ? (
                <p className="text-xs text-ink-muted">Cube is already solved.</p>
              ) : (
                phaseOffsets.map(({ phase, start }, pIdx) => (
                  <div
                    key={pIdx}
                    className="rounded-lg bg-canvas border border-subtle p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink-primary">{phase.name}</span>
                      {phase.caseName && (
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-accent/15 text-accent">
                          {phase.caseName}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-ink-secondary">{phase.description}</p>
                    {phase.recognition && (
                      <p className="text-[10px] text-ink-muted">
                        <span className="font-semibold">Recognition:</span> {phase.recognition}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {phase.moves.map((mv, mIdx) => {
                        const globalIdx = start + mIdx;
                        const isCurrent = globalIdx === playbackCursor;
                        const isDone = globalIdx < playbackCursor;
                        return (
                          <button
                            key={mIdx}
                            onClick={() => jumpToSolutionStep(globalIdx)}
                            className={`px-1.5 py-0.5 rounded text-xs font-mono transition ${
                              isCurrent
                                ? 'bg-accent text-white font-bold ring-2 ring-accent/40'
                                : isDone
                                ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                                : 'bg-elevated hover:bg-surface-700 text-ink-primary border border-subtle'
                            }`}
                          >
                            {mv}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
