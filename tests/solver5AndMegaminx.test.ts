import { describe, it, expect } from 'vitest';
import {
  applyMoves,
  createSolvedCube,
  generateRandomLegal5x5State,
  generateRandomLegalMegaminxState,
  generateMoveScramble,
  isSolved,
  validateCubeState,
} from '@client/cube-engine';
import { solve5x5, solve5x5Centers, areCentersSolved5x5, solve5x5Edges, areAllEdgesPaired5x5 } from '@client/solver/cube5';
import { solveMegaminx } from '@client/solver/megaminx';

describe('5x5 Professor Cube & Megaminx Solvers', () => {
  it('solves 5x5 centers, edges (including wing parity), and full cube across 20 random legal states', () => {
    let wingParitySeen = false;
    for (let i = 0; i < 20; i++) {
      const { state } = generateRandomLegal5x5State();
      expect(validateCubeState(state).valid).toBe(true);

      const cRes = solve5x5Centers(state);
      expect(areCentersSolved5x5(cRes.stateAfter)).toBe(true);

      const eRes = solve5x5Edges(cRes.stateAfter);
      expect(areAllEdgesPaired5x5(eRes.stateAfter)).toBe(true);
      expect(areCentersSolved5x5(eRes.stateAfter)).toBe(true);

      const res = solve5x5(state, {
        method: i % 2 === 0 ? 'reduction' : 'freeslice',
        fast3x3: i % 3 !== 0,
      });
      if (res.wingParityFixed) wingParitySeen = true;

      const final = applyMoves(state, res.moves);
      expect(isSolved(final)).toBe(true);
    }
    expect(wingParitySeen).toBe(true);
  });

  it('resolves pure 5x5 single-edge wing-flip parity directly', () => {
    const solved = createSolvedCube('5x5');
    const parityAlg = "2R2 B2 U2 2L U2 2R' U2 2R U2 F2 2R F2 2L' B2 2R2";
    const parityState = applyMoves(solved, parityAlg);
    expect(validateCubeState(parityState).valid).toBe(true);

    const res = solve5x5(parityState);
    expect(res.wingParityFixed).toBe(true);
    expect(isSolved(applyMoves(parityState, res.moves))).toBe(true);
  });

  it('solves Megaminx across 20 random legal states and WCA Pochmann scrambles (Westlund & LBL)', () => {
    for (let i = 0; i < 20; i++) {
      const { state } = generateRandomLegalMegaminxState();
      expect(validateCubeState(state).valid).toBe(true);

      const res = solveMegaminx(state, i % 2 === 0 ? 'westlund' : 'lbl');
      expect(res.moves.length).toBeGreaterThan(0);
      expect(res.phases.length).toBeGreaterThan(0);

      const final = applyMoves(state, res.moves);
      expect(isSolved(final)).toBe(true);
    }

    for (let j = 0; j < 5; j++) {
      const scr = generateMoveScramble('megaminx', 77);
      const st = applyMoves(createSolvedCube('megaminx'), scr);
      const res = solveMegaminx(st, 'westlund');
      expect(isSolved(applyMoves(st, res.moves))).toBe(true);
    }
  });
});
