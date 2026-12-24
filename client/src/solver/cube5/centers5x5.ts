import { applyMoves, createSolvedCube, CubeState, simplifyMoves, SolutionPhase } from '../../cube-engine';

const fIdx = (face: number, r: number, c: number) => face * 25 + r * 5 + c;

export const X_CENTER_INDICES_5X5: number[] = (() => {
  const arr: number[] = [];
  for (let face = 0; face < 6; face++) {
    arr.push(fIdx(face, 1, 1), fIdx(face, 1, 3), fIdx(face, 3, 1), fIdx(face, 3, 3));
  }
  return arr;
})();

export const PLUS_CENTER_INDICES_5X5: number[] = (() => {
  const arr: number[] = [];
  for (let face = 0; face < 6; face++) {
    arr.push(fIdx(face, 1, 2), fIdx(face, 2, 1), fIdx(face, 2, 3), fIdx(face, 3, 2));
  }
  return arr;
})();

export function areCentersSolved5x5(s: CubeState): boolean {
  for (let face = 0; face < 6; face++) {
    if (s.stickers[fIdx(face, 2, 2)] !== face) return false;
    const base = face * 4;
    for (let k = 0; k < 4; k++) {
      if (s.stickers[X_CENTER_INDICES_5X5[base + k]] !== face) return false;
      if (s.stickers[PLUS_CENTER_INDICES_5X5[base + k]] !== face) return false;
    }
  }
  return true;
}

function isFaceCentersSolved(s: CubeState, face: number): boolean {
  if (s.stickers[fIdx(face, 2, 2)] !== face) return false;
  const base = face * 4;
  for (let k = 0; k < 4; k++) {
    if (s.stickers[X_CENTER_INDICES_5X5[base + k]] !== face) return false;
    if (s.stickers[PLUS_CENTER_INDICES_5X5[base + k]] !== face) return false;
  }
  return true;
}

interface OrbitMacro {
  tokens: string[];
  perm: number[];
}

const invSlice = (m: string) => (m.endsWith("'") ? m.slice(0, -1) : `${m}'`);
const outerOf = (faces: string[]) => faces.flatMap((f) => [f, `${f}'`, `${f}2`]);

function discoverPureCommutators(
  faceMoves: string[],
  slices: string[],
  forbiddenFaces: number[],
  targetOrbitIsX: boolean
): string[] {
  const solved = createSolvedCube('5x5');
  const seenPerm = new Set<string>();
  const out: string[] = [];

  for (const a of slices) {
    for (const f of faceMoves) {
      for (const b of slices) {
        if (a.slice(-1).replace("'", '') === b.slice(-1).replace("'", '')) continue;
        const seq = [a, f, b, invSlice(f), invSlice(a), f, invSlice(b), invSlice(f)];
        const res = applyMoves(solved, seq);

        let bad = false;
        let wrongOrbit = false;
        let count = 0;
        const sig: string[] = [];

        for (let i = 0; i < 150; i++) {
          const face = Math.floor(i / 25);
          const r = Math.floor((i % 25) / 5);
          const c = i % 5;
          if (r < 1 || r > 3 || c < 1 || c > 3) continue;
          if (res.stickers[i] !== solved.stickers[i]) {
            if ((r === 2 && c === 2) || forbiddenFaces.includes(face)) {
              bad = true;
              break;
            }
            const isX = (r === 1 || r === 3) && (c === 1 || c === 3);
            if (isX !== targetOrbitIsX) {
              wrongOrbit = true;
              break;
            }
            count++;
            sig.push(`${i}=${res.stickers[i]}`);
          }
        }

        if (!bad && !wrongOrbit && count > 0 && count <= 6) {
          const key = sig.join(';');
          if (!seenPerm.has(key)) {
            seenPerm.add(key);
            out.push(seq.join(' '));
          }
        }
      }
    }
  }
  return out;
}

function compileMacros(seqs: string[], indices: number[]): OrbitMacro[] {
  return seqs.map((seq) => {
    const tokens = seq.trim().split(/\s+/);
    const test = new Uint8Array(150);
    for (let i = 0; i < 24; i++) test[indices[i]] = i;
    const after = applyMoves({ size: 5, puzzle: '5x5', stickers: test }, tokens);
    return {
      tokens,
      perm: indices.map((idx) => after.stickers[idx]),
    };
  });
}

