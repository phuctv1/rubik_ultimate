import { applyMoves, CubeState, SolutionPhase } from '../../cube-engine';

const fIdx = (face: number, r: number, c: number) => face * 16 + r * 4 + c;

// 24 center sticker indices: 4 per face U(0), R(1), F(2), D(3), L(4), B(5)
export const CENTER_INDICES_4X4: number[] = (() => {
  const arr: number[] = [];
  for (let face = 0; face < 6; face++) {
    arr.push(fIdx(face, 1, 1), fIdx(face, 1, 2), fIdx(face, 2, 1), fIdx(face, 2, 2));
  }
  return arr;
})();

export function areCentersSolved4x4(s: CubeState): boolean {
  for (let face = 0; face < 6; face++) {
    const base = face * 4;
    for (let k = 0; k < 4; k++) {
      if (s.stickers[CENTER_INDICES_4X4[base + k]] !== face) return false;
    }
  }
  return true;
}

function isFaceCenterSolved(s: CubeState, face: number): boolean {
  const base = face * 4;
  for (let k = 0; k < 4; k++) {
    if (s.stickers[CENTER_INDICES_4X4[base + k]] !== face) return false;
  }
  return true;
}

function centerMaskForColor(s: CubeState, targetColor: number): number {
  let mask = 0;
  for (let i = 0; i < 24; i++) {
    if (s.stickers[CENTER_INDICES_4X4[i]] === targetColor) {
      mask |= 1 << i;
    }
  }
  return mask;
}

interface MacroMove {
  tokens: string[];
  /** Center permutation: newCenter[i] = oldCenter[perm[i]] */
  perm: number[];
}

const macroCache = new Map<string, MacroMove>();

function compileMacro(seq: string): MacroMove {
  const existing = macroCache.get(seq);
  if (existing) return existing;

  // Compute exact 24-center permutation using distinct markers 0..23
  const test = new Uint8Array(96);
  for (let i = 0; i < 24; i++) {
    test[CENTER_INDICES_4X4[i]] = i;
  }
  const tokens = seq.trim().split(/\s+/);
  const after = applyMoves({ size: 4, puzzle: '4x4', stickers: test }, tokens);
  const perm = new Array(24);
  for (let i = 0; i < 24; i++) {
    perm[i] = after.stickers[CENTER_INDICES_4X4[i]];
  }
  const res = { tokens, perm };
  macroCache.set(seq, res);
  return res;
}

function applyMaskPerm(mask: number, perm: number[]): number {
  let next = 0;
  for (let i = 0; i < 24; i++) {
    if ((mask & (1 << perm[i])) !== 0) {
      next |= 1 << i;
    }
  }
  return next;
}

function bfsCenterColorMask(
  startMask: number,
  goalMask: number,
  macros: MacroMove[]
): string[] {
  if (startMask === goalMask) return [];

  const visited = new Set<number>([startMask]);
  const parent = new Map<number, { prev: number; macroIdx: number }>();
  const queue: number[] = [startMask];

  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    for (let mi = 0; mi < macros.length; mi++) {
      const nxt = applyMaskPerm(cur, macros[mi].perm);
      if (visited.has(nxt)) continue;
      visited.add(nxt);
      parent.set(nxt, { prev: cur, macroIdx: mi });
      if (nxt === goalMask) {
        const seq: string[] = [];
        let node = nxt;
        while (node !== startMask) {
          const p = parent.get(node)!;
          seq.unshift(...macros[p.macroIdx].tokens);
          node = p.prev;
        }
        return seq;
      }
      queue.push(nxt);
    }
  }
  throw new Error(`Center BFS failed to reach goalMask=${goalMask}`);
}

/**
 * Solves all 6 4x4 centers into canonical orientation (U=0, R=1, F=2, D=3, L=4, B=5).
 */
