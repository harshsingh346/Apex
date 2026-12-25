import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEnvironmentState } from './dayNight.ts';
import { computeEmissiveLevels } from './emissive.ts';

test('bloom turns off cleanly when disabled while keeping direct emissive intensity active', () => {
  const env = computeEnvironmentState(22.8, 'clear');
  const on = computeEmissiveLevels(env, 'clear', 1.0, true, 0);
  const off = computeEmissiveLevels(env, 'clear', 1.0, false, 0);

  assert.ok(on.bloomStrength > 0.2 && on.bloomStrength <= 0.45);
  assert.equal(off.bloomStrength, 0);
  assert.equal(on.headlight, off.headlight);
  assert.equal(on.lampBulb, off.lampBulb);
});

test('night rain amplifies emissive glow while keeping selective bloom threshold above diffuse sky', () => {
  const noon = computeEmissiveLevels(computeEnvironmentState(13.0, 'clear'), 'clear', 1.0, true, 0);
  const night = computeEmissiveLevels(computeEnvironmentState(22.8, 'clear'), 'clear', 1.0, true, 0);
  const nightRain = computeEmissiveLevels(computeEnvironmentState(22.8, 'rain'), 'rain', 1.0, true, 0);

  assert.ok(noon.bloomThreshold >= 1.3);
  assert.ok(night.bloomThreshold >= 1.2);
  assert.ok(night.headlight > noon.headlight * 2.5);
  assert.ok(night.lampBulb > noon.lampBulb * 8);
  assert.ok(night.barrierReflector > noon.barrierReflector * 5);
  assert.ok(nightRain.lampBulb > night.lampBulb);
  assert.ok(night.brakeOn > night.brakeOff * 8);
  assert.ok(night.gantryLight < 2.2);
});

test('emissive intensity slider scales light outputs down to zero cleanly', () => {
  const env = computeEnvironmentState(22.8, 'clear');
  const zero = computeEmissiveLevels(env, 'clear', 0, true, 0);
  const dbl = computeEmissiveLevels(env, 'clear', 2.0, true, 0);

  assert.equal(zero.headlight, 0);
  assert.equal(zero.billboard, 0);
  assert.equal(zero.barrierReflector, 0);
  assert.ok(dbl.headlight > 4.0);
});

test('custom HDR bloom tuning adjusts threshold, strength, and radius safely', () => {
  const env = computeEnvironmentState(22.8, 'rain');
  const subtle = computeEmissiveLevels(env, 'rain', 1.0, true, 0, {
    strengthScale: 0.5,
    threshold: 1.8,
    radius: 0.15,
  });
  const vivid = computeEmissiveLevels(env, 'rain', 1.0, true, 0, {
    strengthScale: 2.0,
    threshold: 0.9,
    radius: 0.72,
  });
  const clamped = computeEmissiveLevels(env, 'rain', 1.0, true, 0, {
    strengthScale: 10.0,
    threshold: 0.0,
    radius: 5.0,
  });

  assert.ok(vivid.bloomStrength > subtle.bloomStrength * 2.5);
  assert.equal(vivid.bloomThreshold, 0.9);
  assert.equal(subtle.bloomThreshold, 1.8);
  assert.equal(vivid.bloomRadius, 0.72);
  assert.ok(clamped.bloomStrength <= 0.95);
  assert.ok(clamped.bloomThreshold >= 0.5);
  assert.ok(clamped.bloomRadius <= 1.0);
});
