import { applyMoves, createSolvedCube } from './cubeEngine';
import { invertSequence } from '../notation/parser';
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
const EDGE3_COLORS = [
    [0, 1], [0, 2], [0, 4], [0, 5],
    [3, 1], [3, 2], [3, 4], [3, 5],
    [2, 1], [2, 4], [5, 4], [5, 1],
];
function getCornerFacelets(N) {
    const f = (face, r, c) => face * N * N + r * N + c;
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
const EDGE3_FACELETS = (() => {
    const f = (face, r, c) => face * 9 + r * 3 + c;
    return [
        [f(0, 1, 2), f(1, 0, 1)],
        [f(0, 2, 1), f(2, 0, 1)],
        [f(0, 1, 0), f(4, 0, 1)],
        [f(0, 0, 1), f(5, 0, 1)],
        [f(3, 1, 2), f(1, 2, 1)],
        [f(3, 0, 1), f(2, 2, 1)],
        [f(3, 1, 0), f(4, 2, 1)],
        [f(3, 2, 1), f(5, 2, 1)],
        [f(2, 1, 2), f(1, 1, 0)],
        [f(2, 1, 0), f(4, 1, 2)],
        [f(5, 1, 2), f(4, 1, 0)],
        [f(5, 1, 0), f(1, 1, 2)],
    ];
})();
function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}
function permParity(perm) {
    let swaps = 0;
    const vis = new Array(perm.length).fill(false);
    for (let i = 0; i < perm.length; i++) {
        if (vis[i])
            continue;
        let len = 0;
        let cur = i;
        while (!vis[cur]) {
            vis[cur] = true;
            cur = perm[cur];
            len++;
        }
        if (len > 1)
            swaps += len - 1;
    }
    return swaps % 2;
}
/**
 * Generates a uniformly random legal 2x2 CubeState (fixing DBL=6 for WCA URF orientation).
 */
export function generateRandomLegal2x2State() {
    const movableIndices = [0, 1, 2, 3, 4, 5, 7];
    const shuffled = shuffle([...movableIndices]);
    const perm = new Array(8).fill(6);
    const ori = new Array(8).fill(0);
    let oriSum = 0;
    for (let i = 0; i < movableIndices.length; i++) {
        const pos = movableIndices[i];
        perm[pos] = shuffled[i];
        if (i < movableIndices.length - 1) {
            const o = Math.floor(Math.random() * 3);
            ori[pos] = o;
            oriSum += o;
        }
        else {
            ori[pos] = (3 - (oriSum % 3)) % 3;
        }
    }
    const state = createSolvedCube('2x2');
    const facelets = getCornerFacelets(2);
    for (let pos = 0; pos < 8; pos++) {
        const cols = CORNER_COLORS[perm[pos]];
        const o = ori[pos];
        const [f0, f1, f2] = facelets[pos];
        // If sticker o of pos has U/D color, then:
        // pos sticker o gets cols[0], (o+1)%3 gets cols[1], (o+2)%3 gets cols[2]
        const target = [f0, f1, f2];
        state.stickers[target[o]] = cols[0];
        state.stickers[target[(o + 1) % 3]] = cols[1];
        state.stickers[target[(o + 2) % 3]] = cols[2];
    }
    return state;
}
/**
 * Generates a uniformly random legal 3x3 CubeState.
 */
export function generateRandomLegal3x3State() {
    const cp = shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
    const ep = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    if (permParity(cp) !== permParity(ep)) {
        [ep[0], ep[1]] = [ep[1], ep[0]];
    }
    const co = new Array(8).fill(0);
    let coSum = 0;
    for (let i = 0; i < 7; i++) {
        co[i] = Math.floor(Math.random() * 3);
        coSum += co[i];
    }
    co[7] = (3 - (coSum % 3)) % 3;
    const eo = new Array(12).fill(0);
    let eoSum = 0;
    for (let i = 0; i < 11; i++) {
        eo[i] = Math.floor(Math.random() * 2);
        eoSum += eo[i];
    }
    eo[11] = eoSum % 2;
    const state = createSolvedCube('3x3');
    const cornerFacelets = getCornerFacelets(3);
    for (let pos = 0; pos < 8; pos++) {
        const cols = CORNER_COLORS[cp[pos]];
        const o = co[pos];
        const target = cornerFacelets[pos];
        state.stickers[target[o]] = cols[0];
        state.stickers[target[(o + 1) % 3]] = cols[1];
        state.stickers[target[(o + 2) % 3]] = cols[2];
    }
    for (let pos = 0; pos < 12; pos++) {
        const cols = EDGE3_COLORS[ep[pos]];
        const o = eo[pos];
        const [e0, e1] = EDGE3_FACELETS[pos];
        state.stickers[e0] = cols[o];
        state.stickers[e1] = cols[1 - o];
    }
    return state;
}
/**
 * Generates a move-based WCA-style scramble as fallback or for 4x4.
 */
