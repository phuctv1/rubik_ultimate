import { CubeState, FaceIndex, ParsedMove, PuzzleType } from '../types/cube';
import { parseMove, parseMoves } from '../notation/parser';
import {
  createSolvedMegaminx,
  getMegaminxMovePermutation,
  isMegaminxSolved,
  validateMegaminxState,
} from './megaminxEngine';

interface StickerGeometry {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

const geometryCache = new Map<number, StickerGeometry[]>();
const coordLookupCache = new Map<number, Map<string, number>>();
const permCache = new Map<string, Uint16Array>();

function buildGeometry(size: number): StickerGeometry[] {
  const existing = geometryCache.get(size);
  if (existing) return existing;

  const list: StickerGeometry[] = new Array(6 * size * size);
  const lookup = new Map<string, number>();

  const setEntry = (
    face: FaceIndex,
    row: number,
    col: number,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number
  ) => {
    const idx = face * size * size + row * size + col;
    list[idx] = { x, y, z, nx, ny, nz };
    lookup.set(`${x},${y},${z},${nx},${ny},${nz}`, idx);
  };

  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      // 0: U (+Y)
      setEntry(0, row, col, col, size - 1, row, 0, 1, 0);
      // 1: R (+X)
      setEntry(1, row, col, size - 1, size - 1 - row, size - 1 - col, 1, 0, 0);
      // 2: F (+Z)
      setEntry(2, row, col, col, size - 1 - row, size - 1, 0, 0, 1);
      // 3: D (-Y)
      setEntry(3, row, col, col, 0, size - 1 - row, 0, -1, 0);
      // 4: L (-X)
      setEntry(4, row, col, 0, size - 1 - row, col, -1, 0, 0);
      // 5: B (-Z)
      setEntry(5, row, col, size - 1 - col, size - 1 - row, 0, 0, 0, -1);
    }
  }

  geometryCache.set(size, list);
  coordLookupCache.set(size, lookup);
  return list;
}

function rotatePointAndNormalCCW90(
  size: number,
  axis: 'x' | 'y' | 'z',
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number
): StickerGeometry {
  const max = size - 1;
  if (axis === 'x') {
    return { x, y: max - z, z: y, nx, ny: -nz, nz: ny };
  }
  if (axis === 'y') {
    return { x: z, y, z: max - x, nx: nz, ny, nz: -nx };
  }
  return { x: max - y, y: x, z, nx: -ny, ny: nx, nz };
}

/**
 * Returns permutation `perm` where `next[i] = prev[perm[i]]` (pull permutation)
 */
export function getMovePermutation(size: number, move: ParsedMove): Uint16Array {
  if (move.megaminx) {
    return getMegaminxMovePermutation(move.megaminx);
  }
  const key = `${size}:${move.axis}:${move.layers.join(',')}:${move.ccwTurns}`;
  const cached = permCache.get(key);
  if (cached) return cached;

  const geom = buildGeometry(size);
  const lookup = coordLookupCache.get(size)!;
  const total = 6 * size * size;
  const perm = new Uint16Array(total);
  const layerSet = new Set(move.layers);

  for (let i = 0; i < total; i++) {
    perm[i] = i;
  }

  for (let oldIdx = 0; oldIdx < total; oldIdx++) {
    const g = geom[oldIdx];
    const coordOnAxis = move.axis === 'x' ? g.x : move.axis === 'y' ? g.y : g.z;
    if (!layerSet.has(coordOnAxis)) continue;

    let cur = { ...g };
    for (let t = 0; t < move.ccwTurns; t++) {
      cur = rotatePointAndNormalCCW90(
        size,
        move.axis,
        cur.x,
        cur.y,
        cur.z,
        cur.nx,
        cur.ny,
        cur.nz
      );
    }
    const newIdx = lookup.get(`${cur.x},${cur.y},${cur.z},${cur.nx},${cur.ny},${cur.nz}`);
    if (newIdx === undefined) {
      throw new Error(`Geometry rotation lookup failed for move ${move.notation}`);
    }
    perm[newIdx] = oldIdx;
  }

  permCache.set(key, perm);
  return perm;
}

export function getStickerGeometry(size: number): StickerGeometry[] {
  return buildGeometry(size);
}

