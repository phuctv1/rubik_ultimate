import {
  applyMove,
  applyMoves,
  CubeState,
  isSolved,
  parseMoves,
  simplifyMoves,
  SolutionPhase,
} from '../../cube-engine';
import {
  F2L_ALGORITHMS,
  OLL_ALGORITHMS,
  PLL_ALGORITHMS,
} from '../../algorithms/algDatabase';
import { solve3x3Kociemba } from './kociemba3x3';

// 3x3 sticker helpers
const centerOf = (s: CubeState, face: number) => s.stickers[face * 9 + 4];
const fIdx = (face: number, r: number, c: number) => face * 9 + r * 3 + c;

/**
 * Orient cube so that White (0) is on D (face 3) and Green (2) is on F (face 2) if possible,
 * or any valid front color, using x/y/z rotations.
 */
function orientWhiteOnBottom(state: CubeState): { moves: string[]; state: CubeState } {
  const cD = centerOf(state, 3);
  if (cD === 0) return { moves: [], state };

  let rot = '';
  if (centerOf(state, 0) === 0) rot = 'z2';
  else if (centerOf(state, 1) === 0) rot = 'z';
  else if (centerOf(state, 4) === 0) rot = "z'";
  else if (centerOf(state, 2) === 0) rot = "x'";
  else if (centerOf(state, 5) === 0) rot = 'x';

  return {
    moves: rot ? [rot] : [],
    state: rot ? applyMove(state, rot) : state,
  };
}

// 12 edge facelet pairs: UR(0), UF(1), UL(2), UB(3), DR(4), DF(5), DL(6), DB(7), FR(8), FL(9), BL(10), BR(11)
const EDGE_FACELETS: [number, number][] = [
  [fIdx(0, 1, 2), fIdx(1, 0, 1)], // UR
  [fIdx(0, 2, 1), fIdx(2, 0, 1)], // UF
  [fIdx(0, 1, 0), fIdx(4, 0, 1)], // UL
  [fIdx(0, 0, 1), fIdx(5, 0, 1)], // UB
  [fIdx(3, 1, 2), fIdx(1, 2, 1)], // DR
  [fIdx(3, 0, 1), fIdx(2, 2, 1)], // DF
  [fIdx(3, 1, 0), fIdx(4, 2, 1)], // DL
  [fIdx(3, 2, 1), fIdx(5, 2, 1)], // DB
  [fIdx(2, 1, 2), fIdx(1, 1, 0)], // FR
  [fIdx(2, 1, 0), fIdx(4, 1, 2)], // FL
  [fIdx(5, 1, 2), fIdx(4, 1, 0)], // BL
  [fIdx(5, 1, 0), fIdx(1, 1, 2)], // BR
];

const CROSS_MOVES = [
  'U', "U'", 'U2',
  'D', "D'", 'D2',
  'R', "R'", 'R2',
  'L', "L'", 'L2',
  'F', "F'", 'F2',
  'B', "B'", 'B2',
];
const CROSS_FACE = CROSS_MOVES.map((m) => m[0]);
const CROSS_AXIS = CROSS_MOVES.map((m) => {
  const f = m[0];
  return f === 'U' || f === 'D' ? 0 : f === 'R' || f === 'L' ? 1 : 2;
});

interface CrossTables {
  edgeMove: Uint8Array; // 24 * 18
  pairPrun: Uint8Array; // 576 (solved at [pos0, pos1])
}

let cachedCrossTables: CrossTables | null = null;

