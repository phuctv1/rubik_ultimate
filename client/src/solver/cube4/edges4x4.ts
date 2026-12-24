import { applyMoves, CubeState, getStickerGeometry, SolutionPhase } from '../../cube-engine';
import { areCentersSolved4x4 } from './centers4x4';

// 12 edge slots on 4x4, each with two wing facelet pairs w0, w1
// derived directly from exact 3D cubie coordinates in cubeEngine.
export interface EdgeSlot4x4 {
  name: string;
  w0: [number, number];
  w1: [number, number];
}

const EDGE_DEFS: {
  name: string;
  faceA: [number, number, number]; // normal of primary face
  faceB: [number, number, number]; // normal of secondary face
  c0: [number, number, number]; // (x, y, z) of wing 0
  c1: [number, number, number]; // (x, y, z) of wing 1
}[] = [
  // E-slice (0..3)
  { name: 'FR', faceA: [0, 0, 1], faceB: [1, 0, 0], c0: [3, 2, 3], c1: [3, 1, 3] },
  { name: 'FL', faceA: [0, 0, 1], faceB: [-1, 0, 0], c0: [0, 2, 3], c1: [0, 1, 3] },
  { name: 'BL', faceA: [0, 0, -1], faceB: [-1, 0, 0], c0: [0, 2, 0], c1: [0, 1, 0] },
  { name: 'BR', faceA: [0, 0, -1], faceB: [1, 0, 0], c0: [3, 2, 0], c1: [3, 1, 0] },
  // U-layer (4..7)
  { name: 'UF', faceA: [0, 1, 0], faceB: [0, 0, 1], c0: [1, 3, 3], c1: [2, 3, 3] },
  { name: 'UR', faceA: [0, 1, 0], faceB: [1, 0, 0], c0: [3, 3, 2], c1: [3, 3, 1] },
  { name: 'UB', faceA: [0, 1, 0], faceB: [0, 0, -1], c0: [1, 3, 0], c1: [2, 3, 0] },
  { name: 'UL', faceA: [0, 1, 0], faceB: [-1, 0, 0], c0: [0, 3, 2], c1: [0, 3, 1] },
  // D-layer (8..11)
  { name: 'DF', faceA: [0, -1, 0], faceB: [0, 0, 1], c0: [1, 0, 3], c1: [2, 0, 3] },
  { name: 'DR', faceA: [0, -1, 0], faceB: [1, 0, 0], c0: [3, 0, 2], c1: [3, 0, 1] },
  { name: 'DB', faceA: [0, -1, 0], faceB: [0, 0, -1], c0: [1, 0, 0], c1: [2, 0, 0] },
  { name: 'DL', faceA: [0, -1, 0], faceB: [-1, 0, 0], c0: [0, 0, 2], c1: [0, 0, 1] },
];

export const EDGE_SLOTS_4X4: EdgeSlot4x4[] = (() => {
  const geom = getStickerGeometry(4);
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
    if (idx === -1) throw new Error(`Missing 4x4 wing sticker at (${c.join(',')}) n=(${n.join(',')})`);
    return idx;
  };
  return EDGE_DEFS.map((d) => ({
    name: d.name,
    w0: [findSticker(d.c0, d.faceA), findSticker(d.c0, d.faceB)],
    w1: [findSticker(d.c1, d.faceA), findSticker(d.c1, d.faceB)],
  }));
})();

export function isEdgeSlotPaired(s: CubeState, slotIdx: number): boolean {
  const slot = EDGE_SLOTS_4X4[slotIdx];
  return (
    s.stickers[slot.w0[0]] === s.stickers[slot.w1[0]] &&
    s.stickers[slot.w0[1]] === s.stickers[slot.w1[1]]
  );
}

export function countPairedEdges(s: CubeState): number {
  let c = 0;
  for (let i = 0; i < 12; i++) {
    if (isEdgeSlotPaired(s, i)) c++;
  }
  return c;
}

export function areAllEdgesPaired(s: CubeState): boolean {
  return countPairedEdges(s) === 12;
}

function getWingColors(s: CubeState, w: [number, number]): [number, number] {
  return [s.stickers[w[0]], s.stickers[w[1]]];
}

function wingsBelongTogether(a: [number, number], b: [number, number]): boolean {
  return (a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0]);
}

/**
 * Finds a short outer-move sequence (<U, D, R, L, F, B>) to move a specific unpaired edge slot
 * to a target slot without breaking centers or unpairing already-paired edges.
 * Wait: outer moves NEVER break centers and NEVER unpair any already-paired edge!
 */
const OUTER_MOVES = ['U', "U'", 'U2', 'D', "D'", 'D2', 'R', "R'", 'R2', 'L', "L'", 'L2', 'F', "F'", 'F2', 'B', "B'", 'B2'];