export function getSizeForPuzzle(puzzle: PuzzleType): number {
  if (puzzle === '2x2') return 2;
  if (puzzle === '3x3') return 3;
  if (puzzle === '4x4') return 4;
  if (puzzle === '5x5') return 5;
  return 11; // Megaminx: 11 stickers/face
}

export function createSolvedCube(puzzle: PuzzleType): CubeState {
  if (puzzle === 'megaminx') {
    return createSolvedMegaminx();
  }
  const size = getSizeForPuzzle(puzzle);
  const faceLen = size * size;
  const stickers = new Uint8Array(6 * faceLen);
  for (let f = 0; f < 6; f++) {
    stickers.fill(f, f * faceLen, (f + 1) * faceLen);
  }
  return { size, puzzle, stickers };
}

export function cloneCube(state: CubeState): CubeState {
  return {
    size: state.size,
    puzzle: state.puzzle,
    stickers: new Uint8Array(state.stickers),
  };
}

export function cubeStatesEqual(a: CubeState, b: CubeState): boolean {
  if (a.puzzle !== b.puzzle || a.size !== b.size || a.stickers.length !== b.stickers.length) {
    return false;
  }
  for (let i = 0; i < a.stickers.length; i++) {
    if (a.stickers[i] !== b.stickers[i]) return false;
  }
  return true;
}

/**
 * Checks whether every face is uniform (rotation-invariant solved check).
 */
export function isSolved(state: CubeState): boolean {
  if (state.puzzle === 'megaminx') {
    return isMegaminxSolved(state);
  }
  const faceLen = state.size * state.size;
  const seenColors = new Set<number>();
  for (let f = 0; f < 6; f++) {
    const start = f * faceLen;
    const color = state.stickers[start];
    if (seenColors.has(color)) return false;
    seenColors.add(color);
    for (let i = 1; i < faceLen; i++) {
      if (state.stickers[start + i] !== color) return false;
    }
  }
  return true;
}

/**
 * Checks solved in canonical orientation (U=0, R=1, F=2, D=3, L=4, B=5).
 */
export function isSolvedCanonical(state: CubeState): boolean {
  if (state.puzzle === 'megaminx') {
    for (let f = 0; f < 12; f++) {
      const start = f * 11;
      for (let i = 0; i < 11; i++) {
        if (state.stickers[start + i] !== f) return false;
      }
    }
    return true;
  }
  const faceLen = state.size * state.size;
  for (let f = 0; f < 6; f++) {
    const start = f * faceLen;
    for (let i = 0; i < faceLen; i++) {
      if (state.stickers[start + i] !== f) return false;
    }
  }
  return true;
}

export function applyMove(state: CubeState, moveOrNotation: string | ParsedMove): CubeState {
  const move =
    typeof moveOrNotation === 'string'
      ? parseMove(state.puzzle, moveOrNotation)
      : moveOrNotation;
  const perm = getMovePermutation(state.size, move);
  const next = new Uint8Array(state.stickers.length);
  for (let i = 0; i < next.length; i++) {
    next[i] = state.stickers[perm[i]];
  }
  return {
    size: state.size,
    puzzle: state.puzzle,
    stickers: next,
  };
}

export function applyMoves(state: CubeState, sequence: string | string[]): CubeState {
  const moves = parseMoves(state.puzzle, sequence);
  let cur = state;
  for (const m of moves) {
    cur = applyMove(cur, m);
  }
  return cur;
}

/**
 * Reorients a 3x3 or 5x5 cube state using x/y/z rotations so that its fixed centers
 * match canonical U=0, F=2.
 */
export function orientToCanonicalCenters(state: CubeState): CubeState {
  if (state.puzzle === 'megaminx' || (state.size !== 3 && state.size !== 5)) {
    return cloneCube(state);
  }
  const N = state.size;
  const faceLen = N * N;
  const midOffset = ((N - 1) / 2) * N + (N - 1) / 2;
  const centerOf = (s: CubeState, f: number) => s.stickers[f * faceLen + midOffset];

  let cur = cloneCube(state);
  if (centerOf(cur, 1) === 0) cur = applyMove(cur, "z'");
  else if (centerOf(cur, 2) === 0) cur = applyMove(cur, 'x');
  else if (centerOf(cur, 3) === 0) cur = applyMove(cur, 'x2');
  else if (centerOf(cur, 4) === 0) cur = applyMove(cur, 'z');
  else if (centerOf(cur, 5) === 0) cur = applyMove(cur, "x'");

  if (centerOf(cur, 1) === 2) cur = applyMove(cur, 'y');
  else if (centerOf(cur, 4) === 2) cur = applyMove(cur, "y'");
  else if (centerOf(cur, 5) === 2) cur = applyMove(cur, 'y2');

  return cur;
}

