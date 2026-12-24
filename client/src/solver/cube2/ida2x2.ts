import {
  applyMove,
  createSolvedCube,
  CubeState,
  extractCorners,
  isSolved,
  MoveMetric,
} from '../../cube-engine';

/**
 * 2x2 Optimal IDA* Solver (HTM and QTM).
 * Fixes DBL (corner 6) so the generator is <U, R, F> (9 moves HTM, 6 moves QTM).
 * Handles arbitrary cube orientation by finding the 3D rotation that places DBL
 * in slot 6 with orientation 0, solving, and remapping moves back to the original frame.
 */

const URF_MOVES = ['U', "U'", 'U2', 'R', "R'", 'R2', 'F', "F'", 'F2'] as const;
const MOVE_FACES = [0, 0, 0, 1, 1, 1, 2, 2, 2]; // 0=U, 1=R, 2=F
const MOVE_QTM_COST = [1, 1, 2, 1, 1, 2, 1, 1, 2];

// Movable corner pieces (everything except DBL=6): maps slot/piece 0..7 <-> compact 0..6
const SLOT_TO_COMPACT = [0, 1, 2, 3, 4, 5, -1, 6];
const COMPACT_TO_SLOT = [0, 1, 2, 3, 4, 5, 7];

interface Tables2x2 {
  permMove: Uint16Array; // 5040 * 9
  oriMove: Uint16Array; // 729 * 9
  subMove: Int32Array; // 68040 * 9
  permPrun: Uint8Array; // 5040
  oriPrun: Uint8Array; // 729
  subPrun: Uint8Array; // 68040
  permPrunQTM: Uint8Array;
  oriPrunQTM: Uint8Array;
  subPrunQTM: Uint8Array;
  rotations: { moves: string[]; mapFace: Record<string, string>; state: CubeState }[];
}

let cachedTables: Tables2x2 | null = null;

function encodePerm7(p: number[]): number {
  let idx = 0;
  for (let i = 0; i < 6; i++) {
    let smaller = 0;
    for (let j = i + 1; j < 7; j++) {
      if (p[j] < p[i]) smaller++;
    }
    idx = idx * (7 - i) + smaller;
  }
  return idx;
}

function decodePerm7(idx: number): number[] {
  const elems = [0, 1, 2, 3, 4, 5, 6];
  const res = new Array(7);
  let rem = idx;
  const factors = [720, 120, 24, 6, 2, 1, 1];
  for (let i = 0; i < 7; i++) {
    const f = factors[i];
    const q = Math.floor(rem / f);
    rem %= f;
    res[i] = elems.splice(q, 1)[0];
  }
  return res;
}

function encodeOri6(o: number[]): number {
  let idx = 0;
  for (let i = 0; i < 6; i++) {
    idx = idx * 3 + o[i];
  }
  return idx;
}

function decodeOri6(idx: number): number[] {
  const o = new Array(7);
  let rem = idx;
  let sum = 0;
  for (let i = 5; i >= 0; i--) {
    o[i] = rem % 3;
    sum += o[i];
    rem = Math.floor(rem / 3);
  }
  o[6] = (3 - (sum % 3)) % 3;
  return o;
}

/**
 * Subset coordinate tracking the positions and orientations of the 4 U-layer pieces (compact 0..3)
 * among the 7 compact slots: 7*6*5*4 = 840 pos combinations * 3^4 = 81 ori = 68,040 states.
 */
function encodeSub4(posOfPieces0to3: number[], oriOfPieces0to3: number[]): number {
  const p = posOfPieces0to3;
  // Lehmer-like partial permutation of 4 out of 7
  let pIdx = p[0];
  let adj1 = p[1] - (p[1] > p[0] ? 1 : 0);
  let adj2 = p[2] - (p[2] > p[0] ? 1 : 0) - (p[2] > p[1] ? 1 : 0);
  let adj3 = p[3] - (p[3] > p[0] ? 1 : 0) - (p[3] > p[1] ? 1 : 0) - (p[3] > p[2] ? 1 : 0);
  pIdx = ((pIdx * 6 + adj1) * 5 + adj2) * 4 + adj3;
  const oIdx =
    ((oriOfPieces0to3[0] * 3 + oriOfPieces0to3[1]) * 3 + oriOfPieces0to3[2]) * 3 +
    oriOfPieces0to3[3];
  return pIdx * 81 + oIdx;
}

