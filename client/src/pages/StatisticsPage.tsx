import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Calendar, Sparkles } from 'lucide-react';
import { useTimerStore } from '../stores/useTimerStore';
import { useCubeStore } from '../stores/useCubeStore';
import { useAppStore } from '../stores/useAppStore';
import {
  computeSessionStats,
  computeTrendSeries,
  filterSolves,
  formatTimeMs,
  generateDataInsights,
  TimePeriodFilter,
} from '../statistics/statsEngine';
import { PuzzleType } from '../cube-engine';

export const StatisticsPage: React.FC = () => {
  const puzzle = useCubeStore((s) => s.puzzle);
  const solves = useTimerStore((s) => s.solves);
  const sessions = useTimerStore((s) => s.sessions);
  const trainingProgress = useTimerStore((s) => s.trainingProgress);
  const activeSessionByPuzzle = useTimerStore((s) => s.activeSessionByPuzzle);
  const decimals = useAppStore((s) => s.preferences.timerDecimals);

  const [period, setPeriod] = useState<TimePeriodFilter>('all');
  const [selectedSession, setSelectedSession] = useState<string>(activeSessionByPuzzle[puzzle]);

  const puzzleSessions = useMemo(
    () => sessions.filter((s) => s.puzzle === puzzle),
    [sessions, puzzle]
  );

  const filtered = useMemo(
    () =>
      filterSolves(solves, {
        puzzle,
        sessionId: selectedSession === 'all' ? 'all' : puzzleSessions.some((s) => s.id === selectedSession) ? selectedSession : activeSessionByPuzzle[puzzle],
        period,
      }),
    [solves, puzzle, selectedSession, puzzleSessions, activeSessionByPuzzle, period]
  );

  const stats = useMemo(() => computeSessionStats(filtered), [filtered]);
  const trend = useMemo(() => computeTrendSeries(filtered, 50), [filtered]);
  const insights = useMemo(
    () => generateDataInsights(solves, trainingProgress, puzzle),
    [solves, trainingProgress, puzzle]
  );

  // Activity metrics: last 7 days solve frequency + total practice duration
  const activity = useMemo(() => {
    const now = new Date();
    const days: { label: string; count: number }[] = [];
    for (let d = 6; d >= 0; d--) {
      const dt = new Date(now);
      dt.setHours(0, 0, 0, 0);
      dt.setDate(dt.getDate() - d);
      const start = dt.getTime();
      const end = start + 24 * 3600 * 1000;
      const count = solves.filter((s) => s.createdAt >= start && s.createdAt < end).length;
      days.push({
        label: dt.toLocaleDateString(undefined, { weekday: 'short' }),
        count,
      });
    }
    const totalRawMs = filtered.reduce((acc, s) => acc + s.rawTimeMs, 0);
    return { days, totalRawMs };
  }, [filtered, solves]);

  // Puzzle comparison (2x2 vs 3x3 vs 4x4 vs 5x5 vs megaminx)
  const puzzleComparison = useMemo(
    () =>
      (['2x2', '3x3', '4x4', '5x5', 'megaminx'] as PuzzleType[]).map((p) => {
        const list = solves.filter((s) => s.puzzle === p);
        return { puzzle: p, stats: computeSessionStats(list) };
      }),
    [solves]
  );

  const maxDayCount = Math.max(1, ...activity.days.map((d) => d.count));

  return (
    <div className="h-full overflow-y-auto p-5 md:p-6 bg-canvas space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink-primary flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-accent" />
            Advanced Statistics ({puzzle})
          </h2>
          <p className="text-xs text-ink-secondary mt-0.5">
            WCA trimmed averages, session comparisons, activity frequency, and real data insights
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            className="bg-panel border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
          >
            <option value="all">All {puzzle} Sessions</option>
            {puzzleSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as TimePeriodFilter)}
            className="bg-panel border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
          >
            <option value="all">All Time</option>
            <option value="24h">24 Hours</option>
            <option value="7d">7 Days</option>
            <option value="30d">30 Days</option>
          </select>

          <a
            href="/api/export/json"
            download="rubik-ultimate-export.json"
            className="px-3 py-1.5 rounded-lg bg-panel hover:bg-elevated border border-subtle text-xs text-ink-primary flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-accent" /> JSON
          </a>
          <a
            href="/api/export/csv"
            download="rubik-ultimate-solves.csv"
            className="px-3 py-1.5 rounded-lg bg-panel hover:bg-elevated border border-subtle text-xs text-ink-primary flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" /> CSV
          </a>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Solves', value: `${stats.count} (${stats.dnfCount} DNF)` },
          { label: 'Best Single', value: stats.bestSingle !== null ? formatTimeMs(stats.bestSingle, decimals) : '—' },
          { label: 'Current Ao5', value: stats.ao5 !== null ? formatTimeMs(stats.ao5, decimals) : '—' },
          { label: 'Best Ao5', value: stats.bestAo5 !== null ? formatTimeMs(stats.bestAo5, decimals) : '—' },
          { label: 'Current Ao12', value: stats.ao12 !== null ? formatTimeMs(stats.ao12, decimals) : '—' },
          { label: 'Best Ao12', value: stats.bestAo12 !== null ? formatTimeMs(stats.bestAo12, decimals) : '—' },
          { label: 'Ao50', value: stats.ao50 !== null ? formatTimeMs(stats.ao50, decimals) : '—' },
          { label: 'Ao100', value: stats.ao100 !== null ? formatTimeMs(stats.ao100, decimals) : '—' },
          { label: 'Session Mean', value: stats.mean !== null ? formatTimeMs(stats.mean, decimals) : '—' },
          { label: 'Session Avg', value: stats.average !== null ? formatTimeMs(stats.average, decimals) : '—' },
          { label: 'Solve Time', value: `${(activity.totalRawMs / 1000).toFixed(1)}s` },
          { label: 'Valid Rate', value: stats.count > 0 ? `${Math.round(((stats.count - stats.dnfCount) / stats.count) * 100)}%` : '—' },
        ].map((item) => (
          <div key={item.label} className="rounded-xl bg-panel border border-subtle p-3">
            <div className="text-[11px] text-ink-muted">{item.label}</div>
            <div className="text-base font-mono font-bold text-ink-primary mt-1">{item.value}</div>
          </div>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl bg-panel border border-subtle p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink-primary">Solve Time Distribution (Last 50)</h3>
          {trend.length === 0 ? (
            <p className="text-xs text-ink-muted py-12 text-center">
              Record solves in Speed Timer to inspect solve-by-solve bars and moving averages.
            </p>
          ) : (
            <div className="h-44 flex items-end gap-1 pt-4">
              {(() => {
                const valid = trend.map((t) => t.singleMs ?? 0);
                const maxMs = Math.max(1, ...valid);
                return trend.map((t) => {
                  const pct = t.singleMs === null ? 100 : Math.max(8, Math.round((t.singleMs / maxMs) * 100));
                  return (
                    <div
                      key={t.id}
                      title={`#${t.index}: ${t.singleMs === null ? 'DNF' : formatTimeMs(t.singleMs, decimals)}`}
                      style={{ height: `${pct}%` }}
                      className={`flex-1 rounded-t transition ${
                        t.singleMs === null
                          ? 'bg-rose-500/40'
                          : 'bg-accent/80 hover:bg-accent'
                      }`}
                    />
                  );
                });
              })()}
            </div>
          )}
        </div>

        {/* 7-Day Activity */}
        <div className="rounded-xl bg-panel border border-subtle p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-accent" /> 7-Day Activity
          </h3>
          <div className="h-36 flex items-end justify-between gap-2 pt-2">
            {activity.days.map((d) => {
              const pct = d.count === 0 ? 4 : Math.max(12, Math.round((d.count / maxDayCount) * 100));
              return (
                <div key={d.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-mono text-ink-muted">{d.count}</span>
                  <div
                    style={{ height: `${pct}%` }}
                    className={`w-full rounded-t ${d.count > 0 ? 'bg-emerald-500/80' : 'bg-elevated'}`}
                  />
                  <span className="text-[10px] text-ink-secondary">{d.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Puzzle Comparison & Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl bg-panel border border-subtle p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink-primary">Puzzle Comparison</h3>
          <table className="w-full text-xs text-left">
            <thead className="text-[10px] uppercase text-ink-muted border-b border-subtle">
              <tr>
                <th className="py-1.5">Puzzle</th>
                <th className="py-1.5">Solves</th>
                <th className="py-1.5">Best Single</th>
                <th className="py-1.5">Best Ao5</th>
                <th className="py-1.5">Mean</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle font-mono">
              {puzzleComparison.map((row) => (
                <tr key={row.puzzle}>
                  <td className="py-2 font-bold text-accent">{row.puzzle}</td>
                  <td className="py-2 text-ink-primary">{row.stats.count}</td>
                  <td className="py-2 text-emerald-500">
                    {row.stats.bestSingle !== null ? formatTimeMs(row.stats.bestSingle, decimals) : '—'}
                  </td>
                  <td className="py-2 text-ink-primary">
                    {row.stats.bestAo5 !== null ? formatTimeMs(row.stats.bestAo5, decimals) : '—'}
                  </td>
                  <td className="py-2 text-ink-secondary">
                    {row.stats.mean !== null ? formatTimeMs(row.stats.mean, decimals) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl bg-panel border border-subtle p-4 space-y-2.5">
          <h3 className="text-sm font-semibold text-ink-primary flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-accent" /> Data Insights
          </h3>
          {insights.length === 0 ? (
            <p className="text-xs text-ink-muted">No pattern insights available yet for {puzzle}.</p>
          ) : (
            insights.map((ins) => (
              <div key={ins.id} className="rounded-lg bg-canvas border border-subtle px-3 py-2 text-xs text-ink-secondary">
                {ins.text}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
