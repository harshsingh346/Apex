import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export interface MotionBlurParams {
  shouldApply: boolean;
  amount: number; // radial streak length (0..0.045)
  panX: number; // directional cornering smear (-0.018..0.018)
  panY: number; // subtle pitch/boost streak
  centerX: number;
  centerY: number;
}

/**
 * Pure velocity-aware camera motion blur calculation tailored for arcade-sim
 * racing: stays completely off in menus/garage/idle, ramps cleanly above 35 km/h,
 * surges under Nitrous boost, and shifts horizontally during high-speed cornering.
 */
export function computeMotionBlurParams(
  speedKmh: number,
  isBoosting: boolean,
  angularVel: number,
  isActiveRace: boolean,
  enabled = true,
  userStrength = 1.0
): MotionBlurParams {
  const s = Math.max(0, Math.min(2, userStrength));
  if (!enabled || !isActiveRace || s <= 0.01) {
    return {
      shouldApply: false,
      amount: 0,
      panX: 0,
      panY: 0,
      centerX: 0.5,
      centerY: 0.44,
    };
  }

  const speedNorm = Math.max(0, Math.min(1, (Math.abs(speedKmh) - 32) / 210));
  const boostFactor = isBoosting ? 1.48 : 1.0;
  const rawAmount = Math.pow(speedNorm, 1.25) * 0.022 * boostFactor * s;
  const amount = Math.min(0.046, rawAmount);

  const rawPanX = Math.max(-1, Math.min(1, angularVel * 0.55)) * speedNorm * 0.011 * s;
  const shouldApply = amount > 0.0012 || Math.abs(rawPanX) > 0.0012;

  return {
    shouldApply,
    amount: shouldApply ? amount : 0,
    panX: shouldApply ? rawPanX : 0,
    panY: shouldApply && isBoosting ? -0.003 * s : 0,
    // Keep vanishing focus slightly below center to align over the player car
    centerX: Math.max(0.4, Math.min(0.6, 0.5 - rawPanX * 2.2)),
    centerY: 0.44,
  };
}

/**
 * 10-tap linear-HDR radial + directional velocity blur ShaderPass designed to run
 * right after UnrealBloomPass and before OutputPass (ACES tone mapping).
 * Preserves a crisp center focus oval around the player car while streaking
 * buildings, curbs, guardrails, streetlamps, and wet reflections past the frame.
 */
export function createMotionBlurPass(): ShaderPass {
  const shader = {
    uniforms: {
      tDiffuse: { value: null },
      uAmount: { value: 0 },
      uPan: { value: new THREE.Vector2(0, 0) },
      uCenter: { value: new THREE.Vector2(0.5, 0.44) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform float uAmount;
      uniform vec2 uPan;
      uniform vec2 uCenter;
      varying vec2 vUv;

      void main() {
        vec4 base = texture2D(tDiffuse, vUv);
        if (uAmount <= 0.0012 && length(uPan) <= 0.0012) {
          gl_FragColor = base;
          return;
        }

        // Protected focus oval keeps the player car razor-sharp in the center
        vec2 toEdge = vUv - uCenter;
        float radialDist = length(toEdge * vec2(0.86, 1.12));
        float focusMask = smoothstep(0.14, 0.54, radialDist);

        // Combine radial speed rush with subtle horizontal cornering pan
        vec2 dir = (toEdge * uAmount + uPan) * focusMask;
        float dirLen = length(dir);
        if (dirLen <= 0.0004) {
          gl_FragColor = base;
          return;
        }

        // 10-tap symmetric weighted accumulation preserving bright HDR light trails
        vec3 acc = base.rgb * 0.22;
        float totalW = 0.22;
        const int SAMPLES = 9;
        for (int i = 1; i <= SAMPLES; i++) {
          float f = (float(i) / float(SAMPLES)) - 0.35;
          float w = 1.0 - abs(f) * 0.65;
          vec2 uv = clamp(vUv + dir * f * 1.9, vec2(0.002), vec2(0.998));
          acc += texture2D(tDiffuse, uv).rgb * w;
          totalW += w;
        }

        gl_FragColor = vec4(acc / totalW, base.a);
      }
    `,
  };

  const pass = new ShaderPass(shader);
  pass.enabled = false;
  return pass;
}
