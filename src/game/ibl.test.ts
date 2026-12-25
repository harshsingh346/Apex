import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEnvironmentState } from './dayNight.ts';
import { computeIblParams } from './ibl.ts';

test('city IBL disables environment reflections cleanly when mode is off or intensity is 0', () => {
  const env = computeEnvironmentState(13.0, 'clear');
  const off = computeIblParams(env, 'clear', 'off', 1.0);
  assert.equal(off.envIntensity, 0);
  assert.equal(off.sunIntensity, 0);
  assert.equal(off.lampStripIntensity, 0);

  const zero = computeIblParams(env, 'clear', 'city', 0);
  assert.equal(zero.envIntensity, 0);
});

test('city IBL has strong HDR sun disc at clear midday and softens under overcast/rain', () => {
  const clearNoon = computeIblParams(computeEnvironmentState(13.0, 'clear'), 'clear', 'city', 1.0);
  const rainNoon = computeIblParams(computeEnvironmentState(13.0, 'rain'), 'rain', 'city', 1.0);
  assert.ok(clearNoon.sunIntensity > rainNoon.sunIntensity * 1.8);
  assert.ok(rainNoon.cloudSoftness > clearNoon.cloudSoftness);
  assert.ok(rainNoon.groundReflectance > clearNoon.groundReflectance);
});

test('city IBL switches on glowing skyline windows and overhead streetlamp reflection strips at night', () => {
  const noon = computeIblParams(computeEnvironmentState(13.0, 'clear'), 'clear', 'city', 1.0);
  const night = computeIblParams(computeEnvironmentState(22.8, 'clear'), 'clear', 'city', 1.0);
  const rainNight = computeIblParams(computeEnvironmentState(22.8, 'rain'), 'rain', 'city', 1.0);

  assert.ok(night.skylineGlow > noon.skylineGlow * 5);
  assert.ok(night.lampStripIntensity > 2.0);
  assert.equal(noon.lampStripIntensity, 0);
  assert.ok(rainNight.lampStripIntensity > night.lampStripIntensity);
});

test('studio IBL scales linearly with user intensity and stays independent of weather', () => {
  const env = computeEnvironmentState(22.8, 'rain');
  const s1 = computeIblParams(env, 'rain', 'studio', 1.0);
  const s2 = computeIblParams(env, 'rain', 'studio', 1.5);
  assert.ok(Math.abs(s2.envIntensity - s1.envIntensity * 1.5) < 1e-6);
  assert.equal(s1.lampStripIntensity, 0);
});
