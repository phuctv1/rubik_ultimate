import {
  applyMoves,
  createSolvedCube,
  CubeState,
  generateRandomLegal3x3State,
  generateRandomLegal4x4State,
  generateRandomLegal5x5State,
  generateRandomLegalMegaminxState,
  invertSequence,
  PuzzleType,
  TrainingProgressRecord,
} from '../cube-engine';
import {
  CLL_2X2_ALGORITHMS,
  CUBE4_PARITY_ALGORITHMS,
  CUBE5_ALGORITHMS,
  EG1_2X2_ALGORITHMS,
  EG2_2X2_ALGORITHMS,
  F2L_ALGORITHMS,
  MEGAMINX_ALGORITHMS,
  OLL_ALGORITHMS,
  ORTEGA_2X2_ALGORITHMS,
  PLL_ALGORITHMS,
} from '../algorithms/algDatabase';
import { solveCrossIDA } from '../solver/cube3';
import { solve4x4Centers, solve4x4Edges } from '../solver/cube4';
import { solve5x5Centers, solve5x5Edges } from '../solver/cube5';
import { solveMegaminx } from '../solver/megaminx';

export type TrainingModeId =
  | '2x2-ortega'
  | '2x2-cll'
  | '2x2-eg'
  | '3x3-cross'
  | '3x3-f2l'
  | '3x3-oll-2look'
  | '3x3-oll-full'
  | '3x3-pll-2look'
  | '3x3-pll-full'
  | '4x4-centers'
  | '4x4-edges'
  | '4x4-oll-parity'
  | '4x4-pll-parity'
  | '5x5-centers'
  | '5x5-edges'
  | '5x5-wing-parity'
  | 'megaminx-ll'
  | 'megaminx-s2l';

export type TrainingDifficulty = 'beginner' | 'intermediate' | 'pro';
export type TrainingPracticeType = 'timed' | 'recognition' | 'recall';

export interface TrainingModeConfig {
  id: TrainingModeId;
  puzzle: PuzzleType;
  label: string;
  description: string;
}

export const TRAINING_MODES: TrainingModeConfig[] = [
  { id: '2x2-ortega', puzzle: '2x2', label: 'Ortega Trainer', description: 'Practice 2×2 Ortega OLL & PBL cases' },
  { id: '2x2-cll', puzzle: '2x2', label: 'CLL Trainer', description: 'Practice 1-look 2×2 CLL last layer cases' },
  { id: '2x2-eg', puzzle: '2x2', label: 'EG (EG-1 & EG-2)', description: 'Practice 1-look 2×2 EG-1 and EG-2 cases' },
  { id: '3x3-cross', puzzle: '3x3', label: 'Cross Trainer', description: 'Inspect & solve optimal ≤8-move White cross' },
  { id: '3x3-f2l', puzzle: '3x3', label: 'F2L Trainer', description: 'Practice all 41 F2L front-right slot insertions' },
  { id: '3x3-oll-2look', puzzle: '3x3', label: '2-Look OLL', description: 'Practice EOLL & 7 OCLL corner cases' },
  { id: '3x3-oll-full', puzzle: '3x3', label: 'Full OLL (57)', description: 'Practice all 57 OLL patterns' },
  { id: '3x3-pll-2look', puzzle: '3x3', label: '2-Look PLL', description: 'Practice Corner & Edge PLLs (Aa, T, Y, Ua, Ub, H, Z)' },
  { id: '3x3-pll-full', puzzle: '3x3', label: 'Full PLL (21)', description: 'Practice all 21 PLL permutations' },
  { id: '4x4-centers', puzzle: '4x4', label: 'Center Building', description: 'Practice building 4×4 centers cleanly' },
  { id: '4x4-edges', puzzle: '4x4', label: 'Edge Pairing', description: 'Practice 3-2-3 & L2E 4×4 edge pairing' },
  { id: '4x4-oll-parity', puzzle: '4x4', label: 'OLL Parity Trainer', description: 'Practice 4×4 single edge flip OLL parity' },
  { id: '4x4-pll-parity', puzzle: '4x4', label: 'PLL Parity Trainer', description: 'Practice 4×4 opposite & adjacent PLL parity' },
  { id: '5x5-centers', puzzle: '5x5', label: '5×5 Center Building', description: 'Practice building 3×3 center blocks on 5×5' },
  { id: '5x5-edges', puzzle: '5x5', label: '5×5 Edge Pairing', description: 'Practice 5×5 wing+midge pairing & L2E' },
  { id: '5x5-wing-parity', puzzle: '5x5', label: '5×5 Wing Parity & LTC', description: 'Practice 5×5 single-edge wing parity & L2E/LTC algorithms' },
  { id: 'megaminx-ll', puzzle: 'megaminx', label: 'Megaminx Last Layer', description: 'Practice 4-Look Last Layer (EO, EP, CP, CO)' },
  { id: 'megaminx-s2l', puzzle: 'megaminx', label: 'Megaminx Scramble Drill', description: 'Practice full Westlund S2L solve paths' },
];