function getCrossTables(): CrossTables {
  if (cachedCrossTables) return cachedCrossTables;

  // Build move table on a single edge state 0..23 (pos*2 + ori)
  // Using DR(4), DF(5), DL(6), DB(7) as canonical reference
  const edgeMove = new Uint8Array(24 * 18);
  // Use a dummy 3x3 state where we track how each of the 18 moves permutes EDGE_FACELETS
  // Actually, compute permutation of all 24 directed edge facelets directly!
  const solvedFaces = Array.from({ length: 54 }, (_, i) => i);
  const applyFaceletMove = (m: string) => {
    // Use applyMove permutation on a state with unique tags? Even simpler:
    // For each of the 12 edge slots & 2 orientations, place a unique marker pair (100, 101)
    const test = new Uint8Array(54);
    for (let pos = 0; pos < 12; pos++) {
      for (let ori = 0; ori < 2; ori++) {
        test.fill(5); // dummy
        const [a, b] = EDGE_FACELETS[pos];
        test[a] = ori === 0 ? 0 : 1;
        test[b] = ori === 0 ? 1 : 0;
        const after = applyMove({ size: 3, puzzle: '3x3', stickers: test }, m);
        // Find where (0, 1) went
        for (let np = 0; np < 12; np++) {
          const [na, nb] = EDGE_FACELETS[np];
          if (after.stickers[na] === 0 && after.stickers[nb] === 1) {
            edgeMove[(pos * 2 + ori) * 18 + CROSS_MOVES.indexOf(m)] = np * 2;
            break;
          }
          if (after.stickers[na] === 1 && after.stickers[nb] === 0) {
            edgeMove[(pos * 2 + ori) * 18 + CROSS_MOVES.indexOf(m)] = np * 2 + 1;
            break;
          }
        }
      }
    }
  };
  void solvedFaces;
  for (const m of CROSS_MOVES) applyFaceletMove(m);

  // Pair pruning table: distance of 2 edges from (4*2=8, 5*2=10) -> generalizable?
  // Wait: each of the 4 cross edges targets a specific slot (DR=8, DF=10, DL=12, DB=14).
  // Build 4 individual single-edge tables? Better: 1 table of 24*24 for (DR, DF) and 1 for (DL, DB)!
  const build2EdgePrun = (targetA: number, targetB: number) => {
    const dist = new Uint8Array(576).fill(255);
    const q = new Int16Array(576);
    let h = 0;
    let t = 0;
    const start = targetA * 24 + targetB;
    dist[start] = 0;
    q[t++] = start;
    while (h < t) {
      const idx = q[h++];
      const d = dist[idx] + 1;
      const a = Math.floor(idx / 24);
      const b = idx % 24;
      for (let m = 0; m < 18; m++) {
        const na = edgeMove[a * 18 + m];
        const nb = edgeMove[b * 18 + m];
        const nxt = na * 24 + nb;
        if (dist[nxt] === 255) {
          dist[nxt] = d;
          q[t++] = nxt;
        }
      }
    }
    return dist;
  };

  const pairPrun = new Uint8Array(576 * 2);
  pairPrun.set(build2EdgePrun(8, 10), 0); // DR, DF
  pairPrun.set(build2EdgePrun(12, 14), 576); // DL, DB

  cachedCrossTables = { edgeMove, pairPrun };
  return cachedCrossTables;
}

function getCrossEdgeCoords(state: CubeState): [number, number, number, number] {
  const dCol = centerOf(state, 3);
  const sideCols = [centerOf(state, 1), centerOf(state, 2), centerOf(state, 4), centerOf(state, 5)]; // R, F, L, B
  const coords: [number, number, number, number] = [0, 0, 0, 0];

  for (let pos = 0; pos < 12; pos++) {
    const [a, b] = EDGE_FACELETS[pos];
    const ca = state.stickers[a];
    const cb = state.stickers[b];
    for (let k = 0; k < 4; k++) {
      if (ca === dCol && cb === sideCols[k]) coords[k] = pos * 2;
      else if (cb === dCol && ca === sideCols[k]) coords[k] = pos * 2 + 1;
    }
  }
  return coords;
}

export function isCrossSolved(state: CubeState): boolean {
  const [e0, e1, e2, e3] = getCrossEdgeCoords(state);
  return e0 === 8 && e1 === 10 && e2 === 12 && e3 === 14;
}

export function solveCrossIDA(state: CubeState): { moves: string[]; stateAfter: CubeState } {
  const tables = getCrossTables();
  const [s0, s1, s2, s3] = getCrossEdgeCoords(state);
  if (s0 === 8 && s1 === 10 && s2 === 12 && s3 === 14) {
    return { moves: [], stateAfter: state };
  }

  const hFn = (a: number, b: number, c: number, d: number) =>
    Math.max(tables.pairPrun[a * 24 + b], tables.pairPrun[576 + c * 24 + d]);

  const path: number[] = [];
  const dfs = (
    e0: number,
    e1: number,
    e2: number,
    e3: number,
    g: number,
    bound: number,
    lastAxis: number,
    lastFace: string
  ): number => {
    const h = hFn(e0, e1, e2, e3);
    if (g + h > bound) return g + h;
    if (e0 === 8 && e1 === 10 && e2 === 12 && e3 === 14) return -1;

    let minOver = 99;
    for (let m = 0; m < 18; m++) {
      const face = CROSS_FACE[m];
      const axis = CROSS_AXIS[m];
      if (face === lastFace) continue;
      if (axis === lastAxis && face < lastFace) continue;

      const n0 = tables.edgeMove[e0 * 18 + m];
      const n1 = tables.edgeMove[e1 * 18 + m];
      const n2 = tables.edgeMove[e2 * 18 + m];
      const n3 = tables.edgeMove[e3 * 18 + m];

      path.push(m);
      const res = dfs(n0, n1, n2, n3, g + 1, bound, axis, face);
      if (res === -1) return -1;
      path.pop();
      if (res < minOver) minOver = res;
    }
    return minOver;
  };

  let bound = hFn(s0, s1, s2, s3);
  while (bound <= 8) {
    const res = dfs(s0, s1, s2, s3, 0, bound, -1, '');
    if (res === -1) {
      const moves = path.map((m) => CROSS_MOVES[m]);
      return { moves, stateAfter: applyMoves(state, moves) };
    }
    bound = res;
  }
  throw new Error('Cross solver exceeded depth 8');
}

