import React, { useEffect, useState } from 'react';
import {
  Shuffle,
  Copy,
  Check,
  RotateCcw,
  Undo2,
  Redo2,
  Play,
  History,
  Gauge,
  Cpu,
  Bookmark,
} from 'lucide-react';
import { useCubeStore } from '../stores/useCubeStore';
import { useAppStore } from '../stores/useAppStore';
import { isSolved, parseMoves, validateCubeState } from '../cube-engine';
import { generateRandomStateScrambleAsync } from '../solver/solveDispatcher';

const OUTER_MOVES = ['U', "U'", 'U2', 'R', "R'", 'R2', 'F', "F'", 'F2', 'D', "D'", 'D2', 'L', "L'", 'L2', 'B', "B'", 'B2'];
const WIDE_MOVES = ['Rw', "Rw'", 'Uw', "Uw'", 'Fw', "Fw'", 'Lw', "Lw'", 'Dw', "Dw'", 'Bw', "Bw'"];
const SLICE_3X3 = ['M', "M'", 'M2', 'E', "E'", 'E2', 'S', "S'", 'S2'];
const INNER_4X4 = ['2R', "2R'", '2R2', '2U', "2U'", '2F', "2F'", '2L', "2L'", '2D', "2D'", '2B', "2B'"];
const INNER_5X5 = ['3Rw', "3Rw'", '3Uw', "3Uw'", '3Fw', "3Fw'", '3R', "3R'", '3U', "3U'", '3F', "3F'"];
const ROTATIONS = ['x', "x'", 'x2', 'y', "y'", 'y2', 'z', "z'", 'z2'];
const MEGA_UPPER = ['U', "U'", 'F', "F'", 'R', "R'", 'BR', "BR'", 'BL', "BL'", 'L', "L'"];
const MEGA_LOWER = ['DR', "DR'", 'DBR', "DBR'", 'B', "B'", 'DBL', "DBL'", 'DL', "DL'", 'D', "D'"];
const MEGA_POCHMANN = ['R++', 'R--', 'D++', 'D--', 'U2', "U2'", 'R2', "R2'", 'F2', "F2'", 'L2', "L2'"];
const MEGA_ROT = ['[U]', "[U]'", '[F]', "[F]'", '[R]', "[R]'"];