function orbitMaskForColor(s: CubeState, indices: number[], color: number): number {
  let mask = 0;
  for (let i = 0; i < 24; i++) {
    if (s.stickers[indices[i]] === color) mask |= 1 << i;
  }
  return mask;
}

function solveSingleFaceOrbit(
  startMask: number,
  goalMask: number,
  macros: OrbitMacro[]
): string[] {
  if ((startMask & goalMask) === goalMask) return [];
  const visited = new Set<number>([startMask]);
  const parent = new Map<number, { prev: number; mi: number }>();
  const queue: number[] = [startMask];

  // Sort macros by token length so 1-move outer alignments always expand before 8-move commutators
  const sorted = [...macros].sort((a, b) => a.tokens.length - b.tokens.length);
  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    for (let mi = 0; mi < sorted.length; mi++) {
      const p = sorted[mi].perm;
      let nxt = 0;
      for (let k = 0; k < 24; k++) {
        if ((cur & (1 << p[k])) !== 0) nxt |= 1 << k;
      }
      if (visited.has(nxt)) continue;
      visited.add(nxt);
      parent.set(nxt, { prev: cur, mi });
      if ((nxt & goalMask) === goalMask) {
        const seq: string[] = [];
        let node = nxt;
        while (node !== startMask) {
          const rec = parent.get(node)!;
          seq.unshift(...sorted[rec.mi].tokens);
          node = rec.prev;
        }
        return seq;
      }
      queue.push(nxt);
    }
  }
  throw new Error(`5x5 Center orbit BFS failed (goal=${goalMask}, start=${startMask})`);
}

interface StageTable {
  uPlus: OrbitMacro[];
  uX: OrbitMacro[];
  dPlus: OrbitMacro[];
  dX: OrbitMacro[];
  fPlus: OrbitMacro[];
  fX: OrbitMacro[];
  rPlus: OrbitMacro[];
  rX: OrbitMacro[];
  ltcMacros: { tokens: string[]; px: number[]; pp: number[] }[];
}