// ============================================================================
// State Validation (2x2, 3x3, 4x4, 5x5, Megaminx)
// ============================================================================

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

const CORNER_COLORS: [number, number, number][] = [
  [0, 1, 2], // URF
  [0, 2, 4], // UFL
  [0, 4, 5], // ULB
  [0, 5, 1], // UBR
  [3, 2, 1], // DFR
  [3, 4, 2], // DLF
  [3, 5, 4], // DBL
  [3, 1, 5], // DRB
];

function getCornerFacelets(size: number): [number, number, number][] {
  const N = size;
  const f = (face: number, r: number, c: number) => face * N * N + r * N + c;
  return [
    [f(0, N - 1, N - 1), f(1, 0, 0), f(2, 0, N - 1)],
    [f(0, N - 1, 0), f(2, 0, 0), f(4, 0, N - 1)],
    [f(0, 0, 0), f(4, 0, 0), f(5, 0, N - 1)],
    [f(0, 0, N - 1), f(5, 0, 0), f(1, 0, N - 1)],
    [f(3, 0, N - 1), f(2, N - 1, N - 1), f(1, N - 1, 0)],
    [f(3, 0, 0), f(4, N - 1, N - 1), f(2, N - 1, 0)],
    [f(3, N - 1, 0), f(5, N - 1, N - 1), f(4, N - 1, 0)],
    [f(3, N - 1, N - 1), f(1, N - 1, N - 1), f(5, N - 1, 0)],
  ];
}

const EDGE3_COLORS: [number, number][] = [
  [0, 1], [0, 2], [0, 4], [0, 5],
  [3, 1], [3, 2], [3, 4], [3, 5],
  [2, 1], [2, 4], [5, 4], [5, 1],
];

function getMiddleEdgeFacelets(size: 3 | 5): [number, number][] {
  const m = (size - 1) / 2;
  const f = (face: number, r: number, c: number) => face * size * size + r * size + c;
  return [
    [f(0, m, size - 1), f(1, 0, m)], // UR
    [f(0, size - 1, m), f(2, 0, m)], // UF
    [f(0, m, 0), f(4, 0, m)], // UL
    [f(0, 0, m), f(5, 0, m)], // UB
    [f(3, m, size - 1), f(1, size - 1, m)], // DR
    [f(3, 0, m), f(2, size - 1, m)], // DF
    [f(3, m, 0), f(4, size - 1, m)], // DL
    [f(3, size - 1, m), f(5, size - 1, m)], // DB
    [f(2, m, size - 1), f(1, m, 0)], // FR
    [f(2, m, 0), f(4, m, size - 1)], // FL
    [f(5, m, size - 1), f(4, m, 0)], // BL
    [f(5, m, 0), f(1, m, size - 1)], // BR
  ];
}

const EDGE3_FACELETS = getMiddleEdgeFacelets(3);
const EDGE5_MIDGE_FACELETS = getMiddleEdgeFacelets(5);

function permutationParity(perm: number[]): number {
  let swaps = 0;
  const visited = new Array(perm.length).fill(false);
  for (let i = 0; i < perm.length; i++) {
    if (visited[i]) continue;
    let cycleLen = 0;
    let cur = i;
    while (!visited[cur]) {
      visited[cur] = true;
      cur = perm[cur];
      cycleLen++;
    }
    if (cycleLen > 1) swaps += cycleLen - 1;
  }
  return swaps % 2;
}