// ============================================================================
// F2L Slot Solvers (FR=0, FL=1, BL=2, BR=3)
// ============================================================================

function isFRSlotSolved(s: CubeState): boolean {
  const cD = centerOf(s, 3);
  const cF = centerOf(s, 2);
  const cR = centerOf(s, 1);
  return (
    s.stickers[fIdx(3, 0, 2)] === cD &&
    s.stickers[fIdx(2, 2, 2)] === cF &&
    s.stickers[fIdx(1, 2, 0)] === cR &&
    s.stickers[fIdx(2, 1, 2)] === cF &&
    s.stickers[fIdx(1, 1, 0)] === cR
  );
}

/**
 * Checks whether Cross + all slots in `solvedMask` (bitmask of FR=0, FL=1, BL=2, BR=3
 * in the CURRENT y-oriented frame) remain solved.
 */
function checkPreservedMask(s: CubeState, solvedMask: number): boolean {
  if (!isCrossSolved(s)) return false;
  let cur = s;
  for (let slot = 0; slot < 4; slot++) {
    if ((solvedMask & (1 << slot)) !== 0 && !isFRSlotSolved(cur)) {
      return false;
    }
    if (slot < 3) cur = applyMove(cur, 'y');
  }
  return true;
}

function solveFRSlotWithAlgs(
  state: CubeState,
  preservedMask: number
): { moves: string[]; caseName: string; stateAfter: CubeState } | null {
  const aufs = ['', 'U', "U'", 'U2'];
  // Check already solved
  if (isFRSlotSolved(state)) {
    return { moves: [], caseName: 'Skip', stateAfter: state };
  }

  for (const pre of aufs) {
    const sPre = pre ? applyMove(state, pre) : state;
    for (const alg of F2L_ALGORITHMS) {
      const sAfter = applyMoves(sPre, alg.algorithm);
      if (isFRSlotSolved(sAfter) && checkPreservedMask(sAfter, preservedMask)) {
        return {
          moves: [...(pre ? [pre] : []), ...alg.algorithm.split(/\s+/)],
          caseName: alg.caseCode,
          stateAfter: sAfter,
        };
      }
    }
  }
  return null;
}

/**
 * Fallback 1-slot <U, R, F> BFS to solve FR without breaking Cross/solved slots,
 * or extract trapped pieces from an unsolved slot to U layer.
 */
function extractFRPiecesIfTrapped(
  state: CubeState,
  preservedMask: number
): { moves: string[]; stateAfter: CubeState } | null {
  const cD = centerOf(state, 3);
  const cF = centerOf(state, 2);
  const cR = centerOf(state, 1);

  const isTargetCorner = (a: number, b: number, c: number) => {
    const set = new Set([a, b, c]);
    return set.has(cD) && set.has(cF) && set.has(cR);
  };
  const isTargetEdge = (a: number, b: number) =>
    (a === cF && b === cR) || (a === cR && b === cF);

  // Check each of the 4 F2L slots (0=FR, 1=FL, 2=BL, 3=BR) using y-rotations
  // For any unsolved slot holding target corner or edge, extract with R U R' or R U' R'!
  for (let rot = 0; rot < 4; rot++) {
    if ((preservedMask & (1 << rot)) !== 0) continue; // never touch already solved slot!
    const prefix = rot === 0 ? [] : rot === 1 ? ['y'] : rot === 2 ? ['y2'] : ["y'"];
    const rotated = prefix.length ? applyMoves(state, prefix) : state;
    const hasCorner = isTargetCorner(
      rotated.stickers[fIdx(3, 0, 2)],
      rotated.stickers[fIdx(2, 2, 2)],
      rotated.stickers[fIdx(1, 2, 0)]
    );
    const hasEdge = isTargetEdge(
      rotated.stickers[fIdx(2, 1, 2)],
      rotated.stickers[fIdx(1, 1, 0)]
    );
    if (hasCorner || hasEdge) {
      // Try R U R', R U' R', R U2 R' to lift out cleanly
      const rotatedBackMask = rotateMask(preservedMask, -rot);
      for (const ext of ["R U R'", "R U' R'", "R U2 R'"]) {
        const cand = applyMoves(rotated, ext);
        if (checkPreservedMask(cand, rotatedBackMask)) {
          const invRot = rot === 0 ? [] : rot === 1 ? ["y'"] : rot === 2 ? ['y2'] : ['y'];
          const full = [...prefix, ...ext.split(' '), ...invRot];
          return { moves: full, stateAfter: applyMoves(state, full) };
        }
      }
    }
  }
  return null;
}

