import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Flag,
  Plus,
  RefreshCw,
  Trash2,
  AlertCircle,
  Search,
  Play,
  Download,
  StickyNote,
  Info,
  X,
  Grid3X3,
} from 'lucide-react';
import {
  applyMoves,
  createSolvedCube,
  CubeState,
  FaceIndex,
  FaceName,
  getMegaminxFaces,
  getMegaminxStickers,
  MEGAMINX_COLORS,
  MEGAMINX_FACE_NAMES,
  PenaltyType,
  ScrambleLevel,
  SolveRecord,
  WCA_COLORS,
  generateLevelScramble,
} from '../cube-engine';
import { useCubeStore } from '../stores/useCubeStore';
import { useTimerStore } from '../stores/useTimerStore';
import { useAppStore } from '../stores/useAppStore';
import {
  computeSessionStats,
  computeTrimmedAverageDetails,
  formatTimeMs,
} from '../statistics/statsEngine';

type TimerPhase =
  | 'idle'
  | 'inspecting'
  | 'holding_prepare'
  | 'ready'
  | 'running'
  | 'stopped';

const SCRAMBLE_LEVELS: { value: ScrambleLevel; label: string }[] = [
  { value: 'easy', label: 'Dễ' },
  { value: 'medium', label: 'Trung bình' },
  { value: 'hard', label: 'Khó' },
];

const SCRAMBLE_NET_FACES: {
  name: FaceName;
  index: FaceIndex;
  column: number;
  row: number;
}[] = [
  { name: 'U', index: 0, column: 2, row: 1 },
  { name: 'L', index: 4, column: 1, row: 2 },
  { name: 'F', index: 2, column: 2, row: 2 },
  { name: 'R', index: 1, column: 3, row: 2 },
  { name: 'B', index: 5, column: 4, row: 2 },
  { name: 'D', index: 3, column: 2, row: 3 },
];

