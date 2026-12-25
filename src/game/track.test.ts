import test from 'node:test';
import assert from 'node:assert/strict';
import { getCityTrack, getStartingGrid, projectOntoTrack, sampleTrackAtS } from './track';

test('city track forms a valid closed loop with ample width', () => {
  const track = getCityTrack();
  assert.ok(track.length > 1000, 'Track length should exceed 1000m');
  assert.ok(track.samples.length > 200, 'Track should have high-resolution samples');

  for (const s of track.samples) {
    assert.ok(s.halfWidth >= 10, `Track width too narrow at s=${s.s}: ${s.halfWidth}`);
    const tLen = Math.hypot(s.tx, s.tz);
    assert.ok(Math.abs(tLen - 1) < 0.01, 'Tangent must be unit length');
  }

  const first = track.samples[0];
  const last = track.samples[track.samples.length - 1];
  const closingGap = Math.hypot(first.x - last.x, first.z - last.z);
  assert.ok(closingGap < 15, `Track closing gap too large: ${closingGap}`);
});

test('starting grid spawns cars safely inside track facing forward', () => {
  const track = getCityTrack();
  const grid = getStartingGrid(track, 6);
  assert.equal(grid.length, 6);
  for (const slot of grid) {
    const proj = projectOntoTrack(track, slot.x, slot.z);
    assert.ok(proj.absOffset < proj.sample.halfWidth - 2.5, 'Grid slot too close to wall');
    const fx = Math.sin(slot.heading);
    const fz = Math.cos(slot.heading);
    const dot = fx * proj.sample.tx + fz * proj.sample.tz;
    assert.ok(dot > 0.9, 'Grid slot must face along the track direction');
  }
});

test('no building overlaps the playable track corridor', () => {
  const track = getCityTrack();
  assert.ok(track.buildings.length > 30, 'City should populate dense skyline buildings');
  for (const b of track.buildings) {
    const proj = projectOntoTrack(track, b.x, b.z);
    const br = Math.hypot(b.width, b.depth) * 0.45;
    assert.ok(
      proj.absOffset > proj.sample.halfWidth + br - 2,
      `Building at (${b.x}, ${b.z}) intrudes into track`
    );
  }
});

test('sampleTrackAtS wraps cleanly across start/finish seam', () => {
  const track = getCityTrack();
  const a = sampleTrackAtS(track, 0);
  const b = sampleTrackAtS(track, track.length);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.05);
});
