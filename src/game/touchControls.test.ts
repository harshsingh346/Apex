import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearTouchPointers,
  computeAdaptiveCamera,
  detectDefaultTouchButtons,
  releaseTouchPointer,
  setTouchPointer,
  type TouchPointerState,
} from './touchControls';

test('holding gas while pressing and releasing boost keeps throttle active', () => {
  const pointers: TouchPointerState = new Map();
  let state = setTouchPointer(pointers, 1, 'gas');
  assert.equal(state.throttle, 1);
  assert.equal(state.boost, false);

  state = setTouchPointer(pointers, 2, 'boost');
  assert.equal(state.throttle, 1);
  assert.equal(state.boost, true);

  state = releaseTouchPointer(pointers, 2);
  assert.equal(state.throttle, 1);
  assert.equal(state.boost, false);

  state = releaseTouchPointer(pointers, 1);
  assert.equal(state.throttle, 0);
});

test('overlapping steering pointers favor latest press and restore remaining steer on release', () => {
  const pointers: TouchPointerState = new Map();
  let state = setTouchPointer(pointers, 10, 'left');
  assert.equal(state.steer, -1);

  state = setTouchPointer(pointers, 11, 'right');
  assert.equal(state.steer, 1);

  state = releaseTouchPointer(pointers, 11);
  assert.equal(state.steer, -1);

  state = releaseTouchPointer(pointers, 10);
  assert.equal(state.steer, 0);
});

test('clearTouchPointers resets all driving inputs cleanly', () => {
  const pointers: TouchPointerState = new Map();
  setTouchPointer(pointers, 1, 'gas');
  setTouchPointer(pointers, 2, 'handbrake');
  setTouchPointer(pointers, 3, 'right');
  const cleared = clearTouchPointers(pointers);
  assert.deepEqual(cleared, {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    boost: false,
  });
});

test('detectDefaultTouchButtons enables buttons on touch or narrow viewports only', () => {
  assert.equal(detectDefaultTouchButtons(true, 5, 1024), true);
  assert.equal(detectDefaultTouchButtons(false, 5, 844), true);
  assert.equal(detectDefaultTouchButtons(false, 0, 390), true);
  assert.equal(detectDefaultTouchButtons(false, 0, 1280), false);
});

test('computeAdaptiveCamera leaves landscape untouched and widens FOV for portrait phones', () => {
  const desktop = computeAdaptiveCamera(60, 8.6, 16 / 9);
  assert.equal(desktop.fov, 60);
  assert.equal(desktop.dist, 8.6);
  assert.equal(desktop.lookYOffset, 0);

  const portrait = computeAdaptiveCamera(60, 8.6, 390 / 844);
  assert.ok(portrait.fov > 74 && portrait.fov <= 92);
  assert.ok(portrait.dist > 10.2);
  assert.ok(portrait.lookYOffset < -0.3);
});