let cachedTables: StageTable | null = null;
function getTables(): StageTable {
  if (cachedTables) return cachedTables;

  const allOuter = outerOf(['U', 'D', 'F', 'R', 'B', 'L']);
  const twoSlices = [
    '2R', "2R'", '2R2', '2L', "2L'", '2L2', '2U', "2U'", '2U2',
    '2D', "2D'", '2D2', '2F', "2F'", '2F2', '2B', "2B'", '2B2',
  ];

  const uPlus = compileMacros(
    [
      ...allOuter,
      ...twoSlices,
      ...discoverPureCommutators(
        ['U', "U'", 'U2', 'D', "D'", 'D2'],
        ['3R', "3R'", '3F', "3F'", '2L', "2L'", '2R', "2R'", '2F', "2F'", '2B', "2B'"],
        [],
        false
      ),
    ],
    PLUS_CENTER_INDICES_5X5
  );
  const uX = compileMacros(
    [
      ...allOuter,
      ...discoverPureCommutators(
        ['U', "U'", 'U2'],
        ['2R', "2R'", '2R2', '2L', "2L'", '2L2', '2F', "2F'", '2F2', '2B', "2B'", '2B2'],
        [],
        true
      ),
    ],
    X_CENTER_INDICES_5X5
  );

  const dOuter = outerOf(['D', 'F', 'R', 'B', 'L']);
  const dPlus = compileMacros(
    [
      ...dOuter,
      ...discoverPureCommutators(
        ['D', "D'", 'D2'],
        ['3R', "3R'", '3R2', '2L', "2L'", '3F', "3F'", '3F2', '2B', "2B'", '2R', "2R'", '2F', "2F'"],
        [0],
        false
      ),
    ],
    PLUS_CENTER_INDICES_5X5
  );
  const dX = compileMacros(
    [
      ...dOuter,
      ...discoverPureCommutators(
        ['D', "D'", 'D2'],
        ['2R', "2R'", '2R2', '2L', "2L'", '2L2', '2F', "2F'", '2F2', '2B', "2B'", '2B2'],
        [0],
        true
      ),
    ],
    X_CENTER_INDICES_5X5
  );

  const fOuter = outerOf(['F', 'R', 'B', 'L']);
  const fPlus = compileMacros(
    [
      ...fOuter,
      ...discoverPureCommutators(
        fOuter,
        ['3U', "3U'", '3U2', '2D', "2D'", '3R', "3R'", '2L', "2L'", '2U', "2U'", '2R', "2R'", '3F', "3F'", '2F', "2F'", '2B', "2B'"],
        [0, 3],
        false
      ),
    ],
    PLUS_CENTER_INDICES_5X5
  );
  const fX = compileMacros(
    [
      ...fOuter,
      ...discoverPureCommutators(
        fOuter,
        ['2U', "2U'", '2U2', '2D', "2D'", '2D2', '2R', "2R'", '2L', "2L'", '2F', "2F'", '2B', "2B'"],
        [0, 3],
        true
      ),
    ],
    X_CENTER_INDICES_5X5
  );

  const rOuter = outerOf(['R', 'B', 'L']);
  const rPlus = compileMacros(
    [
      ...rOuter,
      ...discoverPureCommutators(
        rOuter,
        ['3U', "3U'", '3U2', '2D', "2D'", '2U', "2U'", '2F', "2F'", '2B', "2B'", '3F', "3F'"],
        [0, 2, 3],
        false
      ),
    ],
    PLUS_CENTER_INDICES_5X5
  );
  const rX = compileMacros(
    [
      ...rOuter,
      ...discoverPureCommutators(rOuter, ['2U', "2U'", '2U2', '2D', "2D'", '2D2', '2F', "2F'", '2B', "2B'"], [0, 2, 3], true),
    ],
    X_CENTER_INDICES_5X5
  );

  const xIdxBL = X_CENTER_INDICES_5X5.slice(16);
  const pIdxBL = PLUS_CENTER_INDICES_5X5.slice(16);
  const ltcMacros = [
    'B', "B'", 'B2', 'L', "L'", 'L2',
    "2U B 2U'", "2U B' 2U'", "2U B2 2U'",
    "2D' B 2D", "2D' B' 2D", "2D' B2 2D",
    "3U B 3U'", "3U B' 3U'", "3U B2 3U'",
  ].map((seq) => {
    const tokens = seq.split(/\s+/);
    const tx = new Uint8Array(150);
    const tp = new Uint8Array(150);
    for (let i = 0; i < 8; i++) {
      tx[xIdxBL[i]] = i;
      tp[pIdxBL[i]] = i;
    }
    const ax = applyMoves({ size: 5, puzzle: '5x5', stickers: tx }, tokens);
    const ap = applyMoves({ size: 5, puzzle: '5x5', stickers: tp }, tokens);
    return {
      tokens,
      px: xIdxBL.map((i) => ax.stickers[i]),
      pp: pIdxBL.map((i) => ap.stickers[i]),
    };
  });

  cachedTables = { uPlus, uX, dPlus, dX, fPlus, fX, rPlus, rX, ltcMacros };
  return cachedTables;
}

export function getCanonicalCenterRotationMoves(state: CubeState): {
  moves: string[];
  stateAfter: CubeState;
} {
  const centerOf = (s: CubeState, f: number) => s.stickers[f * 25 + 12];
  const moves: string[] = [];
  let cur = state;

  if (centerOf(cur, 1) === 0) moves.push("z'");
  else if (centerOf(cur, 2) === 0) moves.push('x');
  else if (centerOf(cur, 3) === 0) moves.push('x2');
  else if (centerOf(cur, 4) === 0) moves.push('z');
  else if (centerOf(cur, 5) === 0) moves.push("x'");
  if (moves.length > 0) cur = applyMoves(cur, moves);

  const yMoves: string[] = [];
  if (centerOf(cur, 1) === 2) yMoves.push('y');
  else if (centerOf(cur, 4) === 2) yMoves.push("y'");
  else if (centerOf(cur, 5) === 2) yMoves.push('y2');
  if (yMoves.length > 0) {
    cur = applyMoves(cur, yMoves);
    moves.push(...yMoves);
  }
  return { moves, stateAfter: cur };
}

