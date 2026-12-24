import { applyMoves, CubeState, getStickerGeometry, simplifyMoves, SolutionPhase } from '../../cube-engine';
import { areCentersSolved5x5 } from './centers5x5';

export interface EdgeSlot5x5 {
  name: string;
  w0: [number, number]; // high-side wing (y=3 on E-slice, x=2 on UF, etc.)
  m: [number, number];  // middle edge (midge)
  w1: [number, number]; // low-side wing (y=1 on E-slice)
}

const EDGE_DEFS_5X5: {
  name: string;
  faceA: [number, number, number];
  faceB: [number, number, number];
  c0: [number, number, number];
  cm: [number, number, number];
  c1: [number, number, number];
}[] = [
  // E-slice (0..3) — w0 is at y=3 (moved by 2U), w1 is at y=1 (moved by 2D)
  { name: 'FR', faceA: [0, 0, 1], faceB: [1, 0, 0], c0: [4, 3, 4], cm: [4, 2, 4], c1: [4, 1, 4] },
  { name: 'FL', faceA: [0, 0, 1], faceB: [-1, 0, 0], c0: [0, 3, 4], cm: [0, 2, 4], c1: [0, 1, 4] },
  { name: 'BL', faceA: [0, 0, -1], faceB: [-1, 0, 0], c0: [0, 3, 0], cm: [0, 2, 0], c1: [0, 1, 0] },
  { name: 'BR', faceA: [0, 0, -1], faceB: [1, 0, 0], c0: [4, 3, 0], cm: [4, 2, 0], c1: [4, 1, 0] },
  // U-layer (4..7)
  { name: 'UF', faceA: [0, 1, 0], faceB: [0, 0, 1], c0: [1, 4, 4], cm: [2, 4, 4], c1: [3, 4, 4] },
  { name: 'UR', faceA: [0, 1, 0], faceB: [1, 0, 0], c0: [4, 4, 3], cm: [4, 4, 2], c1: [4, 4, 1] },
  { name: 'UB', faceA: [0, 1, 0], faceB: [0, 0, -1], c0: [1, 4, 0], cm: [2, 4, 0], c1: [3, 4, 0] },
  { name: 'UL', faceA: [0, 1, 0], faceB: [-1, 0, 0], c0: [0, 4, 3], cm: [0, 4, 2], c1: [0, 4, 1] },
  // D-layer (8..11)
  { name: 'DF', faceA: [0, -1, 0], faceB: [0, 0, 1], c0: [1, 0, 4], cm: [2, 0, 4], c1: [3, 0, 4] },
  { name: 'DR', faceA: [0, -1, 0], faceB: [1, 0, 0], c0: [4, 0, 3], cm: [4, 0, 2], c1: [4, 0, 1] },
  { name: 'DB', faceA: [0, -1, 0], faceB: [0, 0, -1], c0: [1, 0, 0], cm: [2, 0, 0], c1: [3, 0, 0] },
  { name: 'DL', faceA: [0, -1, 0], faceB: [-1, 0, 0], c0: [0, 0, 3], cm: [0, 0, 2], c1: [0, 0, 1] },
];

export const EDGE_SLOTS_5X5: EdgeSlot5x5[] = (() => {
  const geom = getStickerGeometry(5);
  const findSticker = (c: [number, number, number], n: [number, number, number]) => {
    const idx = geom.findIndex(
      (g) =>
        g.x === c[0] &&
        g.y === c[1] &&
        g.z === c[2] &&
        g.nx === n[0] &&
        g.ny === n[1] &&
        g.nz === n[2]
    );
    if (idx === -1) throw new Error(`Missing 5x5 edge sticker at (${c.join(',')})`);
    return idx;
  };
  return EDGE_DEFS_5X5.map((d) => ({
    name: d.name,
    w0: [findSticker(d.c0, d.faceA), findSticker(d.c0, d.faceB)],
    m: [findSticker(d.cm, d.faceA), findSticker(d.cm, d.faceB)],
    w1: [findSticker(d.c1, d.faceA), findSticker(d.c1, d.faceB)],
  }));
})();

