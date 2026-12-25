import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEnvironmentState, formatClockLabel } from './dayNight';

test('day-night cycle switches street lamps on at night and off at midday', () => {
  const noon = computeEnvironmentState(13.0, 'clear');
  const night = computeEnvironmentState(23.0, 'clear');
  assert.equal(noon.lampFactor, 0);
  assert.equal(night.lampFactor, 1);
  assert.ok(noon.sunIntensity > night.sunIntensity);
});

test('rain lowers grip and road roughness compared to clear weather', () => {
  const clear = computeEnvironmentState(13.0, 'clear');
  const rain = computeEnvironmentState(13.0, 'rain');
  assert.ok(rain.gripMultiplier < clear.gripMultiplier);
  assert.ok(rain.roadRoughness < clear.roadRoughness);
  assert.equal(rain.rainIntensity, 1);
});

test('fog increases atmospheric fog density significantly', () => {
  const clear = computeEnvironmentState(13.0, 'clear');
  const fog = computeEnvironmentState(13.0, 'fog');
  assert.ok(fog.fogDensity > clear.fogDensity * 3);
});

test('formatClockLabel pads hours and minutes cleanly', () => {
  assert.equal(formatClockLabel(6.5), '06:30');
  assert.equal(formatClockLabel(24.25), '00:15');
});
