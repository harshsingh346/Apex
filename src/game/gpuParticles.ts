import * as THREE from 'three';
import { EnvironmentState, WeatherType } from './types';

export const GPU_EMITTER_CAPACITY = 2400;
export const GPU_RAIN_STREAKS = 2800;
export const GPU_AMBIENT_MOTES = 900;

export type GpuParticleKind = 'smoke' | 'spark' | 'spray' | 'nitro' | 'exhaust';

export interface GpuParticleParams {
  enabled: boolean;
  density: number;
  rainOpacity: number;
  rainActiveCount: number;
  moteOpacity: number;
  moteActiveCount: number;
  moteNightMix: number;
  smokeTint: number;
}

/**
 * Pure parameter calculation for GPU particle visibility, density scaling,
 * and day/night/weather atmosphere response.
 */
export function computeGpuParticleParams(
  env: EnvironmentState,
  weather: WeatherType,
  enabled = true,
  userDensity = 1.0
): GpuParticleParams {
  const d = Math.max(0, Math.min(2, userDensity));
  if (!enabled || d <= 0.01) {
    return {
      enabled: false,
      density: 0,
      rainOpacity: 0,
      rainActiveCount: 0,
      moteOpacity: 0,
      moteActiveCount: 0,
      moteNightMix: env.lampFactor,
      smokeTint: 0.7,
    };
  }

  const rainFactor = env.rainIntensity;
  const rainActiveCount =
    rainFactor > 0.06
      ? Math.min(GPU_RAIN_STREAKS, Math.round(GPU_RAIN_STREAKS * Math.min(1, d * 0.65) * rainFactor))
      : 0;
  const rainOpacity = rainFactor > 0.06 ? Math.min(0.68, rainFactor * (0.42 + env.lampFactor * 0.22)) : 0;

  const moteBase = weather === 'fog' ? 0.56 : weather === 'rain' ? 0.48 : 0.34;
  const moteNightMix = env.lampFactor;
  const moteOpacity = Math.min(0.75, moteBase * (0.65 + moteNightMix * 0.45) * Math.min(1.25, d));
  const moteActiveCount = Math.min(GPU_AMBIENT_MOTES, Math.round(GPU_AMBIENT_MOTES * Math.min(1, d * 0.65)));

  const smokeTint = 0.62 + (1 - env.lampFactor) * 0.3;

  return {
    enabled: true,
    density: d,
    rainOpacity,
    rainActiveCount,
    moteOpacity,
    moteActiveCount,
    moteNightMix,
    smokeTint,
  };
}

function kindToFloat(kind: GpuParticleKind): number {
  if (kind === 'spark') return 1.0;
  if (kind === 'spray') return 2.0;
  if (kind === 'nitro') return 3.0;
  if (kind === 'exhaust') return 4.0;
  return 0.0;
}

/**
 * 100% GPU-simulated particle engine:
 * - Ring-buffer dynamic emitter Points (smoke, exhaust vapor, sparks, nitro embers, tire spray)
 * - Wrapped GPU falling rain LineSegments (zero per-frame CPU loop)
 * - Wrapped GPU ambient city dust / night bokeh motes (zero per-frame CPU loop)
 */
export class GpuParticleSystem {
  public readonly group = new THREE.Group();
  public readonly emitterPoints: THREE.Points;
  public readonly rainLines: THREE.LineSegments;
  public readonly motePoints: THREE.Points;

  private emitterGeo: THREE.BufferGeometry;
  private emitterMat: THREE.ShaderMaterial;
  private rainMat: THREE.ShaderMaterial;
  private moteMat: THREE.ShaderMaterial;

  private aOrigin: THREE.BufferAttribute;
  private aVel: THREE.BufferAttribute;
  private aStartTime: THREE.BufferAttribute;
  private aLife: THREE.BufferAttribute;
  private aSize: THREE.BufferAttribute;
  private aColor: THREE.BufferAttribute;
  private aKind: THREE.BufferAttribute;

  private cursor = 0;
  private timeSec = 0;
  private dirtyMin = Infinity;
  private dirtyMax = -1;
  private enabled = true;
  private density = 1.0;

