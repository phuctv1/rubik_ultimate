import { create } from 'zustand';
import {
  PenaltyType,
  PuzzleType,
  SolveRecord,
  TimerSession,
  TrainingProgressRecord,
} from '../cube-engine';
import { getEffectiveTime } from '../statistics/statsEngine';

export interface AlgorithmMetaRecord {
  algId: string;
  isLearned: boolean;
  notes: string;
  updatedAt: number;
}

interface TimerStoreState {
  sessions: TimerSession[];
  activeSessionByPuzzle: Record<PuzzleType, string>;
  solves: SolveRecord[];
  favorites: string[];
  algorithmMeta: Record<string, AlgorithmMetaRecord>;
  trainingProgress: TrainingProgressRecord[];
  loaded: boolean;

  loadFromServer: () => Promise<void>;
  createSession: (puzzle: PuzzleType, name: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  setActiveSession: (puzzle: PuzzleType, sessionId: string) => void;
  addSolve: (
    puzzle: PuzzleType,
    scramble: string,
    rawTimeMs: number,
    penalty?: PenaltyType,
    autoSave?: boolean
  ) => Promise<SolveRecord>;
  updateSolve: (
    id: string,
    patch: { penalty?: PenaltyType; notes?: string; rawTimeMs?: number }
  ) => Promise<void>;
  deleteSolve: (id: string) => Promise<void>;
  toggleFavorite: (algId: string, puzzle: PuzzleType) => Promise<void>;
  updateAlgorithmMeta: (
    algId: string,
    patch: { isLearned?: boolean; notes?: string }
  ) => Promise<void>;
  recordTrainingAttempt: (payload: {
    puzzle: PuzzleType;
    mode: string;
    caseId: string;
    success: boolean;
    timeMs?: number;
  }) => Promise<void>;
}

const DEFAULT_SESSIONS: TimerSession[] = [
  { id: 'default-2x2', name: '2x2 Main', puzzle: '2x2', createdAt: 1 },
  { id: 'default-3x3', name: '3x3 Main', puzzle: '3x3', createdAt: 2 },
  { id: 'default-4x4', name: '4x4 Main', puzzle: '4x4', createdAt: 3 },
  { id: 'default-5x5', name: '5x5 Main', puzzle: '5x5', createdAt: 4 },
  { id: 'default-megaminx', name: 'Megaminx Main', puzzle: 'megaminx', createdAt: 5 },
];

export const useTimerStore = create<TimerStoreState>((set, get) => ({
  sessions: DEFAULT_SESSIONS,
  activeSessionByPuzzle: {
    '2x2': 'default-2x2',
    '3x3': 'default-3x3',
    '4x4': 'default-4x4',
    '5x5': 'default-5x5',
    megaminx: 'default-megaminx',
  },
  solves: [],
  favorites: [],
  algorithmMeta: {},
  trainingProgress: [],
  loaded: false,

  loadFromServer: async () => {
    try {
      const [sessRes, solvesRes, favRes, metaRes, trainRes] = await Promise.all([
        fetch('/api/sessions'),
        fetch('/api/solves'),
        fetch('/api/favorites'),
        fetch('/api/algorithms/meta'),
        fetch('/api/training'),
      ]);
      if (sessRes.ok && solvesRes.ok && favRes.ok) {
        const sessions = (await sessRes.json()) as TimerSession[];
        const solves = (await solvesRes.json()) as SolveRecord[];
        const favs = (await favRes.json()) as { algId: string }[];
        const metaList = metaRes.ok ? ((await metaRes.json()) as AlgorithmMetaRecord[]) : [];
        const trainingProgress = trainRes.ok
          ? ((await trainRes.json()) as TrainingProgressRecord[])
          : [];

        const metaMap: Record<string, AlgorithmMetaRecord> = {};
        for (const m of metaList) metaMap[m.algId] = m;

        set({
          sessions: sessions.length > 0 ? sessions : DEFAULT_SESSIONS,
          solves,
          favorites: favs.map((f) => f.algId),
          algorithmMeta: metaMap,
          trainingProgress,
          loaded: true,
        });
      }
    } catch {
      set({ loaded: true });
    }
  },

  createSession: async (puzzle, name) => {
    const rec: TimerSession = {
      id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || `${puzzle} Session`,
      puzzle,
      createdAt: Date.now(),
    };
    set((s) => ({
      sessions: [...s.sessions, rec],
      activeSessionByPuzzle: { ...s.activeSessionByPuzzle, [puzzle]: rec.id },
    }));
    try {
      await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rec),
      });
    } catch {
      // Ignore offline
    }
  },

  deleteSession: async (id) => {
    if (id.startsWith('default-')) return;
    set((s) => {
      const nextSessions = s.sessions.filter((sess) => sess.id !== id);
      const nextSolves = s.solves.filter((sv) => sv.sessionId !== id);
      const nextActive = { ...s.activeSessionByPuzzle };
      (['2x2', '3x3', '4x4'] as PuzzleType[]).forEach((p) => {
        if (nextActive[p] === id) nextActive[p] = `default-${p}`;
      });
      return {
        sessions: nextSessions,
        solves: nextSolves,
        activeSessionByPuzzle: nextActive,
      };
    });
    try {
      await fetch(`/api/sessions/${id}`, { method: 'DELETE' });
    } catch {
      // Ignore
    }
  },

