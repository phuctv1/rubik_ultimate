import { create } from 'zustand';
import {
  CubeState,
  ParsedMove,
  PuzzleType,
  ScrambleRecord,
  SolverResult,
  validateCubeState,
} from '../cube-engine';
import {
  applyMove,
  applyMoves,
  createScramble,
  createSolvedCube,
  invertMoveNotation,
  parseMove,
  parseMoves,
} from '../cube-engine';

export interface QueuedMove {
  id: number;
  move: ParsedMove;
  playbackIndex?: number;
  /** 'manual' clears redoStack; 'undo' pushes to redoStack; 'redo' preserves remaining redoStack */
  source?: 'manual' | 'undo' | 'redo' | 'playback';
}

export interface CubeSnapshot {
  id: string;
  label: string;
  puzzle: PuzzleType;
  state: CubeState;
  moveHistory: string[];
  createdAt: number;
}

interface CubeStoreState {
  puzzle: PuzzleType;
  cubeState: CubeState;
  moveHistory: string[];
  redoStack: string[];
  snapshots: CubeSnapshot[];
  animationQueue: QueuedMove[];
  animationSpeedMs: number;
  currentScramble: string;
  scrambleHistory: ScrambleRecord[];
  activeSolution: SolverResult | null;
  comparisonResults: SolverResult[];
  playbackCursor: number; // -1 = before solution start, 0..moves.length-1 = executed up to index
  playbackBaseState: CubeState | null;
  isPlayingSolution: boolean;

  setPuzzle: (puzzle: PuzzleType) => void;
  setAnimationSpeedMs: (ms: number) => void;
  enqueueMove: (notation: string) => void;
  enqueueMoves: (sequence: string | string[]) => void;
  commitHeadAnimation: () => void;
  flushAnimations: () => void;
  applyMovesInstant: (sequence: string | string[]) => void;
  resetCube: () => void;
  undoMove: () => void;
  redoMove: () => void;
  saveSnapshot: (label?: string) => void;
  restoreSnapshot: (id: string) => void;
  generateNewScramble: (randomStateSolver?: (s: CubeState) => string[]) => string;
  applyCustomScramble: (scramble: string) => void;
  applyCurrentScramble: () => void;
  setCubeState: (state: CubeState) => void;
  setActiveSolution: (sol: SolverResult | null, baseState?: CubeState) => void;
  setComparisonResults: (results: SolverResult[]) => void;
  setPlaybackCursor: (cursor: number) => void;
  setIsPlayingSolution: (playing: boolean) => void;
  jumpToSolutionStep: (targetIndex: number) => void;
}

let nextMoveId = 1;

