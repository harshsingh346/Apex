import {
  AiPolicy,
  CAR_PRESETS,
  CarState,
  InputState,
  StandingEntry,
  VehicleConfig,
} from './types';
import { projectOntoTrack, sampleTrackAtS, TrackData } from './track';

export const CAR_RADIUS = 1.6;
const GEAR_THRESHOLDS = [0, 12, 22, 33, 45, 58, 74]; // m/s

export interface PhysicsSpec {
  maxSpeed: number; // m/s
  accelForce: number; // m/s^2
  brakeDecel: number;
  reverseMax: number;
  lateralGrip: number;
  turnRate: number;
  dragCoeff: number;
  nitroBoostAccel: number;
}

export function derivePhysicsSpec(vehicle: VehicleConfig): PhysicsSpec {
  const preset = CAR_PRESETS[vehicle.body];
  const eng = vehicle.tuning.engine / 100;
  const tir = vehicle.tuning.tires / 100;
  const aer = vehicle.tuning.aero / 100;
  const brk = vehicle.tuning.brakes / 100;

  return {
    maxSpeed: (58 + eng * 16) * (0.94 + preset.basePower * 0.08) / Math.sqrt(preset.baseDrag),
    accelForce: ((18.5 + eng * 8.5) * preset.basePower) / Math.pow(preset.baseMass, 0.45),
    brakeDecel: 26 + brk * 12,
    reverseMax: 16,
    lateralGrip: (8.8 + tir * 3.4 + aer * 1.4) * preset.baseGrip,
    turnRate: 2.35 + tir * 0.45 + aer * 0.2,
    dragCoeff: 0.0088 * preset.baseDrag * (1.06 - aer * 0.14),
    nitroBoostAccel: 14.5 + eng * 3.5,
  };
}