  setActiveSession: (puzzle, sessionId) =>
    set((s) => ({
      activeSessionByPuzzle: { ...s.activeSessionByPuzzle, [puzzle]: sessionId },
    })),

  addSolve: async (puzzle, scramble, rawTimeMs, penalty = 'OK', autoSave = true) => {
    const sessionId = get().activeSessionByPuzzle[puzzle];
    const rounded = Math.round(rawTimeMs);
    const rec: SolveRecord = {
      id: `solve_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      puzzle,
      sessionId,
      scramble,
      rawTimeMs: rounded,
      penalty,
      effectiveTimeMs: getEffectiveTime(rounded, penalty),
      notes: '',
      createdAt: Date.now(),
    };
    set((s) => ({ solves: [rec, ...s.solves] }));
    if (autoSave) {
      try {
        await fetch('/api/solves', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rec),
        });
      } catch {
        // Keep local optimistic record
      }
    }
    return rec;
  },

  updateSolve: async (id, patch) => {
    set((s) => ({
      solves: s.solves.map((item) => {
        if (item.id !== id) return item;
        const nextRaw = patch.rawTimeMs !== undefined ? Math.round(patch.rawTimeMs) : item.rawTimeMs;
        const nextPen = patch.penalty ?? item.penalty;
        return {
          ...item,
          rawTimeMs: nextRaw,
          penalty: nextPen,
          notes: patch.notes !== undefined ? patch.notes : item.notes,
          effectiveTimeMs: getEffectiveTime(nextRaw, nextPen),
        };
      }),
    }));
    try {
      await fetch(`/api/solves/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    } catch {
      // Ignore
    }
  },

  deleteSolve: async (id) => {
    set((s) => ({ solves: s.solves.filter((item) => item.id !== id) }));
    try {
      await fetch(`/api/solves/${id}`, { method: 'DELETE' });
    } catch {
      // Ignore
    }
  },

  toggleFavorite: async (algId, puzzle) => {
    const isFav = get().favorites.includes(algId);
    set((s) => ({
      favorites: isFav
        ? s.favorites.filter((id) => id !== algId)
        : [...s.favorites, algId],
    }));
    try {
      if (isFav) {
        await fetch(`/api/favorites/${algId}`, { method: 'DELETE' });
      } else {
        await fetch('/api/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ algId, puzzle }),
        });
      }
    } catch {
      // Ignore
    }
  },

  updateAlgorithmMeta: async (algId, patch) => {
    const cur = get().algorithmMeta[algId] ?? {
      algId,
      isLearned: false,
      notes: '',
      updatedAt: Date.now(),
    };
    const next: AlgorithmMetaRecord = {
      algId,
      isLearned: patch.isLearned ?? cur.isLearned,
      notes: patch.notes ?? cur.notes,
      updatedAt: Date.now(),
    };
    set((s) => ({
      algorithmMeta: { ...s.algorithmMeta, [algId]: next },
    }));
    try {
      await fetch(`/api/algorithms/meta/${algId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
    } catch {
      // Ignore
    }
  },

  recordTrainingAttempt: async (payload) => {
    const key = `${payload.puzzle}:${payload.mode}:${payload.caseId}`;
    const now = Date.now();
    const dayMs = 24 * 3600 * 1000;

    // Optimistic local update
    set((s) => {
      const idx = s.trainingProgress.findIndex((t) => t.id === key);
      const list = [...s.trainingProgress];
      if (idx === -1) {
        const interval = payload.success ? 1 : 0.25;
        list.push({
          id: key,
          puzzle: payload.puzzle,
          mode: payload.mode,
          caseId: payload.caseId,
          attempts: 1,
          successes: payload.success ? 1 : 0,
          mistakeCount: payload.success ? 0 : 1,
          bestTimeMs: payload.success && payload.timeMs ? Math.round(payload.timeMs) : null,
          avgTimeMs: payload.success && payload.timeMs ? Math.round(payload.timeMs) : null,
          easeFactor: payload.success ? 2.5 : 2.1,
          intervalDays: interval,
          nextReviewAt: now + Math.round(interval * dayMs),
          lastPracticedAt: now,
        });
      } else {
        const cur = list[idx];
        const tMs = payload.timeMs ? Math.round(payload.timeMs) : null;
        const nextBest =
          payload.success && tMs
            ? cur.bestTimeMs === null
              ? tMs
              : Math.min(cur.bestTimeMs, tMs)
            : cur.bestTimeMs;
        const nextInterval = payload.success ? Math.max(1, cur.intervalDays * 1.8) : 0.25;
        list[idx] = {
          ...cur,
          attempts: cur.attempts + 1,
          successes: cur.successes + (payload.success ? 1 : 0),
          mistakeCount: cur.mistakeCount + (payload.success ? 0 : 1),
          bestTimeMs: nextBest,
          intervalDays: nextInterval,
          nextReviewAt: now + Math.round(nextInterval * dayMs),
          lastPracticedAt: now,
        };
      }
      return { trainingProgress: list };
    });

    try {
      const res = await fetch('/api/training', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const saved = (await res.json()) as TrainingProgressRecord;
        set((s) => ({
          trainingProgress: s.trainingProgress.some((t) => t.id === saved.id)
            ? s.trainingProgress.map((t) => (t.id === saved.id ? saved : t))
            : [...s.trainingProgress, saved],
        }));
      }
    } catch {
      // Ignore
    }
  },
}));