export interface GeneratedTrainingCase {
  caseId: string;
  caseName: string;
  puzzle: PuzzleType;
  setupMoves: string[];
  solutionMoves: string[];
  hint: string;
  choices?: string[];
  state: CubeState;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Adaptive Spaced Repetition selector:
 * Prioritizes cases that are due for review (nextReviewAt <= now), have low accuracy,
 * slow execution, or high mistake count.
 */
function pickAdaptiveEntry<T extends { id: string }>(
  pool: T[],
  mode: TrainingModeId,
  progressList: TrainingProgressRecord[],
  adaptive: boolean
): T {
  if (!adaptive || pool.length <= 1) return pickRandom(pool);

  const now = Date.now();
  const byCase = new Map<string, TrainingProgressRecord>();
  for (const p of progressList) {
    if (p.mode === mode) byCase.set(p.caseId, p);
  }

  const weighted: { item: T; weight: number }[] = pool.map((item) => {
    const rec = byCase.get(item.id);
    if (!rec) return { item, weight: 3 }; // Unseen case gets medium-high priority
    const accuracy = rec.attempts > 0 ? rec.successes / rec.attempts : 1;
    let weight = 1;
    if (rec.nextReviewAt <= now) weight += 4;
    if (accuracy < 0.75) weight += 4;
    if (rec.mistakeCount > 0) weight += Math.min(4, rec.mistakeCount);
    if (rec.avgTimeMs && rec.avgTimeMs > 4500) weight += 2;
    return { item, weight };
  });

  const totalWeight = weighted.reduce((acc, w) => acc + w.weight, 0);
  let r = Math.random() * totalWeight;
  for (const w of weighted) {
    r -= w.weight;
    if (r <= 0) return w.item;
  }
  return pool[0];
}

function buildChoices<T extends { name: string }>(entry: T, pool: T[]): string[] {
  const names = new Set<string>([entry.name]);
  let guard = 0;
  while (names.size < Math.min(4, pool.length) && guard < 20) {
    names.add(pickRandom(pool).name);
    guard++;
  }
  return Array.from(names).sort(() => Math.random() - 0.5);
}

export function generateTrainingCase(
  mode: TrainingModeId,
  options: {
    adaptive?: boolean;
    difficulty?: TrainingDifficulty;
    progress?: TrainingProgressRecord[];
  } = {}
): GeneratedTrainingCase {
  const adaptive = options.adaptive ?? true;
  const difficulty = options.difficulty ?? 'intermediate';
  const progress = options.progress ?? [];

  const aufs =
    difficulty === 'beginner'
      ? ['']
      : difficulty === 'intermediate'
      ? ['', 'U', "U'"]
      : ['', 'U', "U'", 'U2'];
  const auf = pickRandom(aufs);

  if (mode === '2x2-ortega') {
    const entry = pickAdaptiveEntry(ORTEGA_2X2_ALGORITHMS, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const setupMoves = [...inv, ...(auf ? [auf] : [])];
    const state = applyMoves(createSolvedCube('2x2'), setupMoves);
    const sol = [...(auf ? invertSequence([auf]) : []), ...entry.algorithm.split(/\s+/)];
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '2x2',
      setupMoves,
      solutionMoves: sol,
      hint: `Ortega ${entry.category}: ${entry.caseCode}`,
      choices: buildChoices(entry, ORTEGA_2X2_ALGORITHMS),
      state,
    };
  }

  if (mode === '2x2-cll') {
    const entry = pickAdaptiveEntry(CLL_2X2_ALGORITHMS, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const setupMoves = [...inv, ...(auf ? [auf] : [])];
    const state = applyMoves(createSolvedCube('2x2'), setupMoves);
    const sol = [...(auf ? invertSequence([auf]) : []), ...entry.algorithm.split(/\s+/)];
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '2x2',
      setupMoves,
      solutionMoves: sol,
      hint: `CLL group ${entry.caseCode}`,
      choices: buildChoices(entry, CLL_2X2_ALGORITHMS),
      state,
    };
  }

  if (mode === '2x2-eg') {
    const pool = [...EG1_2X2_ALGORITHMS, ...EG2_2X2_ALGORITHMS];
    const entry = pickAdaptiveEntry(pool, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const setupMoves = [...inv, ...(auf ? [auf] : [])];
    const state = applyMoves(createSolvedCube('2x2'), setupMoves);
    const sol = [...(auf ? invertSequence([auf]) : []), ...entry.algorithm.split(/\s+/)];
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '2x2',
      setupMoves,
      solutionMoves: sol,
      hint: entry.recognition || `${entry.category}: ${entry.caseCode}`,
      choices: buildChoices(entry, pool),
      state,
    };
  }

  if (mode === '3x3-cross') {
    const state = generateRandomLegal3x3State();
    const cross = solveCrossIDA(state);
    return {
      caseId: 'cross-random',
      caseName: `Optimal Cross (${cross.moves.length} moves)`,
      puzzle: '3x3',
      setupMoves: [],
      solutionMoves: cross.moves,
      hint: `First 2 cross moves: ${cross.moves.slice(0, 2).join(' ')}`,
      state,
    };
  }

  if (mode === '3x3-f2l') {
    const pool = difficulty === 'beginner' ? F2L_ALGORITHMS.slice(0, 12) : F2L_ALGORITHMS;
    const entry = pickAdaptiveEntry(pool, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const state = applyMoves(createSolvedCube('3x3'), inv);
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '3x3',
      setupMoves: inv,
      solutionMoves: entry.algorithm.split(/\s+/),
      hint: `Front-Right slot (${entry.caseCode}) — starts with ${entry.algorithm.split(' ')[0]}`,
      choices: buildChoices(entry, pool),
      state,
    };
  }

  if (mode === '3x3-oll-2look' || mode === '3x3-oll-full') {
    const pool =
      mode === '3x3-oll-2look'
        ? OLL_ALGORITHMS.filter((o) =>
            ['OLL 21', 'OLL 22', 'OLL 23', 'OLL 24', 'OLL 25', 'OLL 26', 'OLL 27', 'OLL 44', 'OLL 45'].includes(
              o.caseCode
            )
          )
        : OLL_ALGORITHMS;
    const entry = pickAdaptiveEntry(pool, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const setupMoves = [...inv, ...(auf ? [auf] : [])];
    const state = applyMoves(createSolvedCube('3x3'), setupMoves);
    const sol = [...(auf ? invertSequence([auf]) : []), ...entry.algorithm.split(/\s+/)];
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '3x3',
      setupMoves,
      solutionMoves: sol,
      hint: `Orient U face (${entry.caseCode}); starts with ${entry.algorithm.split(' ').slice(0, 2).join(' ')}`,
      choices: buildChoices(entry, pool),
      state,
    };
  }

  if (mode === '3x3-pll-2look' || mode === '3x3-pll-full') {
    const pool =
      mode === '3x3-pll-2look'
        ? PLL_ALGORITHMS.filter((p) => ['Aa', 'T', 'Y', 'Ua', 'Ub', 'H', 'Z'].includes(p.caseCode))
        : PLL_ALGORITHMS;
    const entry = pickAdaptiveEntry(pool, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const setupMoves = [...inv, ...(auf ? [auf] : [])];
    const state = applyMoves(createSolvedCube('3x3'), setupMoves);
    const sol = [...(auf ? invertSequence([auf]) : []), ...entry.algorithm.split(/\s+/)];
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '3x3',
      setupMoves,
      solutionMoves: sol,
      hint: entry.recognition || `PLL ${entry.caseCode}`,
      choices: buildChoices(entry, pool),
      state,
    };
  }

  if (mode === '4x4-centers') {
    const { state, scramble } = generateRandomLegal4x4State();
    const res = solve4x4Centers(state);
    return {
      caseId: '4x4-centers-random',
      caseName: `4×4 Center Building (${res.moves.length} moves)`,
      puzzle: '4x4',
      setupMoves: scramble.split(/\s+/),
      solutionMoves: res.moves,
      hint: 'Build White (U) -> Yellow (D) -> Green (F) -> Red (R) -> Last Two Centers',
      state,
    };
  }

  if (mode === '4x4-edges') {
    const { state: raw } = generateRandomLegal4x4State();
    const centersSolved = solve4x4Centers(raw).stateAfter;
    const res = solve4x4Edges(centersSolved);
    return {
      caseId: '4x4-edges-random',
      caseName: `4×4 Edge Pairing (${res.moves.length} moves)`,
      puzzle: '4x4',
      setupMoves: [],
      solutionMoves: res.moves,
      hint: 'Pair wings at FL & FR using 2U slice-insert-slice, then resolve Last Two Edges',
      state: centersSolved,
    };
  }

  if (mode === '4x4-oll-parity') {
    const pool = CUBE4_PARITY_ALGORITHMS.filter((a) => a.category === '4x4 OLL Parity');
    const entry = pickAdaptiveEntry(pool, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const state = applyMoves(createSolvedCube('4x4'), inv);
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '4x4',
      setupMoves: inv,
      solutionMoves: entry.algorithm.split(/\s+/),
      hint: entry.recognition || 'Single flipped edge pair on U',
      choices: buildChoices(entry, pool),
      state,
    };
  }

  if (mode === '4x4-pll-parity') {
    const pool = CUBE4_PARITY_ALGORITHMS.filter((a) => a.category === '4x4 PLL Parity');
    const entry = pickAdaptiveEntry(pool, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm);
    const state = applyMoves(createSolvedCube('4x4'), inv);
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '4x4',
      setupMoves: inv,
      solutionMoves: entry.algorithm.split(/\s+/),
      hint: entry.recognition || '2-edge swap impossible on 3×3',
      choices: buildChoices(entry, pool),
      state,
    };
  }

