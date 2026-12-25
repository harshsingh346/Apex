import { EnvironmentState, WeatherType } from './types';

export interface EmissiveLevels {
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  headlight: number;
  taillight: number;
  brakeOn: number;
  brakeOff: number;
  lampBulb: number;
  gantryLight: number;
  billboard: number;
  buildingWindow: number;
  barrierReflector: number;
  beaconBase: number;
  underglowBoost: number;
}

export interface BloomTuning {
  strengthScale: number; // 0..2
  threshold: number; // 0.6..2.5 (HDR luminance cutoff)
  radius: number; // 0..1
}

/**
 * Pure HDR emissive intensity & selective bloom curve calculator.
 * Threshold stays well above diffuse albedo (> 1.2 night, > 1.38 day) so sky,
 * lit interiors, white paint stripes, and asphalt never turn milky, while true
 * Half-Float HDR emitters get crisp optical glow halos.
 */
export function computeEmissiveLevels(
  env: EnvironmentState,
  weather: WeatherType,
  userIntensity = 1.0,
  bloomEnabled = true,
  pulsePhase = 0,
  bloomTuning?: BloomTuning
): EmissiveLevels {
  const s = Math.max(0, Math.min(2, userIntensity));
  const night = env.lampFactor;
  const rainBoost = weather === 'rain' ? 1.12 : weather === 'fog' ? 1.08 : 1.0;

  // High selective HDR threshold keeps shadows deep and prevents full-screen haze
  const defaultThreshold = 1.38 - night * 0.16;
  const bloomThreshold = bloomTuning
    ? Math.max(0.5, Math.min(2.6, bloomTuning.threshold))
    : defaultThreshold;
  const baseBloom = 0.16 + night * 0.16 + env.rainIntensity * 0.05;
  const strengthScale = bloomTuning ? Math.max(0, Math.min(2, bloomTuning.strengthScale)) : 1.0;
  const bloomStrength = bloomEnabled
    ? Math.min(0.95, baseBloom * (0.4 + 0.6 * s) * strengthScale)
    : 0;
  const bloomRadius = bloomTuning
    ? Math.max(0, Math.min(1, bloomTuning.radius))
    : 0.24 + night * 0.08;

  // Smooth slow aviation warning beacon pulse
  const strobe = Math.pow(0.5 + 0.5 * Math.sin(pulsePhase * 2.4), 3.0);

  return {
    bloomStrength,
    bloomThreshold,
    bloomRadius,
    headlight: (0.75 + night * 1.9) * s * rainBoost,
    taillight: (0.72 + night * 1.65) * s * rainBoost,
    brakeOn: (2.6 + night * 1.9) * s,
    brakeOff: (0.14 + night * 0.18) * s,
    lampBulb: (0.18 + night * 2.55) * s * rainBoost,
    gantryLight: (0.28 + night * 1.48) * s * rainBoost,
    billboard: (0.22 + night * 0.72) * s,
    buildingWindow: (0.06 + env.windowGlow * 0.72) * s,
    barrierReflector: (0.2 + night * 1.78) * s * rainBoost,
    beaconBase: (0.35 + (0.6 + night * 2.8) * strobe) * s,
    underglowBoost: 0.72 + night * 0.42 * rainBoost,
  };
}
