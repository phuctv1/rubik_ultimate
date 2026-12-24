import React from 'react';
import { X, Keyboard, Box, Cpu, Timer, Dumbbell } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';

export const OnboardingModal: React.FC = () => {
  const open = useAppStore((s) => s.onboardingOpen);
  const setOpen = useAppStore((s) => s.setOnboardingOpen);
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Quick Start Guide"
    >
      <div
        className="w-full max-w-2xl rounded-xl bg-panel border border-strong shadow-panel overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-subtle">
          <div>
            <h2 className="text-base font-bold text-ink-primary">Welcome to Rubik Ultimate 2.0</h2>
            <p className="text-xs text-ink-secondary mt-0.5">
              Professional 2×2, 3×3 & 4×4 simulator, multi-method solver, timer, and adaptive trainer
            </p>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-elevated"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto text-xs">
          {/* Interface Mode Choice */}
          <div className="rounded-lg bg-elevated border border-subtle p-3.5 flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold text-ink-primary">Interface Experience</div>
              <div className="text-ink-secondary mt-0.5">
                Beginner mode highlights step-by-step explanations; Advanced exposes full solver metrics & ergonomic comparison.
              </div>
            </div>
            <div className="flex gap-1 bg-panel p-1 rounded-lg border border-subtle shrink-0">
              {(['beginner', 'advanced'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => updatePreferences({ uiMode: m })}
                  className={`px-3 py-1 rounded-md capitalize font-medium ${
                    preferences.uiMode === m
                      ? 'bg-accent text-white'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Core Modules */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-subtle bg-canvas p-3 space-y-1">
              <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                <Box className="w-4 h-4 text-accent" /> 3D Simulator
              </div>
              <p className="text-ink-secondary">
                Drag any sticker to rotate layers (hold Shift for wide moves). Drag background to orbit 360°. Full Undo/Redo and move queue sync.
              </p>
            </div>
            <div className="rounded-lg border border-subtle bg-canvas p-3 space-y-1">
              <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                <Cpu className="w-4 h-4 text-accent" /> Multi-Method Solver
              </div>
              <p className="text-ink-secondary">
                Compare Shortest (IDA*/Kociemba), Speedcubing, CFOP, Roux, Ortega/CLL/EG, and 4×4 Reduction/Yau with OLL & PLL parity detection.
              </p>
            </div>
            <div className="rounded-lg border border-subtle bg-canvas p-3 space-y-1">
              <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                <Timer className="w-4 h-4 text-accent" /> Speed Timer 2.0
              </div>
              <p className="text-ink-secondary">
                Hold Space or touch to prepare, 15s WCA inspection warnings, exact performance.now() timing, +2/DNF penalties & WCA trimmed averages.
              </p>
            </div>
            <div className="rounded-lg border border-subtle bg-canvas p-3 space-y-1">
              <div className="font-semibold text-ink-primary flex items-center gap-1.5">
                <Dumbbell className="w-4 h-4 text-accent" /> Spaced Repetition Trainer
              </div>
              <p className="text-ink-secondary">
                Adaptive SRS prioritizes slow or missed F2L, OLL, PLL, CLL, EG, and 4×4 parity cases automatically.
              </p>
            </div>
          </div>

          {/* Shortcuts */}
          <div className="space-y-2">
            <div className="font-semibold text-ink-primary flex items-center gap-1.5">
              <Keyboard className="w-4 h-4 text-accent" /> Keyboard Shortcuts
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                ['Ctrl + K', 'Open Command Palette'],
                ['Space (Timer)', 'Inspection / Hold-to-Start / Stop'],
                ['Space (Solver)', 'Play / Pause solution playback'],
                ['Left / Right Arrow', 'Step Previous / Next move in Solver'],
                ['Ctrl + Z / Ctrl + Y', 'Undo / Redo move in Simulator'],
                ['Esc', 'Cancel inspection / Close modal'],
              ].map(([key, desc]) => (
                <div
                  key={key}
                  className="flex items-center justify-between bg-canvas border border-subtle rounded-lg px-2.5 py-1.5"
                >
                  <span className="text-ink-secondary">{desc}</span>
                  <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-elevated border border-subtle text-ink-primary">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-subtle flex justify-end">
          <button
            onClick={() => setOpen(false)}
            className="px-4 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold hover:opacity-90"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
