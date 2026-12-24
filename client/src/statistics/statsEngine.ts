import {
  PenaltyType,
  PuzzleType,
  SolveRecord,
  TimerStats,
  TrainingProgressRecord,
  TrimmedAverageDetails,
} from '../cube-engine';

export function formatTimeMs(ms: number | null | undefined, decimals = 2): string {
  if (ms === null || ms === undefined) return 'DNF';
  if (!Number.isFinite(ms)) return '—';
  const totalSec = ms / 1000;
  if (totalSec < 60) {
    return totalSec.toFixed(decimals);
  }
  const mins = Math.floor(totalSec / 60);
  const remSec = totalSec - mins * 60;
  return `${mins}:${remSec < 10 ? '0' : ''}${remSec.toFixed(decimals)}`;
}

export function getEffectiveTime(rawTimeMs: number, penalty: PenaltyType): number | null {
  if (penalty === 'DNF') return null;
  if (penalty === '+2') return rawTimeMs + 2000;
  return rawTimeMs;
}

/**
 * Computes WCA-style trimmed average of the most recent `n` solves,
 * and returns the exact solve IDs excluded as best & worst.
 */
export function computeTrimmedAverageDetails(
  solvesNewestFirst: SolveRecord[],
  n: number
): TrimmedAverageDetails {
  if (solvesNewestFirst.length < n || n < 3) {
    return {
      averageMs: null,
      trimmedCount: 0,
      bestExcludedIds: [],
      worstExcludedIds: [],
      includedIds: [],
    };
  }
  const window = solvesNewestFirst.slice(0, n);
  const trim = n === 5 || n === 12 ? 1 : Math.max(1, Math.ceil(n * 0.05));

  const sorted = [...window].sort((a, b) => {
    const av = a.effectiveTimeMs;
    const bv = b.effectiveTimeMs;
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    return av - bv;
  });

  const bestExcluded = sorted.slice(0, trim);
  const worstExcluded = sorted.slice(n - trim);
  const middle = sorted.slice(trim, n - trim);
  const dnfsInMiddle = middle.filter((s) => s.effectiveTimeMs === null).length;

  if (dnfsInMiddle > 0 || middle.length === 0) {
    return {
      averageMs: null,
      trimmedCount: trim,
      bestExcludedIds: bestExcluded.map((s) => s.id),
      worstExcludedIds: worstExcluded.map((s) => s.id),
      includedIds: middle.map((s) => s.id),
    };
  }

  const sum = middle.reduce((acc, s) => acc + (s.effectiveTimeMs as number), 0);
  return {
    averageMs: Math.round(sum / middle.length),
    trimmedCount: trim,
    bestExcludedIds: bestExcluded.map((s) => s.id),
    worstExcludedIds: worstExcluded.map((s) => s.id),
    includedIds: middle.map((s) => s.id),
  };
}

export function computeTrimmedAverage(
  solvesNewestFirst: SolveRecord[],
  n: number
): number | null {
  return computeTrimmedAverageDetails(solvesNewestFirst, n).averageMs;
}

export function computeBestWindowAverage(
  solvesNewestFirst: SolveRecord[],
  n: number
): number | null {
  if (solvesNewestFirst.length < n) return null;
  let best: number | null = null;
  for (let i = 0; i <= solvesNewestFirst.length - n; i++) {
    const avg = computeTrimmedAverage(solvesNewestFirst.slice(i, i + n), n);
    if (avg !== null && (best === null || avg < best)) {
      best = avg;
    }
  }
  return best;
}

export function computeSessionStats(solvesNewestFirst: SolveRecord[]): TimerStats {
  const count = solvesNewestFirst.length;
  if (count === 0) {
    return {
      count: 0,
      dnfCount: 0,
      currentSingle: null,
      bestSingle: null,
      ao5: null,
      bestAo5: null,
      ao12: null,
      bestAo12: null,
      ao50: null,
      ao100: null,
      mean: null,
      average: null,
    };
  }

  let dnfCount = 0;
  let bestSingle: number | null = null;
  let validSum = 0;
  let validCount = 0;

  for (const s of solvesNewestFirst) {
    if (s.effectiveTimeMs === null) {
      dnfCount++;
    } else {
      validSum += s.effectiveTimeMs;
      validCount++;
      if (bestSingle === null || s.effectiveTimeMs < bestSingle) {
        bestSingle = s.effectiveTimeMs;
      }
    }
  }

  const mean = validCount > 0 ? Math.round(validSum / validCount) : null;
  const average =
    count >= 3 ? computeTrimmedAverage(solvesNewestFirst, count) : mean;

  return {
    count,
    dnfCount,
    currentSingle: solvesNewestFirst[0].effectiveTimeMs,
    bestSingle,
    ao5: computeTrimmedAverage(solvesNewestFirst, 5),
    bestAo5: computeBestWindowAverage(solvesNewestFirst, 5),
    ao12: computeTrimmedAverage(solvesNewestFirst, 12),
    bestAo12: computeBestWindowAverage(solvesNewestFirst, 12),
    ao50: computeTrimmedAverage(solvesNewestFirst, 50),
    ao100: computeTrimmedAverage(solvesNewestFirst, 100),
    mean,
    average,
  };
}