export function extractCorners(state: CubeState): { perm: number[]; ori: number[] } | null {
  if (state.puzzle === 'megaminx') return null;
  const facelets = getCornerFacelets(state.size);
  const perm: number[] = [];
  const ori: number[] = [];
  const seen = new Set<number>();

  for (let pos = 0; pos < 8; pos++) {
    const [i0, i1, i2] = facelets[pos];
    const c0 = state.stickers[i0];
    const c1 = state.stickers[i1];
    const c2 = state.stickers[i2];

    let o = -1;
    if (c0 === 0 || c0 === 3) o = 0;
    else if (c1 === 0 || c1 === 3) o = 1;
    else if (c2 === 0 || c2 === 3) o = 2;
    else return null;

    const cols = [c0, c1, c2];
    const ordered = [cols[o], cols[(o + 1) % 3], cols[(o + 2) % 3]];
    let found = -1;
    for (let piece = 0; piece < 8; piece++) {
      if (
        CORNER_COLORS[piece][0] === ordered[0] &&
        CORNER_COLORS[piece][1] === ordered[1] &&
        CORNER_COLORS[piece][2] === ordered[2]
      ) {
        found = piece;
        break;
      }
    }
    if (found === -1 || seen.has(found)) return null;
    seen.add(found);
    perm.push(found);
    ori.push(o);
  }
  return { perm, ori };
}

export function extractEdges3x3(state: CubeState): { perm: number[]; ori: number[] } | null {
  if (state.size !== 3 && state.size !== 5) return null;
  const facelets = state.size === 3 ? EDGE3_FACELETS : EDGE5_MIDGE_FACELETS;
  const perm: number[] = [];
  const ori: number[] = [];
  const seen = new Set<number>();

  for (let pos = 0; pos < 12; pos++) {
    const [i0, i1] = facelets[pos];
    const c0 = state.stickers[i0];
    const c1 = state.stickers[i1];

    let found = -1;
    let o = 0;
    for (let piece = 0; piece < 12; piece++) {
      const [e0, e1] = EDGE3_COLORS[piece];
      if (c0 === e0 && c1 === e1) {
        found = piece;
        o = 0;
        break;
      }
      if (c0 === e1 && c1 === e0) {
        found = piece;
        o = 1;
        break;
      }
    }
    if (found === -1 || seen.has(found)) return null;
    seen.add(found);
    perm.push(found);
    ori.push(o);
  }
  return { perm, ori };
}

/**
 * Returns the 24 wing edge facelet pairs on a 4x4x4 or 5x5x5 cube,
 * ordered with consistent chirality so all 24 wing pieces have unique (c1, c2).
 */
export function getWingEdgeFacelets(size: 4 | 5): [number, number][] {
  const geom = buildGeometry(size);
  const cubieStickers = new Map<string, number[]>();
  for (let i = 0; i < geom.length; i++) {
    const g = geom[i];
    const key = `${g.x},${g.y},${g.z}`;
    const arr = cubieStickers.get(key) ?? [];
    arr.push(i);
    cubieStickers.set(key, arr);
  }

  const center = (size - 1) / 2;
  const wings: [number, number][] = [];
  for (const [, idxs] of cubieStickers.entries()) {
    if (idxs.length !== 2) continue;
    const [i0, i1] = idxs;
    const g0 = geom[i0];
    const g1 = geom[i1];
    // On 5x5, skip the 12 midges whose center-relative offset along the edge is 0
    const px = g0.x - center;
    const py = g0.y - center;
    const pz = g0.z - center;
    const cx = g0.ny * g1.nz - g0.nz * g1.ny;
    const cy = g0.nz * g1.nx - g0.nx * g1.nz;
    const cz = g0.nx * g1.ny - g0.ny * g1.nx;
    const dot = px * cx + py * cy + pz * cz;
    if (Math.abs(dot) < 0.1) continue; // midge on 5x5
    if (dot > 0) wings.push([i0, i1]);
    else wings.push([i1, i0]);
  }
  return wings;
}

export function getWingEdgeFacelets4x4(): [number, number][] {
  return getWingEdgeFacelets(4);
}

/**
 * Validates whether a cube/megaminx state is mathematically reachable (legal).
 */
