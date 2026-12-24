import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  LayoutDashboard,
  Box,
  Cpu,
  Timer,
  Dumbbell,
  BookOpen,
  BarChart3,
  Settings,
  Shuffle,
  RotateCcw,
  Sun,
  Moon,
  Laptop,
  Undo2,
  Redo2,
  HelpCircle,
} from 'lucide-react';
import { NavPage, useAppStore } from '../stores/useAppStore';
import { useCubeStore } from '../stores/useCubeStore';
import { generateRandomStateScrambleAsync } from '../solver/solveDispatcher';
import { ThemeMode } from '../cube-engine';

interface PaletteAction {
  id: string;
  group: 'Navigation' | 'Puzzle' | 'Cube' | 'Theme' | 'Preferences';
  title: string;
  subtitle?: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export const CommandPalette: React.FC = () => {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const setOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const preferences = useAppStore((s) => s.preferences);
  const showToast = useAppStore((s) => s.showToast);

  const puzzle = useCubeStore((s) => s.puzzle);
  const setPuzzle = useCubeStore((s) => s.setPuzzle);
  const resetCube = useCubeStore((s) => s.resetCube);
  const undoMove = useCubeStore((s) => s.undoMove);
  const redoMove = useCubeStore((s) => s.redoMove);
  const setCurrentScrambleAndApply = useCubeStore((s) => s.applyCustomScramble);

  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useAppStore.getState().commandPaletteOpen);
      } else if (e.key === 'Escape' && useAppStore.getState().commandPaletteOpen) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const nav = (id: NavPage, title: string, icon: PaletteAction['icon'], shortcut?: string): PaletteAction => ({
      id: `nav-${id}`,
      group: 'Navigation',
      title: `Go to ${title}`,
      shortcut,
      icon,
      run: () => setActivePage(id),
    });

    const themeItem = (mode: ThemeMode, label: string, icon: PaletteAction['icon']): PaletteAction => ({
      id: `theme-${mode}`,
      group: 'Theme',
      title: `Switch Theme: ${label}`,
      icon,
      run: () => {
        updatePreferences({ theme: mode });
        showToast(`Theme set to ${label}`, 'success');
      },
    });

    return [
      nav('dashboard', 'Dashboard', LayoutDashboard, 'G D'),
      nav('simulator', '3D Simulator', Box, 'G S'),
      nav('solver', 'Solver Engine', Cpu, 'G V'),
      nav('timer', 'Speed Timer', Timer, 'G T'),
      nav('training', 'Training System', Dumbbell, 'G R'),
      nav('algorithms', 'Algorithm Library', BookOpen, 'G A'),
      nav('statistics', 'Statistics', BarChart3, 'G C'),
      nav('settings', 'Settings', Settings, 'G ,'),

      {
        id: 'puz-2',
        group: 'Puzzle',
        title: 'Select 2×2×2 Pocket Cube',
        icon: Box,
        run: () => setPuzzle('2x2'),
      },
      {
        id: 'puz-3',
        group: 'Puzzle',
        title: 'Select 3×3×3 Rubik Cube',
        icon: Box,
        run: () => setPuzzle('3x3'),
      },
      {
        id: 'puz-4',
        group: 'Puzzle',
        title: 'Select 4×4×4 Rubik Revenge',
        icon: Box,
        run: () => setPuzzle('4x4'),
      },
      {
        id: 'puz-5',
        group: 'Puzzle',
        title: "Select 5×5×5 Professor's Cube",
        icon: Box,
        run: () => setPuzzle('5x5'),
      },
      {
        id: 'puz-mega',
        group: 'Puzzle',
        title: 'Select Megaminx (Dodecahedron)',
        icon: Box,
        run: () => setPuzzle('megaminx'),
      },

      {
        id: 'cube-scramble',
        group: 'Cube',
        title: `Generate Random-State Scramble (${puzzle})`,
        subtitle: 'Creates a WCA-grade scramble and applies to 3D cube',
        icon: Shuffle,
        run: async () => {
          const scr = await generateRandomStateScrambleAsync(puzzle);
          setCurrentScrambleAndApply(scr);
          showToast(`New ${puzzle} scramble applied`, 'success');
        },
      },
      {
        id: 'cube-reset',
        group: 'Cube',
        title: 'Reset Cube to Solved State',
        icon: RotateCcw,
        run: () => resetCube(),
      },
      {
        id: 'cube-undo',
        group: 'Cube',
        title: 'Undo Last Move',
        shortcut: 'Ctrl+Z',
        icon: Undo2,
        run: () => undoMove(),
      },
      {
        id: 'cube-redo',
        group: 'Cube',
        title: 'Redo Move',
        shortcut: 'Ctrl+Y',
        icon: Redo2,
        run: () => redoMove(),
      },

      themeItem('dark', 'Dark Mode', Moon),
      themeItem('light', 'Light Mode', Sun),
      themeItem('system', 'System Theme', Laptop),

      {
        id: 'pref-mode',
        group: 'Preferences',
        title:
          preferences.uiMode === 'advanced'
            ? 'Switch to Beginner Interface Mode'
            : 'Switch to Advanced Interface Mode',
        icon: Settings,
        run: () => {
          const next = preferences.uiMode === 'advanced' ? 'beginner' : 'advanced';
          updatePreferences({ uiMode: next });
          showToast(`Interface mode: ${next}`, 'info');
        },
      },
      {
        id: 'help-onboarding',
        group: 'Preferences',
        title: 'Open Quick Start & Keyboard Shortcuts',
        icon: HelpCircle,
        run: () => setOnboardingOpen(true),
      },
    ];
  }, [
    preferences.uiMode,
    puzzle,
    redoMove,
    resetCube,
    setActivePage,
    setCurrentScrambleAndApply,
    setOnboardingOpen,
    setPuzzle,
    showToast,
    undoMove,
    updatePreferences,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q) ||
        (a.subtitle && a.subtitle.toLowerCase().includes(q))
    );
  }, [actions, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  if (!open) return null;

  const execute = (action: PaletteAction | undefined) => {
    if (!action) return;
    setOpen(false);
    action.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] bg-black/55 backdrop-blur-xs px-4"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div
        className="w-full max-w-xl rounded-xl bg-panel border border-strong shadow-panel overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-subtle">
          <Search className="w-4 h-4 text-ink-muted shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[selectedIdx]);
              }
            }}
            placeholder="Type a command, page, puzzle, or action..."
            className="flex-1 bg-transparent text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none"
          />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-elevated border border-subtle text-ink-muted">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-ink-muted">No matching commands found.</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => execute(item)}
                  className={`w-full flex items-center justify-between px-3.5 py-2 text-left text-xs transition ${
                    active ? 'bg-accent/15 text-ink-primary' : 'text-ink-secondary hover:bg-elevated'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-accent' : 'text-ink-muted'}`} />
                    <div className="truncate">
                      <div className="font-medium truncate">{item.title}</div>
                      {item.subtitle && (
                        <div className="text-[11px] text-ink-muted truncate">{item.subtitle}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-2">
                    <span className="text-[10px] uppercase tracking-wider text-ink-muted">
                      {item.group}
                    </span>
                    {item.shortcut && (
                      <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-elevated border border-subtle text-ink-muted">
                        {item.shortcut}
                      </kbd>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
