import {
  applyMoves,
  CubeState,
  isSolved,
  simplifyMoves,
  SolutionPhase,
} from '../../cube-engine';
import { solve3x3CFOP, solve3x3Kociemba } from '../cube3';
import { areCentersSolved5x5, solve5x5Centers } from './centers5x5';
import { areAllEdgesPaired5x5, solve5x5Edges } from './edges5x5';

const fIdx5 = (face: number, r: number, c: number) => face * 25 + r * 5 + c;
const fIdx3 = (face: number, r: number, c: number) => face * 9 + r * 3 + c;

export function reduce5x5To3x3(s5: CubeState): CubeState {
  const s3 = new Uint8Array(54);
  for (let face = 0; face < 6; face++) {
    s3[fIdx3(face, 0, 0)] = s5.stickers[fIdx5(face, 0, 0)];
    s3[fIdx3(face, 0, 2)] = s5.stickers[fIdx5(face, 0, 4)];
    s3[fIdx3(face, 2, 0)] = s5.stickers[fIdx5(face, 4, 0)];
    s3[fIdx3(face, 2, 2)] = s5.stickers[fIdx5(face, 4, 4)];

    s3[fIdx3(face, 0, 1)] = s5.stickers[fIdx5(face, 0, 2)];
    s3[fIdx3(face, 1, 0)] = s5.stickers[fIdx5(face, 2, 0)];
    s3[fIdx3(face, 1, 2)] = s5.stickers[fIdx5(face, 2, 4)];
    s3[fIdx3(face, 2, 1)] = s5.stickers[fIdx5(face, 4, 2)];

    s3[fIdx3(face, 1, 1)] = s5.stickers[fIdx5(face, 2, 2)];
  }
  return { size: 3, puzzle: '3x3', stickers: s3 };
}

function expand3x3MovesFor5x5(moves: string[]): string[] {
  // On a reduced 5x5 (outer layers x/y/z in {0,4}, middle treadle in {1,2,3}),
  // 3x3 wide/slice moves move ALL three middle layers {1,2,3} together cleanly via outer + rotation.
  const map: Record<string, string[]> = {
    Rw: ['L', 'x'],
    "Rw'": ["L'", "x'"],
    Rw2: ['L2', 'x2'],
    Lw: ['R', "x'"],
    "Lw'": ["R'", 'x'],
    Lw2: ['R2', 'x2'],
    Uw: ['D', 'y'],
    "Uw'": ["D'", "y'"],
    Uw2: ['D2', 'y2'],
    Dw: ['U', "y'"],
    "Dw'": ["U'", 'y'],
    Dw2: ['U2', 'y2'],
    Fw: ['B', 'z'],
    "Fw'": ["B'", "z'"],
    Fw2: ['B2', 'z2'],
    Bw: ['F', "z'"],
    "Bw'": ["F'", 'z'],
    Bw2: ['F2', 'z2'],
    M: ['R', "L'", "x'"],
    "M'": ["R'", 'L', 'x'],
    M2: ['R2', 'L2', 'x2'],
    E: ['U', "D'", "y'"],
    "E'": ["U'", 'D', 'y'],
    E2: ['U2', 'D2', 'y2'],
    S: ["F'", 'B', 'z'],
    "S'": ['F', "B'", "z'"],
    S2: ['F2', 'B2', 'z2'],
  };
  return moves.flatMap((m) => map[m] ?? [m]);
}

export function solve5x5(
  inputState: CubeState,
  options: { method?: 'reduction' | 'freeslice'; fast3x3?: boolean } = {}
): {
  moves: string[];
  phases: SolutionPhase[];
  wingParityFixed: boolean;
} {
  if (isSolved(inputState)) {
    return { moves: [], phases: [], wingParityFixed: false };
  }

  const method = options.method ?? 'reduction';
  const fast3x3 = options.fast3x3 ?? true;
  const phases: SolutionPhase[] = [];
  let cur = inputState;

  if (!areCentersSolved5x5(cur)) {
    const cRes = solve5x5Centers(cur);
    cur = cRes.stateAfter;
    phases.push(...cRes.phases);
  }

  let wingParityFixed = false;
  if (!areAllEdgesPaired5x5(cur)) {
    const eRes = solve5x5Edges(cur);
    cur = eRes.stateAfter;
    wingParityFixed = eRes.wingParityFixed;
    for (const p of eRes.phases) {
      phases.push(
        method === 'freeslice' ? { ...p, name: p.name.replace('5×5 ', 'Freeslice ') } : p
      );
    }
  }

  if (!isSolved(cur)) {
    const s3 = reduce5x5To3x3(cur);
    if (fast3x3) {
      const kMoves = solve3x3Kociemba(s3).moves;
      cur = applyMoves(cur, kMoves);
      phases.push({
        name: '3×3 Stage (Optimal Reduction)',
        description: 'Solve reduced 3×3 state with Two-Phase Kociemba',
        moves: kMoves,
      });
    } else {
      const cfopRes = solve3x3CFOP(s3, false);
      const expanded = expand3x3MovesFor5x5(cfopRes.moves);
      cur = applyMoves(cur, expanded);
      for (const p of cfopRes.phases) {
        phases.push({
          ...p,
          name: `3×3 ${p.name}`,
          moves: expand3x3MovesFor5x5(p.moves),
        });
      }
    }
  }

  if (!isSolved(cur)) {
    throw new Error('5x5 solver failed final solved-state verification');
  }

  return {
    moves: simplifyMoves('5x5', phases.flatMap((p) => p.moves)),
    phases: phases.map((p) => ({ ...p, moves: simplifyMoves('5x5', p.moves) })),
    wingParityFixed,
  };
}
