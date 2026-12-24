export type PuzzleType = '2x2' | '3x3' | '4x4' | '5x5' | 'megaminx';

export type FaceName = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';
export type FaceIndex = 0 | 1 | 2 | 3 | 4 | 5;
export type Axis = 'x' | 'y' | 'z';

export interface CubeState {
  /** For NxN cubes: 2, 3, 4, or 5. For Megaminx: 11 (stickers per face across 12 faces = 132). */
  size: number;
  puzzle: PuzzleType;
  /**
   * Flat array of face stickers.
   * - NxN: 6 * size * size (U=0, R=1, F=2, D=3, L=4, B=5).
   * - Megaminx: 12 * 11 = 132 (faces 0..11, each [center, 5 edges, 5 corners]).
   */
  stickers: Uint8Array;
}

export interface MegaminxMoveMeta {
  /** Cut axis face index (0..11) */
  face: number;
  /** Number of 72-deg CCW turns around face normal (1..4) */
  ccwTurns: 1 | 2 | 3 | 4;
  /** Signed 72-deg turns around face normal for 3D animation (+CCW / -CW) */
  signedTurns: number;
  /** True for WCA Pochmann deep cuts (R++, R--, D++, D--) */
  isDeepCut: boolean;
  /** True for whole-puzzle dodecahedron rotation */
  isRotation: boolean;
}

export interface ParsedMove {
  /** Normalized notation e.g. "R", "R'", "R2", "Rw", "2R'", "3Rw", "M'", "R++", "D--" */
  notation: string;
  /** Axis of rotation in Three.js right-handed space (for NxN) */
  axis: Axis;
  /** Layer indices along axis (0 = negative side L/D/B, size-1 = positive side R/U/F) */
  layers: number[];
  /** Signed quarter turns around +axis (e.g. R = -1, L = +1, R' = +1, R2 = -2) */
  signedTurns: number;
  /** Positive count of 90-deg turns mod 4 (1, 2, or 3) for NxN state permutation */
  ccwTurns: 1 | 2 | 3;
  isRotation: boolean;
  isWide: boolean;
  isSlice: boolean;
  megaminx?: MegaminxMoveMeta;
}

export interface ScrambleRecord {
  id: string;
  puzzle: PuzzleType;
  scramble: string;
  createdAt: number;
}