function rotateMask(mask: number, delta: number): number {
  let out = 0;
  for (let i = 0; i < 4; i++) {
    if ((mask & (1 << i)) !== 0) {
      const ni = (((i + delta) % 4) + 4) % 4;
      out |= 1 << ni;
    }
  }
  return out;
}

function isUFaceOriented(s: CubeState): boolean {
  const uCol = centerOf(s, 0);
  for (let i = 0; i < 9; i++) {
    if (s.stickers[i] !== uCol) return false;
  }
  return true;
}

export function solve3x3CFOP(
  inputState: CubeState,
  twoLook = false
): { moves: string[]; phases: SolutionPhase[] } {
  if (isSolved(inputState)) return { moves: [], phases: [] };

  const phases: SolutionPhase[] = [];

  // 0. Orient White to D
  const orient = orientWhiteOnBottom(inputState);
  let cur = orient.state;

  // 1. Cross
  const cross = solveCrossIDA(cur);
  cur = cross.stateAfter;
  const crossMoves = [...orient.moves, ...cross.moves];
  if (crossMoves.length > 0) {
    phases.push({
      name: 'Cross',
      description: 'Solve 4 White cross edges on bottom (D)',
      moves: crossMoves,
    });
  }

  // 2. F2L (4 slots, greedily pick easiest unsolved slot each time)
  let solvedMask = 0;
  // Detect any already-solved slots
  {
    let tmp = cur;
    for (let slot = 0; slot < 4; slot++) {
      if (isFRSlotSolved(tmp)) solvedMask |= 1 << slot;
      if (slot < 3) tmp = applyMove(tmp, 'y');
    }
  }

  let f2lCount = 0;
  while (solvedMask !== 15 && f2lCount < 4) {
    f2lCount++;
    let bestHit: {
      rot: number;
      moves: string[];
      caseName: string;
      stateAfter: CubeState;
    } | null = null;

    // Try direct F2L case across all unsolved slots
    for (let rot = 0; rot < 4; rot++) {
      if ((solvedMask & (1 << rot)) !== 0) continue;
      const rotMoves = rot === 0 ? [] : rot === 1 ? ['y'] : rot === 2 ? ['y2'] : ["y'"];
      const sRot = rotMoves.length ? applyMoves(cur, rotMoves) : cur;
      const rotatedMask = rotateMask(solvedMask, -rot);
      const hit = solveFRSlotWithAlgs(sRot, rotatedMask);
      if (hit) {
        if (!bestHit || hit.moves.length < bestHit.moves.length) {
          bestHit = {
            rot,
            moves: [...rotMoves, ...hit.moves],
            caseName: hit.caseName,
            stateAfter: hit.stateAfter,
          };
        }
      }
    }

    if (bestHit) {
      cur = bestHit.stateAfter;
      solvedMask = rotateMask(solvedMask, -bestHit.rot) | 1; // FR is now slot 0!
      phases.push({
        name: `F2L Pair ${f2lCount}`,
        description: `Insert F2L pair (${bestHit.caseName})`,
        moves: simplifyMoves('3x3', bestHit.moves),
        caseName: bestHit.caseName,
      });
      continue;
    }

    // Try extract + insert across ALL remaining unsolved slots and pick shortest
    let bestExtract: {
      rot: number;
      moves: string[];
      caseName: string;
      stateAfter: CubeState;
    } | null = null;

    for (let slot = 0; slot < 4; slot++) {
      if ((solvedMask & (1 << slot)) !== 0) continue;
      const rotToTarget = slot === 0 ? [] : slot === 1 ? ['y'] : slot === 2 ? ['y2'] : ["y'"];
      const sTarget = rotToTarget.length ? applyMoves(cur, rotToTarget) : cur;
      const maskInTarget = rotateMask(solvedMask, -slot);

      const ext = extractFRPiecesIfTrapped(sTarget, maskInTarget);
      if (!ext) continue;
      let comb = simplifyMoves('3x3', [...rotToTarget, ...ext.moves]);
      let sAfterExt = ext.stateAfter;

      const hit1 = solveFRSlotWithAlgs(sAfterExt, maskInTarget);
      if (hit1) {
        const finalMoves = simplifyMoves('3x3', [...comb, ...hit1.moves]);
        if (!bestExtract || finalMoves.length < bestExtract.moves.length) {
          bestExtract = { rot: slot, moves: finalMoves, caseName: hit1.caseName, stateAfter: hit1.stateAfter };
        }
        continue;
      }

      const ext2 = extractFRPiecesIfTrapped(sAfterExt, maskInTarget);
      if (ext2) {
        comb = simplifyMoves('3x3', [...comb, ...ext2.moves]);
        sAfterExt = ext2.stateAfter;
        const hit2 = solveFRSlotWithAlgs(sAfterExt, maskInTarget);
        if (hit2) {
          const finalMoves = simplifyMoves('3x3', [...comb, ...hit2.moves]);
          if (!bestExtract || finalMoves.length < bestExtract.moves.length) {
            bestExtract = { rot: slot, moves: finalMoves, caseName: hit2.caseName, stateAfter: hit2.stateAfter };
          }
        }
      }
    }

    if (bestExtract) {
      cur = bestExtract.stateAfter;
      solvedMask = rotateMask(solvedMask, -bestExtract.rot) | 1;
      phases.push({
        name: `F2L Pair ${f2lCount}`,
        description: `Extract & insert F2L pair (${bestExtract.caseName})`,
        moves: bestExtract.moves,
        caseName: bestExtract.caseName,
      });
    } else {
      // Guaranteed fallback using Kociemba for remaining state if ever needed
      const rem = solve3x3Kociemba(cur).moves;
      cur = applyMoves(cur, rem);
      phases.push({
        name: 'F2L + LL Finish',
        description: 'Complete remaining slots and last layer',
        moves: rem,
      });
      return {
        moves: simplifyMoves('3x3', phases.flatMap((p) => p.moves)),
        phases,
      };
    }
  }

  // 3. OLL
  if (!isUFaceOriented(cur)) {
    if (!twoLook) {
      const aufs = ['', 'U', "U'", 'U2'];
      let matched = false;
      outer: for (const pre of aufs) {
        const sPre = pre ? applyMove(cur, pre) : cur;
        for (const oll of OLL_ALGORITHMS) {
          const sAfter = applyMoves(sPre, oll.algorithm);
          if (isUFaceOriented(sAfter)) {
            cur = sAfter;
            phases.push({
              name: 'OLL',
              description: `Orient Last Layer (${oll.name})`,
              moves: [...(pre ? [pre] : []), ...oll.algorithm.split(/\s+/)],
              caseName: oll.caseCode,
            });
            matched = true;
            break outer;
          }
        }
      }
      if (!matched) {
        // Should never happen for valid 3x3 F2L-solved state; fallback to 2-look OLL
        twoLook = true;
      }
    }

    if (twoLook && !isUFaceOriented(cur)) {
      const eollMoves: string[] = [];
      const uCol = centerOf(cur, 0);
      const isCrossU = (s: CubeState) =>
        s.stickers[fIdx(0, 0, 1)] === uCol &&
        s.stickers[fIdx(0, 1, 0)] === uCol &&
        s.stickers[fIdx(0, 1, 2)] === uCol &&
        s.stickers[fIdx(0, 2, 1)] === uCol;

      if (!isCrossU(cur)) {
        const eollAlgs = [
          "F R U R' U' F'",
          "Fw R U R' U' Fw'",
          "F R U R' U' F' Fw R U R' U' Fw'",
        ];
        const aufs = ['', 'U', "U'", 'U2'];
        let foundEoll = false;
        eollLoop: for (const pre of aufs) {
          const sPre = pre ? applyMove(cur, pre) : cur;
          for (const alg of eollAlgs) {
            const sAfter = applyMoves(sPre, alg);
            if (isCrossU(sAfter)) {
              cur = sAfter;
              if (pre) eollMoves.push(pre);
              eollMoves.push(...alg.split(' '));
              foundEoll = true;
              break eollLoop;
            }
          }
        }
        if (foundEoll) {
          phases.push({
            name: '2-Look OLL (EO)',
            description: 'Orient top layer cross edges',
            moves: eollMoves,
          });
        }
      }

      // Look 2: OCLL (OLL 21..27)
      if (!isUFaceOriented(cur)) {
        const ocll = OLL_ALGORITHMS.filter((o) =>
          ['OLL 21', 'OLL 22', 'OLL 23', 'OLL 24', 'OLL 25', 'OLL 26', 'OLL 27'].includes(
            o.caseCode
          )
        );
        const aufs = ['', 'U', "U'", 'U2'];
        ocllLoop: for (const pre of aufs) {
          const sPre = pre ? applyMove(cur, pre) : cur;
          for (const alg of ocll) {
            const sAfter = applyMoves(sPre, alg.algorithm);
            if (isUFaceOriented(sAfter)) {
              cur = sAfter;
              phases.push({
                name: '2-Look OLL (CO)',
                description: `Orient top corners (${alg.name})`,
                moves: [...(pre ? [pre] : []), ...alg.algorithm.split(/\s+/)],
                caseName: alg.caseCode,
              });
              break ocllLoop;
            }
          }
        }
      }
    }
  }

  // 4. PLL
  if (!isSolved(cur)) {
    const aufs = ['', 'U', "U'", 'U2'];
    let pllDone = false;

    // Check AUF skip first
    for (const a of aufs) {
      const sA = a ? applyMove(cur, a) : cur;
      if (isSolved(sA)) {
        cur = sA;
        if (a) {
          phases.push({
            name: 'PLL (AUF)',
            description: 'Align top layer',
            moves: [a],
            caseName: 'PLL Skip',
          });
        }
        pllDone = true;
        break;
      }
    }

    if (!pllDone && !twoLook) {
      pllLoop: for (const pre of aufs) {
        const sPre = pre ? applyMove(cur, pre) : cur;
        for (const pll of PLL_ALGORITHMS) {
          const sAlg = applyMoves(sPre, pll.algorithm);
          for (const post of aufs) {
            const sEnd = post ? applyMove(sAlg, post) : sAlg;
            if (isSolved(sEnd)) {
              cur = sEnd;
              phases.push({
                name: 'PLL',
                description: `Permute Last Layer (${pll.name})`,
                moves: [
                  ...(pre ? [pre] : []),
                  ...pll.algorithm.split(/\s+/),
                  ...(post ? [post] : []),
                ],
                caseName: pll.caseCode,
              });
              pllDone = true;
              break pllLoop;
            }
          }
        }
      }
    }

    if (!pllDone && twoLook) {
      // 2-Look PLL: Look 1 CPLL (Aa or Y) -> Look 2 EPLL (Ua, Ub, H, Z)
      const cpllAlgs = PLL_ALGORITHMS.filter((p) => ['Aa', 'T', 'Y'].includes(p.caseCode));
      const epllAlgs = PLL_ALGORITHMS.filter((p) => ['Ua', 'Ub', 'H', 'Z'].includes(p.caseCode));
      const cornersSolved = (s: CubeState) =>
        s.stickers[fIdx(2, 0, 0)] === s.stickers[fIdx(2, 0, 2)] &&
        s.stickers[fIdx(1, 0, 0)] === s.stickers[fIdx(1, 0, 2)] &&
        s.stickers[fIdx(4, 0, 0)] === s.stickers[fIdx(4, 0, 2)] &&
        s.stickers[fIdx(5, 0, 0)] === s.stickers[fIdx(5, 0, 2)];

      if (!cornersSolved(cur)) {
        for (const pre of aufs) {
          const sPre = pre ? applyMove(cur, pre) : cur;
          let hit = false;
          for (const alg of cpllAlgs) {
            const sAfter = applyMoves(sPre, alg.algorithm);
            if (cornersSolved(sAfter)) {
              cur = sAfter;
              phases.push({
                name: '2-Look PLL (CP)',
                description: `Permute LL corners (${alg.name})`,
                moves: [...(pre ? [pre] : []), ...alg.algorithm.split(/\s+/)],
                caseName: alg.caseCode,
              });
              hit = true;
              break;
            }
          }
          if (hit) break;
        }
      }

      epllLoop: for (const pre of aufs) {
        const sPre = pre ? applyMove(cur, pre) : cur;
        if (isSolved(sPre)) {
          cur = sPre;
          if (pre) phases.push({ name: '2-Look PLL (AUF)', description: 'Align U face', moves: [pre] });
          pllDone = true;
          break;
        }
        for (const alg of epllAlgs) {
          const sAlg = applyMoves(sPre, alg.algorithm);
          for (const post of aufs) {
            const sEnd = post ? applyMove(sAlg, post) : sAlg;
            if (isSolved(sEnd)) {
              cur = sEnd;
              phases.push({
                name: '2-Look PLL (EP)',
                description: `Permute LL edges (${alg.name})`,
                moves: [
                  ...(pre ? [pre] : []),
                  ...alg.algorithm.split(/\s+/),
                  ...(post ? [post] : []),
                ],
                caseName: alg.caseCode,
              });
              pllDone = true;
              break epllLoop;
            }
          }
        }
      }
    }

    if (!pllDone) {
      const rem = solve3x3Kociemba(cur).moves;
      cur = applyMoves(cur, rem);
      phases.push({ name: 'LL Finish', description: 'Complete last layer', moves: rem });
    }
  }

  return {
    moves: simplifyMoves('3x3', phases.flatMap((p) => p.moves)),
    phases: phases.map((p) => ({ ...p, moves: simplifyMoves('3x3', p.moves) })),
  };
}