export function validateCubeState(state: CubeState): ValidationResult {
  if (state.puzzle === 'megaminx') {
    return validateMegaminxState(state);
  }

  const faceLen = state.size * state.size;
  if (state.stickers.length !== 6 * faceLen) {
    return { valid: false, reason: 'Invalid sticker array length' };
  }

  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < state.stickers.length; i++) {
    const c = state.stickers[i];
    if (c > 5) return { valid: false, reason: `Invalid sticker color ${c}` };
    counts[c]++;
  }
  for (let c = 0; c < 6; c++) {
    if (counts[c] !== faceLen) {
      return { valid: false, reason: `Color ${c} appears ${counts[c]} times instead of ${faceLen}` };
    }
  }

  const normalized =
    state.size === 3 || state.size === 5 ? orientToCanonicalCenters(state) : state;
  if (normalized.size === 3 || normalized.size === 5) {
    const midIdx = ((normalized.size - 1) / 2) * normalized.size + (normalized.size - 1) / 2;
    for (let f = 0; f < 6; f++) {
      if (normalized.stickers[f * faceLen + midIdx] !== f) {
        return { valid: false, reason: 'Fixed centers have invalid relative chirality' };
      }
    }
  }

  // Corner check (2x2, 3x3, 4x4, 5x5)
  const corners = extractCorners(normalized);
  if (!corners) {
    return { valid: false, reason: 'Invalid or duplicate corner piece' };
  }
  const cornerOriSum = corners.ori.reduce((a, b) => a + b, 0);
  if (cornerOriSum % 3 !== 0) {
    return { valid: false, reason: 'Corner twist parity error (sum mod 3 != 0)' };
  }

  // 3x3 and 5x5 middle edge & permutation parity check
  if (normalized.size === 3 || normalized.size === 5) {
    const edges = extractEdges3x3(normalized);
    if (!edges) {
      return { valid: false, reason: 'Invalid or duplicate middle edge piece' };
    }
    const edgeOriSum = edges.ori.reduce((a, b) => a + b, 0);
    if (edgeOriSum % 2 !== 0) {
      return { valid: false, reason: 'Edge flip parity error (sum mod 2 != 0)' };
    }
    const cp = permutationParity(corners.perm);
    const ep = permutationParity(edges.perm);
    if (cp !== ep) {
      return { valid: false, reason: 'Corner/Edge permutation parity mismatch' };
    }
  }

  // 4x4 and 5x5 center orbits & 24-wing check
  if (normalized.size === 4 || normalized.size === 5) {
    if (normalized.size === 4) {
      const centerCounts = [0, 0, 0, 0, 0, 0];
      for (let f = 0; f < 6; f++) {
        for (const r of [1, 2]) {
          for (const c of [1, 2]) {
            centerCounts[normalized.stickers[f * 16 + r * 4 + c]]++;
          }
        }
      }
      for (let c = 0; c < 6; c++) {
        if (centerCounts[c] !== 4) {
          return { valid: false, reason: `4x4 center color ${c} count is ${centerCounts[c]}` };
        }
      }
    } else {
      const xCounts = [0, 0, 0, 0, 0, 0];
      const pCounts = [0, 0, 0, 0, 0, 0];
      for (let f = 0; f < 6; f++) {
        for (const [r, c] of [[1, 1], [1, 3], [3, 1], [3, 3]]) {
          xCounts[normalized.stickers[f * 25 + r * 5 + c]]++;
        }
        for (const [r, c] of [[1, 2], [2, 1], [2, 3], [3, 2]]) {
          pCounts[normalized.stickers[f * 25 + r * 5 + c]]++;
        }
      }
      for (let c = 0; c < 6; c++) {
        if (xCounts[c] !== 4 || pCounts[c] !== 4) {
          return { valid: false, reason: `5x5 center orbit color ${c} mismatch` };
        }
      }
    }

    const wingSlots = getWingEdgeFacelets(normalized.size as 4 | 5);
    const solvedWings = createSolvedCube(normalized.puzzle);
    const expectedSet = new Set<string>();
    const actualSet = new Set<string>();
    for (const [a, b] of wingSlots) {
      expectedSet.add(`${solvedWings.stickers[a]},${solvedWings.stickers[b]}`);
      const key = `${normalized.stickers[a]},${normalized.stickers[b]}`;
      if (actualSet.has(key)) {
        return { valid: false, reason: `Duplicate wing edge (${key})` };
      }
      actualSet.add(key);
    }
    for (const k of actualSet) {
      if (!expectedSet.has(k)) {
        return { valid: false, reason: `Impossible wing edge (${k})` };
      }
    }
  }

  return { valid: true };
}
