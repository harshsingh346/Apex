import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEnvironmentState } from './dayNight.ts';
import { computePlanarParams } from './planarReflection.ts';

test('planar reflections disable render pass cleanly when off or intensity is zero', () => {
  const env = computeEnvironmentState(22.8, 'rain');
  const off = computePlanarParams(env, 'rain', false, 1.0);
  const zero = computePlanarParams(env, 'rain', true, 0);

  assert.equal(off.shouldRender, false);
  assert.equal(off.roadReflectivity, 0);
  assert.equal(zero.shouldRender, false);
  assert.equal(zero.waterReflectivity, 0);
});

test('rain drastically raises road reflectivity, puddle coverage, and ripple distortion compared to clear day', () => {
  const clearDay = computePlanarParams(computeEnvironmentState(13.0, 'clear'), 'clear', true, 1.0);
  const rainDay = computePlanarParams(computeEnvironmentState(13.0, 'rain'), 'rain', true, 1.0);
  const rainNight = computePlanarParams(computeEnvironmentState(22.8, 'rain'), 'rain', true, 1.0);

  assert.ok(clearDay.shouldRender);
  assert.ok(rainDay.roadReflectivity > clearDay.roadReflectivity * 4);
  assert.ok(rainDay.puddleCoverage > 0.5);
  assert.equal(clearDay.puddleCoverage, 0);
  assert.ok(rainDay.rippleDistortion > clearDay.rippleDistortion * 3);
  assert.ok(rainNight.roadReflectivity > rainDay.roadReflectivity);
});

test('planar reflectivity clamps safely under maximum slider intensity', () => {
  const env = computeEnvironmentState(22.8, 'rain');
  const max = computePlanarParams(env, 'rain', true, 2.0);
  assert.ok(max.roadReflectivity <= 0.92);
  assert.ok(max.waterReflectivity <= 0.92);
});
