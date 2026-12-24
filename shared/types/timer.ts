import { PuzzleType } from './cube';

export type PenaltyType = 'OK' | '+2' | 'DNF';

export interface SolveRecord {
  id: string;
  puzzle: PuzzleType;
  sessionId: string;
  scramble: string;
  rawTimeMs: number;
  penalty: PenaltyType;
  effectiveTimeMs: number | null; // null for DNF
  notes?: string;
  createdAt: number;
}

export interface TimerSession {
  id: string;
  name: string;
  puzzle: PuzzleType;
  createdAt: number;
}

export interface TimerStats {
  count: number;
  dnfCount: number;
  currentSingle: number | null;
  bestSingle: number | null;
  ao5: number | null;
  bestAo5: number | null;
  ao12: number | null;
  bestAo12: number | null;
  ao50: number | null;
  ao100: number | null;
  mean: number | null;
  average: number | null;
}

export interface TrimmedAverageDetails {
  averageMs: number | null;
  trimmedCount: number;
  /** IDs of solves dropped as fastest (best) or slowest (worst / DNF) */
  bestExcludedIds: string[];
  worstExcludedIds: string[];
  includedIds: string[];
}

export interface AlgorithmEntry {
  id: string;
  puzzle: PuzzleType;
  category: string;
  name: string;
  caseCode: string;
  algorithm: string;
  alternativeAlgs?: string[];
  setup?: string;
  recognition?: string;
  executionTips?: string;
  isFavorite?: boolean;
  isLearned?: boolean;
  notes?: string;
}

export interface TrainingProgressRecord {
  id: string;
  puzzle: PuzzleType;
  mode: string;
  caseId: string;
  attempts: number;
  successes: number;
  mistakeCount: number;
  bestTimeMs: number | null;
  avgTimeMs: number | null;
  easeFactor: number;
  intervalDays: number;
  nextReviewAt: number;
  lastPracticedAt: number;
}

export type ThemeMode = 'dark' | 'light' | 'system';
export type RenderQuality = 'standard' | 'high' | 'performance';
export type UIMode = 'beginner' | 'advanced';

export interface UserPreferences {
  defaultPuzzle: PuzzleType;
  theme: ThemeMode;
  uiMode: UIMode;
  inspectionEnabled: boolean;
  inspectionSeconds: number;
  timerDecimals: 2 | 3;
  timerFontSize: 'md' | 'lg' | 'xl';
  autoSaveTimer: boolean;
  animationSpeedMs: number;
  colorScheme: Record<number, string>;
  plasticColor: string;
  cubeScale: number;
  stickerGap: number;
  bevelSize: number;
  renderQuality: RenderQuality;
  lightingIntensity: number;
  bgPreset: 'obsidian' | 'midnight' | 'slate' | 'studio';
  showMoveGuide: boolean;
  soundEnabled: boolean;
}