/**
 * Beginner Layer-by-Layer 3x3 Solver (easy to learn, step-by-step phases).
 */
export function solve3x3Beginner(inputState: CubeState): { moves: string[]; phases: SolutionPhase[] } {
  if (isSolved(inputState)) return { moves: [], phases: [] };

  const phases: SolutionPhase[] = [];
  const orient = orientWhiteOnBottom(inputState);
  let cur = orient.state;

  // 1. White Cross
  const cross = solveCrossIDA(cur);
  cur = cross.stateAfter;
  const crossMoves = [...orient.moves, ...cross.moves];
  if (crossMoves.length > 0) {
    phases.push({
      name: '1. White Cross',
      description: 'Form the White cross on the bottom matching side centers',
      moves: crossMoves,
    });
  }

  // 2. White Corners (First Layer) via sexy move (R U R' U')
  const isCornerSolvedFR = (s: CubeState) =>
    s.stickers[fIdx(3, 0, 2)] === centerOf(s, 3) &&
    s.stickers[fIdx(2, 2, 2)] === centerOf(s, 2) &&
    s.stickers[fIdx(1, 2, 0)] === centerOf(s, 1);

  const cornerMoves: string[] = [];
  for (let slot = 0; slot < 4; slot++) {
    if (!isCornerSolvedFR(cur)) {
      const cD = centerOf(cur, 3);
      const cF = centerOf(cur, 2);
      const cR = centerOf(cur, 1);
      const hasTargetInUFR = (s: CubeState) => {
        const cols = new Set([
          s.stickers[fIdx(0, 2, 2)],
          s.stickers[fIdx(2, 0, 2)],
          s.stickers[fIdx(1, 0, 0)],
        ]);
        return cols.has(cD) && cols.has(cF) && cols.has(cR);
      };
      const hasTargetInDFR = (s: CubeState) => {
        const cols = new Set([
          s.stickers[fIdx(3, 0, 2)],
          s.stickers[fIdx(2, 2, 2)],
          s.stickers[fIdx(1, 2, 0)],
        ]);
        return cols.has(cD) && cols.has(cF) && cols.has(cR);
      };

      // If trapped in another unsolved D slot, lift it out
      if (!hasTargetInDFR(cur)) {
        for (let r = 0; r < 4; r++) {
          if (hasTargetInUFR(cur)) break;
          // Check other unsolved D slots
          for (let j = 1; j <= 3; j++) {
            const yRot = j === 1 ? 'y' : j === 2 ? 'y2' : "y'";
            const tmp = applyMove(cur, yRot);
            if (!isCornerSolvedFR(tmp) && hasTargetInDFR(tmp)) {
              const seq = [yRot, 'R', 'U', "R'", "U'", j === 1 ? "y'" : j === 2 ? 'y2' : 'y'];
              cur = applyMoves(cur, seq);
              cornerMoves.push(...seq);
              break;
            }
          }
          if (hasTargetInUFR(cur)) break;
          cur = applyMove(cur, 'U');
          cornerMoves.push('U');
        }
      }

      // Repeat R U R' U' up to 5 times until DFR corner is solved
      let guard = 0;
      while (!isCornerSolvedFR(cur) && guard < 6) {
        cur = applyMoves(cur, "R U R' U'");
        cornerMoves.push('R', 'U', "R'", "U'");
        guard++;
      }
    }
    if (slot < 3) {
      cur = applyMove(cur, 'y');
      cornerMoves.push('y');
    }
  }
  if (cornerMoves.length > 0) {
    phases.push({
      name: '2. First Layer Corners',
      description: "Insert all 4 White corners using Right-Hand Trigger (R U R' U')",
      moves: cornerMoves,
    });
  }

  // 3. Second Layer Edges
  const middleMoves: string[] = [];
  const isEdgeSolvedFR = (s: CubeState) =>
    s.stickers[fIdx(2, 1, 2)] === centerOf(s, 2) &&
    s.stickers[fIdx(1, 1, 0)] === centerOf(s, 1);

  for (let pass = 0; pass < 4; pass++) {
    let allDone = true;
    let checker = cur;
    for (let i = 0; i < 4; i++) {
      if (!isEdgeSolvedFR(checker)) allDone = false;
      if (i < 3) checker = applyMove(checker, 'y');
    }
    if (allDone) break;

    for (let slot = 0; slot < 4; slot++) {
      if (!isEdgeSolvedFR(cur)) {
        const cF = centerOf(cur, 2);
        const cR = centerOf(cur, 1);
        const cU = centerOf(cur, 0);
        // Look in U layer for (cF, cR) edge
        let foundInU = false;
        for (let u = 0; u < 4; u++) {
          const ufTop = cur.stickers[fIdx(0, 2, 1)];
          const ufFront = cur.stickers[fIdx(2, 0, 1)];
          if (ufFront === cF && ufTop === cR) {
            const alg = "U R U' R' U' F' U F";
            cur = applyMoves(cur, alg);
            middleMoves.push(...alg.split(' '));
            foundInU = true;
            break;
          }
          if (ufFront === cR && ufTop === cF) {
            const alg = "U2 F' U F U R U' R'";
            cur = applyMoves(cur, alg);
            middleMoves.push(...alg.split(' '));
            foundInU = true;
            break;
          }
          cur = applyMove(cur, 'U');
          middleMoves.push('U');
        }
        // If not in U layer, extract an edge from an unsolved middle slot
        if (!foundInU) {
          for (let j = 0; j < 4; j++) {
            const rot = j === 0 ? [] : j === 1 ? ['y'] : j === 2 ? ['y2'] : ["y'"];
            const tmp = rot.length ? applyMoves(cur, rot) : cur;
            const eF = tmp.stickers[fIdx(2, 1, 2)];
            const eR = tmp.stickers[fIdx(1, 1, 0)];
            if (!isEdgeSolvedFR(tmp) && eF !== cU && eR !== cU) {
              const alg = "U R U' R' U' F' U F";
              const invRot = j === 0 ? [] : j === 1 ? ["y'"] : j === 2 ? ['y2'] : ['y'];
              const seq = [...rot, ...alg.split(' '), ...invRot];
              cur = applyMoves(cur, seq);
              middleMoves.push(...seq);
              break;
            }
          }
          // Try inserting now
          for (let u = 0; u < 4; u++) {
            const ufTop = cur.stickers[fIdx(0, 2, 1)];
            const ufFront = cur.stickers[fIdx(2, 0, 1)];
            if (ufFront === cF && ufTop === cR) {
              const alg = "U R U' R' U' F' U F";
              cur = applyMoves(cur, alg);
              middleMoves.push(...alg.split(' '));
              break;
            }
            if (ufFront === cR && ufTop === cF) {
              const alg = "U2 F' U F U R U' R'";
              cur = applyMoves(cur, alg);
              middleMoves.push(...alg.split(' '));
              break;
            }
            cur = applyMove(cur, 'U');
            middleMoves.push('U');
          }
        }
      }
      if (slot < 3) {
        cur = applyMove(cur, 'y');
        middleMoves.push('y');
      }
    }
  }
  if (middleMoves.length > 0) {
    phases.push({
      name: '3. Middle Layer Edges',
      description: 'Insert all 4 middle-layer edges using U R U\' R\' U\' F\' U F',
      moves: middleMoves,
    });
  }

  // Finish Last Layer with 2-Look OLL + 2-Look PLL (clear beginner phases!)
  const llRes = solve3x3CFOP(cur, true);
  for (const p of llRes.phases) {
    phases.push({
      ...p,
      name: `4. ${p.name}`,
    });
  }

  return {
    moves: simplifyMoves('3x3', phases.flatMap((p) => p.moves)),
    phases: phases.map((p) => ({ ...p, moves: simplifyMoves('3x3', p.moves) })),
  };
}