function decodeSub4(idx: number): { pos: number[]; ori: number[] } {
  let oIdx = idx % 81;
  let pIdx = Math.floor(idx / 81);
  const ori = new Array(4);
  for (let i = 3; i >= 0; i--) {
    ori[i] = oIdx % 3;
    oIdx = Math.floor(oIdx / 3);
  }
  const adj3 = pIdx % 4;
  pIdx = Math.floor(pIdx / 4);
  const adj2 = pIdx % 5;
  pIdx = Math.floor(pIdx / 5);
  const adj1 = pIdx % 6;
  const adj0 = Math.floor(pIdx / 6);

  const avail = [0, 1, 2, 3, 4, 5, 6];
  const p0 = avail.splice(adj0, 1)[0];
  const p1 = avail.splice(adj1, 1)[0];
  const p2 = avail.splice(adj2, 1)[0];
  const p3 = avail.splice(adj3, 1)[0];
  return { pos: [p0, p1, p2, p3], ori: ori };
}

function computeBFSPruning(
  numStates: number,
  moveTable: Uint16Array | Int32Array,
  qtm: boolean
): Uint8Array {
  const dist = new Uint8Array(numStates).fill(255);
  dist[0] = 0;

  if (!qtm) {
    const queue = new Int32Array(numStates);
    let head = 0;
    let tail = 0;
    queue[tail++] = 0;
    while (head < tail) {
      const cur = queue[head++];
      const d = dist[cur] + 1;
      const base = cur * 9;
      for (let m = 0; m < 9; m++) {
        const nxt = moveTable[base + m];
        if (dist[nxt] === 255) {
          dist[nxt] = d;
          queue[tail++] = nxt;
        }
      }
    }
  } else {
    // 0-1 / Dijkstra over quarter turns (moves 0,1,3,4,6,7 have cost 1; 2,5,8 have cost 2)
    let depth = 0;
    let visited = 1;
    while (visited < numStates) {
      let changed = false;
      for (let s = 0; s < numStates; s++) {
        if (dist[s] !== depth) continue;
        const base = s * 9;
        for (let m = 0; m < 9; m++) {
          const cost = MOVE_QTM_COST[m];
          const nxt = moveTable[base + m];
          if (dist[nxt] > depth + cost) {
            if (dist[nxt] === 255) visited++;
            dist[nxt] = depth + cost;
            changed = true;
          }
        }
      }
      if (!changed && visited >= numStates) break;
      depth++;
      if (depth > 20) break;
    }
  }
  return dist;
}

