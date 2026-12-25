import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CYCLE_DURATION_MS,
  MAX_ORB_SCALE,
  MIN_ORB_SCALE,
  formatTotalBreakTime,
  getBreathingSnapshot,
} from './breathing.ts';

test('4-7-8 breathing phases follow exact 4s, 7s, 8s boundaries', () => {
  assert.equal(CYCLE_DURATION_MS, 19000);

  const start = getBreathingSnapshot(0, 4);
  assert.equal(start.phase, 'inhale');
  assert.equal(start.secondsRemaining, 4);
  assert.equal(start.cycleIndex, 1);
  assert.equal(start.orbScale, MIN_ORB_SCALE);

  const midInhale = getBreathingSnapshot(2000, 4);
  assert.equal(midInhale.phase, 'inhale');
  assert.ok(midInhale.orbScale > MIN_ORB_SCALE && midInhale.orbScale < MAX_ORB_SCALE);

  const holdStart = getBreathingSnapshot(4000, 4);
  assert.equal(holdStart.phase, 'hold');
  assert.equal(holdStart.secondsRemaining, 7);
  assert.equal(holdStart.orbScale, MAX_ORB_SCALE);

  const holdEnd = getBreathingSnapshot(10999, 4);
  assert.equal(holdEnd.phase, 'hold');
  assert.equal(holdEnd.secondsRemaining, 1);

  const exhaleStart = getBreathingSnapshot(11000, 4);
  assert.equal(exhaleStart.phase, 'exhale');
  assert.equal(exhaleStart.secondsRemaining, 8);
  assert.equal(exhaleStart.orbScale, MAX_ORB_SCALE);

  const midExhale = getBreathingSnapshot(15000, 4);
  assert.equal(midExhale.phase, 'exhale');
  assert.ok(midExhale.orbScale > MIN_ORB_SCALE && midExhale.orbScale < MAX_ORB_SCALE);
});

test('4-7-8 breathing advances cycles and completes cleanly', () => {
  const cycle2 = getBreathingSnapshot(19000, 2);
  assert.equal(cycle2.phase, 'inhale');
  assert.equal(cycle2.cycleIndex, 2);
  assert.equal(cycle2.completed, false);

  const done = getBreathingSnapshot(38000, 2);
  assert.equal(done.phase, 'complete');
  assert.equal(done.completed, true);
  assert.equal(done.secondsRemaining, 0);
  assert.equal(done.orbScale, MIN_ORB_SCALE);

  assert.equal(formatTotalBreakTime(2), '38s');
  assert.equal(formatTotalBreakTime(4), '1m 16s');
  assert.equal(formatTotalBreakTime(6), '1m 54s');
});
