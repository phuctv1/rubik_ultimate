import React, { Suspense, lazy, useEffect } from 'react';
import { Menu } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { CommandPalette } from './components/CommandPalette';
import { OnboardingModal } from './components/OnboardingModal';
import { useAppStore } from './stores/useAppStore';
import { useTimerStore } from './stores/useTimerStore';
import { useCubeStore } from './stores/useCubeStore';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const SimulatorPage = lazy(() =>
  import('./pages/SimulatorPage').then((m) => ({ default: m.SimulatorPage }))
);
const SolverPage = lazy(() =>
  import('./pages/SolverPage').then((m) => ({ default: m.SolverPage }))
);
const TimerPage = lazy(() =>
  import('./pages/TimerPage').then((m) => ({ default: m.TimerPage }))
);
const TrainingPage = lazy(() =>
  import('./pages/TrainingPage').then((m) => ({ default: m.TrainingPage }))
);
const AlgorithmsPage = lazy(() =>
  import('./pages/AlgorithmsPage').then((m) => ({ default: m.AlgorithmsPage }))
);
const StatisticsPage = lazy(() =>
  import('./pages/StatisticsPage').then((m) => ({ default: m.StatisticsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

export default function App() {
  const activePage = useAppStore((s) => s.activePage);
  const theme = useAppStore((s) => s.preferences.theme);
  const animSpeed = useAppStore((s) => s.preferences.animationSpeedMs);
  const toast = useAppStore((s) => s.toast);
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen);
  const loadPreferencesFromServer = useAppStore((s) => s.loadPreferencesFromServer);
  const loadFromServer = useTimerStore((s) => s.loadFromServer);
  const setAnimationSpeedMs = useCubeStore((s) => s.setAnimationSpeedMs);

  useEffect(() => {
    loadFromServer();
    loadPreferencesFromServer();
  }, [loadFromServer, loadPreferencesFromServer]);

  useEffect(() => {
    setAnimationSpeedMs(animSpeed);
  }, [animSpeed, setAnimationSpeedMs]);

  // Apply Dark / Light / System theme to document root
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
      root.classList.toggle('dark', isDark);
    };
    apply();
    if (theme === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [theme]);

  return (
    <div className="flex flex-col md:flex-row h-screen w-screen overflow-hidden bg-canvas text-ink-primary">
      {/* Mobile Header */}
      <header className="md:hidden flex items-center justify-between px-4 py-2.5 bg-panel border-b border-subtle shrink-0">
        <button
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation menu"
          className="p-1.5 rounded-lg bg-elevated border border-subtle text-ink-primary"
        >
          <Menu className="w-4 h-4" />
        </button>
        <span className="text-xs font-bold tracking-wide">RUBIK ULTIMATE 2.0</span>
        <span className="text-[11px] font-mono text-accent uppercase">{activePage}</span>
      </header>

      <Sidebar />

      <main className="flex-1 h-full overflow-hidden">
        <Suspense
          fallback={
            <div className="h-full flex items-center justify-center text-xs text-ink-muted">
              Loading module...
            </div>
          }
        >
          {activePage === 'dashboard' && <DashboardPage />}
          {activePage === 'simulator' && <SimulatorPage />}
          {activePage === 'solver' && <SolverPage />}
          {activePage === 'timer' && <TimerPage />}
          {activePage === 'training' && <TrainingPage />}
          {activePage === 'algorithms' && <AlgorithmsPage />}
          {activePage === 'statistics' && <StatisticsPage />}
          {activePage === 'settings' && <SettingsPage />}
        </Suspense>
      </main>

      <CommandPalette />
      <OnboardingModal />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-lg border text-xs font-medium shadow-panel ${
            toast.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-500'
              : toast.type === 'error'
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-500'
              : 'bg-panel border-strong text-ink-primary'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