export type TimePeriodFilter = 'all' | '24h' | '7d' | '30d';

export function filterSolves(
  solves: SolveRecord[],
  opts: {
    puzzle?: PuzzleType | 'all';
    sessionId?: string | 'all';
    period?: TimePeriodFilter;
    nowMs?: number;
  }
): SolveRecord[] {
  const now = opts.nowMs ?? Date.now();
  const cutoff =
    opts.period === '24h'
      ? now - 24 * 3600 * 1000
      : opts.period === '7d'
      ? now - 7 * 24 * 3600 * 1000
      : opts.period === '30d'
      ? now - 30 * 24 * 3600 * 1000
      : 0;

  return solves.filter((s) => {
    if (opts.puzzle && opts.puzzle !== 'all' && s.puzzle !== opts.puzzle) return false;
    if (opts.sessionId && opts.sessionId !== 'all' && s.sessionId !== opts.sessionId) return false;
    if (cutoff > 0 && s.createdAt < cutoff) return false;
    return true;
  });
}

export interface TrendPoint {
  index: number;
  id: string;
  singleMs: number | null;
  ao5Ms: number | null;
  ao12Ms: number | null;
  createdAt: number;
}

export function computeTrendSeries(solvesNewestFirst: SolveRecord[], limit = 60): TrendPoint[] {
  const chronological = [...solvesNewestFirst].reverse().slice(-limit);
  const points: TrendPoint[] = [];
  // Build rolling windows from oldest to newest
  for (let i = 0; i < chronological.length; i++) {
    const sliceNewestFirst = chronological.slice(0, i + 1).reverse();
    points.push({
      index: i + 1,
      id: chronological[i].id,
      singleMs: chronological[i].effectiveTimeMs,
      ao5Ms: sliceNewestFirst.length >= 5 ? computeTrimmedAverage(sliceNewestFirst, 5) : null,
      ao12Ms: sliceNewestFirst.length >= 12 ? computeTrimmedAverage(sliceNewestFirst, 12) : null,
      createdAt: chronological[i].createdAt,
    });
  }
  return points;
}

export interface PerformanceInsight {
  id: string;
  kind: 'positive' | 'warning' | 'info';
  text: string;
}

/**
 * Generates strictly data-backed insights from real solves & training progress.
 * Never fabricates insights when supporting data does not exist.
 */
export function generateDataInsights(
  solvesNewestFirst: SolveRecord[],
  trainingProgress: TrainingProgressRecord[],
  puzzle: PuzzleType
): PerformanceInsight[] {
  const insights: PerformanceInsight[] = [];
  const pSolves = solvesNewestFirst.filter((s) => s.puzzle === puzzle);

  if (pSolves.length >= 10) {
    const recent5 = computeTrimmedAverage(pSolves.slice(0, 5), 5);
    const prev5 = computeTrimmedAverage(pSolves.slice(5, 10), 5);
    if (recent5 !== null && prev5 !== null) {
      const diff = prev5 - recent5;
      if (diff > 150) {
        insights.push({
          id: 'ao5-improved',
          kind: 'positive',
          text: `Your ${puzzle} Ao5 improved by ${(diff / 1000).toFixed(2)}s (${formatTimeMs(prev5)} -> ${formatTimeMs(recent5)}) over the last 5 solves.`,
        });
      } else if (diff < -250) {
        insights.push({
          id: 'ao5-slower',
          kind: 'info',
          text: `Your latest ${puzzle} Ao5 (${formatTimeMs(recent5)}) is ${(Math.abs(diff) / 1000).toFixed(2)}s slower than the previous 5-solve block.`,
        });
      }
    }
  }

  const stats = computeSessionStats(pSolves);
  if (stats.count >= 5 && stats.dnfCount > 0) {
    const dnfRate = Math.round((stats.dnfCount / stats.count) * 100);
    if (dnfRate >= 10) {
      insights.push({
        id: 'dnf-rate',
        kind: 'warning',
        text: `${dnfRate}% of your ${puzzle} solves (${stats.dnfCount}/${stats.count}) are DNFs; slow down inspection/last-layer verification to reduce penalties.`,
      });
    }
  }

  const weakTraining = trainingProgress
    .filter((t) => t.puzzle === puzzle && t.attempts >= 2)
    .map((t) => ({
      ...t,
      accuracy: t.successes / t.attempts,
    }))
    .filter((t) => t.accuracy < 0.7 || t.mistakeCount >= 2)
    .sort((a, b) => a.accuracy - b.accuracy);

  if (weakTraining.length > 0) {
    const worst = weakTraining[0];
    insights.push({
      id: 'weak-case',
      kind: 'warning',
      text: `Training case "${worst.caseId}" (${worst.mode}) has ${Math.round(worst.accuracy * 100)}% accuracy across ${worst.attempts} attempts — scheduled for priority SRS review.`,
    });
  }

  return insights;
}
