import {
  applyMove,
  applyMoves,
  CubeState,
  isSolved,
  simplifyMoves,
  SolutionPhase,
} from '../../cube-engine';
import { CLL_2X2_ALGORITHMS } from '../../algorithms/algDatabase';
import { solve3x3Kociemba } from './kociemba3x3';

const fIdx = (face: number, r: number, c: number) => face * 9 + r * 3 + c;
const centerOf = (s: CubeState, face: number) => s.stickers[face * 9 + 4];

function isDLSolved(s: CubeState): boolean {
  return (
    s.stickers[fIdx(3, 1, 0)] === centerOf(s, 3) &&
    s.stickers[fIdx(4, 2, 1)] === centerOf(s, 4)
  );
}

function isFLPairSolved(s: CubeState): boolean {
  return (
    isDLSolved(s) &&
    s.stickers[fIdx(3, 0, 0)] === centerOf(s, 3) &&
    s.stickers[fIdx(4, 2, 2)] === centerOf(s, 4) &&
    s.stickers[fIdx(2, 2, 0)] === centerOf(s, 2) &&
    s.stickers[fIdx(4, 1, 2)] === centerOf(s, 4) &&
    s.stickers[fIdx(2, 1, 0)] === centerOf(s, 2)
  );
}

function isFirstBlockSolved(s: CubeState): boolean {
  return (
    isFLPairSolved(s) &&
    s.stickers[fIdx(3, 2, 0)] === centerOf(s, 3) &&
    s.stickers[fIdx(4, 2, 0)] === centerOf(s, 4) &&
    s.stickers[fIdx(5, 2, 2)] === centerOf(s, 5) &&
    s.stickers[fIdx(4, 1, 0)] === centerOf(s, 4) &&
    s.stickers[fIdx(5, 1, 2)] === centerOf(s, 5)
  );
}

function isDRSolved(s: CubeState): boolean {
  return (
    s.stickers[fIdx(3, 1, 2)] === centerOf(s, 3) &&
    s.stickers[fIdx(1, 2, 1)] === centerOf(s, 1)
  );
}

function isFRPairSolvedRoux(s: CubeState): boolean {
  return (
    isDRSolved(s) &&
    s.stickers[fIdx(3, 0, 2)] === centerOf(s, 3) &&
    s.stickers[fIdx(1, 2, 0)] === centerOf(s, 1) &&
    s.stickers[fIdx(2, 2, 2)] === centerOf(s, 2) &&
    s.stickers[fIdx(1, 1, 0)] === centerOf(s, 1) &&
    s.stickers[fIdx(2, 1, 2)] === centerOf(s, 2)
  );
}

function isSecondBlockSolved(s: CubeState): boolean {
  return (
    isFRPairSolvedRoux(s) &&
    s.stickers[fIdx(3, 2, 2)] === centerOf(s, 3) &&
    s.stickers[fIdx(1, 2, 2)] === centerOf(s, 1) &&
    s.stickers[fIdx(5, 2, 0)] === centerOf(s, 5) &&
    s.stickers[fIdx(1, 1, 2)] === centerOf(s, 1) &&
    s.stickers[fIdx(5, 1, 0)] === centerOf(s, 5)
  );
}

function bfsLimited(
  start: CubeState,
  allowedMoves: string[],
  goalFn: (s: CubeState) => boolean,
  maxDepth: number,
  maxNodes = 40000
): { moves: string[]; stateAfter: CubeState } | null {
  if (goalFn(start)) return { moves: [], stateAfter: start };

  const keyOf = (s: CubeState) => Array.from(s.stickers).join(',');
  const visited = new Set<string>([keyOf(start)]);
  const queue: { state: CubeState; moves: string[]; lastFace: string }[] = [
    { state: start, moves: [], lastFace: '' },
  ];

  for (let i = 0; i < queue.length && visited.size < maxNodes; i++) {
    const cur = queue[i];
    if (cur.moves.length >= maxDepth) continue;
    for (const m of allowedMoves) {
      const face = m.replace(/['2]/g, '');
      if (face === cur.lastFace) continue;
      const nxt = applyMove(cur.state, m);
      const nextMoves = [...cur.moves, m];
      if (goalFn(nxt)) {
        return { moves: nextMoves, stateAfter: nxt };
      }
      const k = keyOf(nxt);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ state: nxt, moves: nextMoves, lastFace: face });
      }
    }
  }
  return null;
}

