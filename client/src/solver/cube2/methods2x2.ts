import {
  applyMove,
  applyMoves,
  CubeState,
  isSolved,
  simplifyMoves,
  SolutionPhase,
} from '../../cube-engine';
import {
  CLL_2X2_ALGORITHMS,
  EG1_2X2_ALGORITHMS,
  EG2_2X2_ALGORITHMS,
  ORTEGA_2X2_ALGORITHMS,
} from '../../algorithms/algDatabase';
import { solve2x2Optimal } from './ida2x2';

const ALL_2X2_MOVES = [
  'U', "U'", 'U2',
  'D', "D'", 'D2',
  'R', "R'", 'R2',
  'L', "L'", 'L2',
  'F', "F'", 'F2',
  'B', "B'", 'B2',
];

const MOVE_AXIS: Record<string, number> = {
  U: 0, D: 0,
  R: 1, L: 1,
  F: 2, B: 2,
};

function isFaceSolid(state: CubeState, face: number): boolean {
  const s = state.stickers;
  const base = face * 4;
  const c = s[base];
  return s[base + 1] === c && s[base + 2] === c && s[base + 3] === c;
}

function isDFaceColor(state: CubeState, color: number): boolean {
  const s = state.stickers;
  // Face 3 (D) indices 12,13,14,15
  return s[12] === color && s[13] === color && s[14] === color && s[15] === color;
}

function isDLayerSolved(state: CubeState, dColor: number): boolean {
  if (!isDFaceColor(state, dColor)) return false;
  const s = state.stickers;
  // F(2): bottom row 2*4 + 2,3 -> 10,11; R(1): 6,7; B(5): 22,23; L(4): 18,19
  return (
    s[10] === s[11] &&
    s[6] === s[7] &&
    s[22] === s[23] &&
    s[18] === s[19] &&
    s[10] !== s[6] &&
    s[6] !== s[22]
  );
}

function hasDAdjacentBarAtBack(state: CubeState, dColor: number): boolean {
  if (!isDFaceColor(state, dColor)) return false;
  const s = state.stickers;
  // Back bottom row: face 5 indices 22, 23; Front bottom row: face 2 indices 10, 11
  return s[22] === s[23] && s[10] !== s[11];
}

function hasDDiagonalSwap(state: CubeState, dColor: number): boolean {
  if (!isDFaceColor(state, dColor)) return false;
  const s = state.stickers;
  return s[10] !== s[11] && s[22] !== s[23] && s[6] !== s[7] && s[18] !== s[19];
}

/**
 * Iterative deepening BFS to find a short move sequence satisfying `goalFn(state)`.
 */
function findShortSequence(
  start: CubeState,
  goalFn: (s: CubeState) => boolean,
  maxDepth: number
): string[] | null {
  if (goalFn(start)) return [];

  const path: string[] = [];
  const dfs = (cur: CubeState, depth: number, lastFace: string): boolean => {
    if (depth === 0) return goalFn(cur);
    for (const m of ALL_2X2_MOVES) {
      const face = m[0];
      if (face === lastFace) continue;
      // Avoid D/L/B redundancy when solving D-face by pruning parallel duplicates
      if (lastFace && MOVE_AXIS[face] === MOVE_AXIS[lastFace] && face < lastFace) continue;
      const nxt = applyMove(cur, m);
      path.push(m);
      if (dfs(nxt, depth - 1, face)) return true;
      path.pop();
    }
    return false;
  };

  for (let d = 1; d <= maxDepth; d++) {
    if (dfs(start, d, '')) return [...path];
  }
  return null;
}

function getOppositeColor(c: number): number {
  return (c + 3) % 6;
}

/**
 * Pick the best D-face color (closest to forming a solid D-face or D-layer).
 */