export function isEdgeSlotPaired5x5(s: CubeState, slotIdx: number): boolean {
  const sl = EDGE_SLOTS_5X5[slotIdx];
  return (
    s.stickers[sl.w0[0]] === s.stickers[sl.m[0]] &&
    s.stickers[sl.w0[1]] === s.stickers[sl.m[1]] &&
    s.stickers[sl.w1[0]] === s.stickers[sl.m[0]] &&
    s.stickers[sl.w1[1]] === s.stickers[sl.m[1]]
  );
}

/** Counts how many of the 24 wing cubies match their slot's midge in exact orientation */
export function countMatchedWings5x5(s: CubeState): number {
  let count = 0;
  for (let i = 0; i < 12; i++) {
    const sl = EDGE_SLOTS_5X5[i];
    if (s.stickers[sl.w0[0]] === s.stickers[sl.m[0]] && s.stickers[sl.w0[1]] === s.stickers[sl.m[1]]) {
      count++;
    }
    if (s.stickers[sl.w1[0]] === s.stickers[sl.m[0]] && s.stickers[sl.w1[1]] === s.stickers[sl.m[1]]) {
      count++;
    }
  }
  return count;
}

export function countPairedEdges5x5(s: CubeState): number {
  let c = 0;
  for (let i = 0; i < 12; i++) if (isEdgeSlotPaired5x5(s, i)) c++;
  return c;
}

export function areAllEdgesPaired5x5(s: CubeState): boolean {
  return countPairedEdges5x5(s) === 12;
}

const OUTER_MOVES = [
  'U', "U'", 'U2', 'D', "D'", 'D2',
  'R', "R'", 'R2', 'L', "L'", 'L2',
  'F', "F'", 'F2', 'B', "B'", 'B2',
];

let cachedOuterSlotPerm5: number[][] | null = null;
function getOuterSlotPerm5(): number[][] {
  if (cachedOuterSlotPerm5) return cachedOuterSlotPerm5;
  const base = new Uint8Array(150);
  for (let s = 0; s < 12; s++) {
    base[EDGE_SLOTS_5X5[s].m[0]] = s + 10;
  }
  cachedOuterSlotPerm5 = OUTER_MOVES.map((m) => {
    const after = applyMoves({ size: 5, puzzle: '5x5', stickers: base }, [m]);
    const map = new Array(12);
    for (let newS = 0; newS < 12; newS++) {
      const sl = EDGE_SLOTS_5X5[newS];
      const tag = after.stickers[sl.m[0]] >= 10 ? after.stickers[sl.m[0]] : after.stickers[sl.m[1]];
      map[tag - 10] = newS;
    }
    return map;
  });
  return cachedOuterSlotPerm5;
}

function findOuterMovesToTargetSlot(
  sourceSlot: number,
  targetSlot: number,
  forbiddenSlots: number[]
): string[] {
  if (sourceSlot === targetSlot) return [];
  const perm = getOuterSlotPerm5();
  const keyOf = (pos: number, forb: number[]) => `${pos}:${forb.join(',')}`;
  const visited = new Set<string>([keyOf(sourceSlot, forbiddenSlots)]);
  const queue: { pos: number; forb: number[]; moves: string[] }[] = [
    { pos: sourceSlot, forb: [...forbiddenSlots], moves: [] },
  ];

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (cur.moves.length >= 5) continue;
    for (let mi = 0; mi < OUTER_MOVES.length; mi++) {
      const nPos = perm[mi][cur.pos];
      const nForb = cur.forb.map((f) => perm[mi][f]);
      if (nForb.some((v, idx) => v !== forbiddenSlots[idx])) continue;
      const nextMoves = [...cur.moves, OUTER_MOVES[mi]];
      if (nPos === targetSlot) return nextMoves;
      const k = keyOf(nPos, nForb);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ pos: nPos, forb: nForb, moves: nextMoves });
      }
    }
  }
  return [];
}

