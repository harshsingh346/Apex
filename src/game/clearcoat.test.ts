import assert from 'node:assert/strict';
import test from 'node:test';
import { computeClearcoatParams } from './clearcoat';
import { computeEnvironmentState } from './dayNight';

test('clearcoat off mode disables lacquer and droplet normals across all vehicle layers', () => {
  const env = computeEnvironmentState(22, 'rain');
  const params = computeClearcoatParams('metallic', env, 'off', 1.0, 0.04);

  assert.equal(params.enabled, false);
  assert.equal(params.paintCoat, 0);
  assert.equal(params.stripeCoat, 0);
  assert.equal(params.carbonCoat, 0);
  assert.equal(params.glassCoat, 0);
  assert.equal(params.caliperCoat, 0);
  assert.equal(params.dropletNormalScale, 0);
});

test('factory clearcoat keeps matte satin on clear days and adds wet sheen + droplets in rain', () => {
  const clearEnv = computeEnvironmentState(13, 'clear');
  const rainEnv = computeEnvironmentState(13, 'rain');

  const matteClear = computeClearcoatParams('matte', clearEnv, 'factory', 1.0, 0.04);
  const metalClear = computeClearcoatParams('metallic', clearEnv, 'factory', 1.0, 0.04);
  const metalRain = computeClearcoatParams('metallic', rainEnv, 'factory', 1.0, 0.04);

  assert.ok(matteClear.paintCoat < metalClear.paintCoat, 'matte paint should have lower clearcoat than metallic');
  assert.equal(metalClear.dropletNormalScale, 0, 'dry weather should have no rain droplet beading');
  assert.ok(metalRain.dropletNormalScale > 0.15, 'rain should activate clearcoat droplet normal beading');
  assert.ok(metalRain.paintCoatRoughness <= metalClear.paintCoatRoughness, 'wet clearcoat should be smoother');
});

test('wet showroom clearcoat boosts lacquer gloss and beaded droplets even in clear weather', () => {
  const clearEnv = computeEnvironmentState(15, 'clear');
  const wetParams = computeClearcoatParams('matte', clearEnv, 'wet', 1.0, 0.06);

  assert.equal(wetParams.enabled, true);
  assert.ok(wetParams.paintCoat >= 0.75, 'wet showroom should coat even matte cars in deep glossy wax');
  assert.ok(wetParams.paintCoatRoughness < 0.05, 'wet showroom clearcoat should be mirror-smooth');
  assert.ok(wetParams.dropletNormalScale > 0.12, 'wet showroom should show beaded water droplets');
});

test('clearcoat strength and roughness sliders clamp cleanly within safe physical ranges', () => {
  const env = computeEnvironmentState(12, 'clear');
  const over = computeClearcoatParams('gloss', env, 'factory', 4.0, 2.0);
  const zero = computeClearcoatParams('gloss', env, 'factory', 0, 0);

  assert.ok(over.paintCoat <= 1.0);
  assert.ok(over.paintCoatRoughness <= 0.68);
  assert.equal(zero.enabled, false);
  assert.equal(zero.paintCoat, 0);
});