function findBestDFaceSetup(
  state: CubeState,
  targetCheck: (s: CubeState, dColor: number) => boolean,
  maxDepth: number
): { dColor: number; moves: string[]; stateAfter: CubeState } {
  // First check if any color is already satisfied on face D
  for (let c = 0; c < 6; c++) {
    if (targetCheck(state, c)) {
      return { dColor: c, moves: [], stateAfter: state };
    }
  }

  // Try iterative depth across all 6 target D colors (prioritizing Yellow=3 & White=0)
  const order = [3, 0, 2, 5, 1, 4];
  for (let d = 1; d <= maxDepth; d++) {
    for (const c of order) {
      const seq = findShortSequence(state, (s) => targetCheck(s, c), d);
      if (seq) {
        return { dColor: c, moves: seq, stateAfter: applyMoves(state, seq) };
      }
    }
  }

  // Fallback via optimal solver prefix if depth > maxDepth
  const opt = solve2x2Optimal(state, 'HTM').moves;
  for (let i = 0; i <= opt.length; i++) {
    const partial = opt.slice(0, i);
    const s = applyMoves(state, partial);
    for (const c of order) {
      if (targetCheck(s, c)) {
        return { dColor: c, moves: partial, stateAfter: s };
      }
    }
  }
  return { dColor: 3, moves: opt, stateAfter: applyMoves(state, opt) };
}

function tryAUFAndAlgs(
  state: CubeState,
  algs: { name: string; algorithm: string }[],
  checkFn: (s: CubeState) => boolean,
  allowPostAUF = false
): { moves: string[]; caseName: string; stateAfter: CubeState } | null {
  const aufs = ['', 'U', "U'", 'U2'];
  if (checkFn(state)) {
    return { moves: [], caseName: 'Skip', stateAfter: state };
  }
  if (allowPostAUF) {
    for (const post of aufs) {
      if (!post) continue;
      const s = applyMove(state, post);
      if (checkFn(s)) {
        return { moves: [post], caseName: 'AUF Skip', stateAfter: s };
      }
    }
  }

  for (const pre of aufs) {
    const sPre = pre ? applyMove(state, pre) : state;
    for (const entry of algs) {
      const sAlg = applyMoves(sPre, entry.algorithm);
      if (allowPostAUF) {
        for (const post of aufs) {
          const sFinal = post ? applyMove(sAlg, post) : sAlg;
          if (checkFn(sFinal)) {
            const moves = [
              ...(pre ? [pre] : []),
              ...entry.algorithm.split(/\s+/),
              ...(post ? [post] : []),
            ];
            return { moves, caseName: entry.name, stateAfter: sFinal };
          }
        }
      } else if (checkFn(sAlg)) {
        const moves = [...(pre ? [pre] : []), ...entry.algorithm.split(/\s+/)];
        return { moves, caseName: entry.name, stateAfter: sAlg };
      }
    }
  }
  return null;
}

export function solve2x2Ortega(state: CubeState): { moves: string[]; phases: SolutionPhase[] } {
  if (isSolved(state)) {
    return { moves: [], phases: [] };
  }

  const phases: SolutionPhase[] = [];

  // Phase 1: First Face (D face solid)
  const p1 = findBestDFaceSetup(state, isDFaceColor, 5);
  let cur = p1.stateAfter;
  if (p1.moves.length > 0) {
    phases.push({
      name: 'First Face',
      description: 'Build a solid bottom face (orientation only)',
      moves: p1.moves,
    });
  }

  // Phase 2: OLL (orient U face to opposite color)
  const uColor = getOppositeColor(p1.dColor);
  const ollAlgs = ORTEGA_2X2_ALGORITHMS.filter((a) => a.category === 'Ortega OLL');
  const p2 = tryAUFAndAlgs(cur, ollAlgs, (s) => isDFaceColor(s, p1.dColor) && isFaceSolid(s, 0), false);
  if (p2) {
    cur = p2.stateAfter;
    if (p2.moves.length > 0) {
      phases.push({
        name: 'OLL',
        description: `Orient top layer (${p2.caseName})`,
        moves: p2.moves,
        caseName: p2.caseName,
      });
    }
  }

  // Phase 3: PBL (Permute Both Layers with U & D alignment)
  if (!isSolved(cur)) {
    const pblAlgs = ORTEGA_2X2_ALGORITHMS.filter((a) => a.category === 'Ortega PBL');
    const aufs = ['', 'U', "U'", 'U2'];
    const adfs = ['', 'D', "D'", 'D2'];
    let foundPbl: { moves: string[]; caseName: string; stateAfter: CubeState } | null = null;

    outer: for (const preU of aufs) {
      const sU = preU ? applyMove(cur, preU) : cur;
      for (const preD of adfs) {
        const sUD = preD ? applyMove(sU, preD) : sU;
        if (isSolved(sUD)) {
          foundPbl = {
            moves: [...(preU ? [preU] : []), ...(preD ? [preD] : [])],
            caseName: 'AUF/ADF',
            stateAfter: sUD,
          };
          break outer;
        }
        for (const pbl of pblAlgs) {
          const sAlg = applyMoves(sUD, pbl.algorithm);
          for (const postU of aufs) {
            const sEnd = postU ? applyMove(sAlg, postU) : sAlg;
            if (isSolved(sEnd)) {
              foundPbl = {
                moves: [
                  ...(preU ? [preU] : []),
                  ...(preD ? [preD] : []),
                  ...pbl.algorithm.split(/\s+/),
                  ...(postU ? [postU] : []),
                ],
                caseName: pbl.name,
                stateAfter: sEnd,
              };
              break outer;
            }
          }
        }
      }
    }

    if (foundPbl) {
      cur = foundPbl.stateAfter;
      phases.push({
        name: 'PBL',
        description: `Permute both layers (${foundPbl.caseName})`,
        moves: foundPbl.moves,
        caseName: foundPbl.caseName,
      });
    } else {
      const rem = solve2x2Optimal(cur, 'HTM').moves;
      cur = applyMoves(cur, rem);
      phases.push({
        name: 'PBL Finish',
        description: 'Complete remaining permutation',
        moves: rem,
      });
    }
  }

  return {
    moves: simplifyMoves('2x2', phases.flatMap((p) => p.moves)),
    phases,
  };
}