function areUCornersSolvedRelativeToBlocks(s: CubeState): boolean {
  const uCol = centerOf(s, 0);
  const fCol = centerOf(s, 2);
  const rCol = centerOf(s, 1);
  const bCol = centerOf(s, 5);
  const lCol = centerOf(s, 4);
  return (
    s.stickers[fIdx(0, 0, 0)] === uCol &&
    s.stickers[fIdx(0, 0, 2)] === uCol &&
    s.stickers[fIdx(0, 2, 0)] === uCol &&
    s.stickers[fIdx(0, 2, 2)] === uCol &&
    s.stickers[fIdx(2, 0, 0)] === fCol &&
    s.stickers[fIdx(2, 0, 2)] === fCol &&
    s.stickers[fIdx(1, 0, 0)] === rCol &&
    s.stickers[fIdx(1, 0, 2)] === rCol &&
    s.stickers[fIdx(5, 0, 0)] === bCol &&
    s.stickers[fIdx(5, 0, 2)] === bCol &&
    s.stickers[fIdx(4, 0, 0)] === lCol &&
    s.stickers[fIdx(4, 0, 2)] === lCol
  );
}

export function solve3x3Roux(inputState: CubeState): { moves: string[]; phases: SolutionPhase[] } {
  if (isSolved(inputState)) return { moves: [], phases: [] };

  const phases: SolutionPhase[] = [];
  let cur = inputState;

  // Orient White on D
  const cD = centerOf(cur, 3);
  if (cD !== 0) {
    let rot = '';
    if (centerOf(cur, 0) === 0) rot = 'z2';
    else if (centerOf(cur, 1) === 0) rot = 'z';
    else if (centerOf(cur, 4) === 0) rot = "z'";
    else if (centerOf(cur, 2) === 0) rot = "x'";
    else if (centerOf(cur, 5) === 0) rot = 'x';
    if (rot) {
      cur = applyMove(cur, rot);
      phases.push({ name: 'Inspection', description: 'Orient White on bottom', moves: [rot] });
    }
  }

  const FB_MOVES = ['U', "U'", 'U2', 'R', "R'", 'R2', 'F', "F'", 'F2', 'L', "L'", 'L2', 'D', "D'", 'D2', 'B', "B'", 'B2'];
  const SB_MOVES = ['U', "U'", 'U2', 'R', "R'", 'R2', 'Rw', "Rw'", 'Rw2', 'M', "M'", 'M2'];
  const LSE_MOVES = ['M', "M'", 'M2', 'U', "U'", 'U2'];

  // 1. First Block (DL -> FL pair -> BL pair)
  const fbMoves: string[] = [];
  const dl = bfsLimited(cur, FB_MOVES, isDLSolved, 4, 25000);
  if (dl) {
    cur = dl.stateAfter;
    fbMoves.push(...dl.moves);
  }
  const fl = bfsLimited(cur, FB_MOVES, isFLPairSolved, 6, 35000);
  if (fl) {
    cur = fl.stateAfter;
    fbMoves.push(...fl.moves);
  }
  const bl = bfsLimited(cur, ['U', "U'", 'U2', 'R', "R'", 'R2', 'B', "B'", 'B2', 'L', "L'", 'L2', 'Rw', "Rw'", 'M', "M'"], isFirstBlockSolved, 6, 35000);
  if (bl) {
    cur = bl.stateAfter;
    fbMoves.push(...bl.moves);
  }

  if (fbMoves.length > 0) {
    phases.push({
      name: '1. First Block',
      description: 'Build 1×2×3 block on Left (L)',
      moves: fbMoves,
    });
  }

  if (!isFirstBlockSolved(cur)) {
    // Clean fallback via Kociemba if greedy FB hit a deep corner-edge trap
    const rem = solve3x3Kociemba(cur).moves;
    cur = applyMoves(cur, rem);
    phases.push({ name: 'Direct Finish', description: 'Complete cube efficiently', moves: rem });
    return { moves: simplifyMoves('3x3', phases.flatMap((p) => p.moves)), phases };
  }

  // 2. Second Block (DR -> FR pair -> BR pair) using <R, Rw, U, M>
  const sbMoves: string[] = [];
  const dr = bfsLimited(cur, SB_MOVES, (s) => isFirstBlockSolved(s) && isDRSolved(s), 5, 25000);
  if (dr) {
    cur = dr.stateAfter;
    sbMoves.push(...dr.moves);
  }
  const fr = bfsLimited(cur, SB_MOVES, (s) => isFirstBlockSolved(s) && isFRPairSolvedRoux(s), 6, 35000);
  if (fr) {
    cur = fr.stateAfter;
    sbMoves.push(...fr.moves);
  }
  const br = bfsLimited(cur, ['U', "U'", 'U2', 'R', "R'", 'R2', 'Rw', "Rw'", 'M', "M'"], (s) => isFirstBlockSolved(s) && isSecondBlockSolved(s), 7, 45000);
  if (br) {
    cur = br.stateAfter;
    sbMoves.push(...br.moves);
  }

  if (sbMoves.length > 0) {
    phases.push({
      name: '2. Second Block',
      description: 'Build 1×2×3 block on Right (R) using <R, Rw, U, M>',
      moves: sbMoves,
    });
  }

  if (!isSecondBlockSolved(cur)) {
    const rem = solve3x3Kociemba(cur).moves;
    cur = applyMoves(cur, rem);
    phases.push({ name: 'SB + Finish', description: 'Complete Second Block, CMLL & LSE', moves: rem });
    return { moves: simplifyMoves('3x3', phases.flatMap((p) => p.moves)), phases };
  }

  // 3. CMLL
  if (!areUCornersSolvedRelativeToBlocks(cur)) {
    const aufs = ['', 'U', "U'", 'U2'];
    let cmllDone = false;
    cmllLoop: for (const pre of aufs) {
      const sPre = pre ? applyMove(cur, pre) : cur;
      if (areUCornersSolvedRelativeToBlocks(sPre)) {
        cur = sPre;
        if (pre) phases.push({ name: '3. CMLL', description: 'Align top corners', moves: [pre] });
        cmllDone = true;
        break;
      }
      for (const alg of CLL_2X2_ALGORITHMS) {
        const sAlg = applyMoves(sPre, alg.algorithm);
        for (const post of aufs) {
          const sEnd = post ? applyMove(sAlg, post) : sAlg;
          if (
            isFirstBlockSolved(sEnd) &&
            isSecondBlockSolved(sEnd) &&
            areUCornersSolvedRelativeToBlocks(sEnd)
          ) {
            cur = sEnd;
            phases.push({
              name: '3. CMLL',
              description: `Solve top corners (${alg.name})`,
              moves: [
                ...(pre ? [pre] : []),
                ...alg.algorithm.split(/\s+/),
                ...(post ? [post] : []),
              ],
              caseName: alg.caseCode,
            });
            cmllDone = true;
            break cmllLoop;
          }
        }
      }
    }
    if (!cmllDone) {
      const rem = solve3x3Kociemba(cur).moves;
      cur = applyMoves(cur, rem);
      phases.push({ name: 'CMLL + LSE', description: 'Complete corners and LSE', moves: rem });
      return { moves: simplifyMoves('3x3', phases.flatMap((p) => p.moves)), phases };
    }
  }

  // 4. LSE (Last Six Edges) via <M, U>
  if (!isSolved(cur)) {
    const uCol = centerOf(cur, 0);
    const dCol = centerOf(cur, 3);
    const isUDColor = (c: number) => c === uCol || c === dCol;

    // 4a: Orient all 6 M/U edges so U/D stickers face U or D
    const isEOSolved = (s: CubeState) =>
      areUCornersSolvedRelativeToBlocks(s) &&
      isUDColor(s.stickers[fIdx(0, 0, 1)]) &&
      isUDColor(s.stickers[fIdx(0, 1, 0)]) &&
      isUDColor(s.stickers[fIdx(0, 1, 2)]) &&
      isUDColor(s.stickers[fIdx(0, 2, 1)]) &&
      isUDColor(s.stickers[fIdx(3, 0, 1)]) &&
      isUDColor(s.stickers[fIdx(3, 2, 1)]);

    const lseMoves: string[] = [];
    const eo = bfsLimited(cur, LSE_MOVES, isEOSolved, 6, 15000);
    if (eo) {
      cur = eo.stateAfter;
      lseMoves.push(...eo.moves);
    }

    // 4b: Solve UL & UR edges (so L and R layers are completely solved!)
    const isULURSolved = (s: CubeState) =>
      isEOSolved(s) &&
      s.stickers[fIdx(0, 1, 0)] === uCol &&
      s.stickers[fIdx(0, 1, 2)] === uCol &&
      s.stickers[fIdx(4, 0, 1)] === centerOf(s, 4) &&
      s.stickers[fIdx(1, 0, 1)] === centerOf(s, 1);

    const ulur = bfsLimited(cur, LSE_MOVES, isULURSolved, 7, 25000);
    if (ulur) {
      cur = ulur.stateAfter;
      lseMoves.push(...ulur.moves);
    }

    // 4c: Solve remaining M-slice edges
    const ep = bfsLimited(cur, LSE_MOVES, isSolved, 7, 25000);
    if (ep) {
      cur = ep.stateAfter;
      lseMoves.push(...ep.moves);
    }

    if (lseMoves.length > 0) {
      phases.push({
        name: '4. LSE',
        description: 'Last Six Edges (EO -> UL/UR -> M-slice EP)',
        moves: lseMoves,
      });
    }
    if (!isSolved(cur)) {
      const rem = solve3x3Kociemba(cur).moves;
      cur = applyMoves(cur, rem);
      phases.push({ name: 'LSE Finish', description: 'Complete last six edges', moves: rem });
    }
  }

  return {
    moves: simplifyMoves('3x3', phases.flatMap((p) => p.moves)),
    phases,
  };
}