export function solve5x5Centers(inputState: CubeState): {
  moves: string[];
  stateAfter: CubeState;
  phases: SolutionPhase[];
} {
  const orient = getCanonicalCenterRotationMoves(inputState);
  let cur = orient.stateAfter;
  const phases: SolutionPhase[] = [];

  if (orient.moves.length > 0) {
    phases.push({
      name: 'Orient Centers',
      description: 'Align fixed center pieces to canonical orientation (White U, Green F)',
      moves: orient.moves,
    });
  }

  if (areCentersSolved5x5(cur)) {
    return { moves: orient.moves, stateAfter: cur, phases };
  }

  const tables = getTables();

  const solveFace = (
    face: number,
    name: string,
    description: string,
    plusMacros: OrbitMacro[],
    xMacros: OrbitMacro[]
  ) => {
    if (isFaceCentersSolved(cur, face)) return;
    const goal = 0xf << (face * 4);
    const mp = solveSingleFaceOrbit(orbitMaskForColor(cur, PLUS_CENTER_INDICES_5X5, face), goal, plusMacros);
    cur = applyMoves(cur, mp);
    const mx = solveSingleFaceOrbit(orbitMaskForColor(cur, X_CENTER_INDICES_5X5, face), goal, xMacros);
    cur = applyMoves(cur, mx);
    phases.push({ name, description, moves: simplifyMoves('5x5', [...mp, ...mx]) });
  };

  solveFace(0, 'Center U (White)', 'Solve White +-centers and X-centers using pure commutators', tables.uPlus, tables.uX);
  solveFace(3, 'Center D (Yellow)', 'Solve Yellow center opposite White while preserving U', tables.dPlus, tables.dX);
  solveFace(2, 'Center F (Green)', 'Solve Green center while preserving U and D', tables.fPlus, tables.fX);
  solveFace(1, 'Center R (Red)', 'Solve Red center while preserving U, D, and F', tables.rPlus, tables.rX);

  // Last Two Centers: B (5) & L (4) — 4,900-state joint BFS
  if (!isFaceCentersSolved(cur, 5) || !isFaceCentersSolved(cur, 4)) {
    const xIdxBL = X_CENTER_INDICES_5X5.slice(16);
    const pIdxBL = PLUS_CENTER_INDICES_5X5.slice(16);
    let sx = 0;
    let sp = 0;
    for (let i = 0; i < 8; i++) {
      if (cur.stickers[xIdxBL[i]] === 5) sx |= 1 << i;
      if (cur.stickers[pIdxBL[i]] === 5) sp |= 1 << i;
    }
    const startKey = (sx << 8) | sp;
    const goalKey = (0b11110000 << 8) | 0b11110000;

    if (startKey !== goalKey) {
      const vis = new Set<number>([startKey]);
      const parent = new Map<number, { prev: number; ci: number }>();
      const q: number[] = [startKey];
      for (let qi = 0; qi < q.length; qi++) {
        const curKey = q[qi];
        const xm = (curKey >> 8) & 255;
        const pm = curKey & 255;
        for (let ci = 0; ci < tables.ltcMacros.length; ci++) {
          const c = tables.ltcMacros[ci];
          let nx = 0;
          let np = 0;
          for (let k = 0; k < 8; k++) {
            if ((xm & (1 << c.px[k])) !== 0) nx |= 1 << k;
            if ((pm & (1 << c.pp[k])) !== 0) np |= 1 << k;
          }
          const nKey = (nx << 8) | np;
          if (vis.has(nKey)) continue;
          vis.add(nKey);
          parent.set(nKey, { prev: curKey, ci });
          if (nKey === goalKey) {
            const blMoves: string[] = [];
            let node = nKey;
            while (node !== startKey) {
              const p = parent.get(node)!;
              blMoves.unshift(...tables.ltcMacros[p.ci].tokens);
              node = p.prev;
            }
            cur = applyMoves(cur, blMoves);
            phases.push({
              name: 'Last Two Centers (B & L)',
              description: 'Resolve Blue and Orange centers jointly',
              moves: simplifyMoves('5x5', blMoves),
            });
            q.length = 0;
            break;
          }
          q.push(nKey);
        }
      }
    }
  }

  return {
    moves: phases.flatMap((p) => p.moves),
    stateAfter: cur,
    phases,
  };
}
