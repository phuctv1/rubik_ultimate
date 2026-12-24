import { describe, it, expect } from 'vitest';
import {
  applyMoves,
  createSolvedCube,
  generateRandomLegal4x4State,
  isSolved,
  validateCubeState,
} from '@client/cube-engine';
import {
  areAllEdgesPaired,
  areCentersSolved4x4,
  detect4x4Parity,
  solve4x4,
} from '@client/solver/cube4';

describe('4x4 Reduction & Parity Solver (Tests D & E)', () => {
  it('Test E: detects and solves pure OLL parity, pure PLL parity, and combined OLL+PLL parity', () => {
    const solved = createSolvedCube('4x4');

    // 1. Pure OLL Parity state (Lucas OLL parity applied to solved cube)
    const ollParityState = applyMoves(
      solved,
      "Rw U2 x Rw U2 Rw U2 Rw' U2 Lw U2 Rw' U2 Rw U2 Rw' U2 Rw'"
    );
    expect(areCentersSolved4x4(ollParityState)).toBe(true);
    expect(areAllEdgesPaired(ollParityState)).toBe(true);
    const p1 = detect4x4Parity(ollParityState);
    expect(p1.ollParity).toBe(true);

    const sol1 = solve4x4(ollParityState);
    expect(sol1.parityDetected.ollParity).toBe(true);
    expect(isSolved(applyMoves(ollParityState, sol1.moves))).toBe(true);

    // 2. Pure PLL Parity state (opposite edge swap)
    const pllParityState = applyMoves(solved, '2R2 U2 2R2 Uw2 2R2 Uw2');
    expect(areCentersSolved4x4(pllParityState)).toBe(true);
    expect(areAllEdgesPaired(pllParityState)).toBe(true);
    const p2 = detect4x4Parity(pllParityState);
    expect(p2.ollParity).toBe(false);
    expect(p2.pllParity).toBe(true);

    const sol2 = solve4x4(pllParityState);
    expect(sol2.parityDetected.ollParity).toBe(false);
    expect(sol2.parityDetected.pllParity).toBe(true);
    expect(isSolved(applyMoves(pllParityState, sol2.moves))).toBe(true);

    // 3. Adjacent PLL Parity state
    const adjPllState = applyMoves(solved, "R' U R U' 2R2 U2 2R2 Uw2 2R2 Uw2 U R' U' R");
    expect(detect4x4Parity(adjPllState).pllParity).toBe(true);
    const solAdj = solve4x4(adjPllState);
    expect(isSolved(applyMoves(adjPllState, solAdj.moves))).toBe(true);

    // 4. Both OLL + PLL Parity simultaneously
    const bothParityState = applyMoves(
      solved,
      '2R2 B2 U2 2L U2 2R\' U2 2R U2 F2 2R F2 2L\' B2 2R2 2R2 U2 2R2 Uw2 2R2 Uw2'
    );
    const pBoth = detect4x4Parity(bothParityState);
    expect(pBoth.ollParity).toBe(true);
    expect(pBoth.pllParity).toBe(true);
    const solBoth = solve4x4(bothParityState);
    expect(isSolved(applyMoves(bothParityState, solBoth.moves))).toBe(true);
  });

  it('Test D: solves 100 random legal 4x4 states (Centers -> Edges -> 3x3 + Parity -> Solved)', () => {
    let ollCount = 0;
    let pllCount = 0;
    for (let i = 0; i < 100; i++) {
      const { state } = generateRandomLegal4x4State();
      expect(validateCubeState(state).valid).toBe(true);
      const res = solve4x4(state, { method: 'reduction', fast3x3: i % 2 === 0 });
      if (res.parityDetected.ollParity) ollCount++;
      if (res.parityDetected.pllParity) pllCount++;
      const finalState = applyMoves(state, res.moves);
      expect(isSolved(finalState)).toBe(true);
    }
    // Sanity check that random scrambles naturally encounter both parity types
    expect(ollCount).toBeGreaterThan(10);
    expect(pllCount).toBeGreaterThan(10);
  });

  it('solves 15 random legal 4x4 states with Yau Method', () => {
    for (let i = 0; i < 15; i++) {
      const { state } = generateRandomLegal4x4State();
      const res = solve4x4(state, { method: 'yau', fast3x3: false });
      expect(res.phases.some((p) => p.name.startsWith('Yau'))).toBe(true);
      expect(isSolved(applyMoves(state, res.moves))).toBe(true);
    }
  });
});
