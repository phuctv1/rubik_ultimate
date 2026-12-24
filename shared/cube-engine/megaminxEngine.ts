import { MEGAMINX_FACE_INDEX, MEGAMINX_FACE_NAMES } from '../constants/colors';
import { CubeState, MegaminxMoveMeta, ParsedMove } from '../types/cube';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface MegaminxStickerGeom {
  index: number;
  face: number;
  kind: 'center' | 'edge' | 'corner';
  localIdx: number; // 0 for center, 0..4 for edge/corner
  normal: Vec3;
  centroid: Vec3;
  /** 3D vertices of the sticker polygon (slightly inset for plastic gap) */
  vertices: Vec3[];
}

export interface MegaminxFaceGeom {
  face: number;
  name: string;
  normal: Vec3;
  uAxis: Vec3;
  vAxis: Vec3;
  /** 5 outer pentagon vertices in CCW order around +normal */
  outerVertices: Vec3[];
  /** 5 neighbor face indices corresponding to outer edge k (V_k -> V_{k+1}) */
  neighbors: number[];
}

const SQRT5 = Math.sqrt(5);
const COS_ALPHA = 1 / SQRT5;
const SIN_ALPHA = 2 / SQRT5;
const APOTHEM = (SQRT5 - 1) / 2; // 1 / phi ≈ 0.618034
const PENT_RADIUS = APOTHEM / Math.cos(Math.PI / 5); // ≈ 0.763932
const PHI = (1 + SQRT5) / 2;
const INNER_RATIO = 0.46;

function vec(x: number, y: number, z: number): Vec3 {
  return { x, y, z };
}
function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}
function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}
function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function normalize(a: Vec3): Vec3 {
  const len = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}
function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

/** Rodrigues' rotation formula: rotate `p` around unit `axis` by `angleRad` */
export function rotateAroundAxis(p: Vec3, axis: Vec3, angleRad: number): Vec3 {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const kxp = cross(axis, p);
  const kdp = dot(axis, p);
  return {
    x: p.x * c + kxp.x * s + axis.x * kdp * (1 - c),
    y: p.y * c + kxp.y * s + axis.y * kdp * (1 - c),
    z: p.z * c + kxp.z * s + axis.z * kdp * (1 - c),
  };
}

// 12 Unit Face Normals matching MEGAMINX_FACE_NAMES:
// 0:U, 1:F, 2:R, 3:BR, 4:BL, 5:L, 6:DR, 7:DBR, 8:B, 9:DBL, 10:DL, 11:D
const FACE_NORMALS: Vec3[] = (() => {
  const list: Vec3[] = [];
  list.push(vec(0, 1, 0)); // 0: U
  for (let k = 0; k < 5; k++) {
    const psi = (k * 2 * Math.PI) / 5;
    list.push(normalize(vec(SIN_ALPHA * Math.sin(psi), COS_ALPHA, SIN_ALPHA * Math.cos(psi))));
  }
  for (let k = 0; k < 5; k++) {
    const psi = ((k * 2 + 1) * Math.PI) / 5;
    list.push(normalize(vec(SIN_ALPHA * Math.sin(psi), -COS_ALPHA, SIN_ALPHA * Math.cos(psi))));
  }
  list.push(vec(0, -1, 0)); // 11: D
  return list;
})();

function insetPolygon(pts: Vec3[], gapRatio = 0.08): Vec3[] {
  const c = pts.reduce((acc, p) => add(acc, p), vec(0, 0, 0));
  const center = scale(c, 1 / pts.length);
  return pts.map((p) => lerp(p, center, gapRatio));
}

function polyCentroid(pts: Vec3[]): Vec3 {
  const c = pts.reduce((acc, p) => add(acc, p), vec(0, 0, 0));
  return scale(c, 1 / pts.length);
}

let cachedMegaminxGeom: {
  faces: MegaminxFaceGeom[];
  stickers: MegaminxStickerGeom[];
  permCache: Map<string, Uint16Array>;
  shallowThreshold: number;
} | null = null;