export function createCarState(params: {
  id: string;
  name: string;
  isPlayer: boolean;
  isRemote?: boolean;
  aiPolicy?: AiPolicy;
  vehicle: VehicleConfig;
  x: number;
  z: number;
  heading: number;
  s: number;
  offset: number;
  trackIndex: number;
}): CarState {
  return {
    id: params.id,
    name: params.name,
    isPlayer: params.isPlayer,
    isRemote: params.isRemote ?? false,
    aiPolicy: params.aiPolicy,
    vehicle: params.vehicle,
    x: params.x,
    y: 0,
    z: params.z,
    vx: 0,
    vz: 0,
    heading: params.heading,
    angularVel: 0,
    steerAngle: 0,
    speed: 0,
    speedAbs: 0,
    lateralSpeed: 0,
    wheelSpin: 0,
    gear: 1,
    rpm: 0.14,
    nitro: 100,
    isBoosting: false,
    isDrifting: false,
    driftScoreCurrent: 0,
    driftScoreTotal: 0,
    driftCombo: 1,
    driftComboTimer: 0,
    chassisRoll: 0,
    chassisPitch: 0,
    braking: false,
    slipRatio: 0,
    trackS: params.s,
    trackOffset: params.offset,
    trackIndex: params.trackIndex,
    lap: 1,
    checkpointIndex: 0,
    totalProgress: 0,
    lapStartTime: 0,
    bestLapMs: null,
    lastLapMs: null,
    finished: false,
    finishTimeMs: null,
    wrongWay: false,
    impactStrength: 0,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function stepCarPhysics(
  car: CarState,
  input: InputState,
  track: TrackData,
  gripMultiplier: number,
  dt: number,
  raceTimeMs: number,
  totalLaps: number,
  isFreeRoam: boolean
): { lapCompleted: boolean; finishedNow: boolean; hitWall: boolean } {
  const safeDt = Math.min(Math.max(dt, 0), 0.05);
  car.impactStrength = Math.max(0, car.impactStrength - safeDt * 4.5);

  const spec = derivePhysicsSpec(car.vehicle);
  const sinH = Math.sin(car.heading);
  const cosH = Math.cos(car.heading);
  const rightX = cosH;
  const rightZ = -sinH;

  // Forward and lateral velocity in car's local frame
  let forwardVel = car.vx * sinH + car.vz * cosH;
  let lateralVel = car.vx * rightX + car.vz * rightZ;

  // Smooth steering angle
  const targetSteer = clamp(input.steer, -1, 1);
  const steerResp = Math.abs(targetSteer) > Math.abs(car.steerAngle) ? 10.5 : 13.0;
  car.steerAngle += (targetSteer - car.steerAngle) * (1 - Math.exp(-steerResp * safeDt));

  // Nitrous boost logic
  const wantsBoost = input.boost && input.throttle > 0.1 && car.nitro > 2 && forwardVel > -1;
  car.isBoosting = wantsBoost;
  if (wantsBoost) {
    car.nitro = Math.max(0, car.nitro - 28 * safeDt);
  } else {
    const driftRecharge = car.isDrifting ? 14 : 4.2;
    car.nitro = Math.min(100, car.nitro + driftRecharge * safeDt);
  }

  // Longitudinal forces (throttle, braking, reverse, engine braking, aero drag)
  const effectiveMaxSpeed = spec.maxSpeed * (wantsBoost ? 1.24 : 1.0);
  car.braking = false;

  if (input.throttle > 0.02) {
    const speedRatio = clamp(forwardVel / effectiveMaxSpeed, 0, 1.3);
    const torqueCurve = Math.max(0.18, 1 - Math.pow(speedRatio, 1.85));
    const accel = spec.accelForce * torqueCurve * input.throttle * (0.7 + 0.3 * gripMultiplier);
    forwardVel += accel * safeDt;
  }

  if (wantsBoost) {
    forwardVel += spec.nitroBoostAccel * safeDt;
  }

  if (input.brake > 0.02) {
    if (forwardVel > 1.2) {
      car.braking = true;
      forwardVel -= spec.brakeDecel * gripMultiplier * input.brake * safeDt;
      if (forwardVel < 0) forwardVel = 0;
    } else {
      // Reverse
      forwardVel -= 14.5 * input.brake * safeDt;
      if (forwardVel < -spec.reverseMax) forwardVel = -spec.reverseMax;
    }
  } else if (input.throttle <= 0.02) {
    // Natural rolling resistance / engine braking
    const coastDecel = 5.2;
    if (Math.abs(forwardVel) < coastDecel * safeDt) {
      forwardVel = 0;
    } else {
      forwardVel -= Math.sign(forwardVel) * coastDecel * safeDt;
    }
  }

  // Handbrake slows forward speed mildly while kicking tail out
  if (input.handbrake) {
    car.braking = true;
    forwardVel *= Math.exp(-1.7 * safeDt);
  }

  // Aerodynamic quadratic drag
  forwardVel -= forwardVel * Math.abs(forwardVel) * spec.dragCoeff * safeDt;
  forwardVel = clamp(forwardVel, -spec.reverseMax, effectiveMaxSpeed * 1.06);

  // Steering & yaw dynamics (speed-sensitive Ackermann feel + drift oversteer)
  const absFwd = Math.abs(forwardVel);
  const steerDir = forwardVel >= -0.25 ? 1 : -1;
  const lowSpeedFactor = clamp(absFwd / 6.5, 0, 1);
  const highSpeedFade = 1 / (1 + Math.pow(absFwd / 54, 1.65) * 0.55);
  const handbrakeYawBoost = input.handbrake ? 1.52 : 1.0;

  // Invert sign so positive steer (left/right):
  // Let's standardize: input.steer = -1 (turn LEFT, +heading), +1 (turn RIGHT, -heading)
  const targetYaw =
    -car.steerAngle * spec.turnRate * lowSpeedFactor * highSpeedFade * handbrakeYawBoost * steerDir;

  const yawStiffness = input.handbrake ? 7.5 : 11.5;
  car.angularVel += (targetYaw - car.angularVel) * (1 - Math.exp(-yawStiffness * safeDt));
  car.heading = normalizeAngle(car.heading + car.angularVel * safeDt);

  // Recompute local axes after yaw rotation
  const newSin = Math.sin(car.heading);
  const newCos = Math.cos(car.heading);
  const newRightX = newCos;
  const newRightZ = -newSin;

  // Tire lateral grip curve (weather + handbrake + speed downforce)
  const downforceBonus = 1 + clamp(absFwd / 70, 0, 0.35);
  const baseLateralGrip = spec.lateralGrip * gripMultiplier * downforceBonus;
  const activeGrip = input.handbrake ? baseLateralGrip * 0.24 : baseLateralGrip;

  // Apply lateral friction with realistic drift slip retention
  lateralVel *= Math.exp(-activeGrip * safeDt);
  // Subtle outward kick during high-speed handbrake / aggressive steering
  if (absFwd > 10 && Math.abs(car.steerAngle) > 0.22) {
    const kick = car.steerAngle * absFwd * (input.handbrake ? 0.52 : 0.18) * (1.2 - gripMultiplier * 0.55);
    lateralVel += kick * safeDt;
  }
  lateralVel = clamp(lateralVel, -24, 24);

  // Convert back to world velocity
  car.vx = newSin * forwardVel + newRightX * lateralVel;
  car.vz = newCos * forwardVel + newRightZ * lateralVel;

  // Integrate world position
  car.x += car.vx * safeDt;
  car.z += car.vz * safeDt;

  // Track projection & barrier collision
  const prevS = car.trackS;
  const proj = projectOntoTrack(track, car.x, car.z, car.trackIndex);
  car.trackIndex = proj.index;
  car.trackS = proj.s;
  car.trackOffset = proj.offset;

  let hitWall = false;
  const maxOffset = proj.sample.halfWidth + 0.9;
  if (Math.abs(proj.offset) > maxOffset) {
    hitWall = true;
    const sign = Math.sign(proj.offset);
    const excess = Math.abs(proj.offset) - maxOffset;
    car.x -= proj.sample.nx * sign * excess;
    car.z -= proj.sample.nz * sign * excess;
    car.trackOffset = sign * maxOffset;

    // Reflect normal velocity component with damped wall scrape
    const vNorm = car.vx * proj.sample.nx + car.vz * proj.sample.nz;
    if (vNorm * sign > 0) {
      const impact = clamp(Math.abs(vNorm) / 14, 0.12, 1);
      car.impactStrength = Math.max(car.impactStrength, impact);
      car.vx -= proj.sample.nx * vNorm * 1.32;
      car.vz -= proj.sample.nz * vNorm * 1.32;
      car.vx *= 0.86;
      car.vz *= 0.86;
      forwardVel = car.vx * newSin + car.vz * newCos;
      lateralVel = car.vx * newRightX + car.vz * newRightZ;
    }
  }

  // Rumble curb subtle damping near edges
  if (Math.abs(proj.offset) > proj.sample.halfWidth - 0.8 && absFwd > 4) {
    car.vx *= Math.exp(-0.4 * safeDt);
    car.vz *= Math.exp(-0.4 * safeDt);
  }

  // Wrong-way detection
  const headingDot = newSin * proj.sample.tx + newCos * proj.sample.tz;
  car.wrongWay = absFwd > 3 && headingDot < -0.35;

  // Drift detection & scoring
  const slip = absFwd > 7 ? clamp(Math.abs(lateralVel) / (absFwd * 0.55 + 3), 0, 1) : 0;
  car.slipRatio = slip;
  const driftingNow = absFwd > 9 && Math.abs(lateralVel) > 3.2 && !hitWall;
  car.isDrifting = driftingNow;

  if (driftingNow) {
    const pts = (Math.abs(lateralVel) * 14 + absFwd * 3.5) * safeDt * car.driftCombo;
    car.driftScoreCurrent += pts;
    car.driftComboTimer = 1.6;
    if (car.driftScoreCurrent > 1200 && car.driftCombo < 2) car.driftCombo = 2;
    if (car.driftScoreCurrent > 3200 && car.driftCombo < 3) car.driftCombo = 3;
    if (car.driftScoreCurrent > 6500 && car.driftCombo < 4) car.driftCombo = 4;
  } else if (car.driftComboTimer > 0) {
    car.driftComboTimer -= safeDt;
    if (hitWall) {
      // Wall hit cuts pending combo lightly rather than punishing harshly
      car.driftScoreCurrent *= 0.5;
      car.driftComboTimer = 0;
    }
    if (car.driftComboTimer <= 0 && car.driftScoreCurrent > 0) {
      car.driftScoreTotal += Math.round(car.driftScoreCurrent);
      car.driftScoreCurrent = 0;
      car.driftCombo = 1;
    }
  }

  // Update car telemetry outputs
  car.speed = forwardVel;
  car.speedAbs = Math.hypot(car.vx, car.vz);
  car.lateralSpeed = lateralVel;
  car.wheelSpin += (forwardVel / 0.36) * safeDt;

  // Gearbox & RPM calculation
  if (forwardVel < -0.5) {
    car.gear = -1;
    car.rpm = clamp(Math.abs(forwardVel) / spec.reverseMax, 0.2, 0.95);
  } else {
    let g = 1;
    for (let i = 1; i < 6; i++) {
      if (forwardVel >= GEAR_THRESHOLDS[i]) g = i + 1;
    }
    car.gear = g;
    const gMin = GEAR_THRESHOLDS[g - 1];
    const gMax = Math.max(GEAR_THRESHOLDS[g], effectiveMaxSpeed);
    const band = clamp((forwardVel - gMin) / Math.max(6, gMax - gMin), 0, 1);
    car.rpm = 0.16 + band * 0.78 + (input.throttle > 0.2 ? 0.06 : 0);
  }

  // Visual body roll & pitch (weight transfer)
  const targetRoll = clamp(-lateralVel * 0.011 + car.steerAngle * clamp(absFwd / 35, 0, 1) * 0.045, -0.09, 0.09);
  const targetPitch = clamp((car.braking ? 0.055 : 0) - (input.throttle > 0.2 ? 0.032 : 0) - (wantsBoost ? 0.025 : 0), -0.07, 0.07);
  car.chassisRoll += (targetRoll - car.chassisRoll) * (1 - Math.exp(-9 * safeDt));
  car.chassisPitch += (targetPitch - car.chassisPitch) * (1 - Math.exp(-8 * safeDt));

  // Checkpoint & lap detection
  let lapCompleted = false;
  let finishedNow = false;
  const sRatio = car.trackS / track.length;
  if (car.checkpointIndex === 0 && sRatio > 0.2 && sRatio < 0.45) car.checkpointIndex = 1;
  else if (car.checkpointIndex === 1 && sRatio > 0.45 && sRatio < 0.7) car.checkpointIndex = 2;
  else if (car.checkpointIndex === 2 && sRatio > 0.7 && sRatio < 0.95) car.checkpointIndex = 3;

  // Crossed start/finish line forward
  if (car.checkpointIndex >= 2 && prevS > track.length * 0.75 && car.trackS < track.length * 0.25) {
    lapCompleted = true;
    const lapTime = Math.max(0, raceTimeMs - car.lapStartTime);
    car.lastLapMs = lapTime;
    if (car.bestLapMs === null || lapTime < car.bestLapMs) {
      car.bestLapMs = lapTime;
    }
    car.lapStartTime = raceTimeMs;
    car.checkpointIndex = 0;

    if (!isFreeRoam && !car.finished) {
      if (car.lap >= totalLaps) {
        car.finished = true;
        car.finishTimeMs = raceTimeMs;
        finishedNow = true;
      } else {
        car.lap += 1;
      }
    } else if (isFreeRoam) {
      car.lap += 1;
    }
  }

  // Smooth total race progress (prevent wrap jump right behind start line on lap 1)
  const effectiveS = car.lap === 1 && car.checkpointIndex === 0 && car.trackS > track.length * 0.85
    ? car.trackS - track.length
    : car.trackS;
  car.totalProgress = (car.lap - 1) * track.length + effectiveS;

  return { lapCompleted, finishedNow, hitWall };
}

export function resolveCarCollision(a: CarState, b: CarState): boolean {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const distSq = dx * dx + dz * dz;
  const minDist = CAR_RADIUS * 2.05;
  if (distSq >= minDist * minDist || distSq < 0.0001) return false;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const overlap = (minDist - dist) * 0.52;

  a.x -= nx * overlap;
  a.z -= nz * overlap;
  b.x += nx * overlap;
  b.z += nz * overlap;

  const rvx = b.vx - a.vx;
  const rvz = b.vz - a.vz;
  const velAlongNormal = rvx * nx + rvz * nz;
  if (velAlongNormal > 0) return false;

  const restitution = 0.35;
  const j = (-(1 + restitution) * velAlongNormal) * 0.5;
  a.vx -= j * nx;
  a.vz -= j * nz;
  b.vx += j * nx;
  b.vz += j * nz;

  const strength = clamp(Math.abs(velAlongNormal) / 14, 0.18, 1);
  a.impactStrength = Math.max(a.impactStrength, strength);
  b.impactStrength = Math.max(b.impactStrength, strength);
  return true;
}

export function computeAiInput(
  car: CarState,
  track: TrackData,
  others: CarState[],
  gripMultiplier: number
): InputState {
  const policy = car.aiPolicy ?? 'apex_racer';
  const lookAhead = policy === 'apex_racer' ? 28 : policy === 'overtaker' ? 24 : 32;
  const targetSample = sampleTrackAtS(track, car.trackS + lookAhead);
  const farSample = sampleTrackAtS(track, car.trackS + 58);

  // Lane choice differs per AI policy
  let desiredOffset = 0;
  if (policy === 'apex_racer') {
    // Cut toward inside of upcoming turns
    desiredOffset = clamp(farSample.curvature * 160, -5.5, 5.5);
  } else if (policy === 'overtaker') {
    // Weave around nearby slower cars ahead
    desiredOffset = Math.sin(car.trackS * 0.02) * 3.5;
    for (const o of others) {
      if (o.id === car.id) continue;
      const ds = ((o.trackS - car.trackS) + track.length) % track.length;
      if (ds > 2 && ds < 22 && Math.abs(o.trackOffset - car.trackOffset) < 3.6) {
        desiredOffset = o.trackOffset >= 0 ? -4.8 : 4.8;
        break;
      }
    }
  } else {
    // Smooth cruiser stays slightly outside center
    desiredOffset = clamp(targetSample.curvature * -45, -3.5, 3.5);
  }

  const tx = targetSample.x + targetSample.nx * desiredOffset;
  const tz = targetSample.z + targetSample.nz * desiredOffset;
  const desiredHeading = Math.atan2(tx - car.x, tz - car.z);
  const err = normalizeAngle(desiredHeading - car.heading);

  // Positive err means need to turn LEFT (+heading), so steer is negative
  const steer = clamp(-err * 2.15, -1, 1);

  // Corner speed management
  const absCurv = Math.max(Math.abs(targetSample.curvature), Math.abs(farSample.curvature));
  const paceFactor = policy === 'apex_racer' ? 1.0 : policy === 'overtaker' ? 0.96 : 0.89;
  const cornerMax = clamp((48 - absCurv * 1450) * paceFactor * (0.76 + gripMultiplier * 0.24), 19, 60);

  let throttle = 1;
  let brake = 0;
  if (car.speedAbs > cornerMax + 3.5) {
    throttle = 0;
    brake = clamp((car.speedAbs - cornerMax) / 14, 0.25, 0.9);
  } else if (car.speedAbs > cornerMax) {
    throttle = 0.35;
  }

  const boost =
    policy === 'overtaker' &&
    absCurv < 0.008 &&
    Math.abs(err) < 0.14 &&
    car.nitro > 45 &&
    car.speedAbs > 18;

  return {
    throttle,
    brake,
    steer,
    handbrake: false,
    boost,
  };
}

export function rankStandings(cars: CarState[]): StandingEntry[] {
  const sorted = [...cars].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTimeMs ?? Infinity) - (b.finishTimeMs ?? Infinity);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  return sorted.map((c, idx) => ({
    id: c.id,
    name: c.name,
    color: c.vehicle.color,
    isPlayer: c.isPlayer,
    position: idx + 1,
    lap: c.lap,
    totalProgress: c.totalProgress,
    finished: c.finished,
    finishTimeMs: c.finishTimeMs,
    bestLapMs: c.bestLapMs,
    driftScore: Math.round(c.driftScoreTotal + c.driftScoreCurrent),
  }));
}

export function respawnCarOnTrack(car: CarState, track: TrackData): void {
  const sm = sampleTrackAtS(track, car.trackS);
  car.x = sm.x;
  car.z = sm.z;
  car.heading = Math.atan2(sm.tx, sm.tz);
  car.vx = 0;
  car.vz = 0;
  car.angularVel = 0;
  car.speed = 0;
  car.speedAbs = 0;
  car.lateralSpeed = 0;
  car.wrongWay = false;
  car.chassisRoll = 0;
  car.chassisPitch = 0;
}
