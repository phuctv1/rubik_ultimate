import { describe, it, expect } from 'vitest';
import {
  applyMoves,
  createScramble,
  createSolvedCube,
  cubeStatesEqual,
  isSolved,
  PuzzleType,
  SolveRecord,
} from '@client/cube-engine';
import { compareSolutionsSync, solvePuzzleSync } from '@client/solver/solveDispatcher';
import {
  computeSessionStats,
  computeTrendSeries,
  computeTrimmedAverageDetails,
  filterSolves,
  formatTimeMs,
  generateDataInsights,
  getEffectiveTime,
} from '@client/statistics/statsEngine';
import { generateTrainingCase, TRAINING_MODES } from '@client/training/trainingEngine';
import { useCubeStore } from '@client/stores/useCubeStore';

describe('Acceptance Test A, Solver Comparison & Cube Store Undo/Redo Integrity', () => {
  it('Test A: Solved -> Scramble -> Solver -> Solved for 2x2, 3x3, 4x4 across all 4 modes', () => {
    const configs: [PuzzleType, any, any, any][] = [
      ['2x2', 'optimal', 'shortest', 'HTM'],
      ['2x2', 'optimal', 'shortest', 'QTM'],
      ['2x2', 'ortega', 'fastest', 'HTM'],
      ['2x2', 'eg1', 'fastest', 'HTM'],
      ['2x2', 'eg2', 'fastest', 'HTM'],
      ['2x2', 'beginner', 'beginner', 'HTM'],
      ['3x3', 'kociemba', 'shortest', 'HTM'],
      ['3x3', 'cfop', 'cfop', 'HTM'],
      ['3x3', 'cfop', 'fastest', 'STM'],
      ['3x3', 'beginner', 'beginner', 'HTM'],
      ['4x4', 'reduction', 'shortest', 'HTM'],
      ['4x4', 'yau', 'fastest', 'STM'],
      ['5x5', 'reduction', 'shortest', 'HTM'],
      ['5x5', 'freeslice', 'fastest', 'STM'],
      ['megaminx', 'westlund', 'fastest', 'HTM'],
      ['megaminx', 'lbl', 'beginner', 'HTM'],
    ];

    for (const [puzzle, method, goal, metric] of configs) {
      const solved = createSolvedCube(puzzle);
      const scramble = createScramble(puzzle);
      const scrambled = applyMoves(solved, scramble);
      const result = solvePuzzleSync(puzzle, scrambled, method, goal, metric);

      expect(result.verifiedSolved).toBe(true);
      expect(result.moves.length).toBeGreaterThan(0);
      expect(result.phases.length).toBeGreaterThan(0);
      expect(result.moveCount.htm).toBeGreaterThan(0);
      expect(result.moveCount.qtm).toBeGreaterThanOrEqual(result.moveCount.htm);

      const endState = applyMoves(scrambled, result.moves);
      expect(isSolved(endState)).toBe(true);
    }
  });

  it('compares multiple solver methods and verifies every candidate solves the cube', () => {
    for (const puzzle of ['2x2', '3x3', '4x4', '5x5', 'megaminx'] as PuzzleType[]) {
      const scrambled = applyMoves(createSolvedCube(puzzle), createScramble(puzzle));
      const candidates = compareSolutionsSync(puzzle, scrambled, 'HTM');
      expect(candidates.length).toBeGreaterThanOrEqual(3);
      for (const c of candidates) {
        expect(c.verifiedSolved).toBe(true);
        expect(isSolved(applyMoves(scrambled, c.moves))).toBe(true);
      }
    }
  });

  it('maintains atomic queue, undo/redo, snapshot, and playback lock integrity in useCubeStore', () => {
    const store = useCubeStore.getState();
    store.setPuzzle('3x3');
    store.enqueueMoves("R U R' U'");
    store.flushAnimations();
    expect(useCubeStore.getState().moveHistory).toEqual(['R', 'U', "R'", "U'"]);
    const after4 = useCubeStore.getState().cubeState;

    store.saveSnapshot('mid');
    store.undoMove();
    store.flushAnimations();
    expect(useCubeStore.getState().moveHistory).toEqual(['R', 'U', "R'"]);
    expect(useCubeStore.getState().redoStack).toEqual(["U'"]);

    store.redoMove();
    store.flushAnimations();
    expect(useCubeStore.getState().moveHistory).toEqual(['R', 'U', "R'", "U'"]);
    expect(cubeStatesEqual(useCubeStore.getState().cubeState, after4)).toBe(true);

    // Playback lock prevents accidental manual moves
    const sol = solvePuzzleSync('3x3', after4, 'kociemba', 'shortest', 'HTM');
    store.setActiveSolution(sol, after4);
    store.setIsPlayingSolution(true);
    const qLenBefore = useCubeStore.getState().animationQueue.length;
    store.enqueueMove('F'); // should be ignored while playing
    expect(useCubeStore.getState().animationQueue.length).toBe(qLenBefore);

    store.jumpToSolutionStep(sol.moves.length - 1);
    expect(isSolved(useCubeStore.getState().cubeState)).toBe(true);
  });
});