function ensureGeom() {
  if (cachedMegaminxGeom) return cachedMegaminxGeom;

  const faces: MegaminxFaceGeom[] = [];
  const stickers: MegaminxStickerGeom[] = [];

  const uParam = (1 - INNER_RATIO) / (1 + 1 / (PHI * PHI));

  for (let f = 0; f < 12; f++) {
    const n = FACE_NORMALS[f];
    // Find the 5 neighbor faces (dot product ≈ 1/sqrt(5) ≈ 0.4472)
    const neighborIndices: number[] = [];
    for (let g = 0; g < 12; g++) {
      if (g !== f && dot(n, FACE_NORMALS[g]) > 0.35) {
        neighborIndices.push(g);
      }
    }

    // Build orthonormal basis (uAxis, vAxis, n)
    const ref = Math.abs(n.y) < 0.9 ? vec(0, 1, 0) : vec(0, 0, 1);
    const uAxis = normalize(cross(ref, n));
    const vAxis = normalize(cross(n, uAxis));

    // Order neighbors CCW around +n
    neighborIndices.sort((a, b) => {
      const da = sub(FACE_NORMALS[a], scale(n, dot(FACE_NORMALS[a], n)));
      const db = sub(FACE_NORMALS[b], scale(n, dot(FACE_NORMALS[b], n)));
      const angA = Math.atan2(dot(da, vAxis), dot(da, uAxis));
      const angB = Math.atan2(dot(db, vAxis), dot(db, uAxis));
      return angA - angB;
    });

    // Compute edge midpoints M_k and outer vertices V_k between neighbor k-1 and k
    // Edge k sits along neighborIndices[k] direction!
    const edgeDirs = neighborIndices.map((g) => {
      const proj = sub(FACE_NORMALS[g], scale(n, dot(FACE_NORMALS[g], n)));
      return normalize(proj);
    });

    const outerVertices: Vec3[] = [];
    for (let k = 0; k < 5; k++) {
      // Vertex V_k is between edge (k-1) and edge k
      const dirA = edgeDirs[(k + 4) % 5];
      const dirB = edgeDirs[k];
      const bisector = normalize(add(dirA, dirB));
      outerVertices.push(add(n, scale(bisector, PENT_RADIUS)));
    }

    faces.push({
      face: f,
      name: MEGAMINX_FACE_NAMES[f],
      normal: n,
      uAxis,
      vAxis,
      outerVertices,
      neighbors: neighborIndices,
    });

    // Inner center pentagon vertices C_k
    const innerVertices = outerVertices.map((v) => lerp(n, v, INNER_RATIO));

    // Edge cut points P_{k,0} and P_{k,1} along outer edge k (V_k -> V_{k+1})
    const edgeStarts = outerVertices.map((v, k) =>
      lerp(v, outerVertices[(k + 1) % 5], uParam)
    );
    const edgeEnds = outerVertices.map((v, k) =>
      lerp(v, outerVertices[(k + 1) % 5], 1 - uParam)
    );

    const baseIdx = f * 11;
    // 0: Center sticker
    const cPoly = insetPolygon(innerVertices, 0.08);
    stickers.push({
      index: baseIdx,
      face: f,
      kind: 'center',
      localIdx: 0,
      normal: n,
      centroid: polyCentroid(cPoly),
      vertices: cPoly,
    });

    // 1..5: 5 Edge stickers
    for (let k = 0; k < 5; k++) {
      const raw = [
        innerVertices[k],
        edgeStarts[k],
        edgeEnds[k],
        innerVertices[(k + 1) % 5],
      ];
      const poly = insetPolygon(raw, 0.09);
      stickers.push({
        index: baseIdx + 1 + k,
        face: f,
        kind: 'edge',
        localIdx: k,
        normal: n,
        centroid: polyCentroid(poly),
        vertices: poly,
      });
    }

    // 6..10: 5 Corner stickers (at V_k)
    for (let k = 0; k < 5; k++) {
      const raw = [
        outerVertices[k],
        edgeStarts[k],
        innerVertices[k],
        edgeEnds[(k + 4) % 5],
      ];
      const poly = insetPolygon(raw, 0.09);
      stickers.push({
        index: baseIdx + 6 + k,
        face: f,
        kind: 'corner',
        localIdx: k,
        normal: n,
        centroid: polyCentroid(poly),
        vertices: poly,
      });
    }
  }

  // Verify shallow threshold:
  // On face f, all 11 stickers have dot(centroid, n_f) === 1.0.
  // On neighbor g, its touching edge + 2 corners have dot(centroid, n_f) > 0.65,
  // while non-touching stickers on g have dot(centroid, n_f) < 0.50!
  const shallowThreshold = 0.60;

  cachedMegaminxGeom = {
    faces,
    stickers,
    permCache: new Map(),
    shallowThreshold,
  };
  return cachedMegaminxGeom;
}

export function getMegaminxFaces(): MegaminxFaceGeom[] {
  return ensureGeom().faces;
}

export function getMegaminxStickers(): MegaminxStickerGeom[] {
  return ensureGeom().stickers;
}

