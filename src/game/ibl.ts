import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EnvironmentState, WeatherType } from './types';

export type IblMode = 'city' | 'studio' | 'off';

export interface IblParams {
  envIntensity: number;
  sunIntensity: number;
  sunAngularRadius: number;
  haloIntensity: number;
  cloudSoftness: number;
  skylineGlow: number;
  lampStripIntensity: number;
  groundReflectance: number;
  horizonBounce: number;
}

/**
 * Pure scalar parameter calculation for the procedural HDR city IBL probe.
 * Decoupled from WebGL so time-of-day and weather curves are directly unit-testable.
 */
export function computeIblParams(
  env: EnvironmentState,
  weather: WeatherType,
  mode: IblMode,
  userIntensity = 1.0
): IblParams {
  const clampedUser = Math.max(0, Math.min(2, userIntensity));
  if (mode === 'off' || clampedUser <= 0.001) {
    return {
      envIntensity: 0,
      sunIntensity: 0,
      sunAngularRadius: 0.04,
      haloIntensity: 0,
      cloudSoftness: 0,
      skylineGlow: 0,
      lampStripIntensity: 0,
      groundReflectance: 0,
      horizonBounce: 0,
    };
  }

  if (mode === 'studio') {
    return {
      envIntensity: 0.95 * clampedUser,
      sunIntensity: 0,
      sunAngularRadius: 0.05,
      haloIntensity: 0,
      cloudSoftness: 0,
      skylineGlow: 0,
      lampStripIntensity: 0,
      groundReflectance: 0.25,
      horizonBounce: 0.4,
    };
  }

  const isDay = 1 - env.lampFactor;
  const overcastMix =
    weather === 'overcast' ? 0.65 : weather === 'rain' ? 0.72 : weather === 'fog' ? 0.85 : 0;

  // Base environment intensity keeps clearcoat, metal, and glass vibrant across the 24h cycle
  const baseEnv =
    weather === 'overcast'
      ? 0.92
      : weather === 'rain'
        ? 0.96
        : weather === 'fog'
          ? 0.78
          : 0.98 + Math.max(0, Math.sin(env.sunAngle)) * 0.14;

  // Night gets a mild boost so streetlamp streaks sculpt metallic car bodywork cleanly
  const nightAdj = env.lampFactor > 0.65 ? 0.9 + (env.lampFactor - 0.65) * 0.28 : 1.0;

  // Crisp HDR sun disc on clear days; softened/diffused into sky halo under overcast/rain/fog
  const sunIntensity = (1.6 + isDay * 4.2) * (1 - overcastMix * 0.82);
  const sunAngularRadius = 0.045 + overcastMix * 0.14;
  const haloIntensity = 0.45 + isDay * 0.85 + overcastMix * 0.35;

  // Glowing skyline windows and overhead streetlamp reflection strips drive night/wet realism
  const skylineGlow = env.windowGlow * 2.15 + 0.08;
  const lampStripIntensity = env.lampFactor * (weather === 'rain' ? 3.8 : 3.0);

  // Wet asphalt reflects much more sky & warm lamp radiance back onto car undersides/doors
  const groundReflectance = 0.22 + env.rainIntensity * 0.42 + env.lampFactor * 0.06;
  const horizonBounce = 0.55 + isDay * 0.35 + env.rainIntensity * 0.2;

  return {
    envIntensity: baseEnv * nightAdj * clampedUser,
    sunIntensity,
    sunAngularRadius,
    haloIntensity,
    cloudSoftness: overcastMix,
    skylineGlow,
    lampStripIntensity,
    groundReflectance,
    horizonBounce,
  };
}

/**
 * Dynamic procedural HDR City Image-Based Lighting probe baked through Three.js PMREMGenerator.
 * Re-bakes only when time-of-day drifts meaningfully, weather changes, or IBL mode switches.
 */
