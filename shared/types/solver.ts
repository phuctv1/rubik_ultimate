import { PuzzleType } from './cube';

export type SolverMethod2x2 = 'optimal' | 'ortega' | 'cll' | 'eg1' | 'eg2' | 'beginner';
export type SolverMethod3x3 = 'kociemba' | 'cfop' | 'cfop_2look' | 'beginner' | 'roux';
export type SolverMethod4x4 = 'reduction' | 'yau';
export type SolverMethod5x5 = 'reduction' | 'freeslice';
export type SolverMethodMegaminx = 'lbl' | 'westlund';

export type SolverMethod =
  | SolverMethod2x2
  | SolverMethod3x3
  | SolverMethod4x4
  | SolverMethod5x5
  | SolverMethodMegaminx;

export type OptimizationGoal = 'shortest' | 'fastest' | 'beginner' | 'cfop';
export type MoveMetric = 'HTM' | 'QTM' | 'STM';

export interface SolutionPhase {
  name: string;
  description: string;
  moves: string[];
  caseName?: string;
  recognition?: string;
  alternatives?: string[];
}

export interface OptimalityBound {
  isProvenOptimal: boolean;
  metric: MoveMetric;
  lowerBound?: number;
  maxSearchDepth?: number;
  note: string;
}

export interface SolverResult {
  puzzle: PuzzleType;
  method: string;
  methodId?: SolverMethod;
  goal: OptimizationGoal;
  metric: MoveMetric;
  moves: string[];
  notation: string;
  moveCount: {
    htm: number;
    qtm: number;
    stm: number;
  };
  estimatedExecutionMs: number;
  executionDifficulty: 'Easy' | 'Moderate' | 'Technical' | 'Expert';
  regripCount: number;
  rotationCount: number;
  phases: SolutionPhase[];
  computeTimeMs: number;
  optimality: OptimalityBound;
  verifiedSolved: boolean;
  parityDetected?: {
    ollParity: boolean;
    pllParity: boolean;
  };
}

export interface SolverRequest {
  puzzle: PuzzleType;
  stickers: number[];
  method: SolverMethod;
  goal: OptimizationGoal;
  metric: MoveMetric;
}

export interface SolverComparisonRequest {
  puzzle: PuzzleType;
  stickers: number[];
  metric: MoveMetric;
}
