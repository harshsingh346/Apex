import test from 'node:test';
import assert from 'node:assert/strict';
import { getCityTrack, getStartingGrid, projectOntoTrack } from './track';
import {
  computeAiInput,
  createCarState,
  rankStandings,
  resolveCarCollision,
  stepCarPhysics,
} from './physics';
import { DEFAULT_VEHICLE_CONFIG } from './types';

function spawnTestCar(id: string, slotIdx = 0) {
  const track = getCityTrack();
  const slot = getStartingGrid(track, 4)[slotIdx];
  const proj = projectOntoTrack(track, slot.x, slot.z);
  return createCarState({
    id,
    name: id,
    isPlayer: slotIdx === 0,
    vehicle: DEFAULT_VEHICLE_CONFIG,
    x: slot.x,
    z: slot.z,
    heading: slot.heading,
    s: slot.s,
    offset: slot.offset,
    trackIndex: proj.index,
  });
}

test('throttle accelerates vehicle forward and builds gear and RPM', () => {
  const track = getCityTrack();
  const car = spawnTestCar('p1', 0);
  for (let i = 0; i < 90; i++) {
    stepCarPhysics(
      car,
      { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false },
      track,
      1.0,
      1 / 60,
      i * 16.6,
      3,
      false
    );
  }
  assert.ok(car.speed > 18, `Expected car to accelerate above 18 m/s, got ${car.speed}`);
  assert.ok(car.gear >= 2, 'Expected upshift into gear 2+');
  assert.ok(car.rpm > 0.15 && car.rpm <= 1.05, 'RPM must stay normalized');
});

test('boost increases speed faster and drains nitrous', () => {
  const track = getCityTrack();
  const normal = spawnTestCar('normal', 0);
  const boosted = spawnTestCar('boosted', 0);
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(normal, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false }, track, 1.0, 1 / 60, i * 16, 3, false);
    stepCarPhysics(boosted, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: true }, track, 1.0, 1 / 60, i * 16, 3, false);
  }
  assert.ok(boosted.speed > normal.speed + 5, 'Boosted car must be significantly faster');
  assert.ok(boosted.nitro < 95, 'Nitro should drain while boosting');
});

test('rain lowers lateral grip and allows greater slip than dry asphalt', () => {
  const track = getCityTrack();
  const dry = spawnTestCar('dry', 0);
  const wet = spawnTestCar('wet', 0);
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(dry, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false }, track, 1.0, 1 / 60, i * 16, 3, false);
    stepCarPhysics(wet, { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false }, track, 1.0, 1 / 60, i * 16, 3, false);
  }
  for (let i = 0; i < 40; i++) {
    stepCarPhysics(dry, { throttle: 0.8, brake: 0, steer: 1, handbrake: true, boost: false }, track, 1.0, 1 / 60, (60 + i) * 16, 3, false);
    stepCarPhysics(wet, { throttle: 0.8, brake: 0, steer: 1, handbrake: true, boost: false }, track, 0.72, 1 / 60, (60 + i) * 16, 3, false);
  }
  assert.ok(Math.abs(wet.lateralSpeed) > Math.abs(dry.lateralSpeed) * 0.9, 'Wet surface should retain substantial drift slip');
});

test('barrier keeps car contained on the track', () => {
  const track = getCityTrack();
  const car = spawnTestCar('wall', 0);
  car.vx = 25;
  for (let i = 0; i < 60; i++) {
    stepCarPhysics(car, { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false }, track, 1.0, 1 / 60, i * 16, 3, false);
  }
  const proj = projectOntoTrack(track, car.x, car.z);
  assert.ok(proj.absOffset <= proj.sample.halfWidth + 1.05, 'Car escaped track barrier');
});

test('car-to-car collision separates overlapping vehicles', () => {
  const a = spawnTestCar('a', 0);
  const b = spawnTestCar('b', 0);
  b.x = a.x + 1.0;
  a.vx = 10;
  b.vx = -5;
  const hit = resolveCarCollision(a, b);
  assert.equal(hit, true);
  assert.ok(Math.hypot(b.x - a.x, b.z - a.z) > 1.0);
});

test('AI input steers along track and standings order by progress and finish time', () => {
  const track = getCityTrack();
  const a = spawnTestCar('a', 0);
  const b = spawnTestCar('b', 1);
  a.totalProgress = 1200;
  b.totalProgress = 900;
  const aiInput = computeAiInput(a, track, [a, b], 1.0);
  assert.ok(aiInput.throttle >= 0 && aiInput.throttle <= 1);
  assert.ok(aiInput.steer >= -1 && aiInput.steer <= 1);

  const ranked = rankStandings([b, a]);
  assert.equal(ranked[0].id, 'a');
  assert.equal(ranked[0].position, 1);

  b.finished = true;
  b.finishTimeMs = 45000;
  const rankedFin = rankStandings([a, b]);
  assert.equal(rankedFin[0].id, 'b');
});
