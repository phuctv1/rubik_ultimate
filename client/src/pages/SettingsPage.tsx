import React, { useState } from 'react';
import { Settings as SettingsIcon, Save, Upload, Download } from 'lucide-react';
import { DEFAULT_PREFERENCES, useAppStore } from '../stores/useAppStore';
import { useCubeStore } from '../stores/useCubeStore';
import { useTimerStore } from '../stores/useTimerStore';
import {
  COLOR_BLIND_PALETTE,
  FACE_LABEL_NAMES,
  HIGH_CONTRAST_PALETTE,
  RenderQuality,
  ThemeMode,
  UIMode,
  WCA_COLORS,
} from '../cube-engine';

export const SettingsPage: React.FC = () => {
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const showToast = useAppStore((s) => s.showToast);
  const setAnimationSpeedMs = useCubeStore((s) => s.setAnimationSpeedMs);
  const loadFromServer = useTimerStore((s) => s.loadFromServer);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setAnimationSpeedMs(preferences.animationSpeedMs);
    try {
      const res = await fetch('/api/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preferences),
      });
      if (res.ok) {
        setStatusMsg('Preferences saved to SQLite database.');
        showToast('Preferences saved', 'success');
      }
    } catch {
      setStatusMsg('Saved locally (server offline).');
    }
    setTimeout(() => setStatusMsg(null), 2500);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await fetch('/api/import/json', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(json),
      });
      if (res.ok) {
        const info = await res.json();
        await loadFromServer();
        const msg = `Imported ${info.importedSolves ?? 0} solves safely.`;
        setStatusMsg(msg);
        showToast(msg, 'success');
      } else {
        setStatusMsg('Import rejected: invalid backup schema.');
      }
    } catch {
      setStatusMsg('Failed to parse JSON backup file.');
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 md:p-6 bg-canvas">
      <div className="max-w-4xl space-y-5">
        <div>
          <h2 className="text-lg font-bold text-ink-primary flex items-center gap-2">
            <SettingsIcon className="w-5 h-5 text-accent" />
            Settings, Theme & Data Backup
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            Customize appearance, 3D WebGL quality, timer behavior, and safe SQLite backups
          </p>
        </div>

        {/* Appearance & Mode */}
        <div className="rounded-xl bg-panel border border-subtle p-5 space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
            Appearance & Interface Mode
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-primary mb-1.5">Theme</label>
              <div className="grid grid-cols-3 gap-1.5 bg-canvas p-1 rounded-lg border border-subtle">
                {(['dark', 'light', 'system'] as ThemeMode[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => updatePreferences({ theme: t })}
                    className={`py-1.5 rounded-md text-xs capitalize font-medium ${
                      preferences.theme === t
                        ? 'bg-accent text-white'
                        : 'text-ink-secondary hover:text-ink-primary'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-primary mb-1.5">Interface Mode</label>
              <div className="grid grid-cols-2 gap-1.5 bg-canvas p-1 rounded-lg border border-subtle">
                {(['beginner', 'advanced'] as UIMode[]).map((m) => (
                  <button
                    key={m}
                    onClick={() => updatePreferences({ uiMode: m })}
                    className={`py-1.5 rounded-md text-xs capitalize font-medium ${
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
          </div>
        </div>

        {/* Timer 2.0 Settings */}
        <div className="rounded-xl bg-panel border border-subtle p-5 space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
            Speed Timer 2.0
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <label className="flex items-center justify-between bg-canvas border border-subtle rounded-lg px-3 py-2.5">
              <span>WCA Inspection</span>
              <input
                type="checkbox"
                checked={preferences.inspectionEnabled}
                onChange={(e) => updatePreferences({ inspectionEnabled: e.target.checked })}
                className="w-4 h-4 accent-cyan-500"
              />
            </label>

            <label className="flex items-center justify-between bg-canvas border border-subtle rounded-lg px-3 py-2.5">
              <span>Inspection Sound Alerts (8s/12s)</span>
              <input
                type="checkbox"
                checked={preferences.soundEnabled}
                onChange={(e) => updatePreferences({ soundEnabled: e.target.checked })}
                className="w-4 h-4 accent-cyan-500"
              />
            </label>

            <div className="bg-canvas border border-subtle rounded-lg px-3 py-2 flex items-center justify-between">
              <span>Inspection Duration (s)</span>
              <input
                type="number"
                min={5}
                max={60}
                value={preferences.inspectionSeconds}
                onChange={(e) =>
                  updatePreferences({ inspectionSeconds: Math.max(5, Math.min(60, Number(e.target.value))) })
                }
                className="w-16 bg-panel border border-subtle rounded px-2 py-1 text-right font-mono"
              />
            </div>

            <div className="bg-canvas border border-subtle rounded-lg px-3 py-2 flex items-center justify-between">
              <span>Decimal Precision & Size</span>
              <div className="flex gap-1.5">
                <select
                  value={preferences.timerDecimals}
                  onChange={(e) => updatePreferences({ timerDecimals: Number(e.target.value) as 2 | 3 })}
                  className="bg-panel border border-subtle rounded px-2 py-1"
                >
                  <option value={2}>2 dec</option>
                  <option value={3}>3 dec</option>
                </select>
                <select
                  value={preferences.timerFontSize}
                  onChange={(e) => updatePreferences({ timerFontSize: e.target.value as 'md' | 'lg' | 'xl' })}
                  className="bg-panel border border-subtle rounded px-2 py-1"
                >
                  <option value="md">Medium</option>
                  <option value="lg">Large</option>
                  <option value="xl">XL</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* 3D Simulator Customization */}
        <div className="rounded-xl bg-panel border border-subtle p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              3D WebGL Simulator & Palettes
            </h3>
            <button
              onClick={() => updatePreferences(DEFAULT_PREFERENCES)}
              className="text-xs text-accent hover:underline"
            >
              Reset Defaults
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-ink-muted mb-1">Rendering Quality</label>
              <select
                value={preferences.renderQuality}
                onChange={(e) => updatePreferences({ renderQuality: e.target.value as RenderQuality })}
                className="w-full bg-canvas border border-subtle rounded-lg px-2.5 py-1.5"
              >
                <option value="high">High Quality (Clearcoat + Shadows)</option>
                <option value="standard">Standard</option>
                <option value="performance">Performance Mode (Fast)</option>
              </select>
            </div>

            <div>
              <label className="block text-ink-muted mb-1">Viewport Background</label>
              <select
                value={preferences.bgPreset}
                onChange={(e) =>
                  updatePreferences({ bgPreset: e.target.value as typeof preferences.bgPreset })
                }
                className="w-full bg-canvas border border-subtle rounded-lg px-2.5 py-1.5"
              >
                <option value="obsidian">Obsidian Dark</option>
                <option value="midnight">Midnight Blue</option>
                <option value="slate">Studio Slate</option>
                <option value="studio">Light Studio</option>
              </select>
            </div>

            <label className="flex items-center justify-between bg-canvas border border-subtle rounded-lg px-3 py-1.5">
              <span>Plastic Color</span>
              <input
                type="color"
                value={preferences.plasticColor}
                onChange={(e) => updatePreferences({ plasticColor: e.target.value })}
                className="w-7 h-7 rounded cursor-pointer bg-transparent"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="flex justify-between mb-1">
                <span className="text-ink-secondary">Turn Speed</span>
                <span className="font-mono">{preferences.animationSpeedMs} ms</span>
              </div>
              <input
                type="range"
                min={50}
                max={500}
                step={10}
                value={preferences.animationSpeedMs}
                onChange={(e) => updatePreferences({ animationSpeedMs: Number(e.target.value) })}
                className="w-full accent-cyan-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-ink-secondary">Cube Scale</span>
                <span className="font-mono">{preferences.cubeScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.25}
                step={0.05}
                value={preferences.cubeScale}
                onChange={(e) => updatePreferences({ cubeScale: Number(e.target.value) })}
                className="w-full accent-cyan-500"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <span className="text-ink-secondary">Sticker Gap / Bevel</span>
                <span className="font-mono">{preferences.stickerGap.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.04}
                max={0.14}
                step={0.01}
                value={preferences.stickerGap}
                onChange={(e) => updatePreferences({ stickerGap: Number(e.target.value) })}
                className="w-full accent-cyan-500"
              />
            </div>
          </div>

          {/* Color-blind & WCA palettes */}
          <div className="space-y-2 pt-2 border-t border-subtle">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-primary">Sticker Color Palette</span>
              <div className="flex gap-2 text-xs">
                <button
                  onClick={() => updatePreferences({ colorScheme: { ...WCA_COLORS } })}
                  className="px-2 py-1 rounded bg-elevated border border-subtle hover:border-strong"
                >
                  WCA Standard
                </button>
                <button
                  onClick={() => updatePreferences({ colorScheme: { ...COLOR_BLIND_PALETTE } })}
                  className="px-2 py-1 rounded bg-elevated border border-subtle hover:border-strong"
                >
                  Color-Blind Friendly
                </button>
                <button
                  onClick={() => updatePreferences({ colorScheme: { ...HIGH_CONTRAST_PALETTE } })}
                  className="px-2 py-1 rounded bg-elevated border border-subtle hover:border-strong"
                >
                  High Contrast
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[0, 1, 2, 3, 4, 5].map((f) => (
                <label
                  key={f}
                  className="flex items-center justify-between bg-canvas border border-subtle rounded-lg px-2.5 py-1.5 text-xs"
                >
                  <span className="text-ink-secondary">{FACE_LABEL_NAMES[f as 0 | 1 | 2 | 3 | 4 | 5]}</span>
                  <input
                    type="color"
                    value={preferences.colorScheme[f]}
                    onChange={(e) =>
                      updatePreferences({
                        colorScheme: { ...preferences.colorScheme, [f]: e.target.value },
                      })
                    }
                    className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Save + Backup / Restore */}
        <div className="rounded-xl bg-panel border border-subtle p-5 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={handleSave}
            className="px-4 py-2 rounded-lg bg-accent text-white font-semibold text-xs flex items-center gap-1.5 hover:opacity-90"
          >
            <Save className="w-3.5 h-3.5" />
            Save Preferences
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/api/export/json"
              download="rubik-ultimate-backup.json"
              className="px-3 py-2 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs text-ink-primary flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-accent" /> Export Backup
            </a>
            <label className="px-3 py-2 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs text-ink-primary cursor-pointer flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-emerald-500" />
              Restore JSON
              <input type="file" accept="application/json" onChange={handleImportJson} className="hidden" />
            </label>
          </div>
        </div>

        {statusMsg && <p className="text-xs text-emerald-500 font-medium">{statusMsg}</p>}
      </div>
    </div>
  );
};
