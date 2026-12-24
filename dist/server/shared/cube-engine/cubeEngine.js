import { parseMove, parseMoves } from '../notation/parser';
const geometryCache = new Map();
const coordLookupCache = new Map();
const permCache = new Map();
function buildGeometry(size) {
    const existing = geometryCache.get(size);
    if (existing)
        return existing;
    const list = new Array(6 * size * size);
    const lookup = new Map();
    const setEntry = (face, row, col, x, y, z, nx, ny, nz) => {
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
function rotatePointAndNormalCCW90(size, axis, x, y, z, nx, ny, nz) {
    const max = size - 1;
    if (axis === 'x') {
        return { x, y: max - z, z: y, nx, ny: -nz, nz: ny };
    }
    if (axis === 'y') {
        return { x: z, y, z: max - x, nx: nz, ny, nz: -nx };
    }
    // axis === 'z'
    return { x: max - y, y: x, z, nx: -ny, ny: nx, nz };
}
/**
 * Returns permutation `perm` where `next[i] = prev[perm[i]]` (pull permutation)
 */
export function getMovePermutation(size, move) {
    const key = `${size}:${move.axis}:${move.layers.join(',')}:${move.ccwTurns}`;
    const cached = permCache.get(key);
    if (cached)
        return cached;
    const geom = buildGeometry(size);
    const lookup = coordLookupCache.get(size);
    const total = 6 * size * size;
    const perm = new Uint16Array(total);
    const layerSet = new Set(move.layers);
    for (let i = 0; i < total; i++) {
        perm[i] = i;
    }
    for (let oldIdx = 0; oldIdx < total; oldIdx++) {
        const g = geom[oldIdx];
        const coordOnAxis = move.axis === 'x' ? g.x : move.axis === 'y' ? g.y : g.z;
        if (!layerSet.has(coordOnAxis))
            continue;
        let cur = { ...g };
        for (let t = 0; t < move.ccwTurns; t++) {
            cur = rotatePointAndNormalCCW90(size, move.axis, cur.x, cur.y, cur.z, cur.nx, cur.ny, cur.nz);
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
export function getStickerGeometry(size) {
    return buildGeometry(size);
}
export function getSizeForPuzzle(puzzle) {
    return puzzle === '2x2' ? 2 : puzzle === '3x3' ? 3 : 4;
}
export function createSolvedCube(puzzle) {
    const size = getSizeForPuzzle(puzzle);
    const faceLen = size * size;
    const stickers = new Uint8Array(6 * faceLen);
    for (let f = 0; f < 6; f++) {
        stickers.fill(f, f * faceLen, (f + 1) * faceLen);
    }
    return { size, puzzle, stickers };
}
export function cloneCube(state) {
    return {
        size: state.size,
        puzzle: state.puzzle,
        stickers: new Uint8Array(state.stickers),
    };
}
export function cubeStatesEqual(a, b) {
    if (a.size !== b.size || a.stickers.length !== b.stickers.length)
        return false;
    for (let i = 0; i < a.stickers.length; i++) {
        if (a.stickers[i] !== b.stickers[i])
            return false;
    }
    return true;
}
/**
 * Checks whether every face is uniform (rotation-invariant solved check).
 */
export function isSolved(state) {
    const faceLen = state.size * state.size;
    const seenColors = new Set();
    for (let f = 0; f < 6; f++) {
        const start = f * faceLen;
        const color = state.stickers[start];
        if (seenColors.has(color))
            return false;
        seenColors.add(color);
        for (let i = 1; i < faceLen; i++) {
            if (state.stickers[start + i] !== color)
                return false;
        }
    }
    return true;
}
/**
 * Checks solved in canonical orientation (U=0, R=1, F=2, D=3, L=4, B=5).
 */
export function isSolvedCanonical(state) {
    const faceLen = state.size * state.size;
    for (let f = 0; f < 6; f++) {
        const start = f * faceLen;
        for (let i = 0; i < faceLen; i++) {
            if (state.stickers[start + i] !== f)
                return false;
        }
    }
    return true;
}
export function applyMove(state, moveOrNotation) {
    const move = typeof moveOrNotation === 'string'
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
export function applyMoves(state, sequence) {
    const moves = parseMoves(state.puzzle, sequence);
    let cur = state;
    for (const m of moves) {
        cur = applyMove(cur, m);
    }
    return cur;
}
/**
 * Reorients a cube state using x/y/z rotations so that its orientation matches
 * canonical U=0, F=2 (for 3x3 fixed centers, or DBL corner for 2x2).
 */
export function orientToCanonicalCenters(state) {
    if (state.size !== 3)
        return cloneCube(state);
    const faceLen = 9;
    const centerOf = (s, f) => s.stickers[f * faceLen + 4];
    let cur = cloneCube(state);
    // Bring color 0 (U) to face 0
    if (centerOf(cur, 1) === 0)
        cur = applyMove(cur, 'z\'');
    else if (centerOf(cur, 2) === 0)
        cur = applyMove(cur, 'x');
    else if (centerOf(cur, 3) === 0)
        cur = applyMove(cur, 'x2');
    else if (centerOf(cur, 4) === 0)
        cur = applyMove(cur, 'z');
    else if (centerOf(cur, 5) === 0)
        cur = applyMove(cur, 'x\'');
    // Bring color 2 (F) to face 2 using y rotations
    if (centerOf(cur, 1) === 2)
        cur = applyMove(cur, 'y');
    else if (centerOf(cur, 4) === 2)
        cur = applyMove(cur, 'y\'');
    else if (centerOf(cur, 5) === 2)
        cur = applyMove(cur, 'y2');
    return cur;
}
// Corner indices: 0:URF, 1:UFL, 2:ULB, 3:UBR, 4:DFR, 5:DLF, 6:DBL, 7:DRB
const CORNER_COLORS = [
    [0, 1, 2], // URF
    [0, 2, 4], // UFL
    [0, 4, 5], // ULB
    [0, 5, 1], // UBR
    [3, 2, 1], // DFR
    [3, 4, 2], // DLF
    [3, 5, 4], // DBL
    [3, 1, 5], // DRB
];
function getCornerFacelets(size) {
    const N = size;
    const f = (face, r, c) => face * N * N + r * N + c;
    return [
        [f(0, N - 1, N - 1), f(1, 0, 0), f(2, 0, N - 1)], // URF
        [f(0, N - 1, 0), f(2, 0, 0), f(4, 0, N - 1)], // UFL
        [f(0, 0, 0), f(4, 0, 0), f(5, 0, N - 1)], // ULB
        [f(0, 0, N - 1), f(5, 0, 0), f(1, 0, N - 1)], // UBR
        [f(3, 0, N - 1), f(2, N - 1, N - 1), f(1, N - 1, 0)], // DFR
        [f(3, 0, 0), f(4, N - 1, N - 1), f(2, N - 1, 0)], // DLF
        [f(3, N - 1, 0), f(5, N - 1, N - 1), f(4, N - 1, 0)], // DBL
        [f(3, N - 1, N - 1), f(1, N - 1, N - 1), f(5, N - 1, 0)], // DRB
    ];
}
// 3x3 Edge indices: 0:UR, 1:UF, 2:UL, 3:UB, 4:DR, 5:DF, 6:DL, 7:DB, 8:FR, 9:FL, 10:BL, 11:BR
const EDGE3_COLORS = [
    [0, 1], // UR
    [0, 2], // UF
    [0, 4], // UL
    [0, 5], // UB
    [3, 1], // DR
    [3, 2], // DF
    [3, 4], // DL
    [3, 5], // DB
    [2, 1], // FR
    [2, 4], // FL
    [5, 4], // BL
    [5, 1], // BR
];
const EDGE3_FACELETS = (() => {
    const f = (face, r, c) => face * 9 + r * 3 + c;
    return [
        [f(0, 1, 2), f(1, 0, 1)], // UR
        [f(0, 2, 1), f(2, 0, 1)], // UF
        [f(0, 1, 0), f(4, 0, 1)], // UL
        [f(0, 0, 1), f(5, 0, 1)], // UB
        [f(3, 1, 2), f(1, 2, 1)], // DR
        [f(3, 0, 1), f(2, 2, 1)], // DF
        [f(3, 1, 0), f(4, 2, 1)], // DL
        [f(3, 2, 1), f(5, 2, 1)], // DB
        [f(2, 1, 2), f(1, 1, 0)], // FR
        [f(2, 1, 0), f(4, 1, 2)], // FL
        [f(5, 1, 2), f(4, 1, 0)], // BL
        [f(5, 1, 0), f(1, 1, 2)], // BR
    ];
})();
function permutationParity(perm) {
    let swaps = 0;
    const visited = new Array(perm.length).fill(false);
    for (let i = 0; i < perm.length; i++) {
        if (visited[i])
            continue;
        let cycleLen = 0;
        let cur = i;
        while (!visited[cur]) {
            visited[cur] = true;
            cur = perm[cur];
            cycleLen++;
        }
        if (cycleLen > 1)
            swaps += cycleLen - 1;
    }
    return swaps % 2;
}
export function extractCorners(state) {
    const facelets = getCornerFacelets(state.size);
    const perm = [];
    const ori = [];
    const seen = new Set();
    for (let pos = 0; pos < 8; pos++) {
        const [i0, i1, i2] = facelets[pos];
        const c0 = state.stickers[i0];
        const c1 = state.stickers[i1];
        const c2 = state.stickers[i2];
        // Find orientation (which sticker is U=0 or D=3)
        let o = -1;
        if (c0 === 0 || c0 === 3)
            o = 0;
        else if (c1 === 0 || c1 === 3)
            o = 1;
        else if (c2 === 0 || c2 === 3)
            o = 2;
        else
            return null;
        const cols = [c0, c1, c2];
        const ordered = [cols[o], cols[(o + 1) % 3], cols[(o + 2) % 3]];
        let found = -1;
        for (let piece = 0; piece < 8; piece++) {
            if (CORNER_COLORS[piece][0] === ordered[0] &&
                CORNER_COLORS[piece][1] === ordered[1] &&
                CORNER_COLORS[piece][2] === ordered[2]) {
                found = piece;
                break;
            }
        }
        if (found === -1 || seen.has(found))
            return null;
        seen.add(found);
        perm.push(found);
        ori.push(o);
    }
    return { perm, ori };
}
export function extractEdges3x3(state) {
    if (state.size !== 3)
        return null;
    const perm = [];
    const ori = [];
    const seen = new Set();
    for (let pos = 0; pos < 12; pos++) {
        const [i0, i1] = EDGE3_FACELETS[pos];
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
        if (found === -1 || seen.has(found))
            return null;
        seen.add(found);
        perm.push(found);
        ori.push(o);
    }
    return { perm, ori };
}
/**
 * Validates whether a cube state is mathematically reachable (legal).
 */
export function validateCubeState(state) {
    const faceLen = state.size * state.size;
    if (state.stickers.length !== 6 * faceLen) {
        return { valid: false, reason: 'Invalid sticker array length' };
    }
    // 1. Check sticker color counts
    const counts = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < state.stickers.length; i++) {
        const c = state.stickers[i];
        if (c > 5)
            return { valid: false, reason: `Invalid sticker color ${c}` };
        counts[c]++;
    }
    for (let c = 0; c < 6; c++) {
        if (counts[c] !== faceLen) {
            return { valid: false, reason: `Color ${c} appears ${counts[c]} times instead of ${faceLen}` };
        }
    }
    // 2. For 3x3, orient centers canonically before checking corners/edges
    const normalized = state.size === 3 ? orientToCanonicalCenters(state) : state;
    if (normalized.size === 3) {
        for (let f = 0; f < 6; f++) {
            if (normalized.stickers[f * 9 + 4] !== f) {
                return { valid: false, reason: '3x3 centers have invalid relative chirality' };
            }
        }
    }
    // 3. Corner check (applies to 2x2, 3x3, 4x4)
    const corners = extractCorners(normalized);
    if (!corners) {
        return { valid: false, reason: 'Invalid or duplicate corner piece' };
    }
    const cornerOriSum = corners.ori.reduce((a, b) => a + b, 0);
    if (cornerOriSum % 3 !== 0) {
        return { valid: false, reason: 'Corner twist parity error (sum mod 3 != 0)' };
    }
    // 4. 3x3 edge & permutation parity check
    if (normalized.size === 3) {
        const edges = extractEdges3x3(normalized);
        if (!edges) {
            return { valid: false, reason: 'Invalid or duplicate 3x3 edge piece' };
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
    // 5. 4x4 center & 24-wing check
    if (normalized.size === 4) {
        // Verify 24 center stickers (4 of each color)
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
                return { valid: false, reason: `4x4 center color ${c} count is ${centerCounts[c]} (expected 4)` };
            }
        }
        // Verify all 24 directed wing edge pairs exist exactly once
        // On a 4x4, each of the 12 edge slots has 2 directed wings:
        // Taking the facelet pair looking along the edge in a fixed handedness:
        // Note: an edge slot (faceA, faceB) has two positions (pos1, pos2) along the edge.
        // On solved cube, pos1 has (faceA, faceB) and pos2 has (faceA, faceB).
        // Wait: flipping a wing in-place swaps (faceA, faceB) -> (faceB, faceA) AND moves it to the OTHER slot along the edge!
        // So in canonical solved order, if we define the 24 wing slots such that slot 2*e has primary->secondary in clockwise-around-edge order,
        // EVERY one of the 24 slots has a unique ordered color pair!
        const wingSlots = getWingEdgeFacelets4x4();
        const solvedWings = createSolvedCube('4x4');
        const expectedSet = new Set();
        const actualSet = new Set();
        for (const [a, b] of wingSlots) {
            expectedSet.add(`${solvedWings.stickers[a]},${solvedWings.stickers[b]}`);
            const key = `${normalized.stickers[a]},${normalized.stickers[b]}`;
            if (actualSet.has(key)) {
                return { valid: false, reason: `Duplicate 4x4 wing edge (${key})` };
            }
            actualSet.add(key);
        }
        for (const k of actualSet) {
            if (!expectedSet.has(k)) {
                return { valid: false, reason: `Impossible 4x4 wing edge (${k})` };
            }
        }
    }
    return { valid: true };
}
/**
 * Returns the 24 wing edge facelet pairs on a 4x4x4 cube, ordered with consistent chirality
 * so that all 24 wing pieces have unique ordered (c1, c2) pairs in every reachable state.
 */
export function getWingEdgeFacelets4x4() {
    const f = (face, r, c) => face * 16 + r * 4 + c;
    // Each physical edge has 2 wing positions.
    // Position A is ordered (primaryFace, secondaryFace) looking from primaryFace->secondaryFace left-to-right,
    // Position B is ordered (secondaryFace, primaryFace) looking from secondaryFace->primaryFace left-to-right!
    // Let's verify: if a wing moves from Position A to Position B, its orientation relative to the edge flips,
    // so ordering B as (secondary, primary) makes the ordered pair (c_primary, c_secondary) INVARIANT for that physical wing piece!
    // Wait: let's double check with geometry!
    // Take UF edge: U(row=3, col=1 & 2) and F(row=0, col=1 & 2).
    // Wing 1 (left, col=1): U(3,1) is white, F(0,1) is green.
    // Wing 2 (right, col=2): U(3,2) is white, F(0,2) is green.
    // Do Rw U Rw' U' ... wait: do F2 (180° around F):
    // Left wing (col=1) goes to DF right (col=2), white->bottom, green->F.
    // On solved cube at UF: left=(U,F)=(0,2), right=(F,U)=(2,0)? No, on solved cube right is U(3,2)=0, F(0,2)=2!
    // After R (turns right wing UFR->UBR?): wait, 4x4 wing piece at UF-left (col=1):
    // If we move it via `Rw`? `Rw` moves col=2 (right wing)! `Lw` moves col=1!
    // At UF-left (col=1): if you do `U`, it goes to UL-front (row=2, col=0 on U; row=0, col=2 on L). Still (U=0, L=4) in (U, L) order!
    // What if you swap the two wings of UF using OLL parity (`Rw U2 x Rw ...`)?
    // Then the wing that was at UF-left (col=1, with white on U and green on F) moves to UF-right (col=2),
    // AND its white sticker is NOW ON F, and its green sticker is NOW ON U!
    // So at col=1: `(U, F)` is `(0, 2)`, while at col=2: `(F, U)` is `(0, 2)`!
    // YES! Reading the "left wing" in `(faceA, faceB)` order and the "right wing" (looking across the edge from faceA's perspective) in `(faceB, faceA)` order makes EVERY 4x4 wing piece carry a globally unique `(c1, c2)` identity!
    // Let's list all 12 edges with consistent handedness:
    // When looking at faceA with faceB at the bottom edge of faceA:
    // "left" is col 1 of faceA (from faceA's perspective), "right" is col 2 of faceA.
    // Let's write helper `edgePair(a1, b1, a2, b2)` where `(a1, b1)` is left-wing and `(b2, a2)` is right-wing!
    // Wait: let's verify all 12 edges using 3D coordinates directly so there is 0 chance of orientation mistake!
    const geom = buildGeometry(4);
    const byCoord = new Map();
    for (let i = 0; i < geom.length; i++) {
        const g = geom[i];
        byCoord.set(`${g.x},${g.y},${g.z}`, i);
    }
    // Better: group stickers by cubie `(x, y, z)`. Each wing cubie has exactly 2 stickers!
    const cubieStickers = new Map();
    for (let i = 0; i < geom.length; i++) {
        const g = geom[i];
        const key = `${g.x},${g.y},${g.z}`;
        const arr = cubieStickers.get(key) ?? [];
        arr.push(i);
        cubieStickers.set(key, arr);
    }
    const wings = [];
    for (const [, idxs] of cubieStickers.entries()) {
        if (idxs.length !== 2)
            continue;
        const [i0, i1] = idxs;
        const g0 = geom[i0];
        const g1 = geom[i1];
        // Position vector from cube center (1.5, 1.5, 1.5) to cubie
        const px = g0.x - 1.5;
        const py = g0.y - 1.5;
        const pz = g0.z - 1.5;
        // Cross product of normal0 x normal1 points along the edge!
        const cx = g0.ny * g1.nz - g0.nz * g1.ny;
        const cy = g0.nz * g1.nx - g0.nx * g1.nz;
        const cz = g0.nx * g1.ny - g0.ny * g1.nx;
        // Dot product with position (px, py, pz) is strictly +0.5 or -0.5 (never 0 for a 4x4 wing!)
        const dot = px * cx + py * cy + pz * cz;
        // Any 3D rotation has det = +1, so it preserves the cross product orientation AND the dot product sign!
        // Therefore, ordering [i0, i1] so that dot > 0 guarantees (color[first], color[second]) is preserved under EVERY 3D rotation!
        if (dot > 0) {
            wings.push([i0, i1]);
        }
        else {
            wings.push([i1, i0]);
        }
    }
    // Note: on a solved cube, dot > 0 picks one sticker order for one half of the 24 wings and the other order for the other half;
    // wait: let's check if all 24 pairs on a solved cube are distinct!
    // On UF edge: at x=1 (px=-0.5), g0=U(0,1,0), g1=F(0,0,1) -> cross = (1,0,0), dot = -0.5 < 0 -> pushes [F, U]!
    // At x=2 (px=+0.5), g0=U(0,1,0), g1=F(0,0,1) -> cross = (1,0,0), dot = +0.5 > 0 -> pushes [U, F]!
    // Because `det(R) = +1`, (n0 x n1) . p is a 3D scalar triple product invariant under ALL rotations of the wing cubie!
    // That means EVERY single one of the 24 wing cubies on a solved cube has a unique (c_first, c_second) AND keeps that exact (c_first, c_second) wherever it moves!
    void f;
    return wings;
}