export function solve2x2CLL(state: CubeState): { moves: string[]; phases: SolutionPhase[] } {
  if (isSolved(state)) return { moves: [], phases: [] };

  const phases: SolutionPhase[] = [];
  const p1 = findBestDFaceSetup(state, isDLayerSolved, 7);
  let cur = p1.stateAfter;
  if (p1.moves.length > 0) {
    phases.push({
      name: 'First Layer',
      description: 'Solve bottom layer corners completely',
      moves: p1.moves,
    });
  }

  if (!isSolved(cur)) {
    const p2 = tryAUFAndAlgs(cur, CLL_2X2_ALGORITHMS, isSolved, true);
    if (p2) {
      cur = p2.stateAfter;
      phases.push({
        name: 'CLL',
        description: `Solve last layer in 1 look (${p2.caseName})`,
        moves: p2.moves,
        caseName: p2.caseName,
      });
    } else {
      // Fallback to optimal finish if a rare unmapped CLL case occurs
      const rem = solve2x2Optimal(cur, 'HTM').moves;
      cur = applyMoves(cur, rem);
      phases.push({
        name: 'CLL (Optimal)',
        description: 'Complete last layer',
        moves: rem,
      });
    }
  }

  return {
    moves: simplifyMoves('2x2', phases.flatMap((p) => p.moves)),
    phases,
  };
}

export function solve2x2EG(
  state: CubeState,
  variant: 'eg1' | 'eg2'
): { moves: string[]; phases: SolutionPhase[] } {
  if (isSolved(state)) return { moves: [], phases: [] };

  const phases: SolutionPhase[] = [];
  const checkFn =
    variant === 'eg1'
      ? (s: CubeState, c: number) => hasDAdjacentBarAtBack(s, c) || isDLayerSolved(s, c)
      : (s: CubeState, c: number) => hasDDiagonalSwap(s, c) || isDLayerSolved(s, c);

  const p1 = findBestDFaceSetup(state, checkFn, 5);
  let cur = p1.stateAfter;
  if (p1.moves.length > 0) {
    phases.push({
      name: variant === 'eg1' ? 'EG-1 Face' : 'EG-2 Face',
      description:
        variant === 'eg1'
          ? 'Build bottom face with adjacent bar at Back (or solved)'
          : 'Build bottom face with diagonal swap (or solved)',
      moves: p1.moves,
    });
  }

  if (!isSolved(cur)) {
    if (isDLayerSolved(cur, p1.dColor)) {
      const cll = tryAUFAndAlgs(cur, CLL_2X2_ALGORITHMS, isSolved, true);
      if (cll) {
        cur = cll.stateAfter;
        phases.push({
          name: 'CLL',
          description: `Solved D layer -> CLL (${cll.caseName})`,
          moves: cll.moves,
          caseName: cll.caseName,
        });
      }
    } else {
      const egPool = variant === 'eg1' ? EG1_2X2_ALGORITHMS : EG2_2X2_ALGORITHMS;
      const egHit = tryAUFAndAlgs(cur, egPool, isSolved, true);
      if (egHit) {
        cur = egHit.stateAfter;
        phases.push({
          name: variant === 'eg1' ? 'EG-1' : 'EG-2',
          description: `1-look ${variant.toUpperCase()} (${egHit.caseName})`,
          moves: egHit.moves,
          caseName: egHit.caseName,
        });
      }
    }
    if (!isSolved(cur)) {
      const rem = solve2x2Optimal(cur, 'HTM').moves;
      cur = applyMoves(cur, rem);
      phases.push({
        name: variant === 'eg1' ? 'EG-1 Finish' : 'EG-2 Finish',
        description: `1-look ${variant.toUpperCase()} execution`,
        moves: rem,
      });
    }
  }

  return {
    moves: simplifyMoves('2x2', phases.flatMap((p) => p.moves)),
    phases,
  };
}