export function createSolvedMegaminx(): CubeState {
  const stickers = new Uint8Array(132);
  for (let f = 0; f < 12; f++) {
    stickers.fill(f, f * 11, (f + 1) * 11);
  }
  return { size: 11, puzzle: 'megaminx', stickers };
}

export function isMegaminxSolved(state: CubeState): boolean {
  if (state.stickers.length !== 132) return false;
  const seen = new Set<number>();
  for (let f = 0; f < 12; f++) {
    const start = f * 11;
    const c = state.stickers[start];
    if (seen.has(c)) return false;
    seen.add(c);
    for (let i = 1; i < 11; i++) {
      if (state.stickers[start + i] !== c) return false;
    }
  }
  return true;
}

/**
 * Determines whether a sticker belongs to the rotating piece set of a Megaminx move.
 * Crucial: all stickers of a cubie (edge or corner) move together!
 * - Shallow turn on face `f`: any sticker with dot(centroid, n_f) > shallowThreshold.
 * - Deep cut (`R++` / `D++`): complement of the opposite face's shallow layer!
 *   Specifically: `oppFace` for D (11) is U (0), `oppFace` for R (2) is DBL (9).
 *   Every sticker with dot(centroid, n_opp) < shallowThreshold moves around n_face!
 */
export function doesStickerMoveInMegaminxMove(
  sticker: MegaminxStickerGeom,
  meta: MegaminxMoveMeta
): boolean {
  if (meta.isRotation) return true;
  const faces = ensureGeom().faces;
  const thresh = ensureGeom().shallowThreshold;

  if (!meta.isDeepCut) {
    return dot(sticker.centroid, faces[meta.face].normal) > thresh;
  }
  // Deep cut: everything EXCEPT the opposite face's shallow layer
  // Find opposite face (dot < -0.9)
  const n = faces[meta.face].normal;
  let oppFace = 0;
  for (let g = 0; g < 12; g++) {
    if (dot(n, faces[g].normal) < -0.9) {
      oppFace = g;
      break;
    }
  }
  return dot(sticker.centroid, faces[oppFace].normal) < thresh;
}

export function getMegaminxMovePermutation(meta: MegaminxMoveMeta): Uint16Array {
  const key = `${meta.face}:${meta.ccwTurns}:${meta.isDeepCut ? 1 : 0}:${meta.isRotation ? 1 : 0}`;
  const geom = ensureGeom();
  const cached = geom.permCache.get(key);
  if (cached) return cached;

  const perm = new Uint16Array(132);
  for (let i = 0; i < 132; i++) perm[i] = i;

  const axis = geom.faces[meta.face].normal;
  const angle = meta.ccwTurns * ((2 * Math.PI) / 5);

  for (let oldIdx = 0; oldIdx < 132; oldIdx++) {
    const st = geom.stickers[oldIdx];
    if (!doesStickerMoveInMegaminxMove(st, meta)) continue;

    const rPos = rotateAroundAxis(st.centroid, axis, angle);
    const rNorm = rotateAroundAxis(st.normal, axis, angle);

    let bestIdx = -1;
    let bestDist = Infinity;
    for (let j = 0; j < 132; j++) {
      const cand = geom.stickers[j];
      if (dot(rNorm, cand.normal) < 0.9) continue;
      const d =
        (rPos.x - cand.centroid.x) ** 2 +
        (rPos.y - cand.centroid.y) ** 2 +
        (rPos.z - cand.centroid.z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = j;
      }
    }

    if (bestIdx === -1 || bestDist > 0.05) {
      throw new Error(`Megaminx sticker rotation lookup failed for face=${meta.face}`);
    }
    perm[bestIdx] = oldIdx;
  }

  geom.permCache.set(key, perm);
  return perm;
}