export const SimulatorPanel: React.FC<{ onSolveClick?: () => void }> = ({ onSolveClick }) => {
  const puzzle = useCubeStore((s) => s.puzzle);
  const cubeState = useCubeStore((s) => s.cubeState);
  const currentScramble = useCubeStore((s) => s.currentScramble);
  const scrambleHistory = useCubeStore((s) => s.scrambleHistory);
  const animationSpeedMs = useCubeStore((s) => s.animationSpeedMs);
  const moveHistory = useCubeStore((s) => s.moveHistory);
  const redoStack = useCubeStore((s) => s.redoStack);
  const snapshots = useCubeStore((s) => s.snapshots);
  const isPlayingSolution = useCubeStore((s) => s.isPlayingSolution);

  const enqueueMove = useCubeStore((s) => s.enqueueMove);
  const enqueueMoves = useCubeStore((s) => s.enqueueMoves);
  const applyCustomScramble = useCubeStore((s) => s.applyCustomScramble);
  const applyCurrentScramble = useCubeStore((s) => s.applyCurrentScramble);
  const resetCube = useCubeStore((s) => s.resetCube);
  const undoMove = useCubeStore((s) => s.undoMove);
  const redoMove = useCubeStore((s) => s.redoMove);
  const saveSnapshot = useCubeStore((s) => s.saveSnapshot);
  const restoreSnapshot = useCubeStore((s) => s.restoreSnapshot);
  const setAnimationSpeedMs = useCubeStore((s) => s.setAnimationSpeedMs);

  const showMoveGuide = useAppStore((s) => s.preferences.showMoveGuide);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const showToast = useAppStore((s) => s.showToast);

  const [copied, setCopied] = useState(false);
  const [scrambling, setScrambling] = useState(false);
  const [customAlg, setCustomAlg] = useState('');
  const [algError, setAlgError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const solved = isSolved(cubeState);
  const validation = validateCubeState(cubeState);

  // Ctrl+Z / Ctrl+Y undo & redo shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoMove();
        else undoMove();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoMove();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [redoMove, undoMove]);

  const handleNewRandomStateScramble = async () => {
    setScrambling(true);
    try {
      const scr = await generateRandomStateScrambleAsync(puzzle);
      applyCustomScramble(scr);
    } finally {
      setScrambling(false);
    }
  };

  const handleCopy = async () => {
    if (!currentScramble) return;
    try {
      await navigator.clipboard.writeText(currentScramble);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore
    }
  };

  const handleRunCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customAlg.trim()) return;
    try {
      parseMoves(puzzle, customAlg);
      setAlgError(null);
      enqueueMoves(customAlg);
      setCustomAlg('');
    } catch (err) {
      setAlgError(err instanceof Error ? err.message : 'Invalid notation');
    }
  };

  return (
    <div className="w-full md:w-96 shrink-0 bg-panel border-t md:border-t-0 md:border-l border-subtle flex flex-col h-full overflow-y-auto">
      {/* Status Banner */}
      <div className="px-4 py-3 border-b border-subtle flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
              solved
                ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-500 border-amber-500/30'
            }`}
          >
            {solved ? 'SOLVED' : 'SCRAMBLED'}
          </span>
          <span className="text-[11px] text-ink-muted font-mono">
            {validation.valid ? 'State Valid' : `Invalid: ${validation.reason}`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={undoMove}
            disabled={moveHistory.length === 0 || isPlayingSolution}
            title="Undo Move (Ctrl+Z)"
            aria-label="Undo Move"
            className="p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-elevated disabled:opacity-30"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={redoMove}
            disabled={redoStack.length === 0 || isPlayingSolution}
            title="Redo Move (Ctrl+Y)"
            aria-label="Redo Move"
            className="p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-elevated disabled:opacity-30"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              saveSnapshot();
              showToast('Cube snapshot saved', 'success');
            }}
            title="Save State Snapshot"
            aria-label="Save Snapshot"
            className="p-1.5 rounded-md text-ink-secondary hover:text-accent hover:bg-elevated"
          >
            <Bookmark className="w-4 h-4" />
          </button>
          <button
            onClick={resetCube}
            title="Reset Cube"
            data-testid="btn-reset-cube"
            className="p-1.5 rounded-md text-ink-secondary hover:text-rose-500 hover:bg-elevated"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scramble Engine Panel */}
      <div className="p-4 border-b border-subtle space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
            Scramble Engine ({puzzle})
          </h2>
          <button
            onClick={() => setShowHistory((v) => !v)}
            className="text-xs text-accent hover:underline flex items-center gap-1"
          >
            <History className="w-3.5 h-3.5" />
            History ({scrambleHistory.length})
          </button>
        </div>

        <div
          data-testid="scramble-display"
          className="min-h-[50px] rounded-lg bg-canvas border border-subtle p-2.5 font-mono text-xs text-ink-primary leading-relaxed break-words"
        >
          {currentScramble || 'Click "New" to generate a WCA random-state scramble.'}
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={handleNewRandomStateScramble}
            disabled={scrambling}
            data-testid="btn-new-scramble"
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition"
          >
            <Shuffle className="w-3.5 h-3.5" />
            {scrambling ? '...' : 'New'}
          </button>
          <button
            onClick={applyCurrentScramble}
            data-testid="btn-apply-scramble"
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 text-ink-primary border border-subtle text-xs font-medium transition"
          >
            <Play className="w-3.5 h-3.5" />
            Apply
          </button>
          <button
            onClick={handleCopy}
            className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 text-ink-primary border border-subtle text-xs font-medium transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {showHistory && scrambleHistory.length > 0 && (
          <div className="max-h-36 overflow-y-auto rounded-lg bg-canvas border border-subtle p-2 space-y-1.5">
            {scrambleHistory.map((item) => (
              <button
                key={item.id}
                onClick={() => applyCustomScramble(item.scramble)}
                className="w-full text-left text-[11px] font-mono text-ink-secondary hover:text-ink-primary border-b border-subtle pb-1 last:border-0"
              >
                <span className="text-accent mr-1.5">[{item.puzzle}]</span>
                {item.scramble}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Solve CTA */}
      {onSolveClick && (
        <div className="px-4 py-3 border-b border-subtle flex gap-2">
          <button
            onClick={onSolveClick}
            data-testid="btn-open-solver"
            className="flex-1 flex items-center justify-center gap-2 py-2 rounded-lg bg-accent hover:opacity-90 text-white font-semibold text-xs transition"
          >
            <Cpu className="w-4 h-4" />
            Solve This Cube
          </button>
          <button
            onClick={() => updatePreferences({ showMoveGuide: !showMoveGuide })}
            className={`px-3 py-2 rounded-lg border text-xs font-medium transition ${
              showMoveGuide
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'bg-elevated border-subtle text-ink-secondary'
            }`}
          >
            Guide
          </button>
        </div>
      )}

      {/* Speed & Snapshots */}
      <div className="px-4 py-3 border-b border-subtle space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="text-ink-secondary flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-accent" />
            Turn Speed
          </span>
          <span className="font-mono text-ink-primary">{animationSpeedMs} ms/move</span>
        </div>
        <input
          type="range"
          min={50}
          max={500}
          step={10}
          value={animationSpeedMs}
          onChange={(e) => setAnimationSpeedMs(Number(e.target.value))}
          className="w-full accent-cyan-500"
        />

        {snapshots.filter((sn) => sn.puzzle === puzzle).length > 0 && (
          <div className="flex flex-wrap gap-1 pt-1">
            {snapshots
              .filter((sn) => sn.puzzle === puzzle)
              .map((sn) => (
                <button
                  key={sn.id}
                  onClick={() => restoreSnapshot(sn.id)}
                  className="px-2 py-0.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-[10px] font-mono text-ink-secondary"
                >
                  Restore: {sn.label}
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Notation Input */}
      <form onSubmit={handleRunCustom} className="p-4 border-b border-subtle space-y-2">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
          Execute Notation
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={customAlg}
            onChange={(e) => setCustomAlg(e.target.value)}
            placeholder={
              puzzle === '2x2'
                ? "e.g. R U R' U'"
                : puzzle === '3x3'
                ? "e.g. R U R' U' M2 Rw"
                : puzzle === '4x4'
                ? "e.g. Rw U2 2R2 Uw2"
                : puzzle === '5x5'
                ? "e.g. 3Rw U2 2R2 M2"
                : "e.g. R++ D-- U F R U'"
            }
            className="flex-1 bg-canvas border border-subtle rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink-primary focus:outline-none focus:border-accent"
          />
          <button
            type="submit"
            disabled={isPlayingSolution}
            className="px-3 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs font-semibold text-accent disabled:opacity-40"
          >
            Run
          </button>
        </div>
        {algError && <p className="text-[11px] text-rose-500">{algError}</p>}
      </form>

      {/* Move Pad */}
      <div className="p-4 space-y-3">
        {puzzle === 'megaminx' ? (
          <>
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                Upper Faces (U, F, R, BR, BL, L)
              </h3>
              <div className="grid grid-cols-6 gap-1">
                {MEGA_UPPER.map((m) => (
                  <button
                    key={m}
                    onClick={() => enqueueMove(m)}
                    disabled={isPlayingSolution}
                    data-testid={`move-${m}`}
                    className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono font-semibold text-ink-primary transition active:scale-95 disabled:opacity-40"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                Lower Faces (DR, DBR, B, DBL, DL, D)
              </h3>
              <div className="grid grid-cols-6 gap-1">
                {MEGA_LOWER.map((m) => (
                  <button
                    key={m}
                    onClick={() => enqueueMove(m)}
                    disabled={isPlayingSolution}
                    className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-accent transition active:scale-95 disabled:opacity-40"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                Pochmann &amp; 144° Turns
              </h3>
              <div className="grid grid-cols-6 gap-1">
                {MEGA_POCHMANN.map((m) => (
                  <button
                    key={m}
                    onClick={() => enqueueMove(m)}
                    disabled={isPlayingSolution}
                    className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-violet-500 transition active:scale-95 disabled:opacity-40"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                Puzzle Rotations
              </h3>
              <div className="grid grid-cols-6 gap-1">
                {MEGA_ROT.map((m) => (
                  <button
                    key={m}
                    onClick={() => enqueueMove(m)}
                    disabled={isPlayingSolution}
                    className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-amber-500 transition active:scale-95 disabled:opacity-40"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                Outer Moves
              </h3>
              <div className="grid grid-cols-6 gap-1">
                {OUTER_MOVES.map((m) => (
                  <button
                    key={m}
                    onClick={() => enqueueMove(m)}
                    disabled={isPlayingSolution}
                    data-testid={`move-${m}`}
                    className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono font-semibold text-ink-primary transition active:scale-95 disabled:opacity-40"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {puzzle !== '2x2' && (
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                  Wide Moves
                </h3>
                <div className="grid grid-cols-6 gap-1">
                  {WIDE_MOVES.map((m) => (
                    <button
                      key={m}
                      onClick={() => enqueueMove(m)}
                      disabled={isPlayingSolution}
                      className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-accent transition active:scale-95 disabled:opacity-40"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(puzzle === '3x3' || puzzle === '5x5') && (
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                  Slice Moves (M, E, S)
                </h3>
                <div className="grid grid-cols-6 gap-1">
                  {SLICE_3X3.map((m) => (
                    <button
                      key={m}
                      onClick={() => enqueueMove(m)}
                      disabled={isPlayingSolution}
                      className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-violet-500 transition active:scale-95 disabled:opacity-40"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(puzzle === '4x4' || puzzle === '5x5') && (
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                  Inner Slices ({puzzle})
                </h3>
                <div className="grid grid-cols-6 gap-1">
                  {INNER_4X4.map((m) => (
                    <button
                      key={m}
                      onClick={() => enqueueMove(m)}
                      disabled={isPlayingSolution}
                      className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-violet-500 transition active:scale-95 disabled:opacity-40"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {puzzle === '5x5' && (
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                  5×5 Wide &amp; Center Slices
                </h3>
                <div className="grid grid-cols-6 gap-1">
                  {INNER_5X5.map((m) => (
                    <button
                      key={m}
                      onClick={() => enqueueMove(m)}
                      disabled={isPlayingSolution}
                      className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-cyan-400 transition active:scale-95 disabled:opacity-40"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary mb-1.5">
                Cube Rotations
              </h3>
              <div className="grid grid-cols-6 gap-1">
                {ROTATIONS.map((m) => (
                  <button
                    key={m}
                    onClick={() => enqueueMove(m)}
                    disabled={isPlayingSolution}
                    className="py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-mono text-amber-500 transition active:scale-95 disabled:opacity-40"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Move History */}
        {moveHistory.length > 0 && (
          <div className="pt-2 border-t border-subtle space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              Move History ({moveHistory.length})
            </div>
            <div className="max-h-20 overflow-y-auto rounded bg-canvas border border-subtle p-2 font-mono text-[11px] text-ink-secondary">
              {moveHistory.join(' ')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
