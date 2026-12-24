const OUTER_FACES = new Set(['U', 'R', 'F', 'D', 'L', 'B']);
const SLICE_MOVES = new Set(['M', 'E', 'S']);
const ROTATIONS = new Set(['x', 'y', 'z']);
function getCubeSize(puzzle) {
    if (puzzle === '2x2')
        return 2;
    if (puzzle === '3x3')
        return 3;
    return 4;
}
/**
 * Parse a single move token (e.g. "R", "R'", "R2", "Rw", "2R'", "M2", "x")
 * for a given puzzle type.
 */
export function parseMove(puzzle, rawToken) {
    const token = rawToken.trim();
    if (!token) {
        throw new Error('Empty move token');
    }
    const size = getCubeSize(puzzle);
    // Match optional leading layer count (e.g. 2R, 3Rw), base letter, optional 'w', optional suffix (' or 2 or 2')
    const match = token.match(/^(\d+)?([URFDLBMESxyzurfdlb])(w)?(['2]{1,2})?$/);
    if (!match) {
        throw new Error(`Invalid move notation "${token}" for ${puzzle}`);
    }
    const [, numPrefixStr, rawBase, wFlag, suffix = ''] = match;
    const numPrefix = numPrefixStr ? parseInt(numPrefixStr, 10) : undefined;
    // Determine direction suffix
    let baseTurns = 1; // clockwise when looking at face (or axis rotation direction)
    if (suffix === "'") {
        baseTurns = -1;
    }
    else if (suffix === '2' || suffix === "2'") {
        baseTurns = 2;
    }
    else if (suffix !== '') {
        throw new Error(`Invalid move modifier "${suffix}" in "${token}"`);
    }
    const isLowerFace = /^[urfdlb]$/.test(rawBase);
    const upperBase = rawBase.toUpperCase();
    // Cube rotations: x, y, z
    if (ROTATIONS.has(rawBase)) {
        if (numPrefix !== undefined || wFlag) {
            throw new Error(`Invalid rotation "${token}"`);
        }
        const axis = rawBase;
        // x follows R (-1), y follows U (-1), z follows F (-1)
        const signedTurns = baseTurns === 2 ? 2 : -baseTurns;
        const ccwTurns = (((signedTurns % 4) + 4) % 4);
        const layers = Array.from({ length: size }, (_, i) => i);
        const normSuffix = baseTurns === 2 ? '2' : baseTurns === -1 ? "'" : '';
        return {
            notation: `${rawBase}${normSuffix}`,
            axis,
            layers,
            signedTurns,
            ccwTurns,
            isRotation: true,
            isWide: false,
            isSlice: false,
        };
    }
    // Middle slice moves: M, E, S (only valid on 3x3)
    if (SLICE_MOVES.has(upperBase) && !isLowerFace) {
        if (size !== 3) {
            throw new Error(`Slice move "${token}" is only supported on 3x3`);
        }
        if (numPrefix !== undefined || wFlag) {
            throw new Error(`Invalid slice move "${token}"`);
        }
        let axis = 'x';
        let posSign = 1; // M follows L (+1), E follows D (+1), S follows F (-1)
        if (upperBase === 'M') {
            axis = 'x';
            posSign = 1;
        }
        else if (upperBase === 'E') {
            axis = 'y';
            posSign = 1;
        }
        else {
            axis = 'z';
            posSign = -1;
        }
        const signedTurns = baseTurns === 2 ? 2 : baseTurns * posSign;
        const ccwTurns = (((signedTurns % 4) + 4) % 4);
        const normSuffix = baseTurns === 2 ? '2' : baseTurns === -1 ? "'" : '';
        return {
            notation: `${upperBase}${normSuffix}`,
            axis,
            layers: [1],
            signedTurns,
            ccwTurns,
            isRotation: false,
            isWide: false,
            isSlice: true,
        };
    }
    // Outer / Wide / Inner slice face moves
    if (!OUTER_FACES.has(upperBase)) {
        throw new Error(`Invalid move "${token}" for ${puzzle}`);
    }
    const isWide = Boolean(wFlag) || (isLowerFace && numPrefix === undefined);
    const isInnerSlice = numPrefix !== undefined && !wFlag;
    if (size === 2 && (isWide || isInnerSlice)) {
        throw new Error(`2x2 only allows outer layer moves (got "${token}")`);
    }
    let axis;
    let fromHighSide; // R, U, F are at index size-1; L, D, B are at index 0
    let faceSign; // +1 for L, D, B; -1 for R, U, F
    switch (upperBase) {
        case 'R':
            axis = 'x';
            fromHighSide = true;
            faceSign = -1;
            break;
        case 'L':
            axis = 'x';
            fromHighSide = false;
            faceSign = 1;
            break;
        case 'U':
            axis = 'y';
            fromHighSide = true;
            faceSign = -1;
            break;
        case 'D':
            axis = 'y';
            fromHighSide = false;
            faceSign = 1;
            break;
        case 'F':
            axis = 'z';
            fromHighSide = true;
            faceSign = -1;
            break;
        case 'B':
        default:
            axis = 'z';
            fromHighSide = false;
            faceSign = 1;
            break;
    }
    let layers;
    let normalizedBase;
    if (isInnerSlice) {
        const sliceDepth = numPrefix; // e.g., 2R -> depth 2 (1-indexed from face)
        if (sliceDepth < 2 || sliceDepth > size - 1) {
            throw new Error(`Invalid inner slice depth "${token}" for ${puzzle}`);
        }
        const layerIdx = fromHighSide ? size - sliceDepth : sliceDepth - 1;
        layers = [layerIdx];
        normalizedBase = `${sliceDepth}${upperBase}`;
    }
    else if (isWide) {
        const width = numPrefix ?? 2;
        if (width < 2 || width > size - 1) {
            throw new Error(`Invalid wide move width "${token}" for ${puzzle}`);
        }
        layers = [];
        for (let k = 0; k < width; k++) {
            layers.push(fromHighSide ? size - 1 - k : k);
        }
        normalizedBase = width === 2 ? `${upperBase}w` : `${width}${upperBase}w`;
    }
    else {
        layers = [fromHighSide ? size - 1 : 0];
        normalizedBase = upperBase;
    }
    const signedTurns = baseTurns === 2 ? 2 : baseTurns * faceSign;
    const ccwTurns = (((signedTurns % 4) + 4) % 4);
    const normSuffix = baseTurns === 2 ? '2' : baseTurns === -1 ? "'" : '';
    return {
        notation: `${normalizedBase}${normSuffix}`,
        axis,
        layers,
        signedTurns,
        ccwTurns,
        isRotation: false,
        isWide,
        isSlice: isInnerSlice,
    };
}
export function parseMoves(puzzle, sequence) {
    const tokens = Array.isArray(sequence)
        ? sequence
        : sequence
            .replace(/[,()[\]]/g, ' ')
            .trim()
            .split(/\s+/)
            .filter(Boolean);
    return tokens.map((tok) => parseMove(puzzle, tok));
}
export function invertMoveNotation(notation) {
    const trimmed = notation.trim();
    if (!trimmed)
        return '';
    if (trimmed.endsWith("2'"))
        return trimmed.slice(0, -1);
    if (trimmed.endsWith('2'))
        return trimmed;
    if (trimmed.endsWith("'"))
        return trimmed.slice(0, -1);
    return `${trimmed}'`;
}
export function invertSequence(sequence) {
    const tokens = Array.isArray(sequence)
        ? sequence
        : sequence.trim().split(/\s+/).filter(Boolean);
    return tokens.reverse().map(invertMoveNotation);
}
/**
 * Count moves in a sequence according to HTM, QTM, or STM.
 * Note: rotations x, y, z count as 0 in HTM/QTM/STM metrics.
 */
export function countMovesByMetric(puzzle, moves, metric) {
    let total = 0;
    for (const m of moves) {
        const parsed = parseMove(puzzle, m);
        if (parsed.isRotation)
            continue;
        const isHalfTurn = parsed.ccwTurns === 2;
        if (metric === 'QTM') {
            const qCost = isHalfTurn ? 2 : 1;
            total += parsed.isSlice && puzzle === '3x3' ? qCost * 2 : qCost;
        }
        else if (metric === 'HTM') {
            total += parsed.isSlice && puzzle === '3x3' ? 2 : 1;
        }
        else {
            // STM: slice turns count as 1 move
            total += 1;
        }
    }
    return total;
}
/**
 * Simplify redundant consecutive same-face moves (e.g. R R -> R2, R R' -> nothing, R U R' -> R U R').
 */
export function simplifyMoves(puzzle, moves) {
    const stack = [];
    for (const raw of moves) {
        const m = parseMove(puzzle, raw);
        if (stack.length > 0) {
            const prev = stack[stack.length - 1];
            if (prev.axis === m.axis &&
                prev.layers.length === m.layers.length &&
                prev.layers.every((v, i) => v === m.layers[i])) {
                const combined = (prev.ccwTurns + m.ccwTurns) % 4;
                stack.pop();
                if (combined !== 0) {
                    // Reconstruct notation with same base
                    const base = prev.notation.replace(/['2]+$/, '');
                    // Determine how prev's 1-cw sign corresponds to ccwTurns
                    const unit = parseMove(puzzle, base);
                    let suffix = '';
                    if (combined === 2)
                        suffix = '2';
                    else if (combined === unit.ccwTurns)
                        suffix = '';
                    else
                        suffix = "'";
                    stack.push(parseMove(puzzle, `${base}${suffix}`));
                }
                continue;
            }
        }
        stack.push(m);
    }
    return stack.map((m) => m.notation);
}
/**
 * Convert an axis, layer index(es), and signed quarter turn (+1 or -1) into canonical notation.
 */
export function notationFromAxisLayer(puzzle, axis, layers, signedTurns) {
    const size = getCubeSize(puzzle);
    const sorted = [...layers].sort((a, b) => a - b);
    // Check whole-cube rotation
    if (sorted.length === size) {
        // x follows R (-1), y follows U (-1), z follows F (-1)
        const suffix = signedTurns === -1 ? '' : "'";
        return `${axis}${suffix}`;
    }
    // Check 3x3 middle slice
    if (size === 3 && sorted.length === 1 && sorted[0] === 1) {
        if (axis === 'x')
            return signedTurns === 1 ? 'M' : "M'";
        if (axis === 'y')
            return signedTurns === 1 ? 'E' : "E'";
        return signedTurns === -1 ? 'S' : "S'";
    }
    // Check wide move (2 layers from an outer face on 3x3 or 4x4)
    if (sorted.length === 2 && size >= 3) {
        const isLow = sorted[0] === 0 && sorted[1] === 1;
        const isHigh = sorted[0] === size - 2 && sorted[1] === size - 1;
        if (isLow || isHigh) {
            const faceMap = {
                x: ['Lw', 'Rw', 1, -1],
                y: ['Dw', 'Uw', 1, -1],
                z: ['Bw', 'Fw', 1, -1],
            };
            const [lowName, highName, lowSign, highSign] = faceMap[axis];
            const base = isLow ? lowName : highName;
            const cwSign = isLow ? lowSign : highSign;
            return `${base}${signedTurns === cwSign ? '' : "'"}`;
        }
    }
    // Single layer (outer or inner slice)
    const layer = sorted[0];
    const highFaces = {
        x: ['L', 'R'],
        y: ['D', 'U'],
        z: ['B', 'F'],
    };
    const [lowFace, highFace] = highFaces[axis];
    if (layer === 0) {
        return `${lowFace}${signedTurns === 1 ? '' : "'"}`;
    }
    if (layer === size - 1) {
        return `${highFace}${signedTurns === -1 ? '' : "'"}`;
    }
    // 4x4 inner slice
    if (size === 4) {
        if (layer === 1) {
            return `2${lowFace}${signedTurns === 1 ? '' : "'"}`;
        }
        if (layer === 2) {
            return `2${highFace}${signedTurns === -1 ? '' : "'"}`;
        }
    }
    throw new Error(`Unsupported layer combination [${sorted.join(',')}] on ${axis} for ${puzzle}`);
}
