import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEnvironmentState } from './dayNight.ts';
import {
  computeGpuParticleParams,
  GPU_AMBIENT_MOTES,
  GPU_RAIN_STREAKS,
} from './gpuParticles.ts';

test('GPU particles disable cleanly when turned off or density is zero', () => {
  const env = computeEnvironmentState(22.8, 'rain');
  const off = computeGpuParticleParams(env, 'rain', false, 1.0);
  const zero = computeGpuParticleParams(env, 'rain', true, 0);

  assert.equal(off.enabled, false);
  assert.equal(off.rainActiveCount, 0);
  assert.equal(off.moteActiveCount, 0);
  assert.equal(zero.enabled, false);
  assert.equal(zero.moteOpacity, 0);
});

test('GPU rain activates only in rainy/foggy weather and scales with density', () => {
  const clear = computeGpuParticleParams(computeEnvironmentState(13.0, 'clear'), 'clear', true, 1.0);
  const rain1 = computeGpuParticleParams(computeEnvironmentState(22.8, 'rain'), 'rain', true, 1.0);
  const rain2 = computeGpuParticleParams(computeEnvironmentState(22.8, 'rain'), 'rain', true, 1.5);

  assert.equal(clear.rainActiveCount, 0);
  assert.ok(rain1.rainActiveCount > 1000 && rain1.rainActiveCount <= GPU_RAIN_STREAKS);
  assert.ok(rain2.rainActiveCount >= rain1.rainActiveCount);
  assert.ok(rain1.moteActiveCount > 0 && rain1.moteActiveCount <= GPU_AMBIENT_MOTES);
});

test('ambient bokeh motes shift warmer/stronger at night than clear midday', () => {
  const noon = computeGpuParticleParams(computeEnvironmentState(13.0, 'clear'), 'clear', true, 1.0);
  const night = computeGpuParticleParams(computeEnvironmentState(22.8, 'clear'), 'clear', true, 1.0);

  assert.ok(night.moteNightMix > 0.8);
  assert.ok(noon.moteNightMix < 0.1);
  assert.ok(night.moteOpacity > noon.moteOpacity);
});
