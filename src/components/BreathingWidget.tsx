import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  BREATHING_PHASES,
  MIN_ORB_SCALE,
  formatTotalBreakTime,
  getBreathingSnapshot,
} from '../lib/breathing';

const CYCLE_OPTIONS = [2, 4, 6] as const;
const RING_SIZE = 228;
const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const BreathingWidget: React.FC = () => {
  const [totalCycles, setTotalCycles] = useState<number>(4);
  const [running, setRunning] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);

  const hasStarted = elapsedMs > 0;
  const snapshot = hasStarted
    ? getBreathingSnapshot(elapsedMs, totalCycles)
    : {
        phase: 'ready' as const,
        label: 'Ready',
        guidance: 'Press start whenever you want a quick reset.',
        secondsRemaining: 4,
        phaseProgress: 0,
        cycleIndex: 1,
        totalCycles,
        orbScale: MIN_ORB_SCALE,
        completed: false,
      };

  useEffect(() => {
    if (!running) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameRef.current = null;
      return;
    }

    const totalMs = totalCycles * 19000;

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const delta = Math.min(200, Math.max(0, now - lastFrameRef.current));
      lastFrameRef.current = now;
      const next = elapsedRef.current + delta;

      if (next >= totalMs) {
        elapsedRef.current = totalMs;
        setElapsedMs(totalMs);
        setRunning(false);
        return;
      }

      elapsedRef.current = next;
      setElapsedMs(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      lastFrameRef.current = null;
    };
  }, [running, totalCycles]);

  const handleStartPause = () => {
    if (snapshot.completed) {
      elapsedRef.current = 0;
      setElapsedMs(0);
      setRunning(true);
      return;
    }
    setRunning((prev) => !prev);
  };

  const handleReset = () => {
    setRunning(false);
    elapsedRef.current = 0;
    setElapsedMs(0);
  };

  const handleSelectCycles = (cycles: number) => {
    setTotalCycles(cycles);
    setRunning(false);
    elapsedRef.current = 0;
    setElapsedMs(0);
  };

  const strokeColor =
    snapshot.phase === 'hold'
      ? '#22C59A'
      : snapshot.phase === 'exhale'
        ? '#6366F1'
        : snapshot.phase === 'complete'
          ? '#22C59A'
          : '#2B6BF3';

  const orbBgClass =
    snapshot.phase === 'hold'
      ? 'from-emerald-100 via-teal-50 to-sky-100 dark:from-emerald-900/50 dark:via-teal-900/40 dark:to-slate-800/80'
      : snapshot.phase === 'exhale'
        ? 'from-indigo-100 via-blue-50 to-emerald-50 dark:from-indigo-900/50 dark:via-slate-800/70 dark:to-emerald-900/35'
        : 'from-blue-100 via-sky-50 to-indigo-100 dark:from-blue-900/50 dark:via-slate-800/70 dark:to-indigo-900/40';

  const dashOffset = RING_CIRCUMFERENCE * (1 - snapshot.phaseProgress);

  return (
    <section
      aria-label="4-7-8 breathing exercise"
      className="rounded-[2rem] aven-pastel-mist border border-white/80 dark:border-slate-800 p-6 sm:p-8 lg:p-10 aven-card"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Calm Copy, Rhythm Strip & Controls */}
        <div className="lg:col-span-6 space-y-5">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Quick Calm Break · 4-7-8 Rhythm
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
              Take a quiet minute to reset.
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-lg">
              A simple breathing pace anyone can use between classes, work, or busy evenings. Follow the circle—in for 4, hold for 7, out for 8.
            </p>
          </div>

          {/* Phase Rhythm Indicators */}
          <div className="grid grid-cols-3 gap-2.5 max-w-md" role="list" aria-label="Breathing rhythm phases">
            {BREATHING_PHASES.map((spec) => {
              const isActive = snapshot.phase === spec.id;
              return (
                <div
                  key={spec.id}
                  role="listitem"
                  className={`rounded-2xl border px-3.5 py-2.5 transition-colors ${
                    isActive
                      ? 'bg-white dark:bg-slate-900 border-slate-900/15 dark:border-slate-600'
                      : 'bg-white/60 dark:bg-slate-900/45 border-white/80 dark:border-slate-800'
                  }`}
                >
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {spec.label}
                  </p>
                  <p
                    className={`text-lg font-bold font-mono-tabular leading-tight mt-0.5 ${
                      isActive
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {spec.seconds}s
                  </p>
                </div>
              );
            })}
          </div>

          {/* Cycle Selector */}
          <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
            <div className="flex items-center gap-2 sm:contents">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">Length</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular sm:order-3">
                {formatTotalBreakTime(totalCycles)}
              </span>
            </div>
            <div
              role="group"
              aria-label="Number of breathing cycles"
              className="inline-flex rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-1 sm:order-2"
            >
              {CYCLE_OPTIONS.map((count) => {
                const selected = totalCycles === count;
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelectCycles(count)}
                    className={`min-h-[34px] px-3 sm:px-3.5 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {count} cycles
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Controls */}
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleStartPause}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 rounded-full bg-[#2B6BF3] hover:bg-blue-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              {running ? (
                <>
                  <Pause className="w-4 h-4" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  {snapshot.completed ? 'Go Again' : hasStarted ? 'Resume' : 'Start Reset'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleReset}
              disabled={!hasStarted && !running}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Right: Interactive Animated Breathing Circle */}
        <div className="lg:col-span-6 flex flex-col items-center justify-center">
          <div className="rounded-[2rem] bg-white/85 dark:bg-slate-900/85 border border-white dark:border-slate-800 w-full max-w-sm py-8 px-6 flex flex-col items-center gap-4 shadow-xs">
            <div
              className="relative flex items-center justify-center"
              style={{ width: RING_SIZE, height: RING_SIZE }}
            >
              {/* Crisp Outer Track & Phase Progress Ring */}
              <svg
                width={RING_SIZE}
                height={RING_SIZE}
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                className="absolute inset-0 -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="4"
                  className="text-slate-200/80 dark:text-slate-800"
                />
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                />
              </svg>

              {/* Softly Expanding & Contracting Orb */}
              <div
                aria-hidden="true"
                className={`w-[186px] h-[186px] rounded-full bg-gradient-to-br border border-white/90 dark:border-slate-700/70 will-change-transform transition-colors duration-700 ${orbBgClass}`}
                style={{ transform: `scale(${snapshot.orbScale})` }}
              />

              {/* Centered Phase Label & Countdown */}
              <div
                aria-live="polite"
                className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none select-none px-8"
              >
                <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                  {snapshot.label}
                </span>
                {hasStarted && !snapshot.completed ? (
                  <span className="text-3xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-0.5 leading-none">
                    {snapshot.secondsRemaining}
                  </span>
                ) : (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mt-1">
                    {snapshot.completed ? `${totalCycles} cycles done` : '4 · 7 · 8'}
                  </span>
                )}
              </div>
            </div>

            <div className="text-center space-y-1 min-h-[40px]">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {snapshot.guidance}
              </p>
              <p className="text-[11px] font-mono-tabular text-slate-400">
                {snapshot.completed
                  ? 'Break complete'
                  : `Cycle ${snapshot.cycleIndex} of ${totalCycles}`}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
