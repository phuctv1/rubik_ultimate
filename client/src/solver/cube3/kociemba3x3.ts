import {
  applyMove,
  createSolvedCube,
  CubeState,
  extractCorners,
  extractEdges3x3,
  isSolved,
  orientToCanonicalCenters,
  simplifyMoves,
} from '../../cube-engine';

/**
 * Pure TypeScript Kociemba Two-Phase 3x3 Solver.
 * Phase 1: G0 -> G1 = <U, D, R2, L2, F2, B2>
 * Phase 2: G1 -> Solved
 */

const ALL_MOVES_18 = [
  'U', 'U2', "U'",
  'R', 'R2', "R'",
  'F', 'F2', "F'",
  'D', 'D2', "D'",
  'L', 'L2', "L'",
  'B', 'B2', "B'",
] as const;

// 10 moves allowed in Phase 2 (indices into ALL_MOVES_18):
// U(0), U2(1), U'(2), R2(4), F2(7), D(9), D2(10), D'(11), L2(13), B2(16)
const PHASE2_MOVE_INDICES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16] as const;
const MOVE_AXIS = [0, 0, 0, 1, 1, 1, 2, 2, 2, 0, 0, 0, 1, 1, 1, 2, 2, 2]; // U/D=0, R/L=1, F/B=2
const MOVE_FACE = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5];

function binomial(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  let res = 1;
  for (let i = 1; i <= k; i++) {
    res = (res * (n - i + 1)) / i;
  }
  return Math.round(res);
}

const FACTORIAL = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function encodePerm(p: number[], n: number): number {
  let idx = 0;
  for (let i = 0; i < n - 1; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) {
      if (p[j] < p[i]) smaller++;
    }
    idx = idx * (n - i) + smaller;
  }
  return idx;
}

function decodePerm(idx: number, n: number): number[] {
  const elems = Array.from({ length: n }, (_, i) => i);
  const res = new Array(n);
  let rem = idx;
  for (let i = 0; i < n; i++) {
    const f = FACTORIAL[n - 1 - i];
    const q = Math.floor(rem / f);
    rem %= f;
    res[i] = elems.splice(q, 1)[0];
  }
  return res;
}

function encodeTwist(co: number[]): number {
  let idx = 0;
  for (let i = 0; i < 7; i++) idx = idx * 3 + co[i];
  return idx;
}

function decodeTwist(idx: number): number[] {
  const co = new Array(8);
  let rem = idx;
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    co[i] = rem % 3;
    sum += co[i];
    rem = Math.floor(rem / 3);
  }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}

function encodeFlip(eo: number[]): number {
  let idx = 0;
  for (let i = 0; i < 11; i++) idx = idx * 2 + eo[i];
  return idx;
}

function decodeFlip(idx: number): number[] {
  const eo = new Array(12);
  let rem = idx;
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    eo[i] = rem & 1;
    sum += eo[i];
    rem >>= 1;
  }
  eo[11] = sum & 1;
  return eo;
}

/**
 * Encodes which 4 positions in edgePerm (0..11) contain the UD-slice edges {8,9,10,11}.
 * Solved state {8,9,10,11} -> slot = 11 - pos = {0,1,2,3} -> index 0.
 */
function encodeUDSlice(ep: number[]): number {
  const slots: number[] = [];
  for (let pos = 11; pos >= 0; pos--) {
    if (ep[pos] >= 8) {
      slots.push(11 - pos);
    }
  }
  return (
    binomial(slots[0], 1) +
    binomial(slots[1], 2) +
    binomial(slots[2], 3) +
    binomial(slots[3], 4)
  );
}

function decodeUDSliceMask(idx: number): boolean[] {
  const mask = new Array(12).fill(false);
  let rem = idx;
  let k = 4;
  for (let slot = 11; slot >= 0 && k > 0; slot--) {
    const c = binomial(slot, k);
    if (rem >= c) {
      rem -= c;
      mask[11 - slot] = true;
      k--;
    }
  }
  return mask;
}

