import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  Clock,
  Layers,
  TrendingUp,
  Dumbbell,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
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

export const DashboardPage: React.FC = () => {
  const solves = useTimerStore((s) => s.solves);
  const sessions = useTimerStore((s) => s.sessions);
  const trainingProgress = useTimerStore((s) => s.trainingProgress);
  const activePuzzle = useCubeStore((s) => s.puzzle);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const decimals = useAppStore((s) => s.preferences.timerDecimals);

  const [puzzleFilter, setPuzzleFilter] = useState<PuzzleType | 'all'>(activePuzzle);
  const [periodFilter, setPeriodFilter] = useState<TimePeriodFilter>('all');
  const [sessionFilter, setSessionFilter] = useState<string>('all');

  const availableSessions = useMemo(
    () =>
      puzzleFilter === 'all'
        ? sessions
        : sessions.filter((s) => s.puzzle === puzzleFilter),
    [puzzleFilter, sessions]
  );

  const filteredSolves = useMemo(
    () =>
      filterSolves(solves, {
        puzzle: puzzleFilter,
        sessionId: sessionFilter,
        period: periodFilter,
      }),
    [solves, puzzleFilter, sessionFilter, periodFilter]
  );

  const stats = useMemo(() => computeSessionStats(filteredSolves), [filteredSolves]);
  const trend = useMemo(() => computeTrendSeries(filteredSolves, 40), [filteredSolves]);

  const insightsPuzzle: PuzzleType = puzzleFilter === 'all' ? activePuzzle : puzzleFilter;
  const insights = useMemo(
    () => generateDataInsights(solves, trainingProgress, insightsPuzzle),
    [solves, trainingProgress, insightsPuzzle]
  );

  const trainingDueCount = useMemo(() => {
    const now = Date.now();
    return trainingProgress.filter((t) => t.nextReviewAt <= now).length;
  }, [trainingProgress]);

  const totalTrainingAttempts = useMemo(
    () => trainingProgress.reduce((acc, t) => acc + t.attempts, 0),
    [trainingProgress]
  );

  const personalRecords = useMemo(() => {
    const out: { puzzle: PuzzleType; bestSingle: number | null; bestAo5: number | null; count: number }[] = [];
    for (const p of ['2x2', '3x3', '4x4', '5x5', 'megaminx'] as PuzzleType[]) {
      const pSolves = solves.filter((s) => s.puzzle === p);
      const st = computeSessionStats(pSolves);
      out.push({
        puzzle: p,
        bestSingle: st.bestSingle,
        bestAo5: st.bestAo5,
        count: st.count,
      });
    }
    return out;
  }, [solves]);

  // SVG Chart dimensions
  const chartGeom = useMemo(() => {
    const valid = trend.filter((t) => t.singleMs !== null);
    if (valid.length === 0) return null;
    const allVals = trend
      .flatMap((t) => [t.singleMs, t.ao5Ms, t.ao12Ms])
      .filter((v): v is number => v !== null);
    const minV = Math.min(...allVals);
    const maxV = Math.max(...allVals);
    const span = Math.max(100, maxV - minV);
    const w = 640;
    const h = 180;
    const padX = 16;
    const padY = 16;

    const toX = (idx: number) =>
      trend.length === 1
        ? w / 2
        : padX + (idx / (trend.length - 1)) * (w - padX * 2);
    const toY = (val: number) =>
      h - padY - ((val - minV) / span) * (h - padY * 2);

    const buildPath = (getter: (t: (typeof trend)[number]) => number | null) => {
      const pts: string[] = [];
      trend.forEach((t, idx) => {
        const v = getter(t);
        if (v !== null) {
          pts.push(`${pts.length === 0 ? 'M' : 'L'} ${toX(idx).toFixed(1)} ${toY(v).toFixed(1)}`);
        }
      });
      return pts.join(' ');
    };

    return {
      w,
      h,
      minV,
      maxV,
      singlePath: buildPath((t) => t.singleMs),
      ao5Path: buildPath((t) => t.ao5Ms),
      ao12Path: buildPath((t) => t.ao12Ms),
      dots: trend
        .map((t, idx) =>
          t.singleMs !== null
            ? { x: toX(idx), y: toY(t.singleMs), ms: t.singleMs, n: t.index }
            : null
        )
        .filter((d): d is { x: number; y: number; ms: number; n: number } => d !== null),
    };
  }, [trend]);

  return (
    <div className="dashboard-page h-full overflow-y-auto p-5 md:p-6 bg-canvas space-y-5">
      {/* Header + Filters */}
      <div className="dashboard-header flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-ink-primary">Speedcubing Dashboard</h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            Active cube: <span className="font-mono font-semibold text-accent">{activePuzzle}</span> • Real session & training telemetry
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={puzzleFilter}
            onChange={(e) => {
              setPuzzleFilter(e.target.value as PuzzleType | 'all');
              setSessionFilter('all');
            }}
            aria-label="Filter by puzzle"
            className="bg-panel border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
          >
            <option value="all">All Puzzles</option>
            <option value="2x2">2×2×2</option>
            <option value="3x3">3×3×3</option>
            <option value="4x4">4×4×4</option>
            <option value="5x5">5×5×5</option>
            <option value="megaminx">Megaminx</option>
          </select>

          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value as TimePeriodFilter)}
            aria-label="Filter by time period"
            className="bg-panel border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
          >
            <option value="all">All Time</option>
            <option value="24h">Last 24 Hours</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>

          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            aria-label="Filter by session"
            className="bg-panel border border-subtle rounded-lg px-2.5 py-1.5 text-xs text-ink-primary"
          >
            <option value="all">All Sessions</option>
            {availableSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setActivePage('timer')}
            className="dashboard-open-timer px-3 py-1.5 rounded-lg bg-accent text-white font-semibold text-xs hover:opacity-90"
          >
            Open Timer
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Solves', value: String(stats.count), icon: Layers, accent: 'text-ink-primary' },
          { label: 'Best Single', value: stats.bestSingle !== null ? formatTimeMs(stats.bestSingle, decimals) : '—', icon: Award, accent: 'text-emerald-500' },
          { label: 'Current Average', value: stats.average !== null ? formatTimeMs(stats.average, decimals) : '—', icon: Activity, accent: 'text-accent' },
          { label: 'Current Ao5', value: stats.ao5 !== null ? formatTimeMs(stats.ao5, decimals) : '—', icon: Clock, accent: 'text-blue-500' },
          { label: 'Current Ao12', value: stats.ao12 !== null ? formatTimeMs(stats.ao12, decimals) : '—', icon: TrendingUp, accent: 'text-violet-500' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="dashboard-kpi rounded-xl bg-panel border border-subtle p-4 space-y-1.5 shadow-subtle"
            >
              <div className="flex items-center justify-between text-[11px] text-ink-secondary">
                <span>{card.label}</span>
                <Icon className="dashboard-kpi-icon w-3.5 h-3.5 text-ink-muted" />
              </div>
              <div className={`text-2xl font-mono font-bold tabular-nums ${card.accent}`}>
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Trend Chart & Personal Records */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="dashboard-panel dashboard-chart lg:col-span-2 rounded-xl bg-panel border border-subtle p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink-primary">Performance Trend</h2>
              <p className="text-[11px] text-ink-muted">Single, rolling Ao5, and rolling Ao12 across recent solves</p>
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1 text-ink-secondary">
                <span className="w-2.5 h-0.5 bg-cyan-500 inline-block" /> Single
              </span>
              <span className="flex items-center gap-1 text-ink-secondary">
                <span className="w-2.5 h-0.5 bg-amber-500 inline-block" /> Ao5
              </span>
              <span className="flex items-center gap-1 text-ink-secondary">
                <span className="w-2.5 h-0.5 bg-violet-500 inline-block" /> Ao12
              </span>
            </div>
          </div>

          {!chartGeom ? (
            <div className="h-44 flex flex-col items-center justify-center text-center border border-dashed border-subtle rounded-lg p-4">
              <p className="text-xs font-medium text-ink-secondary">No solves match this filter yet</p>
              <p className="text-[11px] text-ink-muted mt-1">
                Complete solves in Speed Timer to see your real Single, Ao5, and Ao12 progression curves.
              </p>
              <button
                onClick={() => setActivePage('timer')}
                className="mt-3 px-3 py-1.5 rounded-lg bg-elevated hover:bg-surface-700 border border-subtle text-xs font-medium text-ink-primary flex items-center gap-1"
              >
                Start First Solve <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="relative">
              <svg viewBox={`0 0 ${chartGeom.w} ${chartGeom.h}`} className="dashboard-chart-svg w-full h-48 overflow-visible">
                <line x1="16" y1="16" x2={chartGeom.w - 16} y2="16" stroke="currentColor" className="text-subtle" strokeDasharray="3 3" />
                <line x1="16" y1={chartGeom.h - 16} x2={chartGeom.w - 16} y2={chartGeom.h - 16} stroke="currentColor" className="text-subtle" />
                {chartGeom.singlePath && (
                  <path d={chartGeom.singlePath} pathLength="1" className="dashboard-chart-line" fill="none" stroke="#06b6d4" strokeWidth="1.75" strokeOpacity="0.65" />
                )}
                {chartGeom.ao5Path && (
                  <path d={chartGeom.ao5Path} pathLength="1" className="dashboard-chart-line dashboard-chart-line--ao5" fill="none" stroke="#f59e0b" strokeWidth="2" />
                )}
                {chartGeom.ao12Path && (
                  <path d={chartGeom.ao12Path} pathLength="1" className="dashboard-chart-line dashboard-chart-line--ao12" fill="none" stroke="#8b5cf6" strokeWidth="2" />
                )}
                {chartGeom.dots.map((d) => (
                  <circle key={d.n} cx={d.x} cy={d.y} r="2.7" className="dashboard-chart-dot" fill="#06b6d4">
                    <title>{`Solve #${d.n}: ${formatTimeMs(d.ms, decimals)}`}</title>
                  </circle>
                ))}
              </svg>
              <div className="flex justify-between text-[10px] font-mono text-ink-muted px-2">
                <span>Max: {formatTimeMs(chartGeom.maxV, decimals)}</span>
                <span>Min: {formatTimeMs(chartGeom.minV, decimals)}</span>
              </div>
            </div>
          )}
        </div>

        {/* Personal Records & Training Status */}
        <div className="space-y-4">
          <div className="dashboard-panel rounded-xl bg-panel border border-subtle p-4 space-y-2.5">
            <h2 className="text-sm font-semibold text-ink-primary">Personal Records</h2>
            <div className="space-y-2">
              {personalRecords.map((pr) => (
                <div
                  key={pr.puzzle}
                  className="dashboard-record flex items-center justify-between rounded-lg bg-canvas border border-subtle px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-bold text-accent">{pr.puzzle}</span>
                    <span className="ml-2 text-[11px] text-ink-muted">{pr.count} solves</span>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-semibold text-ink-primary">
                      {pr.bestSingle !== null ? formatTimeMs(pr.bestSingle, decimals) : '—'}
                    </div>
                    <div className="text-[10px] text-ink-muted">
                      Ao5 {pr.bestAo5 !== null ? formatTimeMs(pr.bestAo5, decimals) : '—'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="dashboard-panel dashboard-training rounded-xl bg-panel border border-subtle p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-primary flex items-center gap-1.5">
                <Dumbbell className="w-4 h-4 text-accent" /> Training Readiness
              </h2>
              <button
                onClick={() => setActivePage('training')}
                className="text-xs text-accent hover:underline"
              >
                Practice
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="dashboard-training-stat rounded-lg bg-canvas border border-subtle p-2.5">
                <div className="text-[11px] text-ink-muted">Drills Logged</div>
                <div className="text-lg font-mono font-bold text-ink-primary">{totalTrainingAttempts}</div>
              </div>
              <div className="dashboard-training-stat rounded-lg bg-canvas border border-subtle p-2.5">
                <div className="text-[11px] text-ink-muted">SRS Due Now</div>
                <div className="text-lg font-mono font-bold text-amber-500">{trainingDueCount}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Data-driven Insights + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="dashboard-panel rounded-xl bg-panel border border-subtle p-4 space-y-2.5">
          <h2 className="text-sm font-semibold text-ink-primary flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-accent" /> Data Insights ({insightsPuzzle})
          </h2>
          {insights.length === 0 ? (
            <p className="text-xs text-ink-muted py-4">
              Record at least 5–10 solves or practice training cases to unlock trend & accuracy insights.
            </p>
          ) : (
            <div className="space-y-2">
              {insights.map((ins) => (
                <div
                  key={ins.id}
                  className={`dashboard-insight rounded-lg border px-3 py-2 text-xs ${
                    ins.kind === 'positive'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-300'
                      : ins.kind === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                      : 'bg-elevated border-subtle text-ink-secondary'
                  }`}
                >
                  {ins.text}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="dashboard-panel rounded-xl bg-panel border border-subtle p-4 space-y-2.5">
          <h2 className="text-sm font-semibold text-ink-primary">Recent Activity</h2>
          {filteredSolves.length === 0 ? (
            <p className="text-xs text-ink-muted py-4">No recent solves in this view.</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {filteredSolves.slice(0, 8).map((s) => (
                <div
                  key={s.id}
                  className="dashboard-activity-entry flex items-center justify-between text-xs bg-canvas px-3 py-2 rounded-lg border border-subtle"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-semibold text-accent">{s.puzzle}</span>
                    <span className="font-mono text-ink-muted truncate max-w-[210px]">{s.scramble}</span>
                  </div>
                  <span className="font-mono font-bold text-ink-primary shrink-0 ml-2">
                    {s.penalty === 'DNF'
                      ? 'DNF'
                      : `${formatTimeMs(s.effectiveTimeMs, decimals)}${s.penalty === '+2' ? '+' : ''}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
