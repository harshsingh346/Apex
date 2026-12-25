import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEnvironmentState } from './dayNight';
import { computeVolumetricParams } from './volumetricLight';

test('volumetric lights disable cleanly when turned off or intensity is zero', () => {
  const env = computeEnvironmentState(22, 'rain');
  const off = computeVolumetricParams(env, 'rain', false, 1.0);
  const zero = computeVolumetricParams(env, 'rain', true, 0);

  assert.equal(off.enabled, false);
  assert.equal(off.lampOpacity, 0);
  assert.equal(off.headlightOpacity, 0);
  assert.equal(off.gantryOpacity, 0);
  assert.equal(off.sunRayOpacity, 0);

  assert.equal(zero.enabled, false);
  assert.equal(zero.lampOpacity, 0);
});

test('night rain amplifies streetlamp, headlight, and gantry volumetric shafts', () => {
  const dayClear = computeEnvironmentState(13, 'clear');
  const nightRain = computeEnvironmentState(22, 'rain');

  const dayP = computeVolumetricParams(dayClear, 'clear', true, 1.0);
  const nightP = computeVolumetricParams(nightRain, 'rain', true, 1.0);

  assert.ok(nightP.lampOpacity > dayP.lampOpacity * 5, 'lamps should project strong cones at night');
  assert.ok(nightP.headlightOpacity > dayP.headlightOpacity, 'headlight shafts should brighten at night in rain');
  assert.ok(nightP.gantryOpacity > dayP.gantryOpacity, 'gantry spotlight curtains should activate at night');
  assert.equal(nightP.sunRayOpacity, 0, 'no solar god-rays should shine at midnight');
});

test('fog boosts scatter density and sunset activates low-sun god-rays', () => {
  const sunsetFog = computeEnvironmentState(18.2, 'fog');
  const sunsetClear = computeEnvironmentState(18.2, 'clear');

  const fogP = computeVolumetricParams(sunsetFog, 'fog', true, 1.0);
  const clearP = computeVolumetricParams(sunsetClear, 'clear', true, 1.0);

  assert.ok(fogP.scatterDensity > clearP.scatterDensity, 'fog should increase scattering density');
  assert.ok(fogP.sunRayOpacity > 0.02, 'low sunset sun should cast atmospheric god-rays');
  assert.ok(fogP.sunRayOpacity >= clearP.sunRayOpacity, 'fog should deepen god-rays');
});