interface KociembaTables {
  twistMove: Uint16Array; // 2187 * 18
  flipMove: Uint16Array; // 2048 * 18
  udSliceMove: Uint16Array; // 495 * 18
  cpMove: Uint16Array; // 40320 * 18 (we store all 18 so phase1->phase2 state tracking is O(1))
  udEpMove: Uint16Array; // 40320 * 10 (phase 2 moves only!)
  spMove: Uint8Array; // 24 * 10 (phase 2 moves only!)
  sliceTwistPrun: Uint8Array; // 495 * 2187
  sliceFlipPrun: Uint8Array; // 495 * 2048
  spCpPrun: Uint8Array; // 24 * 40320
  spEpPrun: Uint8Array; // 24 * 40320
  cornerEff: { permMap: number[]; oriDelta: number[] }[];
  edgeEff: { permMap: number[]; oriDelta: number[] }[];
}

let cachedKociemba: KociembaTables | null = null;

function getKociembaTables(): KociembaTables {
  if (cachedKociemba) return cachedKociemba;

  const solved = createSolvedCube('3x3');
  const cornerEff: { permMap: number[]; oriDelta: number[] }[] = [];
  const edgeEff: { permMap: number[]; oriDelta: number[] }[] = [];

  for (const m of ALL_MOVES_18) {
    const s = applyMove(solved, m);
    const c = extractCorners(s)!;
    const e = extractEdges3x3(s)!;
    cornerEff.push({ permMap: c.perm, oriDelta: c.ori });
    edgeEff.push({ permMap: e.perm, oriDelta: e.ori });
  }

  // 1. twistMove
  const twistMove = new Uint16Array(2187 * 18);
  for (let i = 0; i < 2187; i++) {
    const co = decodeTwist(i);
    for (let m = 0; m < 18; m++) {
      const eff = cornerEff[m];
      const nco = new Array(8);
      for (let k = 0; k < 8; k++) nco[k] = (co[eff.permMap[k]] + eff.oriDelta[k]) % 3;
      twistMove[i * 18 + m] = encodeTwist(nco);
    }
  }

  // 2. flipMove
  const flipMove = new Uint16Array(2048 * 18);
  for (let i = 0; i < 2048; i++) {
    const eo = decodeFlip(i);
    for (let m = 0; m < 18; m++) {
      const eff = edgeEff[m];
      const neo = new Array(12);
      for (let k = 0; k < 12; k++) neo[k] = (eo[eff.permMap[k]] + eff.oriDelta[k]) & 1;
      flipMove[i * 18 + m] = encodeFlip(neo);
    }
  }

  // 3. udSliceMove
  const udSliceMove = new Uint16Array(495 * 18);
  for (let i = 0; i < 495; i++) {
    const mask = decodeUDSliceMask(i);
    for (let m = 0; m < 18; m++) {
      const eff = edgeEff[m].permMap;
      const slots: number[] = [];
      for (let pos = 11; pos >= 0; pos--) {
        if (mask[eff[pos]]) slots.push(11 - pos);
      }
      udSliceMove[i * 18 + m] =
        binomial(slots[0], 1) +
        binomial(slots[1], 2) +
        binomial(slots[2], 3) +
        binomial(slots[3], 4);
    }
  }

  // 4. cpMove (all 18 moves so we can track CP through Phase 1 easily!)
  const cpMove = new Uint16Array(40320 * 18);
  for (let i = 0; i < 40320; i++) {
    const cp = decodePerm(i, 8);
    for (let m = 0; m < 18; m++) {
      const eff = cornerEff[m].permMap;
      const ncp = new Array(8);
      for (let k = 0; k < 8; k++) ncp[k] = cp[eff[k]];
      cpMove[i * 18 + m] = encodePerm(ncp, 8);
    }
  }

  // 5. udEpMove (10 Phase 2 moves)
  const udEpMove = new Uint16Array(40320 * 10);
  for (let i = 0; i < 40320; i++) {
    const ep = decodePerm(i, 8);
    for (let mi = 0; mi < 10; mi++) {
      const m = PHASE2_MOVE_INDICES[mi];
      const eff = edgeEff[m].permMap;
      const nep = new Array(8);
      for (let k = 0; k < 8; k++) nep[k] = ep[eff[k]];
      udEpMove[i * 10 + mi] = encodePerm(nep, 8);
    }
  }

  // 6. spMove (24 * 10 Phase 2 moves)
  const spMove = new Uint8Array(24 * 10);
  for (let i = 0; i < 24; i++) {
    const sp = decodePerm(i, 4);
    for (let mi = 0; mi < 10; mi++) {
      const m = PHASE2_MOVE_INDICES[mi];
      const eff = edgeEff[m].permMap;
      const nsp = new Array(4);
      for (let k = 0; k < 4; k++) nsp[k] = sp[eff[8 + k] - 8];
      spMove[i * 10 + mi] = encodePerm(nsp, 4);
    }
  }

  // 7. Pruning tables via BFS
  const sliceTwistPrun = buildPairPruning(495, 2187, udSliceMove, twistMove, 18);
  const sliceFlipPrun = buildPairPruning(495, 2048, udSliceMove, flipMove, 18);
  const spCpPrun = buildPairPruningPhase2(24, 40320, spMove, cpMove);
  const spEpPrun = buildPairPruning(24, 40320, spMove, udEpMove, 10);

  cachedKociemba = {
    twistMove,
    flipMove,
    udSliceMove,
    cpMove,
    udEpMove,
    spMove,
    sliceTwistPrun,
    sliceFlipPrun,
    spCpPrun,
    spEpPrun,
    cornerEff,
    edgeEff,
  };
  return cachedKociemba;
}

