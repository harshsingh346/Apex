import assert from 'node:assert/strict';
import test from 'node:test';
import { computeMotionBlurParams } from './motionBlur';

test('motion blur disables cleanly when off, strength zero, inactive, or stationary', () => {
  assert.equal(computeMotionBlurParams(200, true, 0, true, false, 1.0).shouldApply, false);
  assert.equal(computeMotionBlurParams(200, true, 0, true, true, 0).shouldApply, false);
  assert.equal(computeMotionBlurParams(200, true, 0, false, true, 1.0).shouldApply, false);
  assert.equal(computeMotionBlurParams(12, false, 0, true, true, 1.0).shouldApply, false);
});

test('motion blur ramps smoothly with speed and surges under nitrous boost', () => {
  const slow = computeMotionBlurParams(85, false, 0, true, true, 1.0);
  const fast = computeMotionBlurParams(210, false, 0, true, true, 1.0);
  const boost = computeMotionBlurParams(210, true, 0, true, true, 1.0);

  assert.ok(slow.shouldApply);
  assert.ok(fast.amount > slow.amount * 2.5);
  assert.ok(boost.amount > fast.amount * 1.35);
  assert.ok(boost.amount <= 0.046);
});

test('cornering angular velocity introduces clamped directional horizontal pan', () => {
  const left = computeMotionBlurParams(190, false, -1.5, true, true, 1.0);
  const right = computeMotionBlurParams(190, false, 1.5, true, true, 1.0);

  assert.ok(left.panX < 0);
  assert.ok(right.panX > 0);
  assert.ok(Math.abs(right.panX) <= 0.015);
  assert.ok(left.centerX > right.centerX, 'vanishing point should shift softly into the turn');
});