export const useCubeStore = create<CubeStoreState>((set, get) => ({
  puzzle: '3x3',
  cubeState: createSolvedCube('3x3'),
  moveHistory: [],
  redoStack: [],
  snapshots: [],
  animationQueue: [],
  animationSpeedMs: 180,
  currentScramble: '',
  scrambleHistory: [],
  activeSolution: null,
  comparisonResults: [],
  playbackCursor: -1,
  playbackBaseState: null,
  isPlayingSolution: false,

  setPuzzle: (puzzle) => {
    const solved = createSolvedCube(puzzle);
    set({
      puzzle,
      cubeState: solved,
      moveHistory: [],
      redoStack: [],
      animationQueue: [],
      currentScramble: '',
      activeSolution: null,
      comparisonResults: [],
      playbackCursor: -1,
      playbackBaseState: null,
      isPlayingSolution: false,
    });
  },

  setAnimationSpeedMs: (ms) => set({ animationSpeedMs: Math.max(40, Math.min(800, ms)) }),

  enqueueMove: (notation) => {
    const s = get();
    // Lock accidental user moves while solver animation is actively playing
    if (s.isPlayingSolution) return;
    const move = parseMove(s.puzzle, notation);
    set((cur) => ({
      animationQueue: [...cur.animationQueue, { id: nextMoveId++, move, source: 'manual' }],
      redoStack: [],
    }));
  },

  enqueueMoves: (sequence) => {
    const s = get();
    if (s.isPlayingSolution) return;
    const moves = parseMoves(s.puzzle, sequence);
    if (moves.length === 0) return;
    set((cur) => ({
      animationQueue: [
        ...cur.animationQueue,
        ...moves.map((move) => ({ id: nextMoveId++, move, source: 'manual' as const })),
      ],
      redoStack: [],
    }));
  },

  commitHeadAnimation: () => {
    set((s) => {
      if (s.animationQueue.length === 0) return s;
      const [head, ...rest] = s.animationQueue;
      const nextState = applyMove(s.cubeState, head.move);
      const nextCursor =
        head.playbackIndex !== undefined ? head.playbackIndex : s.playbackCursor;

      let nextHistory = s.moveHistory;
      if (head.source === 'undo') {
        nextHistory = s.moveHistory.slice(0, -1);
      } else if (head.source !== 'playback') {
        nextHistory = [...s.moveHistory, head.move.notation];
      }

      return {
        cubeState: nextState,
        moveHistory: nextHistory,
        animationQueue: rest,
        playbackCursor: nextCursor,
        isPlayingSolution: rest.length === 0 ? false : s.isPlayingSolution,
      };
    });
  },

  flushAnimations: () => {
    set((s) => {
      if (s.animationQueue.length === 0) return s;
      let cur = s.cubeState;
      let history = [...s.moveHistory];
      let lastCursor = s.playbackCursor;
      for (const item of s.animationQueue) {
        cur = applyMove(cur, item.move);
        if (item.source === 'undo') {
          history = history.slice(0, -1);
        } else if (item.source !== 'playback') {
          history.push(item.move.notation);
        }
        if (item.playbackIndex !== undefined) lastCursor = item.playbackIndex;
      }
      return {
        cubeState: cur,
        moveHistory: history,
        animationQueue: [],
        playbackCursor: lastCursor,
        isPlayingSolution: false,
      };
    });
  },

  applyMovesInstant: (sequence) => {
    const s = get();
    if (s.isPlayingSolution) return;
    const parsed = parseMoves(s.puzzle, sequence);
    set((curState) => {
      let cur = curState.cubeState;
      let history = [...curState.moveHistory];
      for (const item of curState.animationQueue) {
        cur = applyMove(cur, item.move);
        if (item.source === 'undo') history = history.slice(0, -1);
        else if (item.source !== 'playback') history.push(item.move.notation);
      }
      for (const m of parsed) {
        cur = applyMove(cur, m);
        history.push(m.notation);
      }
      return {
        cubeState: cur,
        moveHistory: history,
        redoStack: [],
        animationQueue: [],
        isPlayingSolution: false,
      };
    });
  },

  resetCube: () => {
    const { puzzle } = get();
    set({
      cubeState: createSolvedCube(puzzle),
      moveHistory: [],
      redoStack: [],
      animationQueue: [],
      activeSolution: null,
      comparisonResults: [],
      playbackCursor: -1,
      playbackBaseState: null,
      isPlayingSolution: false,
    });
  },

  undoMove: () => {
    const s = get();
    if (s.isPlayingSolution) return;
    if (s.animationQueue.length > 0) {
      get().flushAnimations();
    }
    const cur = get();
    if (cur.moveHistory.length === 0) return;
    const last = cur.moveHistory[cur.moveHistory.length - 1];
    const inv = invertMoveNotation(last);
    const invMove = parseMove(cur.puzzle, inv);
    set((state) => ({
      animationQueue: [
        ...state.animationQueue,
        { id: nextMoveId++, move: invMove, source: 'undo' },
      ],
      redoStack: [last, ...state.redoStack].slice(0, 200),
    }));
  },

  redoMove: () => {
    const s = get();
    if (s.isPlayingSolution) return;
    if (s.animationQueue.length > 0) {
      get().flushAnimations();
    }
    const cur = get();
    if (cur.redoStack.length === 0) return;
    const [nextNotation, ...restRedo] = cur.redoStack;
    const move = parseMove(cur.puzzle, nextNotation);
    set((state) => ({
      animationQueue: [
        ...state.animationQueue,
        { id: nextMoveId++, move, source: 'redo' },
      ],
      redoStack: restRedo,
    }));
  },

  saveSnapshot: (label) => {
    const s = get();
    if (s.animationQueue.length > 0) get().flushAnimations();
    const cur = get();
    const snap: CubeSnapshot = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      label: label || `Snapshot (${cur.moveHistory.length} moves)`,
      puzzle: cur.puzzle,
      state: {
        ...cur.cubeState,
        stickers: new Uint8Array(cur.cubeState.stickers),
      },
      moveHistory: [...cur.moveHistory],
      createdAt: Date.now(),
    };
    set((state) => ({
      snapshots: [snap, ...state.snapshots].slice(0, 10),
    }));
  },

  restoreSnapshot: (id) => {
    const s = get();
    const found = s.snapshots.find((sn) => sn.id === id);
    if (!found || found.puzzle !== s.puzzle) return;
    if (!validateCubeState(found.state).valid) return;
    set({
      cubeState: {
        ...found.state,
        stickers: new Uint8Array(found.state.stickers),
      },
      moveHistory: [...found.moveHistory],
      redoStack: [],
      animationQueue: [],
      activeSolution: null,
      playbackCursor: -1,
      playbackBaseState: null,
      isPlayingSolution: false,
    });
  },

  generateNewScramble: (randomStateSolver) => {
    const { puzzle } = get();
    const scramble = createScramble(puzzle, randomStateSolver);
    const record: ScrambleRecord = {
      id: `scr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      puzzle,
      scramble,
      createdAt: Date.now(),
    };
    set((s) => ({
      currentScramble: scramble,
      scrambleHistory: [record, ...s.scrambleHistory].slice(0, 50),
    }));
    return scramble;
  },

  applyCustomScramble: (scramble) => {
    const { puzzle } = get();
    const trimmed = scramble.trim();
    if (!trimmed) return;
    const solved = createSolvedCube(puzzle);
    const scrambled = applyMoves(solved, trimmed);
    const record: ScrambleRecord = {
      id: `scr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      puzzle,
      scramble: trimmed,
      createdAt: Date.now(),
    };
    set((s) => ({
      currentScramble: trimmed,
      scrambleHistory: [record, ...s.scrambleHistory].slice(0, 50),
      cubeState: scrambled,
      moveHistory: [],
      redoStack: [],
      animationQueue: [],
      activeSolution: null,
      comparisonResults: [],
      playbackCursor: -1,
      playbackBaseState: null,
      isPlayingSolution: false,
    }));
  },

  applyCurrentScramble: () => {
    const { puzzle, currentScramble } = get();
    const scramble = currentScramble || get().generateNewScramble();
    const solved = createSolvedCube(puzzle);
    const scrambled = applyMoves(solved, scramble);
    set({
      cubeState: scrambled,
      moveHistory: [],
      redoStack: [],
      animationQueue: [],
      activeSolution: null,
      comparisonResults: [],
      playbackCursor: -1,
      playbackBaseState: null,
      isPlayingSolution: false,
    });
  },

  setCubeState: (cubeState) => {
    if (!validateCubeState(cubeState).valid) return;
    set({
      cubeState,
      redoStack: [],
      animationQueue: [],
      isPlayingSolution: false,
    });
  },

  setActiveSolution: (sol, baseState) =>
    set((s) => ({
      activeSolution: sol,
      playbackBaseState: baseState ?? s.cubeState,
      playbackCursor: -1,
      animationQueue: [],
      isPlayingSolution: false,
    })),

  setComparisonResults: (comparisonResults) => set({ comparisonResults }),

  setPlaybackCursor: (cursor) => set({ playbackCursor: cursor }),

  setIsPlayingSolution: (playing) => {
    const s = get();
    if (!playing) {
      set({ isPlayingSolution: false, animationQueue: [] });
      return;
    }
    if (!s.activeSolution || !s.playbackBaseState) return;
    const moves = s.activeSolution.moves;
    const startIdx = s.playbackCursor + 1;
    if (startIdx >= moves.length) {
      set({
        cubeState: s.playbackBaseState,
        playbackCursor: -1,
        animationQueue: moves.map((m, idx) => ({
          id: nextMoveId++,
          move: parseMove(s.puzzle, m),
          playbackIndex: idx,
          source: 'playback' as const,
        })),
        isPlayingSolution: true,
      });
      return;
    }
    const synced =
      startIdx === 0
        ? s.playbackBaseState
        : applyMoves(s.playbackBaseState, moves.slice(0, startIdx));
    set({
      cubeState: synced,
      animationQueue: moves.slice(startIdx).map((m, offset) => ({
        id: nextMoveId++,
        move: parseMove(s.puzzle, m),
        playbackIndex: startIdx + offset,
        source: 'playback' as const,
      })),
      isPlayingSolution: true,
    });
  },

  jumpToSolutionStep: (targetIndex) => {
    const s = get();
    if (!s.activeSolution || !s.playbackBaseState) return;
    const clamped = Math.max(-1, Math.min(s.activeSolution.moves.length - 1, targetIndex));
    const targetState =
      clamped < 0
        ? s.playbackBaseState
        : applyMoves(s.playbackBaseState, s.activeSolution.moves.slice(0, clamped + 1));
    set({
      cubeState: targetState,
      playbackCursor: clamped,
      animationQueue: [],
      isPlayingSolution: false,
    });
  },
}));
