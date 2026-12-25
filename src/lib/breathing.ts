export type BreathingPhaseId = 'ready' | 'inhale' | 'hold' | 'exhale' | 'complete';

export interface BreathingPhaseSpec {
  id: 'inhale' | 'hold' | 'exhale';
  label: string;
  guidance: string;
  durationMs: number;
  seconds: number;
}

export const BREATHING_PHASES: readonly BreathingPhaseSpec[] = [
  { id: 'inhale', label: 'Inhale', guidance: 'Breathe in gently through your nose', durationMs: 4000, seconds: 4 },
  { id: 'hold', label: 'Hold', guidance: 'Rest softly with lungs full', durationMs: 7000, seconds: 7 },
  { id: 'exhale', label: 'Exhale', guidance: 'Release slowly through your mouth', durationMs: 8000, seconds: 8 },
] as const;

export const CYCLE_DURATION_MS = BREATHING_PHASES.reduce((sum, p) => sum + p.durationMs, 0); // 19000ms
export const MIN_ORB_SCALE = 0.62;
export const MAX_ORB_SCALE = 1.0;

export interface BreathingSnapshot {
  phase: BreathingPhaseId;
  label: string;
  guidance: string;
  secondsRemaining: number;
  phaseProgress: number; // 0..1 within current phase
  cycleIndex: number; // 1-based while active
  totalCycles: number;
  orbScale: number; // 0.62..1.0
  completed: boolean;
}

function easeInOutSine(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * clamped) - 1) / 2;
}

export function getBreathingSnapshot(elapsedMs: number, totalCycles: number): BreathingSnapshot {
  const safeCycles = Math.max(1, Math.floor(totalCycles));
  const totalDurationMs = CYCLE_DURATION_MS * safeCycles;
  const safeElapsed = Math.max(0, elapsedMs);

  if (safeElapsed >= totalDurationMs) {
    return {
      phase: 'complete',
      label: 'All done',
      guidance: 'Nice job taking a quiet minute for yourself.',
      secondsRemaining: 0,
      phaseProgress: 1,
      cycleIndex: safeCycles,
      totalCycles: safeCycles,
      orbScale: MIN_ORB_SCALE,
      completed: true,
    };
  }

  const cycleIndex = Math.floor(safeElapsed / CYCLE_DURATION_MS) + 1;
  let withinCycle = safeElapsed % CYCLE_DURATION_MS;

  for (const spec of BREATHING_PHASES) {
    if (withinCycle < spec.durationMs) {
      const phaseProgress = withinCycle / spec.durationMs;
      const secondsRemaining = Math.max(1, Math.ceil((spec.durationMs - withinCycle) / 1000));
      let orbScale = MIN_ORB_SCALE;

      if (spec.id === 'inhale') {
        orbScale = MIN_ORB_SCALE + (MAX_ORB_SCALE - MIN_ORB_SCALE) * easeInOutSine(phaseProgress);
      } else if (spec.id === 'hold') {
        orbScale = MAX_ORB_SCALE;
      } else {
        orbScale = MAX_ORB_SCALE - (MAX_ORB_SCALE - MIN_ORB_SCALE) * easeInOutSine(phaseProgress);
      }

      return {
        phase: spec.id,
        label: spec.label,
        guidance: spec.guidance,
        secondsRemaining,
        phaseProgress,
        cycleIndex,
        totalCycles: safeCycles,
        orbScale,
        completed: false,
      };
    }
    withinCycle -= spec.durationMs;
  }

  // Fallback unreachable in normal flow
  return {
    phase: 'inhale',
    label: 'Inhale',
    guidance: BREATHING_PHASES[0].guidance,
    secondsRemaining: 4,
    phaseProgress: 0,
    cycleIndex,
    totalCycles: safeCycles,
    orbScale: MIN_ORB_SCALE,
    completed: false,
  };
}

export function formatTotalBreakTime(totalCycles: number): string {
  const totalSeconds = Math.max(1, Math.floor(totalCycles)) * (CYCLE_DURATION_MS / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) return `${secs}s`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
}