export class CityIBLSystem {
  private pmrem: THREE.PMREMGenerator;
  private envScene: THREE.Scene;
  private skyMat: THREE.ShaderMaterial;
  private groundMat: THREE.MeshBasicMaterial;
  private towerWallMat: THREE.MeshBasicMaterial;
  private windowBandMat: THREE.MeshBasicMaterial;
  private windowCoolMat: THREE.MeshBasicMaterial;
  private lampWarmMat: THREE.MeshBasicMaterial;
  private lampCoolMat: THREE.MeshBasicMaterial;
  private rimBounceMat: THREE.MeshBasicMaterial;

  private studioEnvScene: RoomEnvironment;
  private currentTarget: THREE.WebGLRenderTarget | null = null;
  private studioTarget: THREE.WebGLRenderTarget | null = null;

  private lastBakedHour = -999;
  private lastBakedWeather: WeatherType | null = null;
  private lastBakedMode: IblMode | null = null;
  private sunDirVec = new THREE.Vector3(0.5, 0.4, 0.7).normalize();

  constructor(renderer: THREE.WebGLRenderer) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.envScene = new THREE.Scene();
    this.studioEnvScene = new RoomEnvironment();

    // 1. HDR Sky Dome with Mie sun/moon disc & overcast cloud diffusion
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#243a6e') },
        uHorizonColor: { value: new THREE.Color('#f09460') },
        uBottomColor: { value: new THREE.Color('#2b3240') },
        uSunColor: { value: new THREE.Color('#ffaa6b') },
        uSunDir: { value: new THREE.Vector3(0.5, 0.3, 0.8).normalize() },
        uSunIntensity: { value: 3.5 },
        uSunRadius: { value: 0.05 },
        uHaloIntensity: { value: 1.0 },
        uCloudSoftness: { value: 0.0 },
        uHorizonBounce: { value: 0.8 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunIntensity;
        uniform float uSunRadius;
        uniform float uHaloIntensity;
        uniform float uCloudSoftness;
        uniform float uHorizonBounce;
        varying vec3 vDir;

        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;

          vec3 col = h >= 0.0
            ? mix(uHorizonColor * (0.95 + uHorizonBounce * 0.25), uTopColor, pow(clamp(h, 0.0, 1.0), 0.52))
            : mix(uHorizonColor * 0.65, uBottomColor, pow(clamp(-h, 0.0, 1.0), 0.4));

          // Soft atmospheric cloud deck band under overcast / rain / fog
          if (uCloudSoftness > 0.01 && h > 0.02) {
            float band = smoothstep(0.02, 0.28, h) * (1.0 - smoothstep(0.65, 0.98, h));
            float ripple = 0.85 + 0.15 * sin(d.x * 7.0 + d.z * 5.0) * cos(d.z * 9.0 - d.x * 4.0);
            col = mix(col, mix(uHorizonColor, uTopColor, 0.45) * ripple * 1.15, band * uCloudSoftness * 0.65);
          }

          // HDR Sun / Moon disc & Mie scattering halo for realistic metallic clearcoat glints
          float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
          float disc = smoothstep(cos(uSunRadius * 1.6), cos(uSunRadius * 0.45), sunCos);
          float halo = pow(sunCos, mix(18.0, 5.0, uCloudSoftness)) * uHaloIntensity;
          float horizonBoost = 1.0 + (1.0 - clamp(abs(h), 0.0, 1.0)) * 0.35;

          col += uSunColor * (disc * uSunIntensity + halo * 0.65) * horizonBoost;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skySphere = new THREE.Mesh(new THREE.SphereGeometry(28, 32, 20), this.skyMat);
    this.envScene.add(skySphere);

    // 2. Lower Ground / Wet Road Bounce Plane
    this.groundMat = new THREE.MeshBasicMaterial({ color: 0x262d38 });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(27, 28), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2.2;
    this.envScene.add(ground);

    // 3. 360° City Skyline Silhouette Ring with Glowing Window Clusters
    this.towerWallMat = new THREE.MeshBasicMaterial({ color: 0x161c26 });
    this.windowBandMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.78, 0.46) });
    this.windowCoolMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.78, 1.0) });

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const towerCount = 24;
    for (let i = 0; i < towerCount; i++) {
      const ang = (i / towerCount) * Math.PI * 2 + ((i % 3) - 1) * 0.04;
      const dist = 16.5 + (i % 4) * 1.4;
      const w = 2.1 + ((i * 7) % 5) * 0.52;
      const h = 4.2 + ((i * 11) % 7) * 1.35;
      const bx = Math.sin(ang) * dist;
      const bz = Math.cos(ang) * dist;

      const tower = new THREE.Mesh(unitBox, this.towerWallMat);
      tower.scale.set(w, h, 2.0);
      tower.position.set(bx, h * 0.5 - 2.2, bz);
      tower.lookAt(0, h * 0.5 - 2.2, 0);
      this.envScene.add(tower);

      // Glowing horizontal office floor strips facing inward toward the scene center
      const stripCount = Math.max(2, Math.floor(h / 1.9));
      for (let s = 0; s < stripCount; s++) {
        if ((i + s) % 3 === 0) continue;
        const isCool = (i * 3 + s) % 4 === 0;
        const strip = new THREE.Mesh(unitBox, isCool ? this.windowCoolMat : this.windowBandMat);
        strip.scale.set(w * 0.78, 0.24, 0.15);
        const sy = -1.2 + s * 1.65 + (i % 2) * 0.3;
        if (sy > h - 2.6) continue;
        strip.position.set(
          Math.sin(ang) * (dist - 1.06),
          sy,
          Math.cos(ang) * (dist - 1.06)
        );
        strip.lookAt(0, sy, 0);
        this.envScene.add(strip);
      }
    }

    // 4. Overhead Highway Streetlamp Strips (creates dynamic linear clearcoat reflections)
    this.lampWarmMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.82, 0.52) });
    this.lampCoolMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.84, 0.92, 1.0) });
    for (let side = -1; side <= 1; side += 2) {
      for (let i = -3; i <= 3; i++) {
        const isWarm = (i + side) % 2 === 0;
        const lamp = new THREE.Mesh(unitBox, isWarm ? this.lampWarmMat : this.lampCoolMat);
        lamp.scale.set(1.15, 0.26, 2.2);
        lamp.position.set(side * 6.8, 5.2, i * 3.8);
        this.envScene.add(lamp);
      }
    }

    // 5. Soft Zenith & Rim Bounce Cards so dark metallic hulls hold sharp contour lines
    this.rimBounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.44, 0.62) });
    const leftCard = new THREE.Mesh(unitBox, this.rimBounceMat);
    leftCard.scale.set(0.3, 3.2, 14);
    leftCard.position.set(-13.5, 4.2, 0);
    this.envScene.add(leftCard);
    const rightCard = new THREE.Mesh(unitBox, this.rimBounceMat);
    rightCard.scale.set(0.3, 3.2, 14);
    rightCard.position.set(13.5, 4.2, 0);
    this.envScene.add(rightCard);
  }

  public update(
    scene: THREE.Scene,
    env: EnvironmentState,
    weather: WeatherType,
    mode: IblMode,
    userIntensity: number,
    force = false
  ): IblParams {
    const params = computeIblParams(env, weather, mode, userIntensity);

    if (mode === 'off') {
      scene.environment = null;
      if ('environmentIntensity' in scene) {
        (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = 0;
      }
      this.lastBakedMode = 'off';
      return params;
    }

    if (mode === 'studio') {
      if (!this.studioTarget) {
        this.studioTarget = this.pmrem.fromScene(this.studioEnvScene, 0.04);
      }
      scene.environment = this.studioTarget.texture;
      if ('environmentIntensity' in scene) {
        (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = params.envIntensity;
      }
      this.lastBakedMode = 'studio';
      return params;
    }

    // Dynamic City HDR Probe: re-bake only on meaningful state change to avoid periodic cubemap hitches
    const hourDiff = Math.abs(env.timeOfDay - this.lastBakedHour);
    const wrappedDiff = Math.min(hourDiff, 24 - hourDiff);
    const needsBake =
      force ||
      this.lastBakedMode !== 'city' ||
      this.lastBakedWeather !== weather ||
      wrappedDiff >= 0.45;

    if (needsBake) {
      this.sunDirVec.set(env.sunPosition.x, env.sunPosition.y, env.sunPosition.z).normalize();

      this.skyMat.uniforms.uTopColor.value.set(env.skyTopColor);
      this.skyMat.uniforms.uHorizonColor.value.set(env.skyHorizonColor);
      this.skyMat.uniforms.uBottomColor.value.set(env.skyBottomColor);
      this.skyMat.uniforms.uSunColor.value.set(env.sunColor);
      this.skyMat.uniforms.uSunDir.value.copy(this.sunDirVec);
      this.skyMat.uniforms.uSunIntensity.value = params.sunIntensity;
      this.skyMat.uniforms.uSunRadius.value = params.sunAngularRadius;
      this.skyMat.uniforms.uHaloIntensity.value = params.haloIntensity;
      this.skyMat.uniforms.uCloudSoftness.value = params.cloudSoftness;
      this.skyMat.uniforms.uHorizonBounce.value = params.horizonBounce;

      // Ground bounce blends dark asphalt with sky/horizon reflection when wet
      this.groundMat.color
        .set(env.hemiGroundColor)
        .lerp(new THREE.Color(env.skyHorizonColor), Math.min(0.65, params.groundReflectance));

      // Tower silhouettes darken at night and warm up under midday haze
      this.towerWallMat.color
        .set(env.fogColor)
        .multiplyScalar(0.28 + (1 - env.lampFactor) * 0.42);

      // Dynamic HDR window & streetlamp reflection brightness
      this.windowBandMat.color
        .setRGB(1.0, 0.78, 0.44)
        .multiplyScalar(params.skylineGlow);
      this.windowCoolMat.color
        .setRGB(0.54, 0.80, 1.0)
        .multiplyScalar(params.skylineGlow * 0.85);
      this.lampWarmMat.color
        .setRGB(1.0, 0.82, 0.48)
        .multiplyScalar(Math.max(0.05, params.lampStripIntensity));
      this.lampCoolMat.color
        .setRGB(0.86, 0.93, 1.0)
        .multiplyScalar(Math.max(0.05, params.lampStripIntensity * 0.9));

      // Subtle architectural rim cards keep dark metallic bodywork sculpted
      this.rimBounceMat.color
        .set(env.hemiSkyColor)
        .multiplyScalar(0.32 + (1 - env.lampFactor) * 0.52 + env.rainIntensity * 0.18);

      const nextTarget = this.pmrem.fromScene(this.envScene, 0.02 + params.cloudSoftness * 0.03);
      scene.environment = nextTarget.texture;
      if (this.currentTarget) {
        this.currentTarget.dispose();
      }
      this.currentTarget = nextTarget;
      this.lastBakedHour = env.timeOfDay;
      this.lastBakedWeather = weather;
      this.lastBakedMode = 'city';
    }

    if ('environmentIntensity' in scene) {
      (scene as THREE.Scene & { environmentIntensity: number }).environmentIntensity = params.envIntensity;
    }
    return params;
  }

  public dispose(): void {
    if (this.currentTarget) {
      this.currentTarget.dispose();
      this.currentTarget = null;
    }
    if (this.studioTarget) {
      this.studioTarget.dispose();
      this.studioTarget = null;
    }
    this.envScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (obj.material instanceof THREE.Material) obj.material.dispose();
      }
    });
    this.studioEnvScene.dispose();
    this.pmrem.dispose();
  }
}