function getTables(): Tables2x2 {
  if (cachedTables) return cachedTables;

  // Compute exact corner permutation & orientation deltas for each of the 9 <U, R, F> moves
  const solved = createSolvedCube('2x2');
  const moveEffect: { permMap: number[]; oriDelta: number[] }[] = [];

  for (const m of URF_MOVES) {
    const s = applyMove(solved, m);
    const c = extractCorners(s)!;
    const permMap = new Array(7);
    const oriDelta = new Array(7);
    for (let compactSlot = 0; compactSlot < 7; compactSlot++) {
      const slot = COMPACT_TO_SLOT[compactSlot];
      permMap[compactSlot] = SLOT_TO_COMPACT[c.perm[slot]];
      oriDelta[compactSlot] = c.ori[slot];
    }
    moveEffect.push({ permMap, oriDelta });
  }

  // 1. permMove (5040 * 9)
  const permMove = new Uint16Array(5040 * 9);
  for (let idx = 0; idx < 5040; idx++) {
    const p = decodePerm7(idx);
    for (let m = 0; m < 9; m++) {
      const eff = moveEffect[m].permMap;
      const np = new Array(7);
      for (let i = 0; i < 7; i++) {
        np[i] = p[eff[i]];
      }
      permMove[idx * 9 + m] = encodePerm7(np);
    }
  }

  // 2. oriMove (729 * 9)
  const oriMove = new Uint16Array(729 * 9);
  for (let idx = 0; idx < 729; idx++) {
    const o = decodeOri6(idx);
    for (let m = 0; m < 9; m++) {
      const eff = moveEffect[m];
      const no = new Array(7);
      for (let i = 0; i < 7; i++) {
        no[i] = (o[eff.permMap[i]] + eff.oriDelta[i]) % 3;
      }
      oriMove[idx * 9 + m] = encodeOri6(no);
    }
  }

  // 3. subMove (68040 * 9)
  // Remember: if state has piece k at slot pos[k] with orientation ori[k],
  // after move m, whatever was at eff.permMap[newSlot] moves to newSlot with +eff.oriDelta[newSlot].
  // So build inverse map: invMap[oldSlot] = newSlot!
  const invEffects = moveEffect.map((eff) => {
    const invPos = new Array(7);
    const invOri = new Array(7);
    for (let newSlot = 0; newSlot < 7; newSlot++) {
      const oldSlot = eff.permMap[newSlot];
      invPos[oldSlot] = newSlot;
      invOri[oldSlot] = eff.oriDelta[newSlot];
    }
    return { invPos, invOri };
  });

  const subMove = new Int32Array(68040 * 9);
  for (let idx = 0; idx < 68040; idx++) {
    const { pos, ori } = decodeSub4(idx);
    for (let m = 0; m < 9; m++) {
      const { invPos, invOri } = invEffects[m];
      const nPos = [invPos[pos[0]], invPos[pos[1]], invPos[pos[2]], invPos[pos[3]]];
      const nOri = [
        (ori[0] + invOri[pos[0]]) % 3,
        (ori[1] + invOri[pos[1]]) % 3,
        (ori[2] + invOri[pos[2]]) % 3,
        (ori[3] + invOri[pos[3]]) % 3,
      ];
      subMove[idx * 9 + m] = encodeSub4(nPos, nOri);
    }
  }

  const permPrun = computeBFSPruning(5040, permMove, false);
  const oriPrun = computeBFSPruning(729, oriMove, false);
  const subPrun = computeBFSPruning(68040, subMove, false);

  const permPrunQTM = computeBFSPruning(5040, permMove, true);
  const oriPrunQTM = computeBFSPruning(729, oriMove, true);
  const subPrunQTM = computeBFSPruning(68040, subMove, true);

  // Build 24 cube orientations via BFS over x, y, z
  const rotations = build24Orientations();

  cachedTables = {
    permMove,
    oriMove,
    subMove,
    permPrun,
    oriPrun,
    subPrun,
    permPrunQTM,
    oriPrunQTM,
    subPrunQTM,
    rotations,
  };
  return cachedTables;
}

function build24Orientations() {
  const solved = createSolvedCube('2x2');
  const keyOf = (s: CubeState) => Array.from(s.stickers).join(',');
  const visited = new Set<string>([keyOf(solved)]);
  const queue: { moves: string[]; state: CubeState }[] = [{ moves: [], state: solved }];
  const gens = ['x', 'y', 'z'];

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    for (const g of gens) {
      const nxt = applyMove(cur.state, g);
      const k = keyOf(nxt);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ moves: [...cur.moves, g], state: nxt });
      }
    }
  }

  // For each orientation state = R(solved), determine which face of solved maps to U/R/F!
  // Wait: if we apply `rotMoves` to `inputState` so that DBL is at slot 6 ori 0,
  // then a move `m` (in {U, R, F}) executed in that rotated frame is equivalent to
  // executing which face move on the ORIGINAL frame?
  // Look: applying `rotMoves` turns original face `f` to rotated face `R(f)`.
  // On `rotState`: `stickers[0]` is a face `origFace`? Let's trace:
  // `state_rot = rot(state)`. Solving `state_rot` gives moves `M_1, M_2, ...` on `rot`'s faces.
  // What face in the original cube sits at `rot`'s U face? It's the face color `rot(solved).stickers[0]` (face 0 of `rot(solved)`)!
  const faces = ['U', 'R', 'F', 'D', 'L', 'B'];
  return queue.map((item) => {
    const mapFace: Record<string, string> = {};
    for (let f = 0; f < 6; f++) {
      // Face f of `item.state` holds stickers from original face `origColor`
      const origColor = item.state.stickers[f * 4];
      mapFace[faces[f]] = faces[origColor];
    }
    return { moves: item.moves, mapFace, state: item.state };
  });
}

