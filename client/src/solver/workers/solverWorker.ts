import {
  createScramble,
  CubeState,
  getCubeSize,
  PuzzleType,
  SolverComparisonRequest,
  SolverRequest,
  SolverResult,
} from '../../cube-engine';
import { solve2x2Optimal } from '../cube2';
import { solve3x3Kociemba } from '../cube3';
import { compareSolutions, solveWithOptimization } from '../optimizer/solutionOptimizer';

type WorkerMessage =
  | { id: number; type: 'solve'; request: SolverRequest }
  | { id: number; type: 'compare'; request: SolverComparisonRequest }
  | { id: number; type: 'scramble'; puzzle: PuzzleType };

self.onmessage = (event: MessageEvent<WorkerMessage>) => {
  const msg = event.data;
  try {
    if (msg.type === 'scramble') {
      const scramble =
        msg.puzzle === '2x2'
          ? createScramble('2x2', (s) => solve2x2Optimal(s, 'HTM').moves)
          : msg.puzzle === '3x3'
          ? createScramble('3x3', (s) =>
              solve3x3Kociemba(s, { maxLength: 21, timeoutMs: 50 }).moves
            )
          : createScramble(msg.puzzle);
      self.postMessage({ id: msg.id, ok: true, result: scramble });
      return;
    }

    const size = msg.request.puzzle === 'megaminx' ? 3 : getCubeSize(msg.request.puzzle);
    const state: CubeState = {
      size,
      puzzle: msg.request.puzzle,
      stickers: new Uint8Array(msg.request.stickers),
    };

    if (msg.type === 'compare') {
      const results: SolverResult[] = compareSolutions(
        msg.request.puzzle,
        state,
        msg.request.metric
      );
      self.postMessage({ id: msg.id, ok: true, result: results });
      return;
    }

    const result: SolverResult = solveWithOptimization(
      msg.request.puzzle,
      state,
      msg.request.method,
      msg.request.goal,
      msg.request.metric
    );
    self.postMessage({ id: msg.id, ok: true, result });
  } catch (err) {
    self.postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Solver error',
    });
  }
};