export function parseMegaminxMove(rawToken: string): ParsedMove {
  const token = rawToken.trim();
  if (!token) throw new Error('Empty Megaminx move');

  // WCA Pochmann deep cuts: R++, R--, D++, D--
  if (token === 'R++' || token === 'R--' || token === 'D++' || token === 'D--') {
    const faceName = token[0]; // 'R' or 'D'
    const face = MEGAMINX_FACE_INDEX[faceName];
    const isPlus = token.endsWith('++');
    // Looking down -normal (CW): ++ is +2 CW (i.e. -2 around +normal -> ccwTurns = 3), -- is -2 CW (+2 around +normal -> ccwTurns = 2)
    const signedTurns = isPlus ? -2 : 2;
    const ccwTurns = (isPlus ? 3 : 2) as 2 | 3;
    return {
      notation: token,
      axis: 'y',
      layers: [],
      signedTurns,
      ccwTurns: 1,
      isRotation: false,
      isWide: true,
      isSlice: false,
      megaminx: {
        face,
        ccwTurns,
        signedTurns,
        isDeepCut: true,
        isRotation: false,
      },
    };
  }

  // Whole-puzzle rotations around U/R/F axes (y/x/z or [U]/[R]/[F])
  const rotMatch = token.match(/^\[([A-Z]+)\](['2]{1,2})?$/) || token.match(/^([xyz])(['2]{1,2})?$/);
  if (rotMatch) {
    const [, rawFace, suffix = ''] = rotMatch;
    const faceMap: Record<string, number> = {
      y: MEGAMINX_FACE_INDEX.U,
      x: MEGAMINX_FACE_INDEX.R,
      z: MEGAMINX_FACE_INDEX.F,
    };
    const face = faceMap[rawFace] ?? MEGAMINX_FACE_INDEX[rawFace];
    if (face === undefined) throw new Error(`Invalid Megaminx rotation "${token}"`);
    const cwSteps = suffix === "'" ? -1 : suffix === '2' ? 2 : suffix === "2'" ? -2 : 1;
    const signedTurns = -cwSteps;
    const ccwTurns = (((signedTurns % 5) + 5) % 5) as 1 | 2 | 3 | 4;
    return {
      notation: token,
      axis: 'y',
      layers: [],
      signedTurns,
      ccwTurns: 1,
      isRotation: true,
      isWide: false,
      isSlice: false,
      megaminx: {
        face,
        ccwTurns,
        signedTurns,
        isDeepCut: false,
        isRotation: true,
      },
    };
  }

  // Standard 12-face moves: U, F, R, BR, BL, L, DR, DBR, B, DBL, DL, D + suffix (' | 2 | 2')
  const match = token.match(/^(DBR|DBL|BR|BL|DR|DL|U|F|R|L|B|D)(['2]{1,2})?$/);
  if (!match) {
    throw new Error(`Invalid Megaminx move notation "${token}"`);
  }
  const [, faceName, suffix = ''] = match;
  const face = MEGAMINX_FACE_INDEX[faceName];
  let cwSteps = 1;
  if (suffix === "'") cwSteps = -1;
  else if (suffix === '2') cwSteps = 2;
  else if (suffix === "2'") cwSteps = -2;
  else if (suffix !== '') throw new Error(`Invalid Megaminx modifier "${suffix}"`);

  const signedTurns = -cwSteps; // CW looking at face = negative right-hand rotation around +normal
  const ccwTurns = (((signedTurns % 5) + 5) % 5) as 1 | 2 | 3 | 4;

  return {
    notation: `${faceName}${suffix}`,
    axis: 'y',
    layers: [],
    signedTurns,
    ccwTurns: 1,
    isRotation: false,
    isWide: false,
    isSlice: false,
    megaminx: {
      face,
      ccwTurns,
      signedTurns,
      isDeepCut: false,
      isRotation: false,
    },
  };
}

export function invertMegaminxNotation(token: string): string {
  const t = token.trim();
  if (t.endsWith('++')) return t.slice(0, -2) + '--';
  if (t.endsWith('--')) return t.slice(0, -2) + '++';
  if (t.endsWith("2'")) return t.slice(0, -1);
  if (t.endsWith('2')) return `${t}'`;
  if (t.endsWith("'")) return t.slice(0, -1);
  return `${t}'`;
}

export function validateMegaminxState(state: CubeState): { valid: boolean; reason?: string } {
  if (state.stickers.length !== 132) {
    return { valid: false, reason: 'Megaminx requires 132 stickers' };
  }
  const counts = new Array(12).fill(0);
  for (let i = 0; i < 132; i++) {
    const c = state.stickers[i];
    if (c > 11) return { valid: false, reason: `Invalid Megaminx color ${c}` };
    counts[c]++;
  }
  for (let c = 0; c < 12; c++) {
    if (counts[c] !== 11) {
      return { valid: false, reason: `Color ${c} appears ${counts[c]} times instead of 11` };
    }
  }
  // Check 12 centers are unique
  const centerSet = new Set<number>();
  for (let f = 0; f < 12; f++) {
    const c = state.stickers[f * 11];
    if (centerSet.has(c)) return { valid: false, reason: 'Duplicate Megaminx center color' };
    centerSet.add(c);
  }
  return { valid: true };
}