function remapMove(move: string, mapFace: Record<string, string>): string {
  const face = move[0];
  const suffix = move.slice(1);
  return `${mapFace[face] ?? face}${suffix}`;
}

export function solve2x2Optimal(
  inputState: CubeState,
  metric: 'HTM' | 'QTM' = 'HTM'
): { moves: string[]; isProvenOptimal: boolean } {
  if (isSolved(inputState)) {
    return { moves: [], isProvenOptimal: true };
  }

  const tables = getTables();

  // Orient cube so DBL corner (piece 6: D-B-L) is in slot 6 with orientation 0
  let orientedState = inputState;
  let mapFace: Record<string, string> = { U: 'U', R: 'R', F: 'F', D: 'D', L: 'L', B: 'B' };

  const cInit = extractCorners(inputState);
  if (!cInit) throw new Error('Invalid 2x2 cube state');

  if (cInit.perm[6] !== 6 || cInit.ori[6] !== 0) {
    let found = false;
    for (const rot of tables.rotations) {
      let cur = inputState;
      for (const m of rot.moves) cur = applyMove(cur, m);
      const c = extractCorners(cur);
      if (c && c.perm[6] === 6 && c.ori[6] === 0) {
        orientedState = cur;
        mapFace = rot.mapFace;
        found = true;
        break;
      }
    }
    if (!found) throw new Error('Could not orient 2x2 DBL corner');
  }

  const corners = extractCorners(orientedState)!;
  const p7 = new Array(7);
  const o7 = new Array(7);
  const pos0to3 = new Array(4);
  const ori0to3 = new Array(4);

  for (let i = 0; i < 7; i++) {
    const slot = COMPACT_TO_SLOT[i];
    const compactPiece = SLOT_TO_COMPACT[corners.perm[slot]];
    p7[i] = compactPiece;
    o7[i] = corners.ori[slot];
    if (compactPiece < 4) {
      pos0to3[compactPiece] = i;
      ori0to3[compactPiece] = corners.ori[slot];
    }
  }

  const startPerm = encodePerm7(p7);
  const startOri = encodeOri6(o7);
  const startSub = encodeSub4(pos0to3, ori0to3);

  const pPrun = metric === 'QTM' ? tables.permPrunQTM : tables.permPrun;
  const oPrun = metric === 'QTM' ? tables.oriPrunQTM : tables.oriPrun;
  const sPrun = metric === 'QTM' ? tables.subPrunQTM : tables.subPrun;

  const heuristic = (p: number, o: number, s: number) =>
    Math.max(pPrun[p], oPrun[o], sPrun[s]);

  const path: number[] = [];
  const maxAllowed = metric === 'QTM' ? 14 : 11;

  const dfs = (
    p: number,
    o: number,
    s: number,
    g: number,
    bound: number,
    lastFace: number
  ): number => {
    const h = heuristic(p, o, s);
    const f = g + h;
    if (f > bound) return f;
    if (p === 0 && o === 0) return -1; // Found!

    let minOver = 999;
    const pBase = p * 9;
    const oBase = o * 9;
    const sBase = s * 9;

    for (let m = 0; m < 9; m++) {
      const face = MOVE_FACES[m];
      if (face === lastFace) continue;
      if (metric === 'QTM' && (m === 2 || m === 5 || m === 8)) continue; // Only quarter turns in QTM

      const cost = metric === 'QTM' ? MOVE_QTM_COST[m] : 1;
      if (g + cost > bound) {
        if (g + cost < minOver) minOver = g + cost;
        continue;
      }

      const np = tables.permMove[pBase + m];
      const no = tables.oriMove[oBase + m];
      const ns = tables.subMove[sBase + m];

      path.push(m);
      const res = dfs(np, no, ns, g + cost, bound, face);
      if (res === -1) return -1;
      path.pop();
      if (res < minOver) minOver = res;
    }
    return minOver;
  };

  let bound = heuristic(startPerm, startOri, startSub);
  while (bound <= maxAllowed) {
    const res = dfs(startPerm, startOri, startSub, 0, bound, -1);
    if (res === -1) {
      return {
        moves: path.map((m) => remapMove(URF_MOVES[m], mapFace)),
        isProvenOptimal: true,
      };
    }
    if (res > maxAllowed) break;
    bound = res;
  }

  throw new Error('2x2 optimal solver exceeded max depth');
}
