import React from 'react';
import {
  LayoutDashboard,
  Box,
  Cpu,
  Timer,
  Dumbbell,
  BookOpen,
  BarChart3,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Command,
  Sun,
  Moon,
  Laptop,
  HelpCircle,
  X,
} from 'lucide-react';
import { NavPage, useAppStore } from '../stores/useAppStore';
import { useCubeStore } from '../stores/useCubeStore';
import { PuzzleType, ThemeMode } from '../cube-engine';

const NAV_ITEMS: { id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'simulator', label: 'Simulator', icon: Box },
  { id: 'solver', label: 'Solver', icon: Cpu },
  { id: 'timer', label: 'Speed Timer', icon: Timer },
  { id: 'training', label: 'Training', icon: Dumbbell },
  { id: 'algorithms', label: 'Algorithm Library', icon: BookOpen },
  { id: 'statistics', label: 'Statistics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC = () => {
  const activePage = useAppStore((s) => s.activePage);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const collapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const mobileNavOpen = useAppStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);
  const setOnboardingOpen = useAppStore((s) => s.setOnboardingOpen);
  const theme = useAppStore((s) => s.preferences.theme);
  const uiMode = useAppStore((s) => s.preferences.uiMode);
  const updatePreferences = useAppStore((s) => s.updatePreferences);

  const puzzle = useCubeStore((s) => s.puzzle);
  const setPuzzle = useCubeStore((s) => s.setPuzzle);

  const cycleTheme = () => {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    updatePreferences({ theme: next });
  };

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Laptop;

  const content = (
    <aside
      aria-label="Primary Navigation"
      className={`${
        collapsed ? 'w-[68px]' : 'w-60'
      } h-full shrink-0 bg-panel border-r border-subtle flex flex-col justify-between select-none transition-[width] duration-200`}
    >
      <div>
        {/* Brand + Collapse */}
        <div className="px-3 py-3.5 border-b border-subtle">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-accent text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-subtle">
                R
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-xs font-bold tracking-wide text-ink-primary truncate">
                    RUBIK ULTIMATE
                  </div>
                  <div className="text-[10px] font-mono text-ink-muted">
                    V2.0 • {uiMode === 'beginner' ? 'Beginner' : 'Pro'}
                  </div>
                </div>
              )}
            </div>
            <button
              onClick={toggleSidebar}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden md:flex p-1.5 rounded-md text-ink-muted hover:text-ink-primary hover:bg-elevated"
            >
              {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setMobileNavOpen(false)}
              className="md:hidden p-1.5 rounded-md text-ink-muted hover:text-ink-primary"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Puzzle selector */}
          {!collapsed ? (
            <div className="mt-3 grid grid-cols-5 gap-1 bg-elevated p-1 rounded-lg border border-subtle">
              {(
                [
                  { id: '2x2', label: '2×2' },
                  { id: '3x3', label: '3×3' },
                  { id: '4x4', label: '4×4' },
                  { id: '5x5', label: '5×5' },
                  { id: 'megaminx', label: 'Mega' },
                ] as { id: PuzzleType; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  onClick={() => setPuzzle(p.id)}
                  data-testid={`puzzle-select-${p.id}`}
                  className={`py-1 text-[11px] font-semibold rounded-md transition ${
                    puzzle === p.id
                      ? 'bg-panel text-accent border border-subtle shadow-subtle'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          ) : (
            <button
              onClick={() => {
                const order: PuzzleType[] = ['2x2', '3x3', '4x4', '5x5', 'megaminx'];
                const next = order[(order.indexOf(puzzle) + 1) % order.length];
                setPuzzle(next);
              }}
              title={`Current puzzle: ${puzzle} (click to cycle)`}
              className="mt-3 w-full py-1 rounded-md bg-elevated border border-subtle text-[10px] font-mono font-semibold text-accent"
            >
              {puzzle === 'megaminx' ? 'MEGA' : puzzle}
            </button>
          )}
        </div>

        {/* Ctrl+K Quick Bar */}
        <div className="px-2.5 pt-2.5">
          <button
            onClick={() => setCommandPaletteOpen(true)}
            title="Open Command Palette (Ctrl+K)"
            className={`w-full flex items-center ${
              collapsed ? 'justify-center' : 'justify-between'
            } px-2.5 py-1.5 rounded-lg bg-elevated/80 hover:bg-elevated border border-subtle text-xs text-ink-muted hover:text-ink-primary transition`}
          >
            <span className="flex items-center gap-2">
              <Command className="w-3.5 h-3.5" />
              {!collapsed && <span>Command...</span>}
            </span>
            {!collapsed && (
              <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-panel border border-subtle">
                Ctrl+K
              </kbd>
            )}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="p-2.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActivePage(item.id)}
                data-testid={`nav-${item.id}`}
                title={collapsed ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`relative w-full flex items-center ${
                  collapsed ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                } py-2 rounded-lg text-[13px] font-medium transition ${
                  active
                    ? 'bg-accent/12 text-ink-primary border border-accent/25'
                    : 'text-ink-secondary hover:text-ink-primary hover:bg-elevated/70 border border-transparent'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-accent" />
                )}
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-accent' : ''}`} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Actions */}
      <div className="p-2.5 border-t border-subtle space-y-1.5">
        <div className={`flex ${collapsed ? 'flex-col gap-1' : 'items-center justify-between gap-1'}`}>
          <button
            onClick={cycleTheme}
            title={`Theme: ${theme} (click to switch)`}
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg hover:bg-elevated text-xs text-ink-secondary hover:text-ink-primary flex-1"
          >
            <ThemeIcon className="w-3.5 h-3.5" />
            {!collapsed && <span className="capitalize">{theme}</span>}
          </button>
          <button
            onClick={() => setOnboardingOpen(true)}
            title="Quick Start & Keyboard Shortcuts"
            className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg hover:bg-elevated text-xs text-ink-secondary hover:text-ink-primary"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            {!collapsed && <span>Guide</span>}
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden md:flex h-full">{content}</div>
      {mobileNavOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 flex bg-black/50"
          onClick={() => setMobileNavOpen(false)}
        >
          <div className="h-full" onClick={(e) => e.stopPropagation()}>
            {content}
          </div>
        </div>
      )}
    </>
  );
};
