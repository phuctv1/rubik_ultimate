import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dumbbell,
  Shuffle,
  Eye,
  Lightbulb,
  Play,
  CheckCircle2,
  XCircle,
  Timer,
  Brain,
} from 'lucide-react';
import { RubiksCube3D } from '../three/RubiksCube3D';
import { useCubeStore } from '../stores/useCubeStore';
import { useTimerStore } from '../stores/useTimerStore';
import { useAppStore } from '../stores/useAppStore';
import { formatTimeMs } from '../statistics/statsEngine';
import {
  GeneratedTrainingCase,
  generateTrainingCase,
  TRAINING_MODES,
  TrainingDifficulty,
  TrainingModeId,
  TrainingPracticeType,
} from '../training/trainingEngine';

export const TrainingPage: React.FC = () => {
  const puzzle = useCubeStore((s) => s.puzzle);
  const setPuzzle = useCubeStore((s) => s.setPuzzle);
  const setCubeState = useCubeStore((s) => s.setCubeState);
  const enqueueMoves = useCubeStore((s) => s.enqueueMoves);

  const trainingProgress = useTimerStore((s) => s.trainingProgress);
  const recordTrainingAttempt = useTimerStore((s) => s.recordTrainingAttempt);
  const showToast = useAppStore((s) => s.showToast);

  const modesForPuzzle = TRAINING_MODES.filter((m) => m.puzzle === puzzle);
  const [selectedMode, setSelectedMode] = useState<TrainingModeId>(modesForPuzzle[0].id);
  const [difficulty, setDifficulty] = useState<TrainingDifficulty>('intermediate');
  const [practiceType, setPracticeType] = useState<TrainingPracticeType>('timed');
  const [adaptiveSRS, setAdaptiveSRS] = useState(true);
  const [currentCase, setCurrentCase] = useState<GeneratedTrainingCase | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [recallInput, setRecallInput] = useState('');
  const [recognitionResult, setRecognitionResult] = useState<string | null>(null);

  // Drill timer
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const startRef = useRef(0);

  useEffect(() => {
    const valid = TRAINING_MODES.find((m) => m.id === selectedMode && m.puzzle === puzzle);
    if (!valid) {
      setSelectedMode(TRAINING_MODES.find((m) => m.puzzle === puzzle)!.id);
    }
  }, [puzzle, selectedMode]);

  const loadRandomCase = (modeId = selectedMode) => {
    const tc = generateTrainingCase(modeId, {
      adaptive: adaptiveSRS,
      difficulty,
      progress: useTimerStore.getState().trainingProgress,
    });
    setCurrentCase(tc);
    setShowHint(false);
    setShowSolution(false);
    setRecognitionResult(null);
    setRecallInput('');
    setRunning(false);
    setElapsedMs(0);
    if (tc.puzzle !== puzzle) setPuzzle(tc.puzzle);
    setCubeState(tc.state);
  };

  useEffect(() => {
    const valid = TRAINING_MODES.find((m) => m.id === selectedMode && m.puzzle === puzzle);
    if (valid) loadRandomCase(valid.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMode, difficulty]);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      setElapsedMs(performance.now() - startRef.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const modeStats = useMemo(() => {
    const rows = trainingProgress.filter((t) => t.mode === selectedMode);
    const attempts = rows.reduce((a, r) => a + r.attempts, 0);
    const successes = rows.reduce((a, r) => a + r.successes, 0);
    const mistakes = rows.reduce((a, r) => a + (r.mistakeCount || 0), 0);
    const now = Date.now();
    const dueCount = rows.filter((r) => r.nextReviewAt <= now).length;
    const bestTimes = rows.map((r) => r.bestTimeMs).filter((v): v is number => v !== null);
    const bestMs = bestTimes.length > 0 ? Math.min(...bestTimes) : null;
    const accuracy = attempts > 0 ? Math.round((successes / attempts) * 100) : null;
    return { attempts, successes, mistakes, dueCount, bestMs, accuracy };
  }, [trainingProgress, selectedMode]);

  const logOutcome = async (success: boolean, timeMs?: number) => {
    if (!currentCase) return;
    await recordTrainingAttempt({
      puzzle: currentCase.puzzle,
      mode: selectedMode,
      caseId: currentCase.caseId,
      success,
      timeMs,
    });
  };

  const handleTimedToggle = async (success: boolean) => {
    if (!running) {
      startRef.current = performance.now();
      setRunning(true);
      return;
    }
    const finalMs = Math.round(performance.now() - startRef.current);
    setRunning(false);
    setElapsedMs(finalMs);
    await logOutcome(success, finalMs);
    showToast(success ? `Logged (${formatTimeMs(finalMs)})` : 'Marked as mistake for SRS review', success ? 'success' : 'info');
  };

  const handleRecognitionChoice = async (choice: string) => {
    if (!currentCase || recognitionResult) return;
    const correct = choice === currentCase.caseName;
    setRecognitionResult(
      correct ? 'Correct!' : `Incorrect — it is ${currentCase.caseName}`
    );
    await logOutcome(correct);
  };

  const handleRecallSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCase || !recallInput.trim()) return;
    const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
    const correct = norm(recallInput) === norm(currentCase.solutionMoves.join(' '));
    setRecognitionResult(
      correct
        ? 'Exact match!'
        : `Expected: ${currentCase.solutionMoves.join(' ')}`
    );
    await logOutcome(correct);
  };

  return (
    <div className="flex flex-col md:flex-row h-full w-full overflow-hidden">
      <div className="h-[46vh] md:h-full flex-1 relative bg-canvas">
        <RubiksCube3D />
        {currentCase && (
          <div className="absolute top-3 left-3 bg-panel/90 border border-subtle rounded-xl px-4 py-2.5 shadow-subtle">
            <div className="text-[10px] uppercase tracking-wider text-accent font-semibold">
              {practiceType === 'recognition' && !recognitionResult && !showSolution
                ? 'Identify This Case'
                : 'Active Case'}
            </div>
            <div className="text-sm font-bold text-ink-primary">
              {practiceType === 'recognition' && !recognitionResult && !showSolution
                ? 'Hidden (Recognition Drill)'
                : currentCase.caseName}
            </div>
          </div>
        )}
      </div>

      <div className="w-full md:w-[420px] shrink-0 bg-panel border-t md:border-t-0 md:border-l border-subtle flex flex-col h-full overflow-y-auto p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-ink-primary flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-accent" />
            Training System 2.0 ({puzzle})
          </h2>
          <button
            onClick={() => setAdaptiveSRS((v) => !v)}
            className={`px-2 py-0.5 rounded-full text-[11px] font-medium border flex items-center gap-1 ${
              adaptiveSRS
                ? 'bg-accent/15 border-accent/40 text-accent'
                : 'bg-canvas border-subtle text-ink-muted'
            }`}
          >
            <Brain className="w-3 h-3" /> SRS {adaptiveSRS ? 'On' : 'Off'}
          </button>
        </div>

        {/* Mode Grid */}
        <div className="grid grid-cols-2 gap-1.5">
          {modesForPuzzle.map((m) => (
            <button
              key={m.id}
              onClick={() => setSelectedMode(m.id)}
              className={`text-left px-2.5 py-2 rounded-lg border text-xs transition ${
                selectedMode === m.id
                  ? 'bg-accent/12 border-accent/40 text-ink-primary font-semibold'
                  : 'bg-canvas border-subtle text-ink-secondary hover:text-ink-primary'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Difficulty + Practice Style */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-subtle">
          <div>
            <label className="block text-[10px] uppercase text-ink-muted mb-1">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as TrainingDifficulty)}
              className="w-full bg-canvas border border-subtle rounded-lg px-2 py-1.5 text-xs text-ink-primary"
            >
              <option value="beginner">Beginner (No AUF)</option>
              <option value="intermediate">Intermediate</option>
              <option value="pro">Pro (Full AUF)</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] uppercase text-ink-muted mb-1">Practice Mode</label>
            <select
              value={practiceType}
              onChange={(e) => setPracticeType(e.target.value as TrainingPracticeType)}
              className="w-full bg-canvas border border-subtle rounded-lg px-2 py-1.5 text-xs text-ink-primary"
            >
              <option value="timed">Timed Execution</option>
              <option value="recognition">Recognition Quiz</option>
              <option value="recall">Algorithm Recall</option>
            </select>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2">
          <button
            onClick={() => loadRandomCase()}
            className="w-full py-2 rounded-lg bg-accent text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90"
          >
            <Shuffle className="w-3.5 h-3.5" />
            {adaptiveSRS ? 'Next Adaptive SRS Case' : 'Random Case'}
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setShowHint((v) => !v)}
              className="py-1.5 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs text-amber-500 flex items-center justify-center gap-1.5"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {showHint ? 'Hide Hint' : 'Hint'}
            </button>
            <button
              onClick={() => setShowSolution((v) => !v)}
              className="py-1.5 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs text-emerald-500 flex items-center justify-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              {showSolution ? 'Hide Solution' : 'Show Solution'}
            </button>
          </div>

          {showHint && currentCase && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-300">
              {currentCase.hint}
            </div>
          )}

          {showSolution && currentCase && (
            <div className="p-3 rounded-lg bg-canvas border border-subtle space-y-2">
              <div className="font-mono text-xs text-emerald-500 break-words">
                {currentCase.solutionMoves.join(' ')}
              </div>
              <button
                onClick={() => {
                  setCubeState(currentCase.state);
                  enqueueMoves(currentCase.solutionMoves);
                }}
                className="w-full py-1.5 rounded bg-elevated hover:bg-surface-700 border border-subtle text-xs font-semibold text-accent flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> Animate in 3D
              </button>
            </div>
          )}
        </div>

        {/* Recognition Quiz UI */}
        {practiceType === 'recognition' && currentCase?.choices && (
          <div className="p-3 rounded-xl bg-canvas border border-subtle space-y-2">
            <div className="text-xs font-semibold text-ink-primary">Which case is shown?</div>
            <div className="grid grid-cols-1 gap-1.5">
              {currentCase.choices.map((ch) => (
                <button
                  key={ch}
                  onClick={() => handleRecognitionChoice(ch)}
                  className="text-left px-3 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs text-ink-primary"
                >
                  {ch}
                </button>
              ))}
            </div>
            {recognitionResult && (
              <div className="text-xs font-semibold text-accent pt-1">{recognitionResult}</div>
            )}
          </div>
        )}

        {/* Recall UI */}
        {practiceType === 'recall' && (
          <form onSubmit={handleRecallSubmit} className="p-3 rounded-xl bg-canvas border border-subtle space-y-2">
            <div className="text-xs font-semibold text-ink-primary">Type the algorithm notation:</div>
            <div className="flex gap-2">
              <input
                type="text"
                value={recallInput}
                onChange={(e) => setRecallInput(e.target.value)}
                placeholder="e.g. R U R' U' R' F R F'"
                className="flex-1 bg-panel border border-subtle rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink-primary"
              />
              <button type="submit" className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold">
                Check
              </button>
            </div>
            {recognitionResult && (
              <div className="text-xs font-mono text-accent">{recognitionResult}</div>
            )}
          </form>
        )}

        {/* Timed Execution + Mistake Tracking */}
        <div className="p-3.5 rounded-xl bg-canvas border border-subtle space-y-3">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span className="flex items-center gap-1.5">
              <Timer className="w-3.5 h-3.5 text-accent" /> Execution Timer
            </span>
            <span className="font-mono text-lg font-bold text-ink-primary tabular-nums">
              {formatTimeMs(elapsedMs)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={() => handleTimedToggle(true)}
              className={`py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 ${
                running
                  ? 'bg-emerald-500 text-white'
                  : 'bg-elevated hover:bg-surface-700 text-ink-primary border border-subtle'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {running ? 'Solved' : 'Start'}
            </button>
            <button
              onClick={() => {
                if (running) handleTimedToggle(false);
                else logOutcome(false);
              }}
              className="py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-500 flex items-center justify-center gap-1"
            >
              <XCircle className="w-3.5 h-3.5" />
              Mistake
            </button>
            <button
              onClick={() => currentCase && setCubeState(currentCase.state)}
              className="py-2 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs text-ink-secondary"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-2 border-t border-subtle text-center text-[11px]">
            <div>
              <div className="text-ink-muted">Attempts</div>
              <div className="font-mono font-bold text-ink-primary">{modeStats.attempts}</div>
            </div>
            <div>
              <div className="text-ink-muted">Accuracy</div>
              <div className="font-mono font-bold text-emerald-500">
                {modeStats.accuracy !== null ? `${modeStats.accuracy}%` : '—'}
              </div>
            </div>
            <div>
              <div className="text-ink-muted">SRS Due</div>
              <div className="font-mono font-bold text-amber-500">{modeStats.dueCount}</div>
            </div>
            <div>
              <div className="text-ink-muted">Best</div>
              <div className="font-mono font-bold text-accent">
                {modeStats.bestMs !== null ? formatTimeMs(modeStats.bestMs) : '—'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