export function generateMoveScramble(puzzle, length) {
    const modifiers = ['', "'", '2'];
    if (puzzle === '2x2') {
        const faces = ['U', 'R', 'F'];
        const len = length ?? 11;
        const moves = [];
        let last = '';
        for (let i = 0; i < len; i++) {
            const choices = faces.filter((f) => f !== last);
            const face = choices[Math.floor(Math.random() * choices.length)];
            last = face;
            moves.push(`${face}${modifiers[Math.floor(Math.random() * 3)]}`);
        }
        return moves.join(' ');
    }
    if (puzzle === '3x3') {
        const faces = ['U', 'D', 'L', 'R', 'F', 'B'];
        const axisOf = { U: 0, D: 0, L: 1, R: 1, F: 2, B: 2 };
        const len = length ?? 20;
        const moves = [];
        let lastFace = '';
        let prevAxis = -1;
        let sameAxisCount = 0;
        for (let i = 0; i < len; i++) {
            const valid = faces.filter((f) => {
                if (f === lastFace)
                    return false;
                if (axisOf[f] === prevAxis && sameAxisCount >= 2)
                    return false;
                // Also disallow U after D if D was after U (same axis loop)
                if (moves.length >= 2) {
                    const prev2 = moves[moves.length - 2].replace(/['2]/g, '');
                    if (axisOf[f] === prevAxis && f === prev2)
                        return false;
                }
                return true;
            });
            const face = valid[Math.floor(Math.random() * valid.length)];
            const ax = axisOf[face];
            sameAxisCount = ax === prevAxis ? sameAxisCount + 1 : 1;
            prevAxis = ax;
            lastFace = face;
            moves.push(`${face}${modifiers[Math.floor(Math.random() * 3)]}`);
        }
        return moves.join(' ');
    }
    // 4x4 WCA-style scramble: outer faces + Rw, Uw, Fw (plus occasional inner slice when requested)
    const outer = ['U', 'D', 'L', 'R', 'F', 'B'];
    const wide = ['Uw', 'Rw', 'Fw'];
    const allBases = [...outer, ...wide];
    const axisOf = {
        U: 0, D: 0, Uw: 0,
        L: 1, R: 1, Rw: 1,
        F: 2, B: 2, Fw: 2,
    };
    const len = length ?? 42;
    const moves = [];
    let lastBase = '';
    let lastAxis = -1;
    for (let i = 0; i < len; i++) {
        const valid = allBases.filter((b) => {
            if (b === lastBase)
                return false;
            // Avoid commuting redundant parallel moves like Rw followed by R or L followed by R
            if (axisOf[b] === lastAxis)
                return false;
            return true;
        });
        const base = valid[Math.floor(Math.random() * valid.length)];
        lastBase = base;
        lastAxis = axisOf[base];
        moves.push(`${base}${modifiers[Math.floor(Math.random() * 3)]}`);
    }
    return moves.join(' ');
}
/**
 * Generates a legal random 4x4 state by applying a valid WCA scramble.
 */
export function generateRandomLegal4x4State() {
    const scramble = generateMoveScramble('4x4', 42);
    const state = applyMoves(createSolvedCube('4x4'), scramble);
    return { state, scramble };
}
/**
 * Creates a scramble for the given puzzle.
 * If a solver function is provided for 2x2 or 3x3, produces a true WCA random-state scramble
 * (random legal state -> solve -> invert).
 */
export function createScramble(puzzle, randomStateSolver) {
    if (puzzle === '2x2' && randomStateSolver) {
        for (let attempt = 0; attempt < 5; attempt++) {
            const target = generateRandomLegal2x2State();
            const sol = randomStateSolver(target);
            if (sol.length >= 4) {
                return invertSequence(sol).join(' ');
            }
        }
    }
    if (puzzle === '3x3' && randomStateSolver) {
        const target = generateRandomLegal3x3State();
        const sol = randomStateSolver(target);
        if (sol.length >= 1) {
            return invertSequence(sol).join(' ');
        }
    }
    return generateMoveScramble(puzzle);
}