export function solve2x2Beginner(state: CubeState): { moves: string[]; phases: SolutionPhase[] } {
  if (isSolved(state)) return { moves: [], phases: [] };

  const phases: SolutionPhase[] = [];
  const p1 = findBestDFaceSetup(state, isDLayerSolved, 7);
  let cur = p1.stateAfter;
  if (p1.moves.length > 0) {
    phases.push({
      name: '1. First Layer',
      description: 'Place and orient all 4 bottom-layer corners',
      moves: p1.moves,
    });
  }

  // Phase 2: Orient U face (Beginner Sune)
  const sune = "R U R' U R U2 R'";
  const orientMoves: string[] = [];
  let safety = 0;
  while (!isFaceSolid(cur, 0) && safety < 12) {
    const ollHit = tryAUFAndAlgs(
      cur,
      [{ name: 'Sune', algorithm: sune }],
      (s) => isFaceSolid(s, 0),
      false
    );
    if (ollHit) {
      cur = ollHit.stateAfter;
      orientMoves.push(...ollHit.moves);
      break;
    }
    // Apply Sune from an angle that moves U stickers toward solved
    cur = applyMoves(cur, sune);
    orientMoves.push(...sune.split(' '));
    // Rotate U to avoid loops
    if (!isFaceSolid(cur, 0)) {
      cur = applyMove(cur, 'U');
      orientMoves.push('U');
    }
    safety++;
  }
  if (orientMoves.length > 0) {
    phases.push({
      name: '2. Orient Last Layer',
      description: 'Repeat Sune (R U R\' U R U2 R\') until top face is solid',
      moves: orientMoves,
    });
  }

  // Phase 3: Permute U corners (Beginner T-Perm)
  if (!isSolved(cur)) {
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const aufs = ['', 'U', "U'", 'U2'];
    const permMoves: string[] = [];
    let guard = 0;
    while (!isSolved(cur) && guard < 4) {
      let matched = false;
      for (const a of aufs) {
        const sA = a ? applyMove(cur, a) : cur;
        if (isSolved(sA)) {
          if (a) permMoves.push(a);
          cur = sA;
          matched = true;
          break;
        }
      }
      if (matched) break;

      // Try placing bar on Left before T-perm
      const f = cur.stickers;
      let preU = '';
      if (f[16] === f[17]) preU = '';
      else if (f[8] === f[9]) preU = 'U';
      else if (f[4] === f[5]) preU = 'U2';
      else if (f[20] === f[21]) preU = "U'";

      if (preU) {
        cur = applyMove(cur, preU);
        permMoves.push(preU);
      }
      cur = applyMoves(cur, tPerm);
      permMoves.push(...tPerm.split(' '));
      guard++;
    }
    if (!isSolved(cur)) {
      const rem = solve2x2Optimal(cur, 'HTM').moves;
      cur = applyMoves(cur, rem);
      permMoves.push(...rem);
    }
    if (permMoves.length > 0) {
      phases.push({
        name: '3. Permute Last Layer',
        description: 'Align top layer corners with T-Perm and AUF',
        moves: permMoves,
      });
    }
  }

  return {
    moves: simplifyMoves('2x2', phases.flatMap((p) => p.moves)),
    phases,
  };
}