describe('Speedcubing Timer 2.0 & Advanced Statistics Engine', () => {
  const makeSolve = (id: number, rawTimeMs: number, penalty: 'OK' | '+2' | 'DNF' = 'OK'): SolveRecord => ({
    id: `s${id}`,
    puzzle: '3x3',
    sessionId: 'default-3x3',
    scramble: "R U R'",
    rawTimeMs,
    penalty,
    effectiveTimeMs: getEffectiveTime(rawTimeMs, penalty),
    createdAt: Date.now() - id * 1000,
  });

  it('computes +2, DNF, excluded solve IDs, trend series, filters, and data-backed insights', () => {
    const five = [
      makeSolve(5, 10000, 'OK'),
      makeSolve(4, 12000, '+2'), // 14000
      makeSolve(3, 9000, 'OK'),
      makeSolve(2, 11000, 'OK'),
      makeSolve(1, 8000, 'DNF'),
    ];
    const st5 = computeSessionStats(five);
    expect(st5.count).toBe(5);
    expect(st5.dnfCount).toBe(1);
    expect(st5.bestSingle).toBe(9000);
    expect(st5.ao5).toBe(11667);

    const details = computeTrimmedAverageDetails(five, 5);
    expect(details.bestExcludedIds).toEqual(['s3']);
    expect(details.worstExcludedIds).toEqual(['s1']);
    expect(details.includedIds.sort()).toEqual(['s2', 's4', 's5']);

    const hundred = Array.from({ length: 100 }, (_, i) => makeSolve(100 - i, 10000 + i * 10, 'OK'));
    const st100 = computeSessionStats(hundred);
    expect(st100.ao12).not.toBeNull();
    expect(st100.ao50).not.toBeNull();
    expect(st100.ao100).not.toBeNull();
    expect(computeTrendSeries(hundred, 20).length).toBe(20);
    expect(filterSolves(hundred, { puzzle: '2x2' }).length).toBe(0);
    expect(generateDataInsights([], [], '3x3').length).toBe(0);
    expect(formatTimeMs(65432, 3)).toBe('1:05.432');
  });
});

describe('Training Mode Case Generators (2x2, 3x3, 4x4, 5x5, Megaminx)', () => {
  it('generates valid solvable training cases for all training modes', () => {
    for (const mode of TRAINING_MODES) {
      const tc = generateTrainingCase(mode.id, { difficulty: 'pro', adaptive: true });
      expect(tc.puzzle).toBe(mode.puzzle);
      expect(tc.solutionMoves.length).toBeGreaterThan(0);
      const after = applyMoves(tc.state, tc.solutionMoves);
      if (
        mode.id !== '3x3-cross' &&
        mode.id !== '4x4-centers' &&
        mode.id !== '4x4-edges' &&
        mode.id !== '5x5-centers' &&
        mode.id !== '5x5-edges'
      ) {
        expect(isSolved(after)).toBe(true);
      }
    }
  });
});
