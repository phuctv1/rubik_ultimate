import { MEGAMINX_FACE_NAMES } from '../../../../shared/constants/colors';
import {
  applyMoves,
  CubeState,
  getMegaminxFaces,
  getMegaminxMovePermutation,
  getMegaminxStickers,
  isSolved,
  parseMegaminxMove,
  simplifyMoves,
  SolutionPhase,
} from '../../cube-engine';

interface PieceSlot {
  type: 'E' | 'C';
  name: string;
  idx: number[]; // sorted canonical sticker indices
  y: number;
}

interface CompiledMacro {
  tokens: string[];
  perm: Uint16Array;
}

interface MegaminxTables {
  slots: PieceSlot[]; // 40 non-U slots sorted bottom-to-top
  uEdgeSlots: PieceSlot[]; // 5 U-edges
  uCornerSlots: PieceSlot[]; // 5 U-corners
  slotMacros: CompiledMacro[][]; // For each of 40 non-U slots: lock-preserving macros sorted shortest-first
  safeTurns: CompiledMacro[][]; // Single face turns preserving slots[0..k-1]
  rotMacros: CompiledMacro[]; // Generators for canonical center alignment
  eoMacros: CompiledMacro[];
  epMacros: CompiledMacro[];
  cpMacros: CompiledMacro[];
  coMacros: CompiledMacro[];
}

const invToken = (t: string): string => {
  if (t.endsWith("2'")) return t.slice(0, -1);
  if (t.endsWith('2')) return `${t}'`;
  if (t.endsWith("'")) return t.slice(0, -1);
  return `${t}'`;
};

function composePerm(toks: string[], permByTok: Map<string, Uint16Array>): Uint16Array {
  const cur = new Uint16Array(132);
  for (let i = 0; i < 132; i++) cur[i] = i;
  for (const t of toks) {
    const pm = permByTok.get(t);
    if (!pm) throw new Error(`Unknown Megaminx token in macro: ${t}`);
    const nxt = new Uint16Array(132);
    for (let i = 0; i < 132; i++) nxt[i] = cur[pm[i]];
    cur.set(nxt);
  }
  return cur;
}

function applyPermToArray(arr: Uint8Array, perm: Uint16Array): Uint8Array {
  const out = new Uint8Array(132);
  for (let i = 0; i < 132; i++) out[i] = arr[perm[i]];
  return out;
}

function pieceMatchesSlot(stickers: Uint8Array, slotIdx: number[]): boolean {
  for (const idx of slotIdx) {
    const expectedColor = Math.floor(idx / 11);
    if (stickers[idx] !== expectedColor) return false;
  }
  return true;
}

let cachedTables: MegaminxTables | null = null;

