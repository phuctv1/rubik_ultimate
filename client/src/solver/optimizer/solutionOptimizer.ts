import {
  applyMoves,
  countMovesByMetric,
  CubeState,
  isSolved,
  MoveMetric,
  OptimalityBound,
  OptimizationGoal,
  parseMove,
  PuzzleType,
  SolutionPhase,
  SolverMethod,
  SolverResult,
} from '../../cube-engine';
import { ALL_ALGORITHMS } from '../../algorithms/algDatabase';
import {
  solve2x2Beginner,
  solve2x2CLL,
  solve2x2EG,
  solve2x2Optimal,
  solve2x2Ortega,
} from '../cube2';
import {
  solve3x3Beginner,
  solve3x3CFOP,
  solve3x3Kociemba,
  solve3x3Roux,
} from '../cube3';
import { solve4x4 } from '../cube4';
import { solve5x5 } from '../cube5';
import { solveMegaminx } from '../megaminx';

export interface ExecutionMetrics {
  estimatedExecutionMs: number;
  regripCount: number;
  rotationCount: number;
  executionDifficulty: 'Easy' | 'Moderate' | 'Technical' | 'Expert';
}

export function evaluateExecutionErgonomics(
  puzzle: PuzzleType,
  moves: string[]
): ExecutionMetrics {
  let ms = 0;
  let regrips = 0;
  let rotations = 0;
  let prevBase = '';
  let bOrSliceCount = 0;

  for (let i = 0; i < moves.length; i++) {
    const tok = moves[i];
    const parsed = parseMove(puzzle, tok);
    const base = tok.replace(/['2]+$/, '');
    const isHalf = parsed.ccwTurns === 2;

    if (parsed.isRotation) {
      rotations++;
      regrips++;
      ms += isHalf ? 420 : 290;
      prevBase = base;
      continue;
    }

    if (puzzle === 'megaminx') {
      const m = parsed.megaminx;
      if (m?.isDeepCut) {
        ms += 170;
      } else if (base === 'R' || base === 'U' || base === 'F' || base === 'L') {
        ms += isHalf ? 155 : 105;
      } else {
        ms += isHalf ? 225 : 175;
        regrips += 0.5;
        bOrSliceCount++;
      }
      prevBase = base;
      continue;
    }

    if (base === 'R' || base === 'U' || base === 'Rw' || base === 'Uw') {
      ms += isHalf ? 135 : 95;
    } else if (base === 'F' || base === 'M' || base === 'L' || base === 'D') {
      ms += isHalf ? 165 : 125;
      if (base === 'L' && prevBase === 'R') regrips += 0.5;
    } else if (base === 'B' || base === 'Bw') {
      ms += isHalf ? 290 : 230;
      regrips += 1;
      bOrSliceCount++;
    } else {
      ms += isHalf ? 230 : 185;
      regrips += 0.5;
      bOrSliceCount++;
    }

    // Fingertrick combo bonus (R/U/M flow)
    if (
      (prevBase === 'R' && base === 'U') ||
      (prevBase === 'U' && base === 'R') ||
      (prevBase === 'M' && base === 'U') ||
      (prevBase === 'U' && base === 'M')
    ) {
      ms -= 18;
    }

    prevBase = base;
  }

  const roundedRegrips = Math.round(regrips);
  const score = roundedRegrips + rotations * 2 + bOrSliceCount;
  const executionDifficulty: ExecutionMetrics['executionDifficulty'] =
    score <= 3 && moves.length <= 25
      ? 'Easy'
      : score <= 9 && moves.length <= 55
      ? 'Moderate'
      : score <= 18
      ? 'Technical'
      : 'Expert';

  return {
    estimatedExecutionMs: Math.max(0, Math.round(ms)),
    regripCount: roundedRegrips,
    rotationCount: rotations,
    executionDifficulty,
  };
}

function enrichPhasesWithDatabase(phases: SolutionPhase[]): SolutionPhase[] {
  return phases.map((p) => {
    if (!p.caseName) return p;
    const match = ALL_ALGORITHMS.find(
      (a) =>
        a.caseCode.toLowerCase() === p.caseName!.toLowerCase() ||
        a.name.toLowerCase() === p.caseName!.toLowerCase()
    );
    if (!match) return p;
    return {
      ...p,
      recognition: p.recognition ?? match.recognition,
      alternatives: p.alternatives ?? match.alternativeAlgs,
    };
  });
}

export function solveWithOptimization(
  puzzle: PuzzleType,
  state: CubeState,
  method: SolverMethod,
  goal: OptimizationGoal,
  metric: MoveMetric
): SolverResult {
  const t0 = performance.now();

  let moves: string[] = [];
  let phases: SolutionPhase[] = [];
  let usedMethod = method as string;
  let optimality: OptimalityBound = {
    isProvenOptimal: false,
    metric,
    note: 'Heuristic phase-based solution',
  };
  let parityDetected: { ollParity: boolean; pllParity: boolean } | undefined;

  if (puzzle === '2x2') {
    const effectiveMetric = metric === 'QTM' ? 'QTM' : 'HTM';
    if (goal === 'beginner' || method === 'beginner') {
      const r = solve2x2Beginner(state);
      moves = r.moves;
      phases = r.phases;
      usedMethod = '2x2 Beginner';
      optimality = {
        isProvenOptimal: false,
        metric,
        note: 'Step-by-step beginner layer method (not move-optimal)',
      };
    } else if (goal === 'shortest' && method === 'optimal') {
      const r = solve2x2Optimal(state, effectiveMetric);
      moves = r.moves;
      phases = [
        {
          name: `IDA* Optimal (${effectiveMetric})`,
          description: `Proven shortest ${effectiveMetric} solution via pruning tables`,
          moves: r.moves,
        },
      ];
      usedMethod = `2x2 IDA* Optimal (${effectiveMetric})`;
      optimality = {
        isProvenOptimal: r.isProvenOptimal && metric !== 'STM',
        metric,
        maxSearchDepth: effectiveMetric === 'QTM' ? 14 : 11,
        lowerBound: countMovesByMetric('2x2', r.moves, metric),
        note:
          metric === 'STM'
            ? '2x2 STM equals HTM (no slice moves); proven optimal'
            : `Proven optimal in ${effectiveMetric} (God's number <= ${effectiveMetric === 'QTM' ? 14 : 11})`,
      };
    } else if (goal === 'fastest') {
      const candidates: { name: string; moves: string[]; phases: SolutionPhase[] }[] = [];
      const opt = solve2x2Optimal(state, 'HTM');
      candidates.push({
        name: '2x2 Optimal (Fast)',
        moves: opt.moves,
        phases: [
          {
            name: 'Direct 1-Look',
            description: 'Short fingertrick-scored optimal path',
            moves: opt.moves,
          },
        ],
      });
      if (method === 'ortega') {
        candidates.push({ name: '2x2 Ortega', ...solve2x2Ortega(state) });
      } else if (method === 'cll') {
        candidates.push({ name: '2x2 CLL', ...solve2x2CLL(state) });
      } else if (method === 'eg1' || method === 'eg2') {
        candidates.push({
          name: `2x2 ${method.toUpperCase()}`,
          ...solve2x2EG(state, method),
        });
      } else {
        candidates.push({ name: '2x2 Ortega', ...solve2x2Ortega(state) });
        candidates.push({ name: '2x2 CLL', ...solve2x2CLL(state) });
      }
      candidates.sort(
        (a, b) =>
          evaluateExecutionErgonomics('2x2', a.moves).estimatedExecutionMs -
          evaluateExecutionErgonomics('2x2', b.moves).estimatedExecutionMs
      );
      const best = candidates[0];
      moves = best.moves;
      phases = best.phases;
      usedMethod = best.name;
      optimality = {
        isProvenOptimal: false,
        metric,
        note: 'Selected lowest estimated execution time (regrips & ergonomics weighted)',
      };
    } else {
      if (method === 'optimal') {
        const r = solve2x2Optimal(state, effectiveMetric);
        moves = r.moves;
        phases = [
          {
            name: `IDA* Optimal (${effectiveMetric})`,
            description: `Proven shortest ${effectiveMetric} solution via pruning tables`,
            moves: r.moves,
          },
        ];
        usedMethod = `2x2 IDA* Optimal (${effectiveMetric})`;
        optimality = {
          isProvenOptimal: r.isProvenOptimal && metric !== 'STM',
          metric,
          maxSearchDepth: effectiveMetric === 'QTM' ? 14 : 11,
          lowerBound: countMovesByMetric('2x2', r.moves, metric),
          note: `Proven optimal in ${effectiveMetric}`,
        };
      } else if (method === 'ortega') {
        const r = solve2x2Ortega(state);
        moves = r.moves;
        phases = r.phases;
        usedMethod = '2x2 Ortega';
      } else if (method === 'cll') {
        const r = solve2x2CLL(state);
        moves = r.moves;
        phases = r.phases;
        usedMethod = '2x2 CLL';
      } else {
        const egType = method === 'eg2' ? 'eg2' : 'eg1';
        const r = solve2x2EG(state, egType);
        moves = r.moves;
        phases = r.phases;
        usedMethod = `2x2 ${egType.toUpperCase()}`;
      }
      if (method !== 'optimal') {
        optimality = {
          isProvenOptimal: false,
          metric,
          note: `${usedMethod} speedcubing method (phase-decomposed)`,
        };
      }
    }
  } else if (puzzle === '3x3') {
    if (goal === 'beginner' || method === 'beginner') {
      const r = solve3x3Beginner(state);
      moves = r.moves;
      phases = r.phases;
      usedMethod = '3x3 Beginner (LBL)';
      optimality = {
        isProvenOptimal: false,
        metric,
        note: 'Step-by-step Layer-by-Layer beginner method',
      };
    } else if (goal === 'cfop' || method === 'cfop' || method === 'cfop_2look') {
      const twoLook = method === 'cfop_2look' && goal !== 'cfop';
      const r = solve3x3CFOP(state, twoLook);
      moves = r.moves;
      phases = r.phases;
      usedMethod = twoLook ? '3x3 CFOP (2-Look LL)' : '3x3 Advanced CFOP';
      optimality = {
        isProvenOptimal: false,
        metric,
        note: 'Human-readable CFOP (Cross -> F2L -> OLL -> PLL) with recognition metadata',
      };
    } else if (method === 'roux') {
      const r = solve3x3Roux(state);
      moves = r.moves;
      phases = r.phases;
      usedMethod = '3x3 Roux';
      optimality = {
        isProvenOptimal: false,
        metric,
        note: 'Blockbuilding Roux (FB -> SB -> CMLL -> LSE)',
      };
    } else if (goal === 'fastest') {
      const koc = solve3x3Kociemba(state, { maxLength: 21, timeoutMs: 90 });
      const cfop = solve3x3CFOP(state, false);
      const candidates = [
        {
          name: 'Kociemba (Ergonomic)',
          moves: koc.moves,
          phases: [
            {
              name: 'Two-Phase Kociemba',
              description: 'Short 2-phase solution',
              moves: koc.moves,
            },
          ],
        },
        {
          name: 'Advanced CFOP (Fast Execution)',
          moves: cfop.moves,
          phases: cfop.phases,
        },
      ];
      candidates.sort(
        (a, b) =>
          evaluateExecutionErgonomics('3x3', a.moves).estimatedExecutionMs -
          evaluateExecutionErgonomics('3x3', b.moves).estimatedExecutionMs
      );
      const best = candidates[0];
      moves = best.moves;
      phases = best.phases;
      usedMethod = best.name;
      optimality = {
        isProvenOptimal: false,
        metric,
        note: 'Minimized estimated execution time (penalizes B/D regrips and rotations)',
      };
    } else {
      const koc = solve3x3Kociemba(state, { maxLength: 21, timeoutMs: 200 });
      moves = koc.moves;
      phases = [
        {
          name: 'Kociemba Two-Phase',
          description: 'G0 -> G1 (<U, D, R2, L2, F2, B2>) -> Solved',
          moves: koc.moves,
        },
      ];
      usedMethod = '3x3 Kociemba Two-Phase';
      optimality = {
        isProvenOptimal: koc.isOptimalProven,
        metric,
        maxSearchDepth: 21,
        note: koc.isOptimalProven
          ? 'Verified minimal Two-Phase solution within search bound'
          : 'Near-optimal Two-Phase bound (typically 16-20 HTM; refined within time budget)',
      };
    }
    } else if (puzzle === '4x4') {
    const fast3x3 = goal === 'shortest' || goal === 'fastest';
    const r = solve4x4(state, {
      method: method === 'yau' ? 'yau' : 'reduction',
      fast3x3,
    });
    moves = r.moves;
    phases = r.phases;
    parityDetected = r.parityDetected;
    usedMethod = method === 'yau' ? '4x4 Yau Method' : '4x4 Reduction';
    optimality = {
      isProvenOptimal: false,
      metric,
      note: 'Phase-decomposed 4×4 Reduction (Centers -> Edges -> Parity -> 3×3); not globally move-optimal',
    };
  } else if (puzzle === '5x5') {
    const fast3x3 = goal === 'shortest' || goal === 'fastest';
    const r = solve5x5(state, {
      method: method === 'freeslice' ? 'freeslice' : 'reduction',
      fast3x3,
    });
    moves = r.moves;
    phases = r.phases;
    parityDetected = { ollParity: r.wingParityFixed, pllParity: false };
    usedMethod = method === 'freeslice' ? '5x5 Freeslice Reduction' : '5x5 Reduction';
    optimality = {
      isProvenOptimal: false,
      metric,
      note: 'Phase-decomposed 5×5 Reduction (Centers -> Edges + Wing Parity -> 3×3); not globally move-optimal',
    };
  } else {
    const usedMegMethod = method === 'lbl' || goal === 'beginner' ? 'lbl' : 'westlund';
    const r = solveMegaminx(state, usedMegMethod);
    moves = r.moves;
    phases = r.phases;
    usedMethod = usedMegMethod === 'lbl' ? 'Megaminx Layer-by-Layer' : 'Megaminx Westlund S2L';
    optimality = {
      isProvenOptimal: false,
      metric,
      note: 'Phase-decomposed Dodecahedron solver (D-Star -> S2L -> EO -> EP -> CP -> CO); not globally optimal',
    };
  }

  const computeTimeMs = Math.round(performance.now() - t0);
  const htm = countMovesByMetric(puzzle, moves, 'HTM');
  const qtm = countMovesByMetric(puzzle, moves, 'QTM');
  const stm = countMovesByMetric(puzzle, moves, 'STM');
  const exec = evaluateExecutionErgonomics(puzzle, moves);
  const verifiedSolved = isSolved(applyMoves(state, moves));

  return {
    puzzle,
    method: usedMethod,
    methodId: method,
    goal,
    metric,
    moves,
    notation: moves.join(' '),
    moveCount: { htm, qtm, stm },
    estimatedExecutionMs: exec.estimatedExecutionMs,
    executionDifficulty: exec.executionDifficulty,
    regripCount: exec.regripCount,
    rotationCount: exec.rotationCount,
    phases: enrichPhasesWithDatabase(phases),
    computeTimeMs,
    optimality,
    verifiedSolved,
    parityDetected,
  };
}

/**
 * Generates candidate solutions across all applicable methods for a puzzle
 * so users can compare move count, execution time, rotations, regrips, and optimality.
 */
export function compareSolutions(
  puzzle: PuzzleType,
  state: CubeState,
  metric: MoveMetric
): SolverResult[] {
  const configs: { method: SolverMethod; goal: OptimizationGoal }[] =
    puzzle === '2x2'
      ? [
          { method: 'optimal', goal: 'shortest' },
          { method: 'ortega', goal: 'fastest' },
          { method: 'cll', goal: 'fastest' },
          { method: 'eg1', goal: 'fastest' },
          { method: 'beginner', goal: 'beginner' },
        ]
      : puzzle === '3x3'
      ? [
          { method: 'kociemba', goal: 'shortest' },
          { method: 'cfop', goal: 'cfop' },
          { method: 'cfop_2look', goal: 'fastest' },
          { method: 'roux', goal: 'fastest' },
          { method: 'beginner', goal: 'beginner' },
        ]
      : puzzle === '4x4'
      ? [
          { method: 'reduction', goal: 'shortest' },
          { method: 'yau', goal: 'fastest' },
          { method: 'reduction', goal: 'cfop' },
        ]
      : puzzle === '5x5'
      ? [
          { method: 'reduction', goal: 'shortest' },
          { method: 'freeslice', goal: 'fastest' },
          { method: 'reduction', goal: 'cfop' },
        ]
      : [
          { method: 'westlund', goal: 'shortest' },
          { method: 'westlund', goal: 'fastest' },
          { method: 'lbl', goal: 'beginner' },
        ];

  return configs.map((cfg) =>
    solveWithOptimization(puzzle, state, cfg.method, cfg.goal, metric)
  );
}