function ScrambleNet({ state }: { state: CubeState }) {
  if (state.puzzle === 'megaminx') {
    return <MegaminxScrambleNet state={state} />;
  }

  return (
    <div
      role="img"
      aria-label={`2D unfolded ${state.puzzle} scramble`}
      data-testid="scramble-net"
      className="scramble-net mx-auto grid w-full max-w-[25rem] grid-cols-4 gap-1.5"
    >
      {SCRAMBLE_NET_FACES.map((face) => (
        <div
          key={face.name}
          aria-label={`${face.name} face`}
          className="scramble-net-face relative aspect-square min-w-0"
          style={{ gridColumn: face.column, gridRow: face.row }}
        >
          <div
            className="grid h-full w-full gap-[2px] overflow-hidden rounded-sm border border-black/70 bg-black/70 p-[2px]"
            style={{ gridTemplateColumns: `repeat(${state.size}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: state.size * state.size }, (_, sticker) => (
              <span
                key={sticker}
                aria-hidden="true"
                data-testid="scramble-net-sticker"
                className="scramble-net-sticker rounded-[1px] border border-black/45"
                style={{
                  backgroundColor:
                    WCA_COLORS[state.stickers[face.index * state.size * state.size + sticker] as FaceIndex],
                }}
              />
            ))}
          </div>
          <span className="absolute -top-4 left-0 text-[9px] font-mono font-bold text-ink-muted">
            {face.name}
          </span>
        </div>
      ))}
    </div>
  );
}

function MegaminxScrambleNet({ state }: { state: CubeState }) {
  const faces = getMegaminxFaces();
  const stickers = getMegaminxStickers();

  return (
    <div
      role="img"
      aria-label="2D unfolded megaminx scramble"
      data-testid="scramble-net"
      className="scramble-net mx-auto grid w-full max-w-[30rem] grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4"
    >
      {MEGAMINX_FACE_NAMES.map((name, faceIndex) => {
        const face = faces[faceIndex];
        const outer = face.outerVertices.map((vertex) => ({
          x: vertex.x * face.uAxis.x + vertex.y * face.uAxis.y + vertex.z * face.uAxis.z,
          y: -(vertex.x * face.vAxis.x + vertex.y * face.vAxis.y + vertex.z * face.vAxis.z),
        }));
        const minX = Math.min(...outer.map(({ x }) => x));
        const maxX = Math.max(...outer.map(({ x }) => x));
        const minY = Math.min(...outer.map(({ y }) => y));
        const maxY = Math.max(...outer.map(({ y }) => y));
        const scale = 88 / Math.max(maxX - minX, maxY - minY);
        const pointsFor = (vertices: typeof face.outerVertices) =>
          vertices
            .map((vertex) => {
              const x = vertex.x * face.uAxis.x + vertex.y * face.uAxis.y + vertex.z * face.uAxis.z;
              const y = -(vertex.x * face.vAxis.x + vertex.y * face.vAxis.y + vertex.z * face.vAxis.z);
              return `${50 + (x - (minX + maxX) / 2) * scale},${50 + (y - (minY + maxY) / 2) * scale}`;
            })
            .join(' ');

        return (
          <div
            key={name}
            aria-label={`${name} face`}
            className="scramble-net-face relative aspect-square min-w-0"
          >
            <svg aria-hidden="true" className="h-full w-full" viewBox="0 0 100 100">
              <polygon points={pointsFor(face.outerVertices)} fill="#09090b" />
              {stickers
                .filter((sticker) => sticker.face === faceIndex)
                .map((sticker) => (
                  <polygon
                    key={sticker.index}
                    data-testid="scramble-net-sticker"
                    className="scramble-net-sticker"
                    points={pointsFor(sticker.vertices)}
                    fill={MEGAMINX_COLORS[state.stickers[sticker.index]]}
                    stroke="#09090b"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                ))}
            </svg>
            <span className="absolute -top-4 left-0 text-[9px] font-mono font-bold text-ink-muted">
              {name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function playBeep(freq = 880, durationMs = 90) {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      ctx.close();
    }, durationMs);
  } catch {
    // Ignore audio errors
  }
}

export const TimerPage: React.FC = () => {
  const puzzle = useCubeStore((s) => s.puzzle);
  const applyCustomScramble = useCubeStore((s) => s.applyCustomScramble);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const showToast = useAppStore((s) => s.showToast);

  const prefs = useAppStore((s) => s.preferences);
  const {
    inspectionEnabled,
    inspectionSeconds,
    timerDecimals,
    timerFontSize,
    soundEnabled,
    autoSaveTimer,
  } = prefs;

  const sessions = useTimerStore((s) => s.sessions);
  const activeSessionByPuzzle = useTimerStore((s) => s.activeSessionByPuzzle);
  const solves = useTimerStore((s) => s.solves);
  const createSession = useTimerStore((s) => s.createSession);
  const deleteSession = useTimerStore((s) => s.deleteSession);
  const setActiveSession = useTimerStore((s) => s.setActiveSession);
  const addSolve = useTimerStore((s) => s.addSolve);
  const updateSolve = useTimerStore((s) => s.updateSolve);
  const deleteSolve = useTimerStore((s) => s.deleteSolve);

  const activeSessionId = activeSessionByPuzzle[puzzle];
  const puzzleSessions = useMemo(
    () => sessions.filter((s) => s.puzzle === puzzle),
    [sessions, puzzle]
  );
  const sessionSolves = useMemo(
    () => solves.filter((s) => s.sessionId === activeSessionId),
    [solves, activeSessionId]
  );
  const stats = useMemo(() => computeSessionStats(sessionSolves), [sessionSolves]);

  const [scrambleLevel, setScrambleLevel] = useState<ScrambleLevel>('medium');
  const [scramble, setScramble] = useState('Generating scramble...');
  const [showScrambleNet, setShowScrambleNet] = useState(false);
  const [phase, setPhase] = useState<TimerPhase>('idle');
  const [displayMs, setDisplayMs] = useState<number>(0);
  const [inspectionRemainSec, setInspectionRemainSec] = useState<number>(inspectionSeconds);
  const [inspectionPenalty, setInspectionPenalty] = useState<PenaltyType>('OK');
  const [lastSolveId, setLastSolveId] = useState<string | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historySort, setHistorySort] = useState<'newest' | 'fastest' | 'slowest'>('newest');
  const [inspectAvgN, setInspectAvgN] = useState<5 | 12 | null>(null);
  const [editingNoteSolve, setEditingNoteSolve] = useState<SolveRecord | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const scrambleNetState = useMemo(
    () =>
      scramble === 'Generating scramble...'
        ? null
        : applyMoves(createSolvedCube(puzzle), scramble),
    [puzzle, scramble]
  );

  const phaseRef = useRef<TimerPhase>('idle');
  phaseRef.current = phase;
  const startTimeRef = useRef<number>(0);
  const inspectionStartRef = useRef<number>(0);
  const holdTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const stoppingRef = useRef(false);
  const warn8Ref = useRef(false);
  const warn12Ref = useRef(false);
  const inspectionPenaltyRef = useRef<PenaltyType>('OK');
  inspectionPenaltyRef.current = inspectionPenalty;

  const refreshScramble = useCallback(() => {
    setScramble(generateLevelScramble(puzzle, scrambleLevel));
  }, [puzzle, scrambleLevel]);

  useEffect(() => {
    refreshScramble();
  }, [refreshScramble]);

  useEffect(() => {
    setPhase('idle');
    setDisplayMs(0);
    setInspectionPenalty('OK');
    inspectionStartRef.current = 0;
  }, [puzzle]);

  // High-precision rAF loop using performance.now()
  useEffect(() => {
    const tick = () => {
      const curPhase = phaseRef.current;
      if (curPhase === 'running') {
        setDisplayMs(performance.now() - startTimeRef.current);
        rafRef.current = requestAnimationFrame(tick);
      } else if (
        curPhase === 'inspecting' ||
        curPhase === 'holding_prepare' ||
        curPhase === 'ready'
      ) {
        if (inspectionEnabled && inspectionStartRef.current > 0) {
          const elapsedSec = (performance.now() - inspectionStartRef.current) / 1000;
          const rem = inspectionSeconds - elapsedSec;
          setInspectionRemainSec(rem);
          if (soundEnabled) {
            if (elapsedSec >= 8 && !warn8Ref.current) {
              warn8Ref.current = true;
              playBeep(660, 80);
            }
            if (elapsedSec >= 12 && !warn12Ref.current) {
              warn12Ref.current = true;
              playBeep(880, 120);
            }
          }
          if (rem <= -2) setInspectionPenalty('DNF');
          else if (rem <= 0) setInspectionPenalty('+2');
          else setInspectionPenalty('OK');
          rafRef.current = requestAnimationFrame(tick);
        }
      }
    };

    if (
      phase === 'running' ||
      (inspectionEnabled &&
        (phase === 'inspecting' || phase === 'holding_prepare' || phase === 'ready') &&
        inspectionStartRef.current > 0)
    ) {
      rafRef.current = requestAnimationFrame(tick);
    }

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [phase, inspectionEnabled, inspectionSeconds, soundEnabled]);

  const startInspection = useCallback(() => {
    inspectionStartRef.current = performance.now();
    warn8Ref.current = false;
    warn12Ref.current = false;
    setInspectionRemainSec(inspectionSeconds);
    setInspectionPenalty('OK');
    setPhase('inspecting');
  }, [inspectionSeconds]);

  const beginPrepare = useCallback(() => {
    if (holdTimerRef.current !== null) clearTimeout(holdTimerRef.current);
    setPhase('holding_prepare');
    holdTimerRef.current = window.setTimeout(() => {
      setPhase('ready');
      if (soundEnabled) playBeep(1040, 50);
    }, 280);
  }, [soundEnabled]);

  const releaseHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    const cur = phaseRef.current;
    if (cur === 'ready') {
      stoppingRef.current = false;
      startTimeRef.current = performance.now();
      inspectionStartRef.current = 0;
      setDisplayMs(0);
      setPhase('running');
      return;
    }

    if (cur === 'holding_prepare') {
      if (inspectionEnabled && inspectionStartRef.current === 0) {
        startInspection();
      } else {
        setPhase(inspectionStartRef.current > 0 ? 'inspecting' : 'idle');
      }
    }
  }, [inspectionEnabled, startInspection]);

  const stopTimer = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    const elapsed = performance.now() - startTimeRef.current;
    setDisplayMs(elapsed);
    setPhase('stopped');
    const pen = inspectionPenaltyRef.current;
    const saved = await addSolve(puzzle, scramble, elapsed, pen, autoSaveTimer);
    setLastSolveId(saved.id);
    setInspectionPenalty('OK');
    refreshScramble();
  }, [addSolve, autoSaveTimer, puzzle, refreshScramble, scramble]);

  // Spacebar & Escape keyboard handler
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (useAppStore.getState().commandPaletteOpen) return;

      if (e.code === 'Escape') {
        if (phaseRef.current === 'inspecting' || phaseRef.current === 'running') {
          if (holdTimerRef.current !== null) clearTimeout(holdTimerRef.current);
          inspectionStartRef.current = 0;
          setPhase('idle');
          setDisplayMs(0);
        }
        return;
      }

      if (e.code !== 'Space') return;
      e.preventDefault();
      if (e.repeat) return;

      const cur = phaseRef.current;
      if (cur === 'running') {
        stopTimer();
      } else if (cur === 'idle' || cur === 'stopped' || cur === 'inspecting') {
        if (cur === 'stopped') {
          inspectionStartRef.current = 0;
        }
        beginPrepare();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      releaseHold();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [beginPrepare, releaseHold, stopTimer]);

  const latestSolve = sessionSolves[0] ?? null;
  const activeSolveForPenalty =
    sessionSolves.find((s) => s.id === lastSolveId) ?? latestSolve;

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = sessionSolves.filter((s) => {
      if (!q) return true;
      return (
        s.scramble.toLowerCase().includes(q) ||
        (s.notes && s.notes.toLowerCase().includes(q)) ||
        s.penalty.toLowerCase().includes(q)
      );
    });
    if (historySort === 'fastest') {
      return [...list].sort((a, b) => {
        if (a.effectiveTimeMs === null) return 1;
        if (b.effectiveTimeMs === null) return -1;
        return a.effectiveTimeMs - b.effectiveTimeMs;
      });
    }
    if (historySort === 'slowest') {
      return [...list].sort((a, b) => {
        if (a.effectiveTimeMs === null) return -1;
        if (b.effectiveTimeMs === null) return 1;
        return b.effectiveTimeMs - a.effectiveTimeMs;
      });
    }
    return list;
  }, [sessionSolves, historySearch, historySort]);

  const avgDetails = useMemo(() => {
    if (!inspectAvgN) return null;
    return computeTrimmedAverageDetails(sessionSolves, inspectAvgN);
  }, [inspectAvgN, sessionSolves]);

  const fontSizeClass =
    timerFontSize === 'md'
      ? 'text-5xl md:text-7xl'
      : timerFontSize === 'lg'
      ? 'text-6xl md:text-8xl'
      : 'text-7xl md:text-9xl';

  const timerColor =
    phase === 'ready'
      ? 'text-emerald-500'
      : phase === 'holding_prepare'
      ? 'text-rose-500'
      : phase === 'inspecting'
      ? inspectionPenalty === 'DNF'
        ? 'text-rose-500'
        : inspectionPenalty === '+2'
        ? 'text-amber-500'
        : 'text-amber-400'
      : 'text-ink-primary';

  const handleReplayIn3D = (scr: string) => {
    applyCustomScramble(scr);
    setActivePage('simulator');
    showToast('Scramble loaded into 3D Simulator', 'info');
  };

  return (
    <div className="flex flex-col md:flex-row h-full w-full overflow-hidden">
      {/* Main Timer Area */}
      <div className="flex-1 flex flex-col justify-between p-4 md:p-6 bg-canvas select-none">
        {/* Top Scramble Bar */}
        <div className="timer-scramble-bar max-w-3xl mx-auto w-full bg-panel border border-subtle rounded-xl px-4 py-3 flex items-center justify-between gap-3 shadow-subtle">
          <div className="flex-1 text-center font-mono text-sm md:text-base text-ink-primary tracking-wide">
            {scramble}
          </div>
          <div className="flex items-center gap-1.5">
            <label className="sr-only" htmlFor="timer-scramble-level">
              Mức độ scramble
            </label>
            <select
              id="timer-scramble-level"
              aria-label="Mức độ scramble"
              value={scrambleLevel}
              onChange={(event) => {
                const level = SCRAMBLE_LEVELS.find(({ value }) => value === event.target.value);
                if (level) setScrambleLevel(level.value);
              }}
              disabled={phase !== 'idle' && phase !== 'stopped'}
              className="max-w-28 rounded-lg border border-subtle bg-elevated px-2 py-1.5 text-xs text-ink-primary disabled:opacity-50"
            >
              {SCRAMBLE_LEVELS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {inspectionEnabled && phase === 'idle' && (
              <button
                onClick={startInspection}
                className="px-2.5 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 text-xs font-medium text-amber-500 border border-subtle"
              >
                Inspect
              </button>
            )}
            <button
              onClick={refreshScramble}
              title="New Scramble"
              className="timer-scramble-refresh p-2 rounded-lg bg-elevated hover:bg-surface-700 text-accent border border-subtle"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowScrambleNet((visible) => !visible)}
              aria-expanded={showScrambleNet}
              title={showScrambleNet ? 'Hide 2D scramble net' : 'Show 2D scramble net'}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
                showScrambleNet
                  ? 'border-accent/50 bg-accent/10 text-accent'
                  : 'border-subtle bg-elevated text-ink-secondary hover:text-accent'
              }`}
            >
              <Grid3X3 className="h-3.5 w-3.5" />
              2D
            </button>
          </div>
        </div>

        {showScrambleNet && (
          <section
            aria-label="2D scramble view"
            className="scramble-net-panel mx-auto my-3 w-full max-w-xl rounded-xl border border-subtle bg-panel px-4 pb-3 pt-5 shadow-subtle"
          >
            {scrambleNetState ? (
              <ScrambleNet state={scrambleNetState} />
            ) : (
              <p className="py-8 text-center text-xs text-ink-muted">
                The 2D net is not available for this scramble.
              </p>
            )}
          </section>
        )}

        {/* Center Timer Pad */}
        <div
          onPointerDown={() => {
            if (phase === 'running') stopTimer();
            else beginPrepare();
          }}
          onPointerUp={() => releaseHold()}
          data-testid="timer-pad"
          className="timer-pad flex-1 flex flex-col items-center justify-center cursor-pointer touch-none py-6"
        >
          {phase === 'inspecting' ||
          ((phase === 'holding_prepare' || phase === 'ready') && inspectionStartRef.current > 0) ? (
            <div className={`timer-readout timer-readout--${phase} text-center space-y-2`}>
              <div className="timer-phase-label text-xs uppercase tracking-widest text-amber-500 font-semibold">
                WCA Inspection ({inspectionSeconds}s)
              </div>
              <div className={`${fontSizeClass} font-mono font-bold tabular-nums ${timerColor}`}>
                {inspectionRemainSec > 0 ? Math.ceil(inspectionRemainSec) : inspectionPenalty}
              </div>
              <p className="timer-hint text-xs text-ink-secondary">
                {inspectionRemainSec <= inspectionSeconds - 8 && inspectionRemainSec > 0
                  ? '8s / 12s warning — Hold Space or Touch until green to start'
                  : 'Hold Spacebar (or Touch) until green, then release'}
              </p>
            </div>
          ) : (
            <div className={`timer-readout timer-readout--${phase} text-center space-y-3`}>
              <div className="timer-phase-label text-[10px] uppercase tracking-[0.24em] font-semibold text-ink-muted">
                {phase === 'running'
                  ? '● Live solve'
                  : phase === 'ready'
                  ? 'Ready · release to start'
                  : phase === 'holding_prepare'
                  ? 'Hold to prepare'
                  : phase === 'stopped'
                  ? 'Solve complete'
                  : 'Speed timer'}
              </div>
              <div
                data-testid="timer-display"
                className={`${fontSizeClass} font-mono font-bold tabular-nums tracking-tight ${timerColor}`}
              >
                {activeSolveForPenalty && phase === 'stopped' && activeSolveForPenalty.penalty === 'DNF'
                  ? 'DNF'
                  : activeSolveForPenalty && phase === 'stopped' && activeSolveForPenalty.penalty === '+2'
                  ? `${formatTimeMs(activeSolveForPenalty.effectiveTimeMs, timerDecimals)}+`
                  : formatTimeMs(displayMs, timerDecimals)}
              </div>
              <p className="timer-hint text-xs text-ink-muted">
                {phase === 'running'
                  ? 'Press Space or Tap anywhere to stop'
                  : inspectionEnabled
                  ? 'Tap Space to start inspection • Hold Space/Touch until green to start timer'
                  : 'Hold Spacebar or Touch until green, then release'}
              </p>
            </div>
          )}

          {/* Penalty Controls */}
          {activeSolveForPenalty && phase !== 'running' && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="timer-penalty-controls mt-5 flex items-center gap-2"
            >
              {(['OK', '+2', 'DNF'] as PenaltyType[]).map((pen) => (
                <button
                  key={pen}
                  onClick={() => updateSolve(activeSolveForPenalty.id, { penalty: pen })}
                  className={`px-3 py-1 rounded-lg text-xs font-mono font-semibold border transition ${
                    activeSolveForPenalty.penalty === pen
                      ? pen === 'DNF'
                        ? 'bg-rose-500/20 text-rose-500 border-rose-500/50'
                        : pen === '+2'
                        ? 'bg-amber-500/20 text-amber-500 border-amber-500/50'
                        : 'bg-emerald-500/20 text-emerald-500 border-emerald-500/50'
                      : 'bg-panel text-ink-secondary border-subtle hover:text-ink-primary'
                  }`}
                >
                  {pen}
                </button>
              ))}
              <button
                onClick={() => {
                  if (confirm('Delete the last solve?')) deleteSolve(activeSolveForPenalty.id);
                }}
                title="Delete Last Solve"
                className="p-1.5 rounded-lg bg-panel border border-subtle text-ink-muted hover:text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Bottom Stats Bar with clickable Ao5 / Ao12 exclusion inspector */}
        <div className="grid grid-cols-3 md:grid-cols-6 gap-2.5">
          {[
            { label: 'Single', val: formatTimeMs(stats.currentSingle, timerDecimals), inspect: null },
            { label: 'Best', val: formatTimeMs(stats.bestSingle, timerDecimals), inspect: null },
            { label: 'Ao5', val: formatTimeMs(stats.ao5, timerDecimals), inspect: 5 as const },
            { label: 'Ao12', val: formatTimeMs(stats.ao12, timerDecimals), inspect: 12 as const },
            { label: 'Ao50', val: formatTimeMs(stats.ao50, timerDecimals), inspect: null },
            { label: 'Mean', val: formatTimeMs(stats.mean, timerDecimals), inspect: null },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => item.inspect && setInspectAvgN(item.inspect)}
              disabled={!item.inspect || stats.count < (item.inspect ?? 999)}
              className="timer-stat-card bg-panel border border-subtle rounded-xl px-3 py-2 text-center hover:border-strong transition disabled:cursor-default"
            >
              <div className="text-[11px] text-ink-secondary flex items-center justify-center gap-1">
                {item.label}
                {item.inspect && stats.count >= item.inspect && <Info className="w-3 h-3 text-accent" />}
              </div>
              <div className="text-base font-mono font-bold text-accent tabular-nums">
                {stats.count === 0 ? '—' : item.val}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right Session & Solve History Sidebar */}
      <div className="w-full md:w-96 shrink-0 bg-panel border-t md:border-t-0 md:border-l border-subtle flex flex-col h-[42vh] md:h-full">
        <div className="p-3.5 border-b border-subtle space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              {puzzle} Sessions
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  const name = `${puzzle} Session ${puzzleSessions.length + 1}`;
                  createSession(puzzle, name);
                }}
                className="text-xs text-accent hover:underline flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> New
              </button>
              {!activeSessionId.startsWith('default-') && (
                <button
                  onClick={() => {
                    if (confirm('Delete this session and all its solves?')) {
                      deleteSession(activeSessionId);
                    }
                  }}
                  className="text-xs text-rose-500 hover:underline"
                >
                  Delete
                </button>
              )}
            </div>
          </div>

          <select
            value={activeSessionId}
            onChange={(e) => setActiveSession(puzzle, e.target.value)}
            className="w-full bg-canvas border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
          >
            {puzzleSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search scramble or notes..."
                className="w-full bg-canvas border border-subtle rounded-lg pl-8 pr-2 py-1 text-xs text-ink-primary"
              />
            </div>
            <select
              value={historySort}
              onChange={(e) => setHistorySort(e.target.value as 'newest' | 'fastest' | 'slowest')}
              className="bg-canvas border border-subtle rounded-lg px-2 py-1 text-xs text-ink-primary"
            >
              <option value="newest">Newest</option>
              <option value="fastest">Fastest</option>
              <option value="slowest">Slowest</option>
            </select>
          </div>

          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>
              Best Ao5: <strong className="font-mono text-ink-primary">{stats.bestAo5 ? formatTimeMs(stats.bestAo5, timerDecimals) : '—'}</strong> • Solves: <strong className="font-mono text-ink-primary">{stats.count}</strong>
            </span>
            <div className="flex gap-2">
              <a href="/api/export/csv" className="text-accent hover:underline flex items-center gap-0.5">
                <Download className="w-3 h-3" /> CSV
              </a>
              <a href="/api/export/json" className="text-accent hover:underline flex items-center gap-0.5">
                <Download className="w-3 h-3" /> JSON
              </a>
            </div>
          </div>
        </div>

        {/* History List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {filteredHistory.length === 0 ? (
            <div className="text-center text-xs text-ink-muted py-8 flex flex-col items-center gap-2">
              <AlertCircle className="w-5 h-5 opacity-50" />
              No solves match this session/filter.
            </div>
          ) : (
            filteredHistory.map((s, idx) => (
              <div
                key={s.id}
                className="timer-history-entry bg-canvas border border-subtle rounded-lg px-2.5 py-2 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-ink-muted font-mono w-6">#{filteredHistory.length - idx}</span>
                    <span
                      className={`font-mono font-bold ${
                        s.penalty === 'DNF'
                          ? 'text-rose-500'
                          : s.penalty === '+2'
                          ? 'text-amber-500'
                          : 'text-ink-primary'
                      }`}
                    >
                      {s.penalty === 'DNF'
                        ? 'DNF'
                        : `${formatTimeMs(s.effectiveTimeMs, timerDecimals)}${s.penalty === '+2' ? '+' : ''}`}
                    </span>
                    <span className="text-[10px] text-ink-muted">
                      {new Date(s.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleReplayIn3D(s.scramble)}
                      title="Load Scramble in 3D Simulator"
                      className="p-1 rounded hover:bg-elevated text-ink-muted hover:text-accent"
                    >
                      <Play className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => {
                        setEditingNoteSolve(s);
                        setNoteDraft(s.notes || '');
                      }}
                      title="Add / Edit Note"
                      className={`p-1 rounded hover:bg-elevated ${s.notes ? 'text-accent' : 'text-ink-muted hover:text-ink-primary'}`}
                    >
                      <StickyNote className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() =>
                        updateSolve(s.id, {
                          penalty: s.penalty === 'OK' ? '+2' : s.penalty === '+2' ? 'DNF' : 'OK',
                        })
                      }
                      title="Cycle Penalty"
                      className="p-1 rounded hover:bg-elevated text-ink-muted hover:text-amber-500"
                    >
                      <Flag className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => deleteSolve(s.id)}
                      title="Delete Solve"
                      className="p-1 rounded hover:bg-elevated text-ink-muted hover:text-rose-500"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div className="text-[10px] font-mono text-ink-muted truncate">{s.scramble}</div>
                {s.notes && <div className="text-[11px] text-ink-secondary italic">{s.notes}</div>}
              </div>
            ))
          )}
        </div>
      </div>

      {/* WCA Trimmed Average Exclusion Modal */}
      {inspectAvgN && avgDetails && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setInspectAvgN(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-panel border border-strong p-4 space-y-3 shadow-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink-primary">
                WCA Ao{inspectAvgN} Breakdown: {formatTimeMs(avgDetails.averageMs, timerDecimals)}
              </h3>
              <button onClick={() => setInspectAvgN(null)} className="text-ink-muted hover:text-ink-primary">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-ink-secondary">
              Drops fastest {avgDetails.trimmedCount} and slowest {avgDetails.trimmedCount} solves:
            </p>
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {sessionSolves.slice(0, inspectAvgN).map((s, i) => {
                const isBestEx = avgDetails.bestExcludedIds.includes(s.id);
                const isWorstEx = avgDetails.worstExcludedIds.includes(s.id);
                const excluded = isBestEx || isWorstEx;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs ${
                      excluded ? 'bg-elevated/60 border-subtle opacity-75' : 'bg-canvas border-subtle'
                    }`}
                  >
                    <span className="font-mono text-ink-muted">#{i + 1}</span>
                    <span className="font-mono font-bold text-ink-primary">
                      {excluded ? '(' : ''}
                      {s.penalty === 'DNF' ? 'DNF' : formatTimeMs(s.effectiveTimeMs, timerDecimals)}
                      {excluded ? ')' : ''}
                    </span>
                    <span className="text-[10px]">
                      {isBestEx ? 'Excluded (Best)' : isWorstEx ? 'Excluded (Worst)' : 'Counted'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Note Editor Modal */}
      {editingNoteSolve && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setEditingNoteSolve(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-panel border border-strong p-4 space-y-3 shadow-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-ink-primary">Solve Note</h3>
            <p className="text-[11px] font-mono text-ink-muted">{editingNoteSolve.scramble}</p>
            <textarea
              rows={3}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="e.g. X-cross on green, locked up on V-perm..."
              className="w-full bg-canvas border border-subtle rounded-lg p-2.5 text-xs text-ink-primary"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setEditingNoteSolve(null)}
                className="px-3 py-1.5 rounded-lg bg-elevated text-xs text-ink-secondary"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await updateSolve(editingNoteSolve.id, { notes: noteDraft });
                  setEditingNoteSolve(null);
                  showToast('Note saved', 'success');
                }}
                className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
