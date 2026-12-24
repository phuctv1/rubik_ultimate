import { Axis, ParsedMove, PuzzleType } from '../types/cube';
import { MoveMetric } from '../types/solver';
import { invertMegaminxNotation, parseMegaminxMove } from '../cube-engine/megaminxEngine';

const OUTER_FACES = new Set(['U', 'R', 'F', 'D', 'L', 'B']);
const SLICE_MOVES = new Set(['M', 'E', 'S']);
const ROTATIONS = new Set(['x', 'y', 'z']);

export function getCubeSize(puzzle: PuzzleType): 2 | 3 | 4 | 5 {
  if (puzzle === '2x2') return 2;
  if (puzzle === '3x3') return 3;
  if (puzzle === '4x4') return 4;
  if (puzzle === '5x5') return 5;
  throw new Error('Megaminx is a dodecahedron, not an NxN cube');
}

/**
 * Parse a single move token (e.g. "R", "R'", "R2", "Rw", "2R'", "3Rw", "M2", "x", "R++", "D--")
 * for a given puzzle type.
 */
export function parseMove(puzzle: PuzzleType, rawToken: string): ParsedMove {
  const token = rawToken.trim();
  if (!token) {
    throw new Error('Empty move token');
  }

  if (puzzle === 'megaminx') {
    return parseMegaminxMove(token);
  }

  const size = getCubeSize(puzzle);

  // Match optional leading layer count (e.g. 2R, 3Rw), base letter, optional 'w', optional suffix (' or 2 or 2')
  const match = token.match(/^(\d+)?([URFDLBMESxyzurfdlb])(w)?(['2]{1,2})?$/);
  if (!match) {
    throw new Error(`Invalid move notation "${token}" for ${puzzle}`);
  }

  const [, numPrefixStr, rawBase, wFlag, suffix = ''] = match;
  const numPrefix = numPrefixStr ? parseInt(numPrefixStr, 10) : undefined;

  let baseTurns = 1;
  if (suffix === "'") {
    baseTurns = -1;
  } else if (suffix === '2' || suffix === "2'") {
    baseTurns = 2;
  } else if (suffix !== '') {
    throw new Error(`Invalid move modifier "${suffix}" in "${token}"`);
  }

  const isLowerFace = /^[urfdlb]$/.test(rawBase);
  const upperBase = rawBase.toUpperCase();

  // Cube rotations: x, y, z
  if (ROTATIONS.has(rawBase)) {
    if (numPrefix !== undefined || wFlag) {
      throw new Error(`Invalid rotation "${token}"`);
    }
    const axis = rawBase as Axis;
    const signedTurns = baseTurns === 2 ? 2 : -baseTurns;
    const ccwTurns = (((signedTurns % 4) + 4) % 4) as 1 | 2 | 3;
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

  // Middle slice moves: M, E, S (valid on odd cubes 3x3 and 5x5)
  if (SLICE_MOVES.has(upperBase) && !isLowerFace) {
    if (size !== 3 && size !== 5) {
      throw new Error(`Slice move "${token}" is only supported on 3x3 and 5x5`);
    }
    if (numPrefix !== undefined || wFlag) {
      throw new Error(`Invalid slice move "${token}"`);
    }
    let axis: Axis = 'x';
    let posSign = 1;
    if (upperBase === 'M') {
      axis = 'x';
      posSign = 1;
    } else if (upperBase === 'E') {
      axis = 'y';
      posSign = 1;
    } else {
      axis = 'z';
      posSign = -1;
    }
    const signedTurns = baseTurns === 2 ? 2 : baseTurns * posSign;
    const ccwTurns = (((signedTurns % 4) + 4) % 4) as 1 | 2 | 3;
    const normSuffix = baseTurns === 2 ? '2' : baseTurns === -1 ? "'" : '';
    return {
      notation: `${upperBase}${normSuffix}`,
      axis,
      layers: [(size - 1) / 2],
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

  let axis: Axis;
  let fromHighSide: boolean;
  let faceSign: number;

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

  let layers: number[];
  let normalizedBase: string;

  if (isInnerSlice) {
    const sliceDepth = numPrefix!;
    if (sliceDepth < 2 || sliceDepth > size - 1) {
      throw new Error(`Invalid inner slice depth "${token}" for ${puzzle}`);
    }
    const layerIdx = fromHighSide ? size - sliceDepth : sliceDepth - 1;
    layers = [layerIdx];
    normalizedBase = `${sliceDepth}${upperBase}`;
  } else if (isWide) {
    const width = numPrefix ?? 2;
    if (width < 2 || width > size - 1) {
      throw new Error(`Invalid wide move width "${token}" for ${puzzle}`);
    }
    layers = [];
    for (let k = 0; k < width; k++) {
      layers.push(fromHighSide ? size - 1 - k : k);
    }
    normalizedBase = width === 2 ? `${upperBase}w` : `${width}${upperBase}w`;
  } else {
    layers = [fromHighSide ? size - 1 : 0];
    normalizedBase = upperBase;
  }

  const signedTurns = baseTurns === 2 ? 2 : baseTurns * faceSign;
  const ccwTurns = (((signedTurns % 4) + 4) % 4) as 1 | 2 | 3;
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

export function parseMoves(puzzle: PuzzleType, sequence: string | string[]): ParsedMove[] {
  const tokens = Array.isArray(sequence)
    ? sequence
    : sequence
        .replace(/[,()[\]]/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

  return tokens.map((tok) => parseMove(puzzle, tok));
}

export function invertMoveNotation(notation: string, puzzle?: PuzzleType): string {
  const trimmed = notation.trim();
  if (!trimmed) return '';
  if (
    puzzle === 'megaminx' ||
    trimmed.endsWith('++') ||
    trimmed.endsWith('--') ||
    /^(DBR|DBL|BR|BL|DR|DL)/.test(trimmed)
  ) {
    return invertMegaminxNotation(trimmed);
  }
  if (trimmed.endsWith("2'")) return trimmed.slice(0, -1);
  if (trimmed.endsWith('2')) return trimmed;
  if (trimmed.endsWith("'")) return trimmed.slice(0, -1);
  return `${trimmed}'`;
}

export function invertSequence(sequence: string | string[], puzzle?: PuzzleType): string[] {
  const tokens = Array.isArray(sequence)
    ? sequence
    : sequence.trim().split(/\s+/).filter(Boolean);
  return [...tokens].reverse().map((t) => invertMoveNotation(t, puzzle));
}

/**
 * Count moves in a sequence according to HTM, QTM, or STM.
 * Note: rotations x, y, z count as 0 in HTM/QTM/STM metrics.
 */
export function countMovesByMetric(puzzle: PuzzleType, moves: string[], metric: MoveMetric): number {
  let total = 0;
  for (const m of moves) {
    const parsed = parseMove(puzzle, m);
    if (parsed.isRotation) continue;
    if (puzzle === 'megaminx' && parsed.megaminx) {
      const steps = Math.abs(parsed.megaminx.signedTurns);
      total += metric === 'QTM' ? steps : 1;
      continue;
    }
    const isHalfTurn = parsed.ccwTurns === 2;
    if (metric === 'QTM') {
      const qCost = isHalfTurn ? 2 : 1;
      total += parsed.isSlice && (puzzle === '3x3' || puzzle === '5x5') ? qCost * 2 : qCost;
    } else if (metric === 'HTM') {
      total += parsed.isSlice && (puzzle === '3x3' || puzzle === '5x5') ? 2 : 1;
    } else {
      total += 1;
    }
  }
  return total;
}

/**
 * Simplify redundant consecutive same-face moves.
 */
export function simplifyMoves(puzzle: PuzzleType, moves: string[]): string[] {
  if (puzzle === 'megaminx') {
    const stack: ParsedMove[] = [];
    for (const raw of moves) {
      const m = parseMove('megaminx', raw);
      const mm = m.megaminx!;
      if (stack.length > 0) {
        const prev = stack[stack.length - 1];
        const pm = prev.megaminx!;
        if (
          pm.face === mm.face &&
          pm.isDeepCut === mm.isDeepCut &&
          pm.isRotation === mm.isRotation
        ) {
          const combined = (pm.ccwTurns + mm.ccwTurns) % 5;
          stack.pop();
          if (combined !== 0) {
            if (pm.isDeepCut) {
              const base = prev.notation.slice(0, -2);
              if (combined === 3) stack.push(parseMove('megaminx', `${base}++`));
              else if (combined === 2) stack.push(parseMove('megaminx', `${base}--`));
              else {
                // Single 72-deg deep cut (rare): keep unmerged
                stack.push(prev, m);
              }
            } else {
              const base = prev.notation.replace(/['2]+$/, '');
              // ccwTurns = (-cwSteps) mod 5 => cwSteps = (-combined) mod 5
              const cw = (5 - combined) % 5;
              const suffix = cw === 1 ? '' : cw === 2 ? '2' : cw === 3 ? "2'" : "'";
              stack.push(parseMove('megaminx', `${base}${suffix}`));
            }
          }
          continue;
        }
      }
      stack.push(m);
    }
    return stack.map((m) => m.notation);
  }

  const stack: ParsedMove[] = [];
  for (const raw of moves) {
    const m = parseMove(puzzle, raw);
    if (stack.length > 0) {
      const prev = stack[stack.length - 1];
      if (
        prev.axis === m.axis &&
        prev.layers.length === m.layers.length &&
        prev.layers.every((v, i) => v === m.layers[i])
      ) {
        const combined = (prev.ccwTurns + m.ccwTurns) % 4;
        stack.pop();
        if (combined !== 0) {
          const base = prev.notation.replace(/['2]+$/, '');
          const unit = parseMove(puzzle, base);
          let suffix = '';
          if (combined === 2) suffix = '2';
          else if (combined === unit.ccwTurns) suffix = '';
          else suffix = "'";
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
export function notationFromAxisLayer(
  puzzle: PuzzleType,
  axis: Axis,
  layers: number[],
  signedTurns: 1 | -1
): string {
  const size = getCubeSize(puzzle);
  const sorted = [...layers].sort((a, b) => a - b);

  // Check whole-cube rotation
  if (sorted.length === size) {
    const suffix = signedTurns === -1 ? '' : "'";
    return `${axis}${suffix}`;
  }

  // Check middle slice on odd cubes (3x3 and 5x5)
  if ((size === 3 || size === 5) && sorted.length === 1 && sorted[0] === (size - 1) / 2) {
    if (axis === 'x') return signedTurns === 1 ? 'M' : "M'";
    if (axis === 'y') return signedTurns === 1 ? 'E' : "E'";
    return signedTurns === -1 ? 'S' : "S'";
  }

  // Check wide move (2 or 3 layers from an outer face on >=3x3)
  if (sorted.length >= 2 && size >= 3) {
    const width = sorted.length;
    const isLow = sorted.every((v, i) => v === i);
    const isHigh = sorted.every((v, i) => v === size - width + i);
    if (isLow || isHigh) {
      const faceMap: Record<Axis, [string, string, number, number]> = {
        x: ['L', 'R', 1, -1],
        y: ['D', 'U', 1, -1],
        z: ['B', 'F', 1, -1],
      };
      const [lowName, highName, lowSign, highSign] = faceMap[axis];
      const face = isLow ? lowName : highName;
      const cwSign = isLow ? lowSign : highSign;
      const prefix = width === 2 ? `${face}w` : `${width}${face}w`;
      return `${prefix}${signedTurns === cwSign ? '' : "'"}`;
    }
  }

  // Single layer (outer or inner slice)
  const layer = sorted[0];
  const highFaces: Record<Axis, [string, string]> = {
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

  // Inner slice for 4x4 & 5x5
  if (size === 4 || size === 5) {
    if (layer <= (size - 1) / 2) {
      const depth = layer + 1;
      return `${depth}${lowFace}${signedTurns === 1 ? '' : "'"}`;
    }
    const depth = size - layer;
    return `${depth}${highFace}${signedTurns === -1 ? '' : "'"}`;
  }

  throw new Error(`Unsupported layer combination [${sorted.join(',')}] on ${axis} for ${puzzle}`);
}
