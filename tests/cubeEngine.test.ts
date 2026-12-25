import { describe, it, expect } from 'vitest';
import {
  applyMove,
  applyMoves,
  createSolvedCube,
  cubeStatesEqual,
  generateLevelScramble,
  generateMoveScramble,
  invertSequence,
  isSolved,
  isSolvedCanonical,
  notationFromAxisLayer,
  parseMove,
  parseMoves,
  PuzzleType,
  ScrambleLevel,
  validateCubeState,
} from '@client/cube-engine';

describe('Timer scramble levels', () => {
  it('creates valid, progressively longer scrambles for all five puzzle types', () => {
    const expectedLengths: Record<PuzzleType, [number, number, number]> = {
      '2x2': [7, 9, 11],
      '3x3': [12, 16, 20],
      '4x4': [20, 32, 42],
      '5x5': [30, 45, 60],
      megaminx: [33, 44, 55],
    };
    const levels: ScrambleLevel[] = ['easy', 'medium', 'hard'];

    for (const puzzle of Object.keys(expectedLengths) as PuzzleType[]) {
      const solved = createSolvedCube(puzzle);
      const scrambles = levels.map((level, index) => {
        const scramble = generateLevelScramble(puzzle, level);
        expect(scramble.trim().split(/\s+/)).toHaveLength(expectedLengths[puzzle][index]);
        expect(validateCubeState(applyMoves(solved, scramble)).valid).toBe(true);
        return scramble;
      });

      expect(scrambles[0]).not.toBe(scrambles[1]);
      expect(scrambles[1]).not.toBe(scrambles[2]);
    }

    for (const puzzle of ['4x4', '5x5'] as PuzzleType[]) {
      expect(generateLevelScramble(puzzle, 'easy')).not.toMatch(/\bw\b/);
    }
  });
});

