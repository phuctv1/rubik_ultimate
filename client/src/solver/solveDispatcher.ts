import {
  createScramble,
  CubeState,
  MoveMetric,
  OptimizationGoal,
  PuzzleType,
  SolverComparisonRequest,
  SolverMethod,
  SolverRequest,
  SolverResult,
} from '../cube-engine';
import { solve2x2Optimal } from './cube2';
import { solve3x3Kociemba } from './cube3';
import { compareSolutions, solveWithOptimization } from './optimizer/solutionOptimizer';

let workerInstance: Worker | null = null;
let reqIdCounter = 1;
const pending = new Map<
  number,
  { resolve: (res: unknown) => void; reject: (err: Error) => void; cancelled?: boolean }
>();

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    workerInstance = new Worker(new URL('./workers/solverWorker.ts', import.meta.url), {
      type: 'module',
    });
    workerInstance.onmessage = (
      ev: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>
    ) => {
      const { id, ok, result, error } = ev.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (entry.cancelled) return;
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error ?? 'Worker solve failed'));
    };
    workerInstance.onerror = (err) => {
      for (const [, entry] of pending) {
        if (!entry.cancelled) entry.reject(new Error(err.message || 'Solver worker crashed'));
      }
      pending.clear();
      workerInstance = null;
    };
  }
  return workerInstance;
}

export function cancelPendingWorkerTasks(): void {
  for (const [id, entry] of pending) {
    entry.cancelled = true;
    entry.reject(new Error('Cancelled'));
    pending.delete(id);
  }
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
}

export function solvePuzzleSync(
  puzzle: PuzzleType,
  state: CubeState,
  method: SolverMethod,
  goal: OptimizationGoal,
  metric: MoveMetric
): SolverResult {
  return solveWithOptimization(puzzle, state, method, goal, metric);
}

export function compareSolutionsSync(
  puzzle: PuzzleType,
  state: CubeState,
  metric: MoveMetric
): SolverResult[] {
  return compareSolutions(puzzle, state, metric);
}

export function solvePuzzleAsync(
  puzzle: PuzzleType,
  state: CubeState,
  method: SolverMethod,
  goal: OptimizationGoal,
  metric: MoveMetric
): Promise<SolverResult> {
  const worker = getWorker();
  if (!worker) {
    return Promise.resolve(solveWithOptimization(puzzle, state, method, goal, metric));
  }
  const id = reqIdCounter++;
  const request: SolverRequest = {
    puzzle,
    stickers: Array.from(state.stickers),
    method,
    goal,
    metric,
  };
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: unknown) => void, reject });
    worker.postMessage({ id, type: 'solve', request });
  });
}

export function compareSolutionsAsync(
  puzzle: PuzzleType,
  state: CubeState,
  metric: MoveMetric
): Promise<SolverResult[]> {
  const worker = getWorker();
  if (!worker) {
    return Promise.resolve(compareSolutions(puzzle, state, metric));
  }
  const id = reqIdCounter++;
  const request: SolverComparisonRequest = {
    puzzle,
    stickers: Array.from(state.stickers),
    metric,
  };
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: unknown) => void, reject });
    worker.postMessage({ id, type: 'compare', request });
  });
}

export function generateRandomStateScrambleAsync(puzzle: PuzzleType): Promise<string> {
  const worker = getWorker();
  if (!worker) {
    if (puzzle === '2x2') return Promise.resolve(createScramble('2x2', (s) => solve2x2Optimal(s, 'HTM').moves));
    if (puzzle === '3x3') return Promise.resolve(createScramble('3x3', (s) => solve3x3Kociemba(s, { maxLength: 21, timeoutMs: 50 }).moves));
    return Promise.resolve(createScramble(puzzle));
  }
  const id = reqIdCounter++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (r: unknown) => void, reject });
    worker.postMessage({ id, type: 'scramble', puzzle });
  });
}