function wingsBelong(a: [number, number], b: [number, number]): boolean {
  return (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);
}

function getPair(s: CubeState, idx: [number, number]): [number, number] {
  return [s.stickers[idx[0]], s.stickers[idx[1]]];
}

const FLIP_FR = ['R', 'U', "R'", 'F', "R'", "F'", 'R'];
const FLIP_FL = ["L'", "U'", 'L', "F'", 'L', 'F', "L'"];
const PURE_5X5_WING_PARITY = [
  '2R2', 'B2', 'U2', '2L', 'U2', "2R'", 'U2', '2R', 'U2', 'F2', '2R', 'F2', "2L'", 'B2', '2R2',
];

/**
 * Pairs all 12 5x5 edge treadles (midge + 2 wings) while keeping all 6 centers solved.
 * Resolves 5x5 single-edge wing-flip parity automatically when encountered.
 */
export function solve5x5Edges(inputState: CubeState): {
  moves: string[];
  stateAfter: CubeState;
  phases: SolutionPhase[];
  wingParityFixed: boolean;
} {
  if (areAllEdgesPaired5x5(inputState)) {
    return { moves: [], stateAfter: inputState, phases: [], wingParityFixed: false };
  }

  let cur = inputState;
  const phases: SolutionPhase[] = [];
  const mainMoves: string[] = [];
  let wingParityFixed = false;

  // Phase 1: Freeslice / Slice-Insert-Slice until >= 10 edges are paired (or <= 4 unmatched wings)
  let guard = 0;
  while (countPairedEdges5x5(cur) < 10 && guard < 45) {
    guard++;
    const matchedBefore = countMatchedWings5x5(cur);
    const pairedBefore = countPairedEdges5x5(cur);

    const unpaired: number[] = [];
    for (let i = 0; i < 12; i++) if (!isEdgeSlotPaired5x5(cur, i)) unpaired.push(i);
    if (unpaired.length === 0) break;

    const preFlips = [[], FLIP_FR, FLIP_FL];
    const slicePairs: [string, string][] = [
      ['2U', "2U'"],
      ["2U'", '2U'],
      ['2D', "2D'"],
      ["2D'", '2D'],
      ['2U2', '2U2'],
      ['2D2', '2D2'],
    ];
    const frInserts = [
      ['R', 'U', "R'"],
      ['R', "U'", "R'"],
      ['U', 'R', 'U', "R'"],
      ['U', 'R', "U'", "R'"],
      ["U'", 'R', 'U', "R'"],
      ["U'", 'R', "U'", "R'"],
      ['U2', 'R', 'U2', "R'"],
      ['U2', 'R', 'U', "R'"],
      ['U2', 'R', "U'", "R'"],
    ];
    const flInserts = [
      ["L'", 'U', 'L'],
      ["L'", "U'", 'L'],
      ['U', "L'", 'U', 'L'],
      ['U', "L'", "U'", 'L'],
      ["U'", "L'", 'U', 'L'],
      ["U'", "L'", "U'", 'L'],
      ['U2', "L'", 'U2', 'L'],
      ['U2', "L'", 'U', 'L'],
      ['U2', "L'", "U'", 'L'],
    ];

    // Rank matching (slotA -> FL, partnerSlotB -> FR) pairs by shortest setup
    const pairs: { toFL: string[]; toFR: string[]; cost: number }[] = [];
    for (const a of unpaired) {
      const toFL = findOuterMovesToTargetSlot(a, 1, []);
      const afterA = toFL.length ? applyMoves(cur, toFL) : cur;
      const targetMidge = getPair(afterA, EDGE_SLOTS_5X5[1].m);
      for (let s = 0; s < 12; s++) {
        if (s === 1) continue;
        const sl = EDGE_SLOTS_5X5[s];
        const mCol = getPair(afterA, sl.m);
        const w0 = getPair(afterA, sl.w0);
        const w1 = getPair(afterA, sl.w1);
        const w0Ok = w0[0] === mCol[0] && w0[1] === mCol[1];
        const w1Ok = w1[0] === mCol[0] && w1[1] === mCol[1];
        if ((!w0Ok && wingsBelong(targetMidge, w0)) || (!w1Ok && wingsBelong(targetMidge, w1))) {
          const toFR = s === 0 ? [] : findOuterMovesToTargetSlot(s, 0, [1]);
          pairs.push({ toFL, toFR, cost: toFL.length + toFR.length });
        }
      }
    }
    pairs.sort((x, y) => x.cost - y.cost);

    let bestCand: { seq: string[]; state: CubeState; score: number } | null = null;
    const topPairs = pairs.slice(0, 4);

    for (const pair of topPairs) {
      const setup = [...pair.toFL, ...pair.toFR];
      let sBase = setup.length ? applyMoves(cur, setup) : cur;

      // Put an unpaired slot at UR (5) if UR is already paired
      if (isEdgeSlotPaired5x5(sBase, 5)) {
        let bufferSlot = -1;
        for (let s = 0; s < 12; s++) {
          if (s !== 0 && s !== 1 && !isEdgeSlotPaired5x5(sBase, s)) {
            bufferSlot = s;
            break;
          }
        }
        if (bufferSlot !== -1) {
          const toUR = findOuterMovesToTargetSlot(bufferSlot, 5, [0, 1]);
          if (toUR.length > 0) {
            sBase = applyMoves(sBase, toUR);
            setup.push(...toUR);
          }
        }
      }

      for (const pre of preFlips) {
        const sPre = pre.length ? applyMoves(sBase, pre) : sBase;
        for (const [sl, invSl] of slicePairs) {
          const sSl = applyMoves(sPre, [sl]);
          for (const ins of [...flInserts, ...frInserts]) {
            const cand = applyMoves(sSl, [...ins, invSl]);
            if (!areCentersSolved5x5(cand)) continue;
            if (countPairedEdges5x5(cand) < pairedBefore) continue;
            const gained = countMatchedWings5x5(cand) - matchedBefore;
            if (gained > 0) {
              const fullSeq = simplifyMoves('5x5', [...setup, ...pre, sl, ...ins, invSl]);
              const costPerWing = fullSeq.length / gained;
              if (!bestCand || costPerWing < bestCand.score) {
                bestCand = { seq: fullSeq, state: cand, score: costPerWing };
              }
            }
          }
        }
      }
    }

    if (bestCand) {
      cur = bestCand.state;
      mainMoves.push(...bestCand.seq);
    } else {
      const toFL = findOuterMovesToTargetSlot(unpaired[0], 1, []);
      const sTmp = toFL.length ? applyMoves(cur, toFL) : cur;
      let second = -1;
      for (let s = 0; s < 12; s++) if (s !== 1 && !isEdgeSlotPaired5x5(sTmp, s)) { second = s; break; }
      const toFR = second > 0 ? findOuterMovesToTargetSlot(second, 0, [1]) : [];
      const seq = [...toFL, ...toFR, "2U'", 'R', 'U', "R'", '2U'];
      cur = applyMoves(cur, seq);
      mainMoves.push(...seq);
    }
  }

  if (mainMoves.length > 0) {
    phases.push({
      name: '5×5 Edge Pairing',
      description: 'Pair edge wings onto midges using shortest 2U/2D slice-insert-slice',
      moves: simplifyMoves('5x5', mainMoves),
    });
  }

  // Phase 2: Last Two Edges (L2E) & Single-Edge Wing Flip Parity
  let l2eGuard = 0;
  while (!areAllEdgesPaired5x5(cur) && l2eGuard < 8) {
    l2eGuard++;
    const unpaired: number[] = [];
    for (let i = 0; i < 12; i++) if (!isEdgeSlotPaired5x5(cur, i)) unpaired.push(i);

    if (unpaired.length === 1) {
      // Single edge has flipped wings around its midge! Bring to UF (4) and apply pure wing parity
      const toUF = findOuterMovesToTargetSlot(unpaired[0], 4, []);
      const seq = [...toUF, ...PURE_5X5_WING_PARITY];
      cur = applyMoves(cur, seq);
      wingParityFixed = true;
      phases.push({
        name: '5×5 Edge Wing Parity',
        description: 'Flip swapped wing pair on last edge without disturbing midge or centers',
        moves: seq,
        caseName: '5×5 Wing Parity',
      });
      continue;
    }

    // Two unpaired edges: bring them to FL (1) and FR (0)
    const setup: string[] = [];
    const m1 = findOuterMovesToTargetSlot(unpaired[0], 1, []);
    if (m1.length > 0) {
      cur = applyMoves(cur, m1);
      setup.push(...m1);
    }
    let other = -1;
    for (let i = 0; i < 12; i++) {
      if (i !== 1 && !isEdgeSlotPaired5x5(cur, i)) {
        other = i;
        break;
      }
    }
    if (other !== -1 && other !== 0) {
      const m2 = findOuterMovesToTargetSlot(other, 0, [1]);
      if (m2.length > 0) {
        cur = applyMoves(cur, m2);
        setup.push(...m2);
      }
    }

    // Try single-slice and double-slice commutators on FL/FR
    const matchedBefore = countMatchedWings5x5(cur);
    const slicePairs: [string[], string[]][] = [
      [['2U'], ["2U'"]],
      [["2U'"], ['2U']],
      [['2D'], ["2D'"]],
      [["2D'"], ['2D']],
      [['2U', "2D'"], ['2D', "2U'"]],
      [["2U'", '2D'], ["2D'", '2U']],
    ];
    const preOpts = [[], FLIP_FR, FLIP_FL];
    const flipOpts = [FLIP_FR, FLIP_FL];

    let solvedL2E = false;
    let bestProgress: { seq: string[]; state: CubeState; score: number } | null = null;

    l2eLoop: for (const pre of preOpts) {
      const sPre = pre.length ? applyMoves(cur, pre) : cur;
      for (const [sl, invSl] of slicePairs) {
        for (const fl of flipOpts) {
          const cand = applyMoves(sPre, [...sl, ...fl, ...invSl]);
          if (!areCentersSolved5x5(cand)) continue;
          const mCount = countMatchedWings5x5(cand);
          if (areAllEdgesPaired5x5(cand)) {
            const full = [...setup, ...pre, ...sl, ...fl, ...invSl];
            cur = cand;
            phases.push({
              name: '5×5 Last Two Edges (L2E)',
              description: 'Resolve final two edges with slice-flip-slice commutator',
              moves: full,
            });
            solvedL2E = true;
            break l2eLoop;
          }
          if (mCount > matchedBefore && (!bestProgress || mCount > bestProgress.score)) {
            bestProgress = {
              seq: [...setup, ...pre, ...sl, ...fl, ...invSl],
              state: cand,
              score: mCount,
            };
          }
        }
      }
    }

    if (!solvedL2E) {
      if (bestProgress) {
        cur = bestProgress.state;
        phases.push({
          name: '5×5 L2E Step',
          description: 'Pair partial wings on final edges',
          moves: bestProgress.seq,
        });
      } else {
        // Apply pure parity on one of the two edges to change wing parity if needed, then retry
        const toUF = findOuterMovesToTargetSlot(0, 4, []);
        const seq = [...setup, ...toUF, ...PURE_5X5_WING_PARITY];
        cur = applyMoves(cur, [...toUF, ...PURE_5X5_WING_PARITY]);
        wingParityFixed = true;
        phases.push({
          name: '5×5 Wing Parity Adjustment',
          description: 'Flip wing pair on UF to align remaining edge parity',
          moves: seq,
          caseName: '5×5 Wing Parity',
        });
      }
    }
  }

  return {
    moves: phases.flatMap((p) => p.moves),
    stateAfter: cur,
    phases,
    wingParityFixed,
  };
}