function getTables(): MegaminxTables {
  if (cachedTables) return cachedTables;

  const st = getMegaminxStickers();
  const faces = getMegaminxFaces();
  const vKey = (p: { x: number; y: number; z: number }) =>
    `${Math.round(p.x * 100)},${Math.round(p.y * 100)},${Math.round(p.z * 100)}`;

  // Extract 30 edge slots
  const usedE = new Set<number>();
  const edges: PieceSlot[] = [];
  for (let i = 0; i < 132; i++) {
    if (st[i].kind !== 'edge' || usedE.has(i)) continue;
    let bj = -1;
    let bd = 9;
    for (let j = i + 1; j < 132; j++) {
      if (st[j].kind !== 'edge') continue;
      const d =
        (st[i].centroid.x - st[j].centroid.x) ** 2 +
        (st[i].centroid.y - st[j].centroid.y) ** 2 +
        (st[i].centroid.z - st[j].centroid.z) ** 2;
      if (d < bd) {
        bd = d;
        bj = j;
      }
    }
    usedE.add(i);
    usedE.add(bj);
    const idx = [i, bj].sort((a, b) => a - b);
    edges.push({
      type: 'E',
      idx,
      y: (st[i].centroid.y + st[bj].centroid.y) / 2,
      name: `${MEGAMINX_FACE_NAMES[st[idx[0]].face]}-${MEGAMINX_FACE_NAMES[st[idx[1]].face]}`,
    });
  }

  // Extract 20 corner slots
  const cMap = new Map<string, number[]>();
  for (let i = 0; i < 132; i++) {
    if (st[i].kind !== 'corner') continue;
    const k = vKey(faces[st[i].face].outerVertices[st[i].localIdx]);
    if (!cMap.has(k)) cMap.set(k, []);
    cMap.get(k)!.push(i);
  }
  const corners: PieceSlot[] = Array.from(cMap.values()).map((idx) => {
    idx.sort((a, b) => a - b);
    return {
      type: 'C',
      idx,
      y: idx.reduce((a, b) => a + st[b].centroid.y, 0) / 3,
      name: idx.map((x) => MEGAMINX_FACE_NAMES[st[x].face]).join('-'),
    };
  });

  edges.sort((a, b) => a.y - b.y);
  corners.sort((a, b) => a.y - b.y);

  // Ordered bottom-to-top layers:
  // 0..4: D-Star edges, 5..9: Lower edges, 10..14: D-Corners, 15..19: Lower-Mid Corners,
  // 20..29: Equator Zigzag edges, 30..34: Upper-Mid Corners, 35..39: Upper-Mid edges
  const slots: PieceSlot[] = [
    ...edges.slice(0, 5),
    ...edges.slice(5, 10),
    ...corners.slice(0, 5),
    ...corners.slice(5, 10),
    ...edges.slice(10, 20),
    ...corners.slice(10, 15),
    ...edges.slice(20, 25),
  ];
  const uEdgeSlots = edges.slice(25, 30);
  const uCornerSlots = corners.slice(15, 20);

  // Single face turns
  const allFaceTurns = MEGAMINX_FACE_NAMES.flatMap((f) => [f, `${f}'`, `${f}2`, `${f}2'`]);
  const permByTok = new Map<string, Uint16Array>();
  const faceOfTok = new Map<string, number>();
  for (const t of allFaceTurns) {
    const p = parseMegaminxMove(t);
    permByTok.set(t, getMegaminxMovePermutation(p.megaminx!));
    faceOfTok.set(t, p.megaminx!.face);
  }

  // Rotation tokens (72° and 144°) for canonical center orientation in <=2 moves
  const rotTokens = [
    '[U]', "[U]'", '[U]2', "[U]2'",
    '[F]', "[F]'", '[F]2', "[F]2'",
    '[R]', "[R]'", '[R]2', "[R]2'",
    '[L]', "[L]'", '[L]2', "[L]2'",
  ];
  const rotMacros: CompiledMacro[] = rotTokens.map((t) => {
    const p = parseMegaminxMove(t);
    const pm = getMegaminxMovePermutation(p.megaminx!);
    permByTok.set(t, pm);
    return { tokens: [t], perm: pm };
  });

  // F2L edge insert templates across the 5 upper-face pairs
  const upperRing = [1, 2, 3, 4, 5]; // F, R, BR, BL, L
  const uEdgeInsertTemplates: [string, string][][] = [
    [['U', ''], ['R', ''], ['U', "'"], ['R', "'"], ['U', "'"], ['F', "'"], ['U', ''], ['F', '']],
    [['U', "'"], ['L', "'"], ['U', ''], ['L', ''], ['U', ''], ['F', ''], ['U', "'"], ['F', "'"]],
    [['R', ''], ['U', "'"], ['R', "'"], ['U', "'"], ['F', "'"], ['U', ''], ['F', '']],
    [['L', "'"], ['U', ''], ['L', ''], ['U', ''], ['F', ''], ['U', "'"], ['F', "'"]],
  ];
  const f2lInserts: string[][] = [];
  for (let ui = 0; ui < 5; ui++) {
    const mapF: Record<string, string> = {
      U: 'U',
      F: MEGAMINX_FACE_NAMES[upperRing[ui]],
      R: MEGAMINX_FACE_NAMES[upperRing[(ui + 1) % 5]],
      L: MEGAMINX_FACE_NAMES[upperRing[(ui + 4) % 5]],
    };
    for (const tm of uEdgeInsertTemplates) {
      f2lInserts.push(tm.map(([f, suf]) => `${mapF[f]}${suf}`));
    }
  }

  const uStickerSet = new Set<number>([
    ...uEdgeSlots.flatMap((e) => e.idx),
    ...uCornerSlots.flatMap((c) => c.idx),
  ]);

  const keepsLocked = (pm: Uint16Array, locked: number[]) => {
    for (let i = 0; i < locked.length; i++) {
      if (pm[locked[i]] !== locked[i]) return false;
    }
    return true;
  };

  // Precompile candidate sequences once to scan quickly per slot
  const oneMoveCands: string[][] = allFaceTurns.map((t) => [t]);
  const threeMoveCands: string[][] = [];
  for (const a of allFaceTurns) {
    const fa = faceOfTok.get(a)!;
    for (const b of allFaceTurns.slice(0, 24)) {
      if (fa === faceOfTok.get(b)!) continue;
      threeMoveCands.push([a, b, invToken(a)]);
    }
  }
  const fiveMoveCands: string[][] = [];
  for (const a of allFaceTurns.slice(24, 44)) {
    const fa = faceOfTok.get(a)!;
    for (const b of allFaceTurns.slice(4, 24)) {
      if (fa === faceOfTok.get(b)!) continue;
      for (const ut of ['U', "U'", 'U2', "U2'"]) {
        fiveMoveCands.push([a, b, ut, invToken(b), invToken(a)]);
      }
    }
  }
  const lowerF2lCands: string[][] = [];
  for (const a of allFaceTurns.slice(24, 44)) {
    for (const ins of f2lInserts) {
      lowerF2lCands.push([a, ...ins, invToken(a)]);
    }
  }

  const allCands = [
    ...oneMoveCands,
    ...threeMoveCands,
    ...f2lInserts,
    ...fiveMoveCands,
    ...lowerF2lCands,
    ...allFaceTurns.slice(4, 24).flatMap((a) => f2lInserts.map((ins) => [a, ...ins, invToken(a)])),
  ]
    .map((tokens) => ({ tokens, perm: composePerm(tokens, permByTok) }))
    .sort((a, b) => a.tokens.length - b.tokens.length);

  const singleTurnMacros: CompiledMacro[] = allFaceTurns.map((t) => ({
    tokens: [t],
    perm: permByTok.get(t)!,
  }));

  const uTurnsForReach: CompiledMacro[] = ['U', "U'", 'U2', "U2'"].map((t) => ({
    tokens: [t],
    perm: permByTok.get(t)!,
  }));

  const computeReach = (sl: PieceSlot, macros: CompiledMacro[]) => {
    const goalK = sl.idx.join(',');
    const vis = new Set<string>([goalK]);
    const q: number[][] = [sl.idx];
    const ops = [...uTurnsForReach, ...macros];
    for (let qi = 0; qi < q.length; qi++) {
      const p = q[qi];
      for (const op of ops) {
        // Step backwards from sl.idx via op: where must piece be BEFORE op to land at p AFTER op?
        const np = p.map((newIdx) => op.perm[newIdx]);
        const nk = np.join(',');
        if (!vis.has(nk)) {
          vis.add(nk);
          q.push(np);
        }
      }
    }
    return vis.size;
  };

  const lockedStickers: number[] = [];
  const slotMacros: CompiledMacro[][] = [];
  const safeTurns: CompiledMacro[][] = [];

  for (let k = 0; k < slots.length; k++) {
    const sl = slots[k];
    safeTurns.push(singleTurnMacros.filter((m) => keepsLocked(m.perm, lockedStickers)));

    const macrosForSlot: CompiledMacro[] = [];
    const targetReach = sl.type === 'E' ? 12 : 18;
    let curReach = 1;

    for (let ci = 0; ci < allCands.length; ci++) {
      const c = allCands[ci];
      if (!keepsLocked(c.perm, lockedStickers)) continue;
      if (!uStickerSet.has(c.perm.indexOf(sl.idx[0]))) continue;

      const testList = [...macrosForSlot, c];
      const nextReach = computeReach(sl, testList);
      if (nextReach > curReach) {
        macrosForSlot.push(c);
        curReach = nextReach;
        if (curReach >= targetReach) break;
      }
    }

    if (curReach < targetReach) {
      throw new Error(
        `Insufficient orientation reachability for Megaminx slot ${k} (${sl.name}): ${curReach}/${targetReach}`
      );
    }
    slotMacros.push(macrosForSlot);
    lockedStickers.push(...sl.idx);
  }

  // Last Layer (U) Tables
  const belowU = Array.from({ length: 132 }, (_, i) => i).filter(
    (i) => st[i].kind !== 'center' && !uStickerSet.has(i)
  );
  const keepsBelowU = (pm: Uint16Array) => {
    for (let i = 0; i < belowU.length; i++) if (pm[belowU[i]] !== belowU[i]) return false;
    return true;
  };
  const keepsUEdges = (pm: Uint16Array) => [1, 2, 3, 4, 5].every((i) => pm[i] === i);

  const uTurns: CompiledMacro[] = ['U', "U'", 'U2', "U2'"].map((t) => ({
    tokens: [t],
    perm: permByTok.get(t)!,
  }));

  const eoMacros: CompiledMacro[] = [...uTurns];
  const epMacros: CompiledMacro[] = [...uTurns];
  const cpMacros: CompiledMacro[] = [];
  const coMacros: CompiledMacro[] = [];

  for (let ui = 0; ui < 5; ui++) {
    const F = MEGAMINX_FACE_NAMES[upperRing[ui]];
    const R = MEGAMINX_FACE_NAMES[upperRing[(ui + 1) % 5]];
    const BL = MEGAMINX_FACE_NAMES[upperRing[(ui + 3) % 5]];
    const DR = MEGAMINX_FACE_NAMES[6 + ui];

    const fr = [F, R, 'U', `${R}'`, "U'", `${F}'`];
    eoMacros.push({ tokens: fr, perm: composePerm(fr, permByTok) });

    const sune = [R, 'U', `${R}'`, 'U', R, "U2'", `${R}'`];
    epMacros.push({ tokens: sune, perm: composePerm(sune, permByTok) });
    const asune = [R, 'U2', `${R}'`, "U'", R, "U'", `${R}'`];
    epMacros.push({ tokens: asune, perm: composePerm(asune, permByTok) });

    for (const seq of [
      [R, "U'", `${BL}'`, 'U', `${R}'`, "U'", BL, 'U'],
      [R, 'U', BL, "U'", `${R}'`, 'U', `${BL}'`, "U'"],
      [`${R}'`, 'U', BL, "U'", R, 'U', `${BL}'`, "U'"],
    ]) {
      const pm = composePerm(seq, permByTok);
      if (keepsBelowU(pm) && keepsUEdges(pm)) {
        cpMacros.push({ tokens: seq, perm: pm });
      }
    }

    const t1 = [`${R}'`, `${DR}'`, R, DR];
    const tw = [...t1, ...t1];
    for (const ut of ['U', "U'", 'U2', "U2'"]) {
      const seq = [...tw, ut, ...tw.map(invToken).reverse(), invToken(ut)];
      const pm = composePerm(seq, permByTok);
      if (keepsBelowU(pm) && keepsUEdges(pm)) {
        coMacros.push({ tokens: seq, perm: pm });
      }
    }
  }

  cachedTables = {
    slots,
    uEdgeSlots,
    uCornerSlots,
    slotMacros,
    safeTurns,
    rotMacros,
    eoMacros,
    epMacros,
    cpMacros,
    coMacros,
  };
  return cachedTables;
}

