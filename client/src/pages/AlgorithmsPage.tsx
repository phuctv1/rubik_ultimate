import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Play,
  Search,
  Star,
  CheckCircle2,
  GitCompare,
  StickyNote,
  X,
} from 'lucide-react';
import { ALL_ALGORITHMS } from '../algorithms/algDatabase';
import {
  applyMoves,
  countMovesByMetric,
  createSolvedCube,
  invertSequence,
  PuzzleType,
} from '../cube-engine';
import { evaluateExecutionErgonomics } from '../solver/optimizer/solutionOptimizer';
import { useCubeStore } from '../stores/useCubeStore';
import { useTimerStore } from '../stores/useTimerStore';
import { useAppStore } from '../stores/useAppStore';

const MOVE_COLORS: Record<string, string> = {
  U: 'text-ink-primary',
  D: 'text-amber-500',
  R: 'text-rose-500',
  L: 'text-orange-500',
  F: 'text-emerald-500',
  B: 'text-blue-500',
  x: 'text-violet-500',
  y: 'text-violet-500',
  z: 'text-violet-500',
  M: 'text-cyan-500',
  E: 'text-cyan-500',
  S: 'text-cyan-500',
};

const AlgorithmSequence: React.FC<{ algorithm: string; compact?: boolean }> = ({
  algorithm,
  compact = false,
}) => (
  <div
    aria-label={`Algorithm: ${algorithm}`}
    className={`flex flex-wrap items-center ${
      compact ? 'gap-1' : 'gap-1.5'
    } rounded-lg border border-subtle bg-canvas ${
      compact ? 'p-2' : 'p-2.5'
    }`}
  >
    {algorithm.split(/\s+/).map((move, index) => (
      <span
        key={`${move}-${index}`}
        className={`inline-flex items-center justify-center rounded-md border border-subtle bg-elevated font-mono font-semibold leading-none ${
          MOVE_COLORS[move[0]] ?? 'text-accent'
        } ${compact ? 'min-h-6 px-1.5 text-[11px]' : 'min-h-7 px-2 text-xs'}`}
      >
        {move}
      </span>
    ))}
  </div>
);