function buildPairPruning(
  nA: number,
  nB: number,
  moveA: Uint16Array | Uint8Array,
  moveB: Uint16Array,
  numMoves: number
): Uint8Array {
  const total = nA * nB;
  const dist = new Uint8Array(total).fill(255);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;

  while (head < tail) {
    const idx = queue[head++];
    const d = dist[idx] + 1;
    const a = Math.floor(idx / nB);
    const b = idx % nB;
    const baseA = a * numMoves;
    const baseB = b * numMoves;
    for (let m = 0; m < numMoves; m++) {
      const na = moveA[baseA + m];
      const nb = moveB[baseB + m];
      const nxt = na * nB + nb;
      if (dist[nxt] === 255) {
        dist[nxt] = d;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

function buildPairPruningPhase2(
  nA: number,
  nB: number,
  moveA: Uint8Array,
  moveB18: Uint16Array
): Uint8Array {
  const total = nA * nB;
  const dist = new Uint8Array(total).fill(255);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;

  while (head < tail) {
    const idx = queue[head++];
    const d = dist[idx] + 1;
    const a = Math.floor(idx / nB);
    const b = idx % nB;
    const baseA = a * 10;
    const baseB = b * 18;
    for (let mi = 0; mi < 10; mi++) {
      const m18 = PHASE2_MOVE_INDICES[mi];
      const na = moveA[baseA + mi];
      const nb = moveB18[baseB + m18];
      const nxt = na * nB + nb;
      if (dist[nxt] === 255) {
        dist[nxt] = d;
        queue[tail++] = nxt;
      }
    }
  }
  return dist;
}

export function solve3x3Kociemba(
  inputState: CubeState,
  options: { maxLength?: number; timeoutMs?: number } = {}
): { moves: string[]; isOptimalProven: boolean } {
  if (isSolved(inputState)) return { moves: [], isOptimalProven: true };

  const tables = getKociembaTables();
  const maxLength = options.maxLength ?? 22;
  const timeoutMs = options.timeoutMs ?? 120;
  const startTime = performance.now();

  // Check if centers are rotated from canonical U=0, F=2
  const normalized = orientToCanonicalCenters(inputState);
  const faces = ['U', 'R', 'F', 'D', 'L', 'B'];
  const mapFace: Record<string, string> = {};
  for (let f = 0; f < 6; f++) {
    // Center of face `f` on inputState tells us which canonical face sits at inputState's face `f`
    const canonicalColor = inputState.stickers[f * 9 + 4];
    mapFace[faces[canonicalColor]] = faces[f];
  }

  const cInit = extractCorners(normalized);
  const eInit = extractEdges3x3(normalized);
  if (!cInit || !eInit) {
    throw new Error('Invalid 3x3 cube state');
  }

  const twist0 = encodeTwist(cInit.ori);
  const flip0 = encodeFlip(eInit.ori);
  const slice0 = encodeUDSlice(eInit.perm);
  const cp0 = encodePerm(cInit.perm, 8);
  const epFull0 = eInit.perm; // needed to reconstruct udEp & sp upon entering Phase 2

  let bestSolution: number[] | null = null;
  let currentMaxTotal = maxLength + 2;

  const p1Path: number[] = [];
  const p2Path: number[] = [];

  const applySeqToEdges = (ep: number[], seq: number[]): number[] => {
    let cur = ep;
    for (const m of seq) {
      const eff = tables.edgeEff[m].permMap;
      const nxt = new Array(12);
      for (let i = 0; i < 12; i++) nxt[i] = cur[eff[i]];
      cur = nxt;
    }
    return cur;
  };

  const searchPhase2 = (
    cp: number,
    udEp: number,
    sp: number,
    g: number,
    bound: number,
    lastAxis: number,
    lastFace: number
  ): number => {
    const h = Math.max(
      tables.spCpPrun[sp * 40320 + cp],
      tables.spEpPrun[sp * 40320 + udEp]
    );
    const f = g + h;
    if (f > bound) return f;
    if (cp === 0 && udEp === 0 && sp === 0) return -1;

    let minOver = 999;
    for (let mi = 0; mi < 10; mi++) {
      const m18 = PHASE2_MOVE_INDICES[mi];
      const face = MOVE_FACE[m18];
      const axis = MOVE_AXIS[m18];
      if (face === lastFace) continue;
      if (axis === lastAxis && face < lastFace) continue;

      const ncp = tables.cpMove[cp * 18 + m18];
      const nudEp = tables.udEpMove[udEp * 10 + mi];
      const nsp = tables.spMove[sp * 10 + mi];

      p2Path.push(m18);
      const res = searchPhase2(ncp, nudEp, nsp, g + 1, bound, axis, face);
      if (res === -1) return -1;
      p2Path.pop();
      if (res < minOver) minOver = res;
    }
    return minOver;
  };

  const runPhase2 = (cpAtG1: number, p1Depth: number): boolean => {
    const epAtG1 = applySeqToEdges(epFull0, p1Path);
    const udEp = encodePerm(epAtG1.slice(0, 8), 8);
    const sp = encodePerm(
      epAtG1.slice(8, 12).map((x) => x - 8),
      4
    );
    const maxP2 = currentMaxTotal - 1 - p1Depth;
    if (maxP2 < 0) return false;

    const minH = Math.max(
      tables.spCpPrun[sp * 40320 + cpAtG1],
      tables.spEpPrun[sp * 40320 + udEp]
    );
    if (minH > maxP2) return false;

    const lastM = p1Path.length > 0 ? p1Path[p1Path.length - 1] : -1;
    const lastAxis = lastM >= 0 ? MOVE_AXIS[lastM] : -1;
    const lastFace = lastM >= 0 ? MOVE_FACE[lastM] : -1;

    let bound = minH;
    while (bound <= maxP2) {
      p2Path.length = 0;
      const res = searchPhase2(cpAtG1, udEp, sp, 0, bound, lastAxis, lastFace);
      if (res === -1) {
        bestSolution = [...p1Path, ...p2Path];
        currentMaxTotal = bestSolution.length;
        return true;
      }
      if (res > maxP2) break;
      bound = res;
    }
    return false;
  };

  let nodes = 0;
  let timedOut = false;

  const searchPhase1 = (
    twist: number,
    flip: number,
    slice: number,
    cp: number,
    g: number,
    bound: number,
    lastAxis: number,
    lastFace: number
  ): number => {
    if ((++nodes & 1023) === 0) {
      const elapsed = performance.now() - startTime;
      if (bestSolution !== null && elapsed > timeoutMs) {
        timedOut = true;
        return 999;
      }
      if (bestSolution === null && elapsed > 800) {
        // Relax length cap so we always find a valid two-phase solution quickly
        currentMaxTotal = 28;
      }
      if (bestSolution === null && elapsed > 3000) {
        timedOut = true;
        return 999;
      }
    }

    const h = Math.max(
      tables.sliceTwistPrun[slice * 2187 + twist],
      tables.sliceFlipPrun[slice * 2048 + flip]
    );
    const f = g + h;
    if (f > bound) return f;

    if (h === 0) {
      // Reached G1!
      runPhase2(cp, g);
      if (bestSolution && bestSolution.length <= 18) return -1;
      if (timedOut) return -1;
      // Continue searching other G1 states to tighten solution length within budget
      if (g === bound) return 999;
    }

    let minOver = 999;
    for (let m = 0; m < 18; m++) {
      const face = MOVE_FACE[m];
      const axis = MOVE_AXIS[m];
      if (face === lastFace) continue;
      if (axis === lastAxis && face < lastFace) continue;

      const nt = tables.twistMove[twist * 18 + m];
      const nf = tables.flipMove[flip * 18 + m];
      const ns = tables.udSliceMove[slice * 18 + m];
      const ncp = tables.cpMove[cp * 18 + m];

      p1Path.push(m);
      const res = searchPhase1(nt, nf, ns, ncp, g + 1, bound, axis, face);
      p1Path.pop();
      if (res === -1) return -1;
      if (res < minOver) minOver = res;
      if (timedOut) return -1;
    }
    return minOver;
  };

  let bound = Math.max(
    tables.sliceTwistPrun[slice0 * 2187 + twist0],
    tables.sliceFlipPrun[slice0 * 2048 + flip0]
  );

  while (bound <= 14 && !timedOut) {
    const res = searchPhase1(twist0, flip0, slice0, cp0, 0, bound, -1, -1);
    if (res === -1) break;
    if (bestSolution !== null && bound >= Math.min(12, currentMaxTotal - 1)) break;
    if (res > 14) break;
    bound = res;
  }

  // Emergency fallback if tight maxLength prevented solution
  if (!bestSolution) {
    currentMaxTotal = 30;
    timedOut = false;
    bound = Math.max(
      tables.sliceTwistPrun[slice0 * 2187 + twist0],
      tables.sliceFlipPrun[slice0 * 2048 + flip0]
    );
    while (bound <= 14) {
      const res = searchPhase1(twist0, flip0, slice0, cp0, 0, bound, -1, -1);
      if (res === -1 || bestSolution !== null) break;
      bound = res;
    }
  }

  if (!bestSolution) {
    throw new Error('Kociemba solver failed to find solution');
  }

  const rawMoves = (bestSolution as number[]).map((m) => ALL_MOVES_18[m]);
  const mappedMoves = rawMoves.map((m) => `${mapFace[m[0]] ?? m[0]}${m.slice(1)}`);
  const initBound = Math.max(
    tables.sliceTwistPrun[slice0 * 2187 + twist0],
    tables.sliceFlipPrun[slice0 * 2048 + flip0]
  );

  return {
    moves: simplifyMoves('3x3', mappedMoves),
    isOptimalProven: mappedMoves.length <= initBound,
  };
}
