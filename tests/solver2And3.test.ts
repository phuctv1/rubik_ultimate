import { describe, it, expect } from 'vitest';
import {
  applyMoves,
  createScramble,
  createSolvedCube,
  generateRandomLegal2x2State,
  generateRandomLegal3x3State,
  invertSequence,
  isSolved,
  parseMoves,
  validateCubeState,
} from '@client/cube-engine';
import {
  solve2x2Beginner,
  solve2x2CLL,
  solve2x2EG,
  solve2x2Optimal,
  solve2x2Ortega,
} from '@client/solver/cube2';
import {
  solve3x3Beginner,
  solve3x3CFOP,
  solve3x3Kociemba,
  solve3x3Roux,
} from '@client/solver/cube3';
import { ALL_ALGORITHMS, F2L_ALGORITHMS, OLL_ALGORITHMS, PLL_ALGORITHMS } from '@client/algorithms/algDatabase';

describe('Algorithm Database Verification', () => {
  it('all algorithms in database parse cleanly and are reversible', () => {
    for (const alg of ALL_ALGORITHMS) {
      const parsed = parseMoves(alg.puzzle, alg.algorithm);
      expect(parsed.length).toBeGreaterThan(0);
      const solved = createSolvedCube(alg.puzzle);
      const setup = applyMoves(solved, invertSequence(alg.algorithm, alg.puzzle));
      const restored = applyMoves(setup, alg.algorithm);
      expect(isSolved(restored)).toBe(true);
    }
  });

  it('every PLL, OLL, and F2L algorithm maintains valid cube state', () => {
    const solved3 = createSolvedCube('3x3');
    for (const list of [PLL_ALGORITHMS, OLL_ALGORITHMS, F2L_ALGORITHMS]) {
      for (const alg of list) {
        const s = applyMoves(solved3, alg.algorithm);
        expect(validateCubeState(s).valid).toBe(true);
      }
    }
  });
});

describe('2x2 Solver Suite (Test B: 100 Random Legal States)', () => {
  it('Test B: solves 100 random legal 2x2 states with IDA* Optimal Solver (HTM & QTM)', () => {
    for (let i = 0; i < 100; i++) {
      const state = generateRandomLegal2x2State();
      expect(validateCubeState(state).valid).toBe(true);
      const res = solve2x2Optimal(state, 'HTM');
      expect(res.isProvenOptimal).toBe(true);
      expect(res.moves.length).toBeLessThanOrEqual(11);
      const solved = applyMoves(state, res.moves);
      expect(isSolved(solved)).toBe(true);
    }

    // Also verify QTM optimal on 10 states
    for (let i = 0; i < 10; i++) {
      const state = generateRandomLegal2x2State();
      const res = solve2x2Optimal(state, 'QTM');
      expect(res.isProvenOptimal).toBe(true);
      expect(isSolved(applyMoves(state, res.moves))).toBe(true);
    }
  });

  it('solves 25 random 2x2 states across Ortega, CLL, EG-1, EG-2, and Beginner', () => {
    for (let i = 0; i < 25; i++) {
      const state = generateRandomLegal2x2State();

      const ort = solve2x2Ortega(state);
      expect(isSolved(applyMoves(state, ort.moves))).toBe(true);

      const cll = solve2x2CLL(state);
      expect(isSolved(applyMoves(state, cll.moves))).toBe(true);

      const eg1 = solve2x2EG(state, 'eg1');
      expect(isSolved(applyMoves(state, eg1.moves))).toBe(true);

      const eg2 = solve2x2EG(state, 'eg2');
      expect(isSolved(applyMoves(state, eg2.moves))).toBe(true);

      const beg = solve2x2Beginner(state);
      expect(isSolved(applyMoves(state, beg.moves))).toBe(true);
    }
  });

  it('generates valid WCA random-state 2x2 scrambles', () => {
    const scr = createScramble('2x2', (s) => solve2x2Optimal(s, 'HTM').moves);
    expect(scr.split(' ').length).toBeGreaterThanOrEqual(4);
    const s = applyMoves(createSolvedCube('2x2'), scr);
    expect(validateCubeState(s).valid).toBe(true);
    expect(isSolved(s)).toBe(false);
  });
});

describe('3x3 Solver Suite (Test C: 100 Random Legal States)', () => {
  it('Test C (Kociemba): solves 100 random legal 3x3 states cleanly', () => {
    for (let i = 0; i < 100; i++) {
      const state = generateRandomLegal3x3State();
      expect(validateCubeState(state).valid).toBe(true);
      const res = solve3x3Kociemba(state);
      expect(res.moves.length).toBeLessThanOrEqual(24);
      const finalState = applyMoves(state, res.moves);
      expect(isSolved(finalState)).toBe(true);
    }
  });

  it('Test C (CFOP / 2-Look CFOP / Beginner / Roux): solves random 3x3 states with phase breakdown', () => {
    for (let i = 0; i < 20; i++) {
      const state = generateRandomLegal3x3State();

      const cfop = solve3x3CFOP(state, false);
      expect(isSolved(applyMoves(state, cfop.moves))).toBe(true);
      expect(cfop.phases.length).toBeGreaterThan(0);

      const cfop2 = solve3x3CFOP(state, true);
      expect(isSolved(applyMoves(state, cfop2.moves))).toBe(true);

      const beg = solve3x3Beginner(state);
      expect(isSolved(applyMoves(state, beg.moves))).toBe(true);

      const roux = solve3x3Roux(state);
      expect(isSolved(applyMoves(state, roux.moves))).toBe(true);
    }
  });

  it('handles rotated 3x3 cubes (x/y/z/M/E/S) in both Kociemba and CFOP', () => {
    const state = applyMoves(createSolvedCube('3x3'), "R U R' M2 y x' F2 Uw");
    expect(isSolved(applyMoves(state, solve3x3Kociemba(state).moves))).toBe(true);
    expect(isSolved(applyMoves(state, solve3x3CFOP(state).moves))).toBe(true);
  });

  it('generates valid WCA random-state 3x3 scrambles', () => {
    const scr = createScramble('3x3', (s) => solve3x3Kociemba(s, { maxLength: 21, timeoutMs: 40 }).moves);
    expect(scr.split(' ').length).toBeGreaterThan(5);
    const s = applyMoves(createSolvedCube('3x3'), scr);
    expect(validateCubeState(s).valid).toBe(true);
  });
});