function orientMegaminxCenters(state: CubeState): { moves: string[]; stateAfter: CubeState } {
  const isCentered = (s: Uint8Array) => {
    for (let f = 0; f < 12; f++) if (s[f * 11] !== f) return false;
    return true;
  };
  if (isCentered(state.stickers)) return { moves: [], stateAfter: state };

  const { rotMacros } = getTables();
  const keyOf = (s: Uint8Array) => Array.from({ length: 12 }, (_, f) => s[f * 11]).join(',');
  const vis = new Set<string>([keyOf(state.stickers)]);
  const queue: { st: Uint8Array; moves: string[] }[] = [{ st: state.stickers, moves: [] }];

  for (let qi = 0; qi < queue.length; qi++) {
    const cur = queue[qi];
    for (const rm of rotMacros) {
      const nxt = applyPermToArray(cur.st, rm.perm);
      const nextMoves = [...cur.moves, ...rm.tokens];
      if (isCentered(nxt)) {
        return { moves: nextMoves, stateAfter: { size: 3, puzzle: 'megaminx', stickers: nxt } };
      }
      const k = keyOf(nxt);
      if (!vis.has(k)) {
        vis.add(k);
        queue.push({ st: nxt, moves: nextMoves });
      }
    }
  }
  throw new Error('Megaminx center orientation failed');
}