export const AlgorithmsPage: React.FC = () => {
  const puzzle = useCubeStore((s) => s.puzzle);
  const setPuzzle = useCubeStore((s) => s.setPuzzle);
  const setCubeState = useCubeStore((s) => s.setCubeState);
  const enqueueMoves = useCubeStore((s) => s.enqueueMoves);

  const favorites = useTimerStore((s) => s.favorites);
  const toggleFavorite = useTimerStore((s) => s.toggleFavorite);
  const algorithmMeta = useTimerStore((s) => s.algorithmMeta);
  const updateAlgorithmMeta = useTimerStore((s) => s.updateAlgorithmMeta);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'favorites' | 'learned' | 'unlearned'>('all');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const a of ALL_ALGORITHMS) {
      if (a.puzzle === puzzle) set.add(a.category);
    }
    return ['ALL', ...Array.from(set)];
  }, [puzzle]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_ALGORITHMS.filter((a) => {
      if (a.puzzle !== puzzle) return false;
      if (category !== 'ALL' && a.category !== category) return false;
      const meta = algorithmMeta[a.id];
      const isFav = favorites.includes(a.id);
      const isLearned = Boolean(meta?.isLearned);

      if (statusFilter === 'favorites' && !isFav) return false;
      if (statusFilter === 'learned' && !isLearned) return false;
      if (statusFilter === 'unlearned' && isLearned) return false;

      if (
        q &&
        !a.name.toLowerCase().includes(q) &&
        !a.caseCode.toLowerCase().includes(q) &&
        !a.algorithm.toLowerCase().includes(q) &&
        !(meta?.notes && meta.notes.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [puzzle, category, statusFilter, favorites, algorithmMeta, query]);

  const learnedCount = useMemo(() => {
    const forPuzzle = ALL_ALGORITHMS.filter((a) => a.puzzle === puzzle);
    return forPuzzle.filter((a) => algorithmMeta[a.id]?.isLearned).length;
  }, [algorithmMeta, puzzle]);

  const totalForPuzzle = useMemo(
    () => ALL_ALGORITHMS.filter((a) => a.puzzle === puzzle).length,
    [puzzle]
  );

  const handlePreviewIn3D = (algStr: string, algPuzzle: PuzzleType) => {
    if (algPuzzle !== puzzle) setPuzzle(algPuzzle);
    const setup = applyMoves(createSolvedCube(algPuzzle), invertSequence(algStr, algPuzzle));
    setCubeState(setup);
    setActivePage('simulator');
    setTimeout(() => enqueueMoves(algStr), 120);
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-2), id]
    );
  };

  const comparedEntries = useMemo(
    () => ALL_ALGORITHMS.filter((a) => compareIds.includes(a.id)),
    [compareIds]
  );

  return (
    <div className="h-full overflow-y-auto p-5 md:p-6 bg-canvas space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-ink-primary flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-accent" />
            Algorithm Library 2.0 ({puzzle})
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            {learnedCount}/{totalForPuzzle} learned • Verified F2L, OLL, PLL, Ortega, CLL, EG & 4×4 Parity
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search case, moves, notes..."
              className="bg-panel border border-subtle rounded-lg pl-8 pr-3 py-1.5 text-xs text-ink-primary focus:outline-none focus:border-accent"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="bg-panel border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
          >
            <option value="all">All Status</option>
            <option value="favorites">Favorites</option>
            <option value="learned">Learned</option>
            <option value="unlearned">Unlearned</option>
          </select>
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            onClick={() => setCategory(cat)}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition ${
              category === cat
                ? 'bg-accent/15 text-accent border-accent/40'
                : 'bg-panel text-ink-secondary border-subtle hover:text-ink-primary'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Comparison Bar */}
      {comparedEntries.length > 0 && (
        <div className="rounded-xl bg-panel border border-strong p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary flex items-center gap-1.5">
              <GitCompare className="w-3.5 h-3.5 text-accent" /> Algorithm Comparison ({comparedEntries.length}/3)
            </h3>
            <button onClick={() => setCompareIds([])} className="text-xs text-ink-muted hover:text-ink-primary">
              Clear
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {comparedEntries.map((alg) => {
              const moves = alg.algorithm.split(/\s+/);
              const htm = countMovesByMetric(alg.puzzle, moves, 'HTM');
              const qtm = countMovesByMetric(alg.puzzle, moves, 'QTM');
              const erg = evaluateExecutionErgonomics(alg.puzzle, moves);
              return (
                <div key={alg.id} className="rounded-lg bg-canvas border border-subtle p-3 text-xs space-y-1.5">
                  <div className="font-bold text-ink-primary">{alg.name}</div>
                  <AlgorithmSequence algorithm={alg.algorithm} compact />
                  <div className="flex gap-3 text-[11px] text-ink-secondary font-mono">
                    <span>HTM: {htm}</span>
                    <span>QTM: {qtm}</span>
                    <span>Rot: {erg.rotationCount}</span>
                    <span>Reg: {erg.regripCount}</span>
                  </div>
                  <div className="text-[10px] text-ink-muted">
                    Est. difficulty: {erg.executionDifficulty} (~{(erg.estimatedExecutionMs / 1000).toFixed(2)}s)
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Algorithm Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map((alg) => {
          const isFav = favorites.includes(alg.id);
          const meta = algorithmMeta[alg.id];
          const isLearned = Boolean(meta?.isLearned);
          const isCompared = compareIds.includes(alg.id);
          const moves = alg.algorithm.split(/\s+/);
          const htm = countMovesByMetric(alg.puzzle, moves, 'HTM');
          const qtm = countMovesByMetric(alg.puzzle, moves, 'QTM');

          return (
            <div
              key={alg.id}
              className="rounded-xl bg-panel border border-subtle p-4 flex flex-col justify-between space-y-3 shadow-subtle"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-accent/15 text-accent">
                        {alg.category}
                      </span>
                      <span className="text-[10px] font-mono text-ink-muted">
                        {htm} HTM / {qtm} QTM
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-ink-primary mt-1">{alg.name}</h3>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => updateAlgorithmMeta(alg.id, { isLearned: !isLearned })}
                      title={isLearned ? 'Mark as Unlearned' : 'Mark as Learned'}
                      className={`p-1 rounded hover:bg-elevated ${
                        isLearned ? 'text-emerald-500' : 'text-ink-muted'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => toggleFavorite(alg.id, alg.puzzle)}
                      title="Toggle Favorite"
                      className={`p-1 rounded hover:bg-elevated ${
                        isFav ? 'text-amber-500' : 'text-ink-muted'
                      }`}
                    >
                      <Star className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      onClick={() => toggleCompare(alg.id)}
                      title="Compare Algorithm"
                      className={`p-1 rounded hover:bg-elevated ${
                        isCompared ? 'text-accent' : 'text-ink-muted'
                      }`}
                    >
                      <GitCompare className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <AlgorithmSequence algorithm={alg.algorithm} />

                {alg.recognition && (
                  <p className="text-[11px] text-ink-secondary">
                    <span className="font-semibold text-ink-primary">Recognition:</span> {alg.recognition}
                  </p>
                )}
                {alg.executionTips && (
                  <p className="text-[11px] text-ink-muted">
                    <span className="font-semibold text-ink-secondary">Execution:</span> {alg.executionTips}
                  </p>
                )}
                {meta?.notes && (
                  <p className="text-[11px] text-accent italic">Note: {meta.notes}</p>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => handlePreviewIn3D(alg.algorithm, alg.puzzle)}
                  className="flex-1 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs font-medium text-accent flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  3D Demo
                </button>
                <button
                  onClick={() => {
                    setEditingId(alg.id);
                    setNoteDraft(meta?.notes || '');
                  }}
                  title="Edit Personal Note"
                  className="px-2.5 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs text-ink-secondary flex items-center gap-1"
                >
                  <StickyNote className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Personal Note Modal */}
      {editingId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={() => setEditingId(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-panel border border-strong p-4 space-y-3 shadow-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-ink-primary">Algorithm Note</h3>
              <button onClick={() => setEditingId(null)} className="text-ink-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="e.g. Left index push on U2, regrip before F'..."
              className="w-full bg-canvas border border-subtle rounded-lg p-2.5 text-xs text-ink-primary"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setEditingId(null)}
                className="px-3 py-1.5 rounded-lg bg-elevated text-xs text-ink-secondary"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await updateAlgorithmMeta(editingId, { notes: noteDraft });
                  setEditingId(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