describe('Cube State Engine & Move Engine (2x2, 3x3, 4x4)', () => {
  it('initializes solved cubes with valid state', () => {
    for (const puzzle of ['2x2', '3x3', '4x4'] as PuzzleType[]) {
      const cube = createSolvedCube(puzzle);
      expect(isSolved(cube)).toBe(true);
      expect(isSolvedCanonical(cube)).toBe(true);
      expect(validateCubeState(cube).valid).toBe(true);
    }
  });

  it('enforces 2x2 outer-only move restrictions', () => {
    expect(() => parseMove('2x2', 'Rw')).toThrow();
    expect(() => parseMove('2x2', 'M')).toThrow();
    expect(() => parseMove('2x2', '2R')).toThrow();
    expect(parseMove('2x2', 'R').layers).toEqual([1]);
    expect(parseMove('2x2', 'L').layers).toEqual([0]);
  });

  it('4-fold repetition returns every move to solved state on 2x2, 3x3, 4x4', () => {
    const moves2 = ['U', "U'", 'U2', 'R', "R'", 'R2', 'F', "F'", 'F2', 'D', 'L', 'B', 'x', 'y', 'z'];
    const moves3 = [...moves2, 'Rw', 'Uw', 'Lw', 'Dw', 'Fw', 'Bw', 'M', "M'", 'M2', 'E', 'S'];
    const moves4 = [...moves2, 'Rw', 'Uw', 'Lw', 'Dw', 'Fw', 'Bw', '2R', "2R'", '2R2', '2U', '2F', '2L', '2D', '2B'];

    const cases: [PuzzleType, string[]][] = [
      ['2x2', moves2],
      ['3x3', moves3],
      ['4x4', moves4],
    ];

    for (const [puzzle, list] of cases) {
      const solved = createSolvedCube(puzzle);
      for (const m of list) {
        let cur = solved;
        for (let i = 0; i < 4; i++) {
          cur = applyMove(cur, m);
          expect(validateCubeState(cur).valid).toBe(true);
        }
        expect(cubeStatesEqual(cur, solved)).toBe(true);
      }
    }
  });

  it('satisfies standard 3x3 identities (sexy move order 6, slice equivalences, wide equivalences)', () => {
    const solved = createSolvedCube('3x3');

    // (R U R' U')^6 = I
    let cur = solved;
    for (let i = 0; i < 6; i++) {
      cur = applyMoves(cur, "R U R' U'");
    }
    expect(cubeStatesEqual(cur, solved)).toBe(true);

    // Rw = L x, Uw = D y, Fw = B z
    expect(cubeStatesEqual(applyMove(solved, 'Rw'), applyMoves(solved, 'L x'))).toBe(true);
    expect(cubeStatesEqual(applyMove(solved, 'Uw'), applyMoves(solved, 'D y'))).toBe(true);
    expect(cubeStatesEqual(applyMove(solved, 'Fw'), applyMoves(solved, 'B z'))).toBe(true);

    // M = L' R x', E = D' U y', S = F' B z
    expect(cubeStatesEqual(applyMove(solved, 'M'), applyMoves(solved, "R L' x'"))).toBe(true);
    expect(cubeStatesEqual(applyMove(solved, 'E'), applyMoves(solved, "U D' y'"))).toBe(true);
    expect(cubeStatesEqual(applyMove(solved, 'S'), applyMoves(solved, "F' B z"))).toBe(true);
  });

  it('Test F: Apply random moves -> Apply inverse moves -> Original state (2x2, 3x3, 4x4)', () => {
    for (const puzzle of ['2x2', '3x3', '4x4'] as PuzzleType[]) {
      const solved = createSolvedCube(puzzle);
      for (let trial = 0; trial < 20; trial++) {
        const scramble = generateMoveScramble(puzzle, 30);
        const scrambled = applyMoves(solved, scramble);
        expect(validateCubeState(scrambled).valid).toBe(true);
        const inv = invertSequence(scramble);
        const restored = applyMoves(scrambled, inv);
        expect(cubeStatesEqual(restored, solved)).toBe(true);
      }
    }
  });

  it('detects invalid/corrupted states (corner twist, edge flip, parity mismatch)', () => {
    // 2x2 twisted corner
    const bad2 = createSolvedCube('2x2');
    const c0 = bad2.stickers[3]; // U3 (URF U)
    const c1 = bad2.stickers[4]; // R0 (URF R)
    const c2 = bad2.stickers[8]; // F0 (URF F)
    bad2.stickers[3] = c2;
    bad2.stickers[4] = c0;
    bad2.stickers[8] = c1;
    expect(validateCubeState(bad2).valid).toBe(false);

    // 3x3 single edge flip
    const bad3 = createSolvedCube('3x3');
    const tmp = bad3.stickers[7]; // U7 (UF U)
    bad3.stickers[7] = bad3.stickers[19]; // F1 (UF F)
    bad3.stickers[19] = tmp;
    expect(validateCubeState(bad3).valid).toBe(false);

    // 3x3 two-corner swap without edge swap (parity error)
    const bad3Parity = createSolvedCube('3x3');
    // Swap URF and UFL corners cleanly
    const urf = [bad3Parity.stickers[8], bad3Parity.stickers[9], bad3Parity.stickers[20]];
    bad3Parity.stickers[8] = bad3Parity.stickers[6];
    bad3Parity.stickers[9] = bad3Parity.stickers[18];
    bad3Parity.stickers[20] = bad3Parity.stickers[38];
    bad3Parity.stickers[6] = urf[0];
    bad3Parity.stickers[18] = urf[1];
    bad3Parity.stickers[38] = urf[2];
    expect(validateCubeState(bad3Parity).valid).toBe(false);
  });

  it('maps 3D drag axis/layer/direction back to valid canonical notation', () => {
    expect(notationFromAxisLayer('3x3', 'x', [2], -1)).toBe('R');
    expect(notationFromAxisLayer('3x3', 'x', [2], 1)).toBe("R'");
    expect(notationFromAxisLayer('3x3', 'x', [1], 1)).toBe('M');
    expect(notationFromAxisLayer('4x4', 'x', [2, 3], -1)).toBe('Rw');
    expect(notationFromAxisLayer('4x4', 'x', [2], -1)).toBe('2R');
    expect(notationFromAxisLayer('5x5', 'x', [2], 1)).toBe('M');
    expect(notationFromAxisLayer('5x5', 'x', [2, 3, 4], -1)).toBe('3Rw');
    expect(parseMoves('4x4', "Rw U2 2R'").length).toBe(3);
    expect(parseMoves('5x5', "3Rw U2 2R' M2").length).toBe(4);
  });

  it('supports 5x5 and Megaminx solved init, N-fold identities, Test F inverse, and corruption detection', () => {
    // 5x5 4-fold & Test F
    const s5 = createSolvedCube('5x5');
    expect(isSolved(s5)).toBe(true);
    expect(validateCubeState(s5).valid).toBe(true);
    for (const m of ['U', 'R', 'Rw', '3Rw', '2R', 'M', 'E', 'S', 'x', 'y', 'z']) {
      let cur = s5;
      for (let i = 0; i < 4; i++) {
        cur = applyMove(cur, m);
        expect(validateCubeState(cur).valid).toBe(true);
      }
      expect(cubeStatesEqual(cur, s5)).toBe(true);
    }
    for (let trial = 0; trial < 10; trial++) {
      const scr = generateMoveScramble('5x5', 35);
      const scrambled = applyMoves(s5, scr);
      expect(validateCubeState(scrambled).valid).toBe(true);
      expect(cubeStatesEqual(applyMoves(scrambled, invertSequence(scr, '5x5')), s5)).toBe(true);
    }

    // Megaminx 5-fold, Pochmann deep cuts & Test F
    const sm = createSolvedCube('megaminx');
    expect(isSolved(sm)).toBe(true);
    expect(validateCubeState(sm).valid).toBe(true);
    for (const m of ['U', 'F', 'R', 'BR', 'BL', 'L', 'DR', 'DBR', 'B', 'DBL', 'DL', 'D', 'R++', 'D--']) {
      let cur = sm;
      for (let i = 0; i < 5; i++) {
        cur = applyMove(cur, m);
        expect(validateCubeState(cur).valid).toBe(true);
      }
      expect(cubeStatesEqual(cur, sm)).toBe(true);
    }
    for (let trial = 0; trial < 10; trial++) {
      const scr = generateMoveScramble('megaminx', 44);
      const scrambled = applyMoves(sm, scr);
      expect(validateCubeState(scrambled).valid).toBe(true);
      expect(cubeStatesEqual(applyMoves(scrambled, invertSequence(scr, 'megaminx')), sm)).toBe(true);
    }

    // Corrupted 5x5 edge sticker & corrupted Megaminx color count
    const bad5 = createSolvedCube('5x5');
    [bad5.stickers[0], bad5.stickers[25]] = [bad5.stickers[25], bad5.stickers[0]];
    expect(validateCubeState(bad5).valid).toBe(false);

    const badMega = createSolvedCube('megaminx');
    badMega.stickers[1] = 11;
    expect(validateCubeState(badMega).valid).toBe(false);
  });
});