function findOuterMovesToTargetSlot(
  sourceSlot: number,
  targetSlot: number,
  forbiddenSlots: number[]
): string[] {
  if (sourceSlot === targetSlot) return [];
  // Track a single edge slot's movement under outer moves via BFS (12 slots max -> depth <= 3!)
  // We avoid touching forbiddenSlots if we want, OR track all 12 slots!
  // Actually tracking just (curSlot, forbiddenMask) via a quick BFS over 12 slots:
  const solvedSlots = new Array(12).fill(0).map((_, i) => i);
  void solvedSlots;

  // Build slot permutation under OUTER_MOVES once
  const perm = getOuterSlotPerm();
  // State = position of `sourceSlot` + positions of `forbiddenSlots`?
  // Wait: if we just want `sourceSlot` -> `targetSlot` while keeping `forbiddenSlots` unchanged:
  // Note: during `solveEdges`, we only need to keep `FL` or `FR` fixed when moving a 2nd/3rd slot!
  const keyOf = (pos: number, forb: number[]) => `${pos}:${forb.join(',')}`;
  const startKey = keyOf(sourceSlot, forbiddenSlots);
  const visited = new Set<string>([startKey]);
  const queue: { pos: number; forb: number[]; moves: string[] }[] = [
    { pos: sourceSlot, forb: [...forbiddenSlots], moves: [] },
  ];

  for (let i = 0; i < queue.length; i++) {
    const cur = queue[i];
    if (cur.moves.length >= 5) continue;
    for (let mi = 0; mi < OUTER_MOVES.length; mi++) {
      const nPos = perm[mi][cur.pos];
      const nForb = cur.forb.map((f) => perm[mi][f]);
      const movedForbidden = nForb.some((v, idx) => v !== forbiddenSlots[idx]);
      if (movedForbidden) continue; // Keep forbidden slots untouched!
      const nextMoves = [...cur.moves, OUTER_MOVES[mi]];
      if (nPos === targetSlot) return nextMoves;
      const k = keyOf(nPos, nForb);
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ pos: nPos, forb: nForb, moves: nextMoves });
      }
    }
  }

  // Fallback without forbidden constraint if ever blocked
  const vis2 = new Set<number>([sourceSlot]);
  const q2: { pos: number; moves: string[] }[] = [{ pos: sourceSlot, moves: [] }];
  for (let i = 0; i < q2.length; i++) {
    const cur = q2[i];
    for (let mi = 0; mi < OUTER_MOVES.length; mi++) {
      const nPos = perm[mi][cur.pos];
      const nextMoves = [...cur.moves, OUTER_MOVES[mi]];
      if (nPos === targetSlot) return nextMoves;
      if (!vis2.has(nPos)) {
        vis2.add(nPos);
        q2.push({ pos: nPos, moves: nextMoves });
      }
    }
  }
  return [];
}

let cachedOuterSlotPerm: number[][] | null = null;
function getOuterSlotPerm(): number[][] {
  if (cachedOuterSlotPerm) return cachedOuterSlotPerm;
  // Tag each of the 12 slots with unique color pair? Even simpler: tag each slot's w0[0] with `slotIdx + 10`
  const base = new Uint8Array(96);
  for (let s = 0; s < 12; s++) {
    base[EDGE_SLOTS_4X4[s].w0[0]] = s + 10;
    base[EDGE_SLOTS_4X4[s].w1[0]] = s + 10;
  }
  cachedOuterSlotPerm = OUTER_MOVES.map((m) => {
    const after = applyMoves({ size: 4, puzzle: '4x4', stickers: base }, [m]);
    // perm[oldSlot] = newSlot
    const map = new Array(12);
    for (let newS = 0; newS < 12; newS++) {
      const tag = after.stickers[EDGE_SLOTS_4X4[newS].w0[0]];
      const oldS = tag >= 10 ? tag - 10 : after.stickers[EDGE_SLOTS_4X4[newS].w0[1]] - 10;
      map[oldS] = newS;
    }
    return map;
  });
  return cachedOuterSlotPerm;
}

const FLIP_FR = ["R", "U", "R'", "F", "R'", "F'", "R"];
const FLIP_FL = ["L'", "U'", "L", "F'", "L", "F", "L'"];

/**
 * Pairs all 12 4x4 edges while preserving all 6 centers.
 * Supports slice-insert-slice (3-2-3 style) + Last Two Edges + single-edge parity swap if needed.
 */