function findPiecePosition(
  stickers: Uint8Array,
  targetColors: number[],
  allSlots: PieceSlot[]
): number[] {
  for (const sl of allSlots) {
    if (sl.idx.length !== targetColors.length) continue;
    const cols = sl.idx.map((i) => stickers[i]);
    if (targetColors.every((c) => cols.includes(c))) {
      // Return ordered sticker indices matching `targetColors[j]` at `result[j]`!
      return targetColors.map((c) => sl.idx[cols.indexOf(c)]);
    }
  }
  throw new Error(`Missing Megaminx piece for colors ${targetColors.join(',')}`);
}

export function solveMegaminx(
  inputState: CubeState,
  method: 'lbl' | 'westlund' = 'westlund'
): {
  moves: string[];
  phases: SolutionPhase[];
} {
  if (isSolved(inputState)) {
    return { moves: [], phases: [] };
  }

  const tables = getTables();
  const allSlots = [...tables.slots, ...tables.uEdgeSlots, ...tables.uCornerSlots];
  const uPermTokens = ['U', "U'", 'U2', "U2'"];
  const uMacros: CompiledMacro[] = uPermTokens.map((t) => {
    const p = parseMegaminxMove(t);
    return { tokens: [t], perm: getMegaminxMovePermutation(p.megaminx!) };
  });

  const phases: SolutionPhase[] = [];
  const orient = orientMegaminxCenters(inputState);
  let cur = orient.stateAfter;
  if (orient.moves.length > 0) {
    phases.push({
      name: 'Orient Centers',
      description: 'Rotate Megaminx to canonical orientation (White U, Dark Blue D, Green F)',
      moves: orient.moves,
    });
  }

  const dStarMoves: string[] = [];
  const dCornerMoves: string[] = [];
  const s2lBandMoves: string[] = [];

  for (let k = 0; k < tables.slots.length; k++) {
    const sl = tables.slots[k];
    if (pieceMatchesSlot(cur.stickers, sl.idx)) continue;

    const targetColors = sl.idx.map((idx) => Math.floor(idx / 11));
    const stepMoves: string[] = [];
    const goalKey = sl.idx.join(',');
    const posKey = (p: number[]) => p.join(',');

    let pos = findPiecePosition(cur.stickers, targetColors, allSlots);
    const startK = posKey(pos);

    const dijkstraPos = (startPos: number[], ops: CompiledMacro[], maxDist = 20): string[] | null => {
      const sk = posKey(startPos);
      if (sk === goalKey) return [];
      const bestDist = new Map<string, number>([[sk, 0]]);
      const parent = new Map<string, { prev: string; oi: number }>();
      const buckets: { key: string; pos: number[] }[][] = Array.from({ length: maxDist + 1 }, () => []);
      buckets[0].push({ key: sk, pos: startPos });

      for (let d = 0; d <= maxDist; d++) {
        const b = buckets[d];
        for (let bi = 0; bi < b.length; bi++) {
          const item = b[bi];
          if ((bestDist.get(item.key) ?? 999) < d) continue;
          if (item.key === goalKey) {
            const out: string[] = [];
            let nodeK = goalKey;
            while (nodeK !== sk) {
              const p = parent.get(nodeK)!;
              out.unshift(...ops[p.oi].tokens);
              nodeK = p.prev;
            }
            return out;
          }
          for (let oi = 0; oi < ops.length; oi++) {
            const op = ops[oi];
            const nd = d + op.tokens.length;
            if (nd > maxDist) continue;
            const nxtPos = item.pos.map((oldIdx) => op.perm.indexOf(oldIdx));
            const nk = posKey(nxtPos);
            if (nd < (bestDist.get(nk) ?? 999)) {
              bestDist.set(nk, nd);
              parent.set(nk, { prev: item.key, oi });
              buckets[nd].push({ key: nk, pos: nxtPos });
            }
          }
        }
      }
      return null;
    };

    // 1. Direct shortest-cost Dijkstra using lock-preserving turns + shortest slot macros
    const solvedDirect = dijkstraPos(pos, [...tables.safeTurns[k], ...tables.slotMacros[k]], 16);

    if (solvedDirect) {
      cur = applyMoves(cur, solvedDirect);
      stepMoves.push(...solvedDirect);
    } else {
      // 2. Fallback: extract from trapped host slot to U, then Dijkstra to slot k
      const hostSlotIdx = tables.slots.findIndex((s) => s.idx.includes(pos[0]));
      if (hostSlotIdx !== -1) {
        const m = tables.slotMacros[hostSlotIdx][0];
        cur = applyMoves(cur, m.tokens);
        stepMoves.push(...m.tokens);
        pos = findPiecePosition(cur.stickers, targetColors, allSlots);
      }

      const found = dijkstraPos(pos, [...uMacros, ...tables.slotMacros[k]], 32);
      if (!found) {
        throw new Error(`Megaminx insertion BFS failed for slot ${k} (${sl.name})`);
      }

      cur = applyMoves(cur, found);
      stepMoves.push(...found);
    }

    if (k < 5) dStarMoves.push(...stepMoves);
    else if (k < 15) dCornerMoves.push(...stepMoves);
    else s2lBandMoves.push(...stepMoves);
  }

  if (dStarMoves.length > 0) {
    phases.push({
      name: 'D-Star',
      description: 'Solve all 5 bottom (D) star edges',
      moves: dStarMoves,
    });
  }
  if (dCornerMoves.length > 0) {
    phases.push({
      name: method === 'westlund' ? 'Lower Layer & F2L' : 'Bottom Layer & Lower Equator',
      description: 'Complete D corners and lower-band edges',
      moves: dCornerMoves,
    });
  }
  if (s2lBandMoves.length > 0) {
    phases.push({
      name: method === 'westlund' ? 'S2L (Second Two Layers)' : 'Middle Bands (S2L)',
      description: 'Solve lower-mid corners, zigzag equator, and upper-mid F2L slots',
      moves: s2lBandMoves,
    });
  }

  // Last Layer Phase 1: EO (Orient all 5 U-edges)
  const uEdgeFaceIndices = [1, 2, 3, 4, 5];
  const eoKey = (s: Uint8Array) => uEdgeFaceIndices.map((i) => (s[i] === 0 ? 1 : 0)).join('');
  if (eoKey(cur.stickers) !== '11111') {
    const k0 = eoKey(cur.stickers);
    const vis = new Set<string>([k0]);
    const q: { arr: Uint8Array; moves: string[] }[] = [{ arr: cur.stickers, moves: [] }];
    let sol: { arr: Uint8Array; moves: string[] } | null = null;
    for (let qi = 0; qi < q.length; qi++) {
      const node = q[qi];
      for (const m of tables.eoMacros) {
        const nxt = applyPermToArray(node.arr, m.perm);
        const nk = eoKey(nxt);
        if (nk === '11111') {
          sol = { arr: nxt, moves: [...node.moves, ...m.tokens] };
          break;
        }
        if (!vis.has(nk)) {
          vis.add(nk);
          q.push({ arr: nxt, moves: [...node.moves, ...m.tokens] });
        }
      }
      if (sol) break;
    }
    if (!sol) throw new Error('Megaminx LL EO failed');
    cur = { size: 3, puzzle: 'megaminx', stickers: sol.arr };
    phases.push({
      name: 'LL Edge Orientation (EO)',
      description: 'Orient all 5 top-face star edges using F R U R\' U\' F\' triggers',
      moves: sol.moves,
    });
  }

  // Last Layer Phase 2: EP (Permute all 5 U-edges)
  const epKey = (s: Uint8Array) =>
    tables.uEdgeSlots.map((e) => s[e.idx[1]]).join(',');
  const epGoal = tables.uEdgeSlots.map((e) => Math.floor(e.idx[1] / 11)).join(',');
  if (eoKey(cur.stickers) !== '11111' || epKey(cur.stickers) !== epGoal) {
    const startKey = `${eoKey(cur.stickers)}:${epKey(cur.stickers)}`;
    const vis = new Set<string>([startKey]);
    const q: { arr: Uint8Array; moves: string[] }[] = [{ arr: cur.stickers, moves: [] }];
    let sol: { arr: Uint8Array; moves: string[] } | null = null;
    for (let qi = 0; qi < q.length; qi++) {
      const node = q[qi];
      for (const m of tables.epMacros) {
        const nxt = applyPermToArray(node.arr, m.perm);
        if (eoKey(nxt) !== '11111') continue;
        const ek = epKey(nxt);
        if (ek === epGoal) {
          sol = { arr: nxt, moves: [...node.moves, ...m.tokens] };
          break;
        }
        const fullK = `11111:${ek}`;
        if (!vis.has(fullK)) {
          vis.add(fullK);
          q.push({ arr: nxt, moves: [...node.moves, ...m.tokens] });
        }
      }
      if (sol) break;
    }
    if (!sol) throw new Error('Megaminx LL EP failed');
    cur = { size: 3, puzzle: 'megaminx', stickers: sol.arr };
    phases.push({
      name: 'LL Edge Permutation (EP)',
      description: 'Permute U-star edges to match upper side centers',
      moves: sol.moves,
    });
  }

  // Last Layer Phase 3: CP (Permute all 5 U-corners while preserving U-edges)
  const cpKey = (s: Uint8Array) =>
    tables.uCornerSlots
      .map((sl) => {
        const cols = new Set(sl.idx.map((i) => s[i]));
        return tables.uCornerSlots.findIndex((g) => g.idx.every((gi) => cols.has(Math.floor(gi / 11))));
      })
      .join(',');
  if (cpKey(cur.stickers) !== '0,1,2,3,4') {
    const startK = cpKey(cur.stickers);
    const vis = new Set<string>([startK]);
    const q: { arr: Uint8Array; moves: string[] }[] = [{ arr: cur.stickers, moves: [] }];
    let sol: { arr: Uint8Array; moves: string[] } | null = null;
    for (let qi = 0; qi < q.length; qi++) {
      const node = q[qi];
      for (const m of tables.cpMacros) {
        const nxt = applyPermToArray(node.arr, m.perm);
        const nk = cpKey(nxt);
        if (nk === '0,1,2,3,4') {
          sol = { arr: nxt, moves: [...node.moves, ...m.tokens] };
          break;
        }
        if (!vis.has(nk)) {
          vis.add(nk);
          q.push({ arr: nxt, moves: [...node.moves, ...m.tokens] });
        }
      }
      if (sol) break;
    }
    if (!sol) throw new Error('Megaminx LL CP failed');
    cur = { size: 3, puzzle: 'megaminx', stickers: sol.arr };
    phases.push({
      name: 'LL Corner Permutation (CP)',
      description: 'Permute last-layer corners with 8-move Niklas 3-cycles',
      moves: sol.moves,
    });
  }

  // Last Layer Phase 4: CO (Orient all 5 U-corners in place)
  const coKey = (s: Uint8Array) => [6, 7, 8, 9, 10].map((i) => (s[i] === 0 ? 1 : 0)).join('');
  if (coKey(cur.stickers) !== '11111') {
    const startK = coKey(cur.stickers);
    const vis = new Set<string>([startK]);
    const q: { arr: Uint8Array; moves: string[] }[] = [{ arr: cur.stickers, moves: [] }];
    let sol: { arr: Uint8Array; moves: string[] } | null = null;
    for (let qi = 0; qi < q.length; qi++) {
      const node = q[qi];
      for (const m of tables.coMacros) {
        const nxt = applyPermToArray(node.arr, m.perm);
        const nk = coKey(nxt);
        if (nk === '11111') {
          sol = { arr: nxt, moves: [...node.moves, ...m.tokens] };
          break;
        }
        if (!vis.has(nk)) {
          vis.add(nk);
          q.push({ arr: nxt, moves: [...node.moves, ...m.tokens] });
        }
      }
      if (sol) break;
    }
    if (!sol) throw new Error('Megaminx LL CO failed');
    cur = { size: 3, puzzle: 'megaminx', stickers: sol.arr };
    phases.push({
      name: 'LL Corner Orientation (CO)',
      description: 'Orient last-layer corners cleanly via commutator twists',
      moves: sol.moves,
    });
  }

  if (!isSolved(cur)) {
    throw new Error('Megaminx solver failed final solved-state verification');
  }

  return {
    moves: simplifyMoves('megaminx', phases.flatMap((p) => p.moves)),
    phases: phases.map((p) => ({
      ...p,
      moves: simplifyMoves('megaminx', p.moves),
    })),
  };
}