  if (mode === '5x5-centers') {
    const { state, scramble } = generateRandomLegal5x5State();
    const res = solve5x5Centers(state);
    return {
      caseId: '5x5-centers-random',
      caseName: `5×5 Center Building (${res.moves.length} moves)`,
      puzzle: '5x5',
      setupMoves: scramble.split(/\s+/),
      solutionMoves: res.moves,
      hint: 'Build U (White) -> D (Yellow) -> F -> R -> Last Two Centers (B & L)',
      state,
    };
  }

  if (mode === '5x5-edges') {
    const { state: raw } = generateRandomLegal5x5State();
    const centersSolved = solve5x5Centers(raw).stateAfter;
    const res = solve5x5Edges(centersSolved);
    return {
      caseId: '5x5-edges-random',
      caseName: `5×5 Edge Pairing (${res.moves.length} moves)`,
      puzzle: '5x5',
      setupMoves: [],
      solutionMoves: res.moves,
      hint: 'Pair treadle wings using 2U/2D slice-insert-slice, then L2E & wing parity',
      state: centersSolved,
    };
  }

  if (mode === '5x5-wing-parity') {
    const entry = pickAdaptiveEntry(CUBE5_ALGORITHMS, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm, '5x5');
    const state = applyMoves(createSolvedCube('5x5'), inv);
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: '5x5',
      setupMoves: inv,
      solutionMoves: entry.algorithm.split(/\s+/),
      hint: entry.recognition || 'Pure 5×5 wing parity / L2E trigger',
      choices: buildChoices(entry, CUBE5_ALGORITHMS),
      state,
    };
  }

  if (mode === 'megaminx-ll') {
    const entry = pickAdaptiveEntry(MEGAMINX_ALGORITHMS, mode, progress, adaptive);
    const inv = invertSequence(entry.algorithm, 'megaminx');
    const setupMoves = [...inv, ...(auf ? [auf] : [])];
    const state = applyMoves(createSolvedCube('megaminx'), setupMoves);
    const sol = [...(auf ? invertSequence([auf], 'megaminx') : []), ...entry.algorithm.split(/\s+/)];
    return {
      caseId: entry.id,
      caseName: entry.name,
      puzzle: 'megaminx',
      setupMoves,
      solutionMoves: sol,
      hint: entry.recognition || 'Megaminx U-face Last Layer commutator',
      choices: buildChoices(entry, MEGAMINX_ALGORITHMS),
      state,
    };
  }

  const { state, scramble } = generateRandomLegalMegaminxState();
  const res = solveMegaminx(state, 'westlund');
  return {
    caseId: 'megaminx-s2l-random',
    caseName: `Megaminx S2L + LL (${res.moves.length} moves)`,
    puzzle: 'megaminx',
    setupMoves: scramble.split(/\s+/),
    solutionMoves: res.moves,
    hint: 'Solve D-Star -> D-Corners -> Equator/S2L layers -> U Last Layer (EO/EP/CP/CO)',
    state,
  };
}