  constructor(pixelRatio = 1) {
    // --- 1. GPU Dynamic Emitter Pool (2,400 ballistic shader particles) ---
    const origins = new Float32Array(GPU_EMITTER_CAPACITY * 3);
    const vels = new Float32Array(GPU_EMITTER_CAPACITY * 3);
    const startTimes = new Float32Array(GPU_EMITTER_CAPACITY);
    const lives = new Float32Array(GPU_EMITTER_CAPACITY);
    const sizes = new Float32Array(GPU_EMITTER_CAPACITY);
    const colors = new Float32Array(GPU_EMITTER_CAPACITY * 3);
    const kinds = new Float32Array(GPU_EMITTER_CAPACITY);
    startTimes.fill(-999);

    this.emitterGeo = new THREE.BufferGeometry();
    this.aOrigin = new THREE.BufferAttribute(origins, 3);
    this.aVel = new THREE.BufferAttribute(vels, 3);
    this.aStartTime = new THREE.BufferAttribute(startTimes, 1);
    this.aLife = new THREE.BufferAttribute(lives, 1);
    this.aSize = new THREE.BufferAttribute(sizes, 1);
    this.aColor = new THREE.BufferAttribute(colors, 3);
    this.aKind = new THREE.BufferAttribute(kinds, 1);

    this.aOrigin.setUsage(THREE.DynamicDrawUsage);
    this.aVel.setUsage(THREE.DynamicDrawUsage);
    this.aStartTime.setUsage(THREE.DynamicDrawUsage);
    this.aLife.setUsage(THREE.DynamicDrawUsage);
    this.aSize.setUsage(THREE.DynamicDrawUsage);
    this.aColor.setUsage(THREE.DynamicDrawUsage);
    this.aKind.setUsage(THREE.DynamicDrawUsage);

    // Three.js requires a `position` attribute for bounding/draw dispatch
    this.emitterGeo.setAttribute('position', this.aOrigin);
    this.emitterGeo.setAttribute('aVel', this.aVel);
    this.emitterGeo.setAttribute('aStartTime', this.aStartTime);
    this.emitterGeo.setAttribute('aLife', this.aLife);
    this.emitterGeo.setAttribute('aSize', this.aSize);
    this.emitterGeo.setAttribute('aColor', this.aColor);
    this.emitterGeo.setAttribute('aKind', this.aKind);

    this.emitterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(2, pixelRatio) },
        uViewportScale: { value: 420 },
        uOpacityScale: { value: 1.0 },
      },
      vertexShader: `
        attribute vec3 aVel;
        attribute float aStartTime;
        attribute float aLife;
        attribute float aSize;
        attribute vec3 aColor;
        attribute float aKind;

        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uViewportScale;

        varying float vAlpha;
        varying vec3 vColor;
        varying float vKind;
        varying float vProgress;

        void main() {
          float age = uTime - aStartTime;
          if (age < 0.0 || age > aLife || aLife <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vAlpha = 0.0;
            vColor = vec3(0.0);
            vKind = 0.0;
            vProgress = 1.0;
            return;
          }

          float t = clamp(age / aLife, 0.0, 1.0);
          // Analytical drag & gravity/buoyancy on the GPU
          float drag = aKind > 0.5 && aKind < 1.5 ? 1.1 : aKind > 2.5 && aKind < 3.5 ? 1.8 : 2.1;
          float disp = (1.0 - exp(-drag * age)) / drag;
          vec3 pos = position + aVel * disp;

          if (aKind < 0.5 || aKind > 3.5) {
            // Smoke & warm exhaust vapor curl upward gently
            pos.y += age * age * 0.48 + age * 0.22;
            pos.x += sin(age * 3.8 + position.z * 0.9) * 0.14 * t;
          } else if (aKind < 1.5) {
            // Collision / scrape sparks fall under gravity and bounce off asphalt y = 0.06
            float py = pos.y - 4.9 * age * age;
            if (py < 0.06) {
              py = 0.06 + abs(py - 0.06) * 0.42;
            }
            pos.y = py;
          } else if (aKind < 2.5) {
            // Wet tire rain spray arches gently and falls back to road
            pos.y = max(0.05, pos.y - 1.8 * age * age);
          }

          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          float sizeGrowth = aKind < 0.5
            ? mix(0.8, 3.2, t)
            : aKind > 3.5
              ? mix(0.55, 2.35, t)
              : aKind < 1.5
                ? mix(1.1, 0.25, t)
                : aKind < 2.5
                  ? mix(0.75, 2.4, t)
                  : mix(1.2, 0.35, t);

          gl_PointSize = clamp((aSize * sizeGrowth * uViewportScale * uPixelRatio) / max(0.8, -mvPos.z), 1.5, 96.0);
          gl_Position = projectionMatrix * mvPos;

          float fadeIn = smoothstep(0.0, 0.12, t);
          float fadeOut = 1.0 - smoothstep(0.32, 1.0, t);
          float baseAlpha = aKind < 0.5 ? 0.58 : aKind > 3.5 ? 0.44 : aKind < 2.5 ? 0.38 : 0.95;
          vAlpha = fadeIn * fadeOut * baseAlpha;
          vColor = aColor;
          vKind = aKind;
          vProgress = t;
        }
      `,
      fragmentShader: `
        uniform float uOpacityScale;
        varying float vAlpha;
        varying vec3 vColor;
        varying float vKind;
        varying float vProgress;

        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;

          float shape = 0.0;
          if (vKind > 0.5 && vKind < 1.5) {
            // Crisp hot spark star core
            shape = pow(1.0 - d * 2.0, 2.2);
          } else if (vKind > 2.5 && vKind < 3.5) {
            // Bright nitrous ember core
            shape = pow(1.0 - d * 2.0, 1.8);
          } else {
            // Soft feathered smoke / exhaust / mist puff
            shape = smoothstep(0.5, 0.06, d);
            shape *= shape;
          }

          float a = shape * vAlpha * uOpacityScale;
          if (a <= 0.004) discard;
          gl_FragColor = vec4(vColor, a);
        }
      `,
    });

    this.emitterPoints = new THREE.Points(this.emitterGeo, this.emitterMat);
    this.emitterPoints.frustumCulled = false;
    this.emitterPoints.renderOrder = 4;
    this.group.add(this.emitterPoints);

    // --- 2. GPU Wrapped Falling Rain Streaks (2,800 streaks, 100% vertex shader) ---
    const rainSeeds = new Float32Array(GPU_RAIN_STREAKS * 2 * 3);
    const rainSpeeds = new Float32Array(GPU_RAIN_STREAKS * 2);
    const rainEnds = new Float32Array(GPU_RAIN_STREAKS * 2);
    const rainPosPlaceholder = new Float32Array(GPU_RAIN_STREAKS * 2 * 3);
    for (let i = 0; i < GPU_RAIN_STREAKS; i++) {
      const sx = Math.random();
      const sy = Math.random();
      const sz = Math.random();
      const sp = 28 + Math.random() * 14;
      for (let e = 0; e < 2; e++) {
        const idx = (i * 2 + e) * 3;
        rainSeeds[idx] = sx;
        rainSeeds[idx + 1] = sy;
        rainSeeds[idx + 2] = sz;
        rainSpeeds[i * 2 + e] = sp;
        rainEnds[i * 2 + e] = e;
      }
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPosPlaceholder, 3));
    rainGeo.setAttribute('aSeed', new THREE.BufferAttribute(rainSeeds, 3));
    rainGeo.setAttribute('aSpeed', new THREE.BufferAttribute(rainSpeeds, 1));
    rainGeo.setAttribute('aEnd', new THREE.BufferAttribute(rainEnds, 1));

    this.rainMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uFocusPos: { value: new THREE.Vector3(0, 0, 0) },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color('#c8dff8') },
      },
      vertexShader: `
        attribute vec3 aSeed;
        attribute float aSpeed;
        attribute float aEnd;
        uniform float uTime;
        uniform vec3 uFocusPos;
        varying float vFade;

        void main() {
          vec3 box = vec3(88.0, 34.0, 88.0);
          vec3 rel;
          rel.x = mod(aSeed.x * box.x - uTime * 3.8 - uFocusPos.x, box.x) - box.x * 0.5;
          rel.z = mod(aSeed.z * box.z - uTime * 1.4 - uFocusPos.z, box.z) - box.z * 0.5;
          rel.y = mod(aSeed.y * box.y - uTime * aSpeed, box.y);

          vec3 pos = vec3(uFocusPos.x + rel.x, rel.y, uFocusPos.z + rel.z);
          // Stretch streak along falling velocity vector
          if (aEnd > 0.5) {
            pos.y += 1.45;
            pos.x += 0.16;
            pos.z += 0.06;
          }
          float dist = length(rel.xz);
          vFade = (1.0 - smoothstep(26.0, 44.0, dist)) * mix(0.25, 1.0, aEnd);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying float vFade;
        void main() {
          float a = uOpacity * vFade;
          if (a <= 0.005) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    // --- 3. GPU Ambient City Dust & Night Bokeh Motes (900 wrapped shader motes) ---
    const moteSeeds = new Float32Array(GPU_AMBIENT_MOTES * 3);
    const moteSizes = new Float32Array(GPU_AMBIENT_MOTES);
    const moteHues = new Float32Array(GPU_AMBIENT_MOTES);
    for (let i = 0; i < GPU_AMBIENT_MOTES; i++) {
      moteSeeds[i * 3] = Math.random();
      moteSeeds[i * 3 + 1] = Math.random();
      moteSeeds[i * 3 + 2] = Math.random();
      moteSizes[i] = 0.09 + Math.random() * 0.22;
      moteHues[i] = Math.random();
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GPU_AMBIENT_MOTES * 3), 3));
    moteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeeds, 3));
    moteGeo.setAttribute('aMoteSize', new THREE.BufferAttribute(moteSizes, 1));
    moteGeo.setAttribute('aHue', new THREE.BufferAttribute(moteHues, 1));

    this.moteMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uFocusPos: { value: new THREE.Vector3(0, 0, 0) },
        uPixelRatio: { value: Math.min(2, pixelRatio) },
        uOpacity: { value: 0.35 },
        uNightMix: { value: 0.5 },
      },
      vertexShader: `
        attribute vec3 aSeed;
        attribute float aMoteSize;
        attribute float aHue;
        uniform float uTime;
        uniform vec3 uFocusPos;
        uniform float uPixelRatio;
        uniform float uNightMix;
        varying float vAlpha;
        varying vec3 vColor;

        void main() {
          vec3 box = vec3(64.0, 14.0, 64.0);
          float phase = aSeed.x * 20.0 + aSeed.z * 14.0;
          vec3 drift = vec3(
            sin(uTime * 0.32 + phase) * 1.4,
            cos(uTime * 0.24 + phase * 1.3) * 0.65,
            cos(uTime * 0.28 + phase * 0.8) * 1.4
          );
          vec3 rel;
          rel.x = mod(aSeed.x * box.x + drift.x + uTime * 0.45 - uFocusPos.x, box.x) - box.x * 0.5;
          rel.z = mod(aSeed.z * box.z + drift.z + uTime * 0.35 - uFocusPos.z, box.z) - box.z * 0.5;
          rel.y = 0.55 + mod(aSeed.y * box.y + drift.y, box.y);

          vec3 pos = vec3(uFocusPos.x + rel.x, rel.y, uFocusPos.z + rel.z);
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = clamp((aMoteSize * 320.0 * uPixelRatio) / max(2.0, -mvPos.z), 1.5, 22.0);
          gl_Position = projectionMatrix * mvPos;

          float dist = length(rel.xz);
          float twinkle = 0.55 + 0.45 * sin(uTime * 1.9 + phase * 2.7);
          vAlpha = (1.0 - smoothstep(18.0, 32.0, dist)) * smoothstep(2.0, 6.0, dist) * twinkle;

          vec3 dayCol = mix(vec3(1.0, 0.86, 0.65), vec3(0.95, 0.92, 0.85), aHue);
          vec3 nightCol = aHue < 0.58
            ? vec3(1.25, 0.82, 0.38)
            : aHue < 0.82
              ? vec3(0.48, 0.92, 1.35)
              : vec3(1.2, 0.38, 0.42);
          vColor = mix(dayCol, nightCol, uNightMix);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float bokeh = smoothstep(0.5, 0.08, d);
          float a = bokeh * bokeh * vAlpha * uOpacity;
          if (a <= 0.004) discard;
          gl_FragColor = vec4(vColor, a);
        }
      `,
    });
    this.motePoints = new THREE.Points(moteGeo, this.moteMat);
    this.motePoints.frustumCulled = false;
    this.motePoints.renderOrder = 3;
    this.group.add(this.motePoints);
  }

  public emit(
    kind: GpuParticleKind,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    r: number,
    g: number,
    b: number
  ): void {
    if (!this.enabled || this.density <= 0.01) return;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % GPU_EMITTER_CAPACITY;

    this.aOrigin.setXYZ(i, x, y, z);
    this.aVel.setXYZ(i, vx, vy, vz);
    this.aStartTime.setX(i, this.timeSec);
    this.aLife.setX(i, life);
    this.aSize.setX(i, size);
    this.aColor.setXYZ(i, r, g, b);
    this.aKind.setX(i, kindToFloat(kind));

    if (i < this.dirtyMin) this.dirtyMin = i;
    if (i > this.dirtyMax) this.dirtyMax = i;
  }

  public flushAttributes(): void {
    if (this.dirtyMax < this.dirtyMin) return;
    this.aOrigin.needsUpdate = true;
    this.aVel.needsUpdate = true;
    this.aStartTime.needsUpdate = true;
    this.aLife.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aColor.needsUpdate = true;
    this.aKind.needsUpdate = true;
    this.dirtyMin = Infinity;
    this.dirtyMax = -1;
  }

  public setSettings(enabled: boolean, density: number): void {
    this.enabled = enabled;
    this.density = Math.max(0, Math.min(2, density));
    const show = this.enabled && this.density > 0.01;
    this.group.visible = show;
    if (!show) {
      this.emitterPoints.visible = false;
      this.rainLines.visible = false;
      this.motePoints.visible = false;
    }
  }

  public setViewportHeight(height: number, pixelRatio: number): void {
    this.emitterMat.uniforms.uViewportScale.value = Math.max(240, height * 0.58);
    this.emitterMat.uniforms.uPixelRatio.value = Math.min(2, pixelRatio);
    this.moteMat.uniforms.uPixelRatio.value = Math.min(2, pixelRatio);
  }

  public update(dt: number, focusX: number, focusZ: number, params: GpuParticleParams): void {
    this.timeSec += dt;
    this.group.visible = params.enabled;
    if (!params.enabled) {
      this.emitterPoints.visible = false;
      this.rainLines.visible = false;
      this.motePoints.visible = false;
      return;
    }
    this.emitterPoints.visible = true;

    this.emitterMat.uniforms.uTime.value = this.timeSec;
    this.emitterMat.uniforms.uOpacityScale.value = Math.min(1.25, 0.55 + params.density * 0.45);

    this.rainLines.visible = params.rainActiveCount > 0;
    if (params.rainActiveCount > 0) {
      this.rainLines.geometry.setDrawRange(0, params.rainActiveCount * 2);
      this.rainMat.uniforms.uTime.value = this.timeSec;
      this.rainMat.uniforms.uFocusPos.value.set(focusX, 0, focusZ);
      this.rainMat.uniforms.uOpacity.value = params.rainOpacity;
    }

    this.motePoints.visible = params.moteActiveCount > 0;
    if (params.moteActiveCount > 0) {
      this.motePoints.geometry.setDrawRange(0, params.moteActiveCount);
      this.moteMat.uniforms.uTime.value = this.timeSec;
      this.moteMat.uniforms.uFocusPos.value.set(focusX, 0, focusZ);
      this.moteMat.uniforms.uOpacity.value = params.moteOpacity;
      this.moteMat.uniforms.uNightMix.value = params.moteNightMix;
    }

    this.flushAttributes();
  }

  public dispose(): void {
    this.emitterGeo.dispose();
    this.emitterMat.dispose();
    this.rainLines.geometry.dispose();
    this.rainMat.dispose();
    this.motePoints.geometry.dispose();
    this.moteMat.dispose();
  }
}
