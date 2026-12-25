import type { InputState } from './types';

export type TouchButtonKey = 'left' | 'right' | 'gas' | 'brake' | 'handbrake' | 'boost';

export type TouchPointerState = Map<number, TouchButtonKey>;

/**
 * Pure multi-touch reducer that maps active pointer IDs to driving inputs.
 * Handles overlapping presses cleanly:
 * - Holding GAS + pressing/releasing NOS never drops throttle.
 * - Pressing L + sliding/pressing R tracks both pointers so releasing L keeps R active.
 * - Holding both L and R resolves to the most recently pressed direction.
 */
export function resolveTouchInput(pointers: ReadonlyMap<number, TouchButtonKey>): InputState {
  let gas = false;
  let brake = false;
  let handbrake = false;
  let boost = false;
  let lastSteer: number = 0;

  for (const key of pointers.values()) {
    switch (key) {
      case 'gas':
        gas = true;
        break;
      case 'brake':
        brake = true;
        break;
      case 'handbrake':
        handbrake = true;
        break;
      case 'boost':
        boost = true;
        gas = true;
        break;
      case 'left':
        lastSteer = -1;
        break;
      case 'right':
        lastSteer = 1;
        break;
    }
  }

  return {
    throttle: gas ? 1 : 0,
    brake: brake ? 1 : 0,
    steer: lastSteer,
    handbrake,
    boost,
  };
}

export function setTouchPointer(
  pointers: TouchPointerState,
  pointerId: number,
  key: TouchButtonKey
): InputState {
  // Delete and re-insert so Map iteration order always reflects most recent press
  pointers.delete(pointerId);
  pointers.set(pointerId, key);
  return resolveTouchInput(pointers);
}

export function releaseTouchPointer(
  pointers: TouchPointerState,
  pointerId: number
): InputState {
  pointers.delete(pointerId);
  return resolveTouchInput(pointers);
}

export function clearTouchPointers(pointers: TouchPointerState): InputState {
  pointers.clear();
  return resolveTouchInput(pointers);
}

/**
 * Determines the default state of on-screen driving buttons when no saved preference exists.
 */
export function detectDefaultTouchButtons(
  isCoarsePointer: boolean,
  maxTouchPoints: number,
  viewportWidth: number
): boolean {
  if (isCoarsePointer) return true;
  if (maxTouchPoints > 0 && viewportWidth <= 1024) return true;
  return viewportWidth < 768;
}

/**
 * Computes responsive vertical FOV and chase-camera pullback so portrait phones
 * preserve comfortable horizontal visibility without clipping track edges or the car.
 */
export function computeAdaptiveCamera(
  baseFov: number,
  baseDist: number,
  aspect: number
): { fov: number; dist: number; lookYOffset: number } {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.2 ? aspect : 16 / 9;
  if (safeAspect >= 1.15) {
    return { fov: baseFov, dist: baseDist, lookYOffset: 0 };
  }
  const portraitT = Math.min(1, Math.max(0, (1.15 - safeAspect) / 0.72));
  return {
    fov: Math.min(92, baseFov + portraitT * 18),
    dist: baseDist * (1 + portraitT * 0.28),
    lookYOffset: portraitT * -0.42,
  };
}