export function solve4x4Centers(inputState: CubeState): {
  moves: string[];
  stateAfter: CubeState;
  phases: SolutionPhase[];
} {
  if (areCentersSolved4x4(inputState)) {
    return { moves: [], stateAfter: inputState, phases: [] };
  }

  let cur = inputState;
  const phases: SolutionPhase[] = [];

  // 1. Solve U center (face 0, bits 0..3 -> mask 0b1111 = 15)
  if (!isFaceCenterSolved(cur, 0)) {
    const uMacros = [
      'U', "U'", 'U2', 'R', "R'", 'R2', 'F', "F'", 'F2',
      'D', "D'", 'D2', 'L', "L'", 'L2', 'B', "B'", 'B2',
      'Rw', "Rw'", 'Rw2', 'Lw', "Lw'", 'Lw2',
      'Fw', "Fw'", 'Fw2', 'Bw', "Bw'", 'Bw2',
      'Uw', "Uw'", 'Uw2', 'Dw', "Dw'", 'Dw2',
    ].map(compileMacro);
    const m1 = bfsCenterColorMask(centerMaskForColor(cur, 0), 0b1111, uMacros);
    cur = applyMoves(cur, m1);
    phases.push({ name: 'Center U (White)', description: 'Solve top 2×2 White center', moves: m1 });
  }

  // 2. Solve D center (face 3, bits 12..15) while preserving U (0..3)
  if (!isFaceCenterSolved(cur, 3)) {
    const dGoal = 0b1111 << 12;
    const dMacros = [
      'F', "F'", 'F2', 'R', "R'", 'R2', 'B', "B'", 'B2', 'L', "L'", 'L2', 'D', "D'", 'D2',
      'Uw', "Uw'", 'Uw2', 'Dw', "Dw'", 'Dw2',
      'Rw D Rw\'', "Rw D' Rw'", 'Rw D2 Rw\'',
      "Rw' D Rw", "Rw' D' Rw", "Rw' D2 Rw",
      'Lw D Lw\'', "Lw D' Lw'", 'Lw D2 Lw\'',
      "Lw' D Lw", "Lw' D' Lw", "Lw' D2 Lw",
      'Fw D Fw\'', "Fw D' Fw'", 'Fw D2 Fw\'',
      "Fw' D Fw", "Fw' D' Fw", "Fw' D2 Fw",
      'Rw2 D2 Rw2', 'Fw2 D2 Fw2',
    ].map(compileMacro);
    const m2 = bfsCenterColorMask(centerMaskForColor(cur, 3), dGoal, dMacros);
    cur = applyMoves(cur, m2);
    phases.push({ name: 'Center D (Yellow)', description: 'Solve opposite Yellow center', moves: m2 });
  }

  // 3. Solve F center (face 2, bits 8..11) while preserving U & D
  if (!isFaceCenterSolved(cur, 2)) {
    const fGoal = 0b1111 << 8;
    const fMacros = [
      'F', "F'", 'F2', 'R', "R'", 'R2', 'B', "B'", 'B2', 'L', "L'", 'L2',
      '2U', "2U'", '2U2', '2D', "2D'", '2D2',
    ].map(compileMacro);
    const m3 = bfsCenterColorMask(centerMaskForColor(cur, 2), fGoal, fMacros);
    cur = applyMoves(cur, m3);
    phases.push({ name: 'Center F (Green)', description: 'Solve Green front center', moves: m3 });
  }

  // 4. Solve R center (face 1, bits 4..7) while preserving U, D, F
  if (!isFaceCenterSolved(cur, 1)) {
    const rGoal = 0b1111 << 4;
    const rMacros = [
      'R', "R'", 'R2', 'B', "B'", 'B2', 'L', "L'", 'L2',
      "2U R 2U' R'", "2U R' 2U' R", "2U R2 2U' R2",
      "2D' R 2D R'", "2D' R' 2D R", "2D' R2 2D R2",
      "2U' L 2U L'", "2U' L' 2U L", "2U' L2 2U L2",
      "2D L 2D' L'", "2D L' 2D' L", "2D L2 2D' L2",
    ].map(compileMacro);
    const m4 = bfsCenterColorMask(centerMaskForColor(cur, 1), rGoal, rMacros);
    cur = applyMoves(cur, m4);
    phases.push({ name: 'Center R (Red)', description: 'Solve Red right center', moves: m4 });
  }

  // 5. Solve Last Two Centers: B (face 5, bits 20..23) & L (face 4, bits 16..19)
  if (!isFaceCenterSolved(cur, 5) || !isFaceCenterSolved(cur, 4)) {
    const bGoal = 0b1111 << 20;
    const ltcMacros = [
      'B', "B'", 'B2', 'L', "L'", 'L2',
      "2U B 2U' B'", "2U B' 2U' B", "2U B2 2U' B2",
      "2D' B 2D B'", "2D' B' 2D B", "2D' B2 2D B2",
    ].map(compileMacro);
    const m5 = bfsCenterColorMask(centerMaskForColor(cur, 5), bGoal, ltcMacros);
    cur = applyMoves(cur, m5);
    phases.push({
      name: 'Last Two Centers (B & L)',
      description: 'Solve Blue and Orange centers with commutators',
      moves: m5,
    });
  }

  const allMoves = phases.flatMap((p) => p.moves);
  return { moves: allMoves, stateAfter: cur, phases };
}