export function solve4x4Edges(inputState: CubeState): {
  moves: string[];
  stateAfter: CubeState;
  phases: SolutionPhase[];
} {
  if (areAllEdgesPaired(inputState)) {
    return { moves: [], stateAfter: inputState, phases: [] };
  }

  let cur = inputState;
  const phases: SolutionPhase[] = [];
  const mainPairMoves: string[] = [];

  let guard = 0;
  while (countPairedEdges(cur) < 10 && guard < 30) {
    guard++;
    const pairedBefore = countPairedEdges(cur);

    const unpairedSlots: number[] = [];
    for (let i = 0; i < 12; i++) {
      if (!isEdgeSlotPaired(cur, i)) unpairedSlots.push(i);
    }

    // Rank all matching (slotA, slotB) pairs by minimal setup distance to (FL=1, FR=0)
    const pairs: { a: number; b: number; setupCost: number; toFL: string[]; toFR: string[] }[] = [];
    for (const a of unpairedSlots) {
      const targetWing = getWingColors(cur, EDGE_SLOTS_4X4[a].w0);
      const toFL = findOuterMovesToTargetSlot(a, 1, []);
      for (const b of unpairedSlots) {
        if (b === a) continue;
        const slotB = EDGE_SLOTS_4X4[b];
        if (
          wingsBelongTogether(targetWing, getWingColors(cur, slotB.w0)) ||
          wingsBelongTogether(targetWing, getWingColors(cur, slotB.w1))
        ) {
          // Simpler: apply toFL conceptually or track slot b through toFL
          const afterA = toFL.length > 0 ? applyMoves(cur, toFL) : cur;
          // Find where b's wings went on afterA (quick scan among unpaired slots != 1)
          const bCols0 = getWingColors(cur, slotB.w0);
          let bNow = b;
          if (toFL.length > 0) {
            for (let s = 0; s < 12; s++) {
              if (s === 1 || isEdgeSlotPaired(afterA, s)) continue;
              const slS = EDGE_SLOTS_4X4[s];
              if (
                wingsBelongTogether(bCols0, getWingColors(afterA, slS.w0)) ||
                wingsBelongTogether(bCols0, getWingColors(afterA, slS.w1))
              ) {
                bNow = s;
                break;
              }
            }
          }
          const toFR = bNow === 0 ? [] : findOuterMovesToTargetSlot(bNow, 0, [1]);
          pairs.push({ a, b, setupCost: toFL.length + toFR.length, toFL, toFR });
        }
      }
    }

    pairs.sort((x, y) => x.setupCost - y.setupCost);

    const preFlips = [[], FLIP_FR];
    const slicePairs: [string, string][] = [
      ['2U', "2U'"],
      ["2U'", '2U'],
      ['2D', "2D'"],
      ["2D'", '2D'],
    ];
    const frInserts = [
      ['R', 'U', "R'"],
      ['R', "U'", "R'"],
      ['U', 'R', "U'", "R'"],
      ["U'", 'R', 'U', "R'"],
      ['U2', 'R', 'U', "R'"],
      ['U2', 'R', "U'", "R'"],
    ];
    const flInserts = [
      ["L'", 'U', 'L'],
      ["L'", "U'", 'L'],
      ['U', "L'", "U'", 'L'],
      ["U'", "L'", 'U', 'L'],
      ['U2', "L'", 'U', 'L'],
      ['U2', "L'", "U'", 'L'],
    ];

    let bestCandidate: { seq: string[]; state: CubeState; score: number } | null = null;
    const topPairs = pairs.slice(0, 4);

    for (const pair of topPairs) {
      let sBase = cur;
      const setup: string[] = [...pair.toFL, ...pair.toFR];
      if (setup.length > 0) sBase = applyMoves(sBase, setup);

      // Put a 3rd unpaired slot at UR (5) if UR is currently paired
      if (isEdgeSlotPaired(sBase, 5)) {
        let bufferSlot = -1;
        for (let s = 0; s < 12; s++) {
          if (s !== 0 && s !== 1 && !isEdgeSlotPaired(sBase, s)) {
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
          const frPaired = isEdgeSlotPaired(sSl, 0);
          const flPaired = isEdgeSlotPaired(sSl, 1);
          if (!frPaired && !flPaired) continue;

          const candidates = frPaired ? frInserts : flInserts;
          for (const ins of candidates) {
            const cand = applyMoves(sSl, [...ins, invSl]);
            if (!areCentersSolved4x4(cand)) continue;
            const gained = countPairedEdges(cand) - pairedBefore;
            if (gained <= 0) continue;
            const fullSeq = [...setup, ...pre, sl, ...ins, invSl];
            const costPerEdge = fullSeq.length / gained;
            if (!bestCandidate || costPerEdge < bestCandidate.score) {
              bestCandidate = { seq: fullSeq, state: cand, score: costPerEdge };
            }
          }
        }
      }
    }

    if (bestCandidate) {
      cur = bestCandidate.state;
      mainPairMoves.push(...bestCandidate.seq);
    } else {
      // Flipped pair in-place or edge fallback
      const firstUnpaired = unpairedSlots[0];
      const toFL = findOuterMovesToTargetSlot(firstUnpaired, 1, []);
      let sTmp = toFL.length > 0 ? applyMoves(cur, toFL) : cur;
      let secondUnpaired = -1;
      for (let s = 0; s < 12; s++) {
        if (s !== 1 && !isEdgeSlotPaired(sTmp, s)) {
          secondUnpaired = s;
          break;
        }
      }
      const toFR = secondUnpaired !== -1 && secondUnpaired !== 0
        ? findOuterMovesToTargetSlot(secondUnpaired, 0, [1])
        : [];
      const seq = [...toFL, ...toFR, "2U'", 'R', 'U', "R'", '2U'];
      cur = applyMoves(cur, seq);
      mainPairMoves.push(...seq);
    }
  }

  if (mainPairMoves.length > 0) {
    phases.push({
      name: 'Edge Pairing (3-2-3 / Slice-Insert)',
      description: 'Pair edge wings using shortest slice-insert-slice while preserving all 6 centers',
      moves: mainPairMoves,
    });
  }

  // Handle Last Two Edges (10 paired -> 12 paired) or Single Flipped Edge (11 -> 12)
  let l2eGuard = 0;
  while (!areAllEdgesPaired(cur) && l2eGuard < 4) {
    l2eGuard++;
    const paired = countPairedEdges(cur);
    if (paired === 11) {
      // Single edge has swapped wings! Bring it to UF (slot 4) and apply pure wing flip (OLL parity)
      let badSlot = 0;
      for (let i = 0; i < 12; i++) {
        if (!isEdgeSlotPaired(cur, i)) {
          badSlot = i;
          break;
        }
      }
      const toUF = findOuterMovesToTargetSlot(badSlot, 4, []);
      const pureFlip = ['2R2', 'B2', 'U2', '2L', 'U2', "2R'", 'U2', '2R', 'U2', 'F2', '2R', 'F2', "2L'", 'B2', '2R2'];
      const seq = [...toUF, ...pureFlip];
      cur = applyMoves(cur, seq);
      phases.push({
        name: 'Single Edge Wing Swap',
        description: 'Flip single swapped wing pair at UF',
        moves: seq,
      });
      break;
    }

    // Paired === 10: Move the 2 unpaired slots to FL (1) and FR (0)
    const rem: number[] = [];
    for (let i = 0; i < 12; i++) {
      if (!isEdgeSlotPaired(cur, i)) rem.push(i);
    }
    const setupMoves: string[] = [];
    if (rem.length >= 2) {
      const m1 = findOuterMovesToTargetSlot(rem[0], 1, []);
      if (m1.length > 0) {
        cur = applyMoves(cur, m1);
        setupMoves.push(...m1);
      }
      // Find the other unpaired slot now
      let other = -1;
      for (let i = 0; i < 12; i++) {
        if (i !== 1 && !isEdgeSlotPaired(cur, i)) {
          other = i;
          break;
        }
      }
      if (other !== -1 && other !== 0) {
        const m2 = findOuterMovesToTargetSlot(other, 0, [1]);
        if (m2.length > 0) {
          cur = applyMoves(cur, m2);
          setupMoves.push(...m2);
        }
      }
    }

    // Solve Last Two Edges with slice-flip-slice
    let solvedL2E = false;
    const preOpts = [[], FLIP_FR, FLIP_FL];
    const slices: [string, string][] = [
      ['Uw', "Uw'"],
      ["Uw'", 'Uw'],
      ['2U', "2U'"],
      ["2U'", '2U'],
    ];
    l2eSearch: for (const pre of preOpts) {
      const sPre = pre.length ? applyMoves(cur, pre) : cur;
      for (const [sl, invSl] of slices) {
        const cand = applyMoves(sPre, [sl, ...FLIP_FR, invSl]);
        if (areCentersSolved4x4(cand) && areAllEdgesPaired(cand)) {
          const full = [...setupMoves, ...pre, sl, ...FLIP_FR, invSl];
          cur = cand;
          phases.push({
            name: 'Last Two Edges (L2E)',
            description: 'Pair final two edge pairs with slice-flip-slice',
            moves: full,
          });
          solvedL2E = true;
          break l2eSearch;
        }
      }
    }

    if (!solvedL2E) {
      // Fallback: if L2E needed slice+flip on FL
      const seq = [...setupMoves, 'Uw', ...FLIP_FL, "Uw'"];
      cur = applyMoves(cur, ['Uw', ...FLIP_FL, "Uw'"]);
      phases.push({ name: 'Last Two Edges', description: 'Pair remaining edges', moves: seq });
    }
  }

  return {
    moves: phases.flatMap((p) => p.moves),
    stateAfter: cur,
    phases,
  };
}
