import * as THREE from 'three';
import { EnvironmentState, WeatherType } from './types';

export interface VolumetricLightParams {
  enabled: boolean;
  intensity: number;
  scatterDensity: number;
  lampOpacity: number;
  headlightOpacity: number;
  gantryOpacity: number;
  sunRayOpacity: number;
  lampColor: string;
  headlightColor: string;
  sunRayColor: string;
}

/**
 * Pure physically inspired volumetric scattering parameter calculation across
 * time of day, weather haze (fog/rain/overcast/clear), and live Garage controls.
 */
export function computeVolumetricParams(
  env: EnvironmentState,
  weather: WeatherType,
  enabled = true,
  userIntensity = 1.0
): VolumetricLightParams {
  const s = Math.max(0, Math.min(2, userIntensity));
  if (!enabled || s <= 0.01) {
    return {
      enabled: false,
      intensity: 0,
      scatterDensity: 0,
      lampOpacity: 0,
      headlightOpacity: 0,
      gantryOpacity: 0,
      sunRayOpacity: 0,
      lampColor: '#ffd182',
      headlightColor: '#fff3d8',
      sunRayColor: '#ffd095',
    };
  }

  const scatterDensity =
    weather === 'fog'
      ? 1.55
      : weather === 'rain'
        ? 1.32
        : weather === 'overcast'
          ? 0.96
          : 0.65;

  const nightMix = Math.max(0, Math.min(1, env.lampFactor));
  // Subtle ceiling prevents additive washout in dense fog or overlapping beams
  const lampOpacity = Math.min(0.28, nightMix * (0.095 + scatterDensity * 0.075) * s);
  const headlightOpacity = Math.min(
    0.34,
    (0.055 + nightMix * 0.145) * (0.72 + scatterDensity * 0.35) * s
  );
  const gantryOpacity = Math.min(0.26, nightMix * (0.08 + scatterDensity * 0.07) * s);

  // God-rays shine strongest during low sun (dawn/sunset) and misty mornings
  const sunElev = Math.max(0, env.sunPosition.y);
  const lowSun = Math.max(0, Math.min(1, 1 - Math.abs(sunElev - 34) / 72));
  const dayVisibility = 1 - Math.pow(nightMix, 1.8);
  const sunRayOpacity =
    sunElev > 4
      ? Math.min(0.16, lowSun * dayVisibility * (weather === 'fog' ? 0.115 : 0.082) * s)
      : 0;

  const sunRayColor =
    weather === 'fog' && nightMix < 0.35
      ? '#dce8f8'
      : weather === 'rain'
        ? '#b8cfe8'
        : '#ffd194';

  return {
    enabled: true,
    intensity: s,
    scatterDensity,
    lampOpacity,
    headlightOpacity,
    gantryOpacity,
    sunRayOpacity,
    lampColor: '#ffc875',
    headlightColor: '#fff2d6',
    sunRayColor,
  };
}

/**
 * Creates a soft-edged, Fresnel-attenuated volumetric light cone ShaderMaterial
 * with camera-proximity fade and gentle animated atmospheric haze drift.
 * Open-ended cylinders with FrontSide + AdditiveBlending avoid hard cone rims.
 */
export function createVolumetricConeMaterial(
  colorHex: string,
  axialPower = 1.85,
  fresnelPower = 2.15
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uAxialPower: { value: axialPower },
      uFresnelPower: { value: fresnelPower },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 localPos = instanceMatrix * vec4(position, 1.0);
          vec3 localNormal = mat3(instanceMatrix) * normal;
        #else
          vec4 localPos = vec4(position, 1.0);
          vec3 localNormal = normal;
        #endif
        vec4 worldPosition = modelMatrix * localPos;
        vWorldPos = worldPosition.xyz;
        vec4 mvPosition = viewMatrix * worldPosition;
        vViewPos = mvPosition.xyz;
        vNormalView = normalize(normalMatrix * localNormal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uAxialPower;
      uniform float uFresnelPower;

      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vWorldPos;

      void main() {
        if (uOpacity <= 0.002) discard;

        // vUv.y = 1.0 at bulb apex, 0.0 at ground/far tip
        float edgeTop = smoothstep(1.0, 0.88, vUv.y);
        float axial = pow(clamp(vUv.y, 0.0, 1.0), uAxialPower) * edgeTop;

        // Soften silhouette edges so light shafts never look like solid geometry
        vec3 viewDir = normalize(-vViewPos);
        float facing = abs(dot(normalize(vNormalView), viewDir));
        float fresnel = pow(facing, uFresnelPower);

        // Fade softly when camera drives directly inside a cone
        float camFade = smoothstep(1.4, 6.2, length(vViewPos));

        // Subtle animated haze density ripple
        float mist = 0.88 + 0.12 * sin(vWorldPos.x * 0.25 + vWorldPos.z * 0.21 + uTime * 1.15);

        float alpha = uOpacity * axial * fresnel * camFade * mist;
        if (alpha <= 0.002) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

export interface LampLightSpec {
  x: number;
  z: number;
  rotation: number;
}

/**
 * Manages shared instanced volumetric streetlamp cones, overhead start/finish
 * gantry light curtains, and low-sun atmospheric god-rays in minimal draw calls.
 */
export class VolumetricLightSystem {
  public readonly group = new THREE.Group();
  public readonly lampCones: THREE.InstancedMesh;
  public readonly gantryGroup = new THREE.Group();
  public readonly sunRayGroup = new THREE.Group();

  private readonly lampMat: THREE.ShaderMaterial;
  private readonly gantryMat: THREE.ShaderMaterial;
  private readonly sunRayMat: THREE.ShaderMaterial;
  private readonly headlightMats: THREE.ShaderMaterial[] = [];
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private timeSec = 0;

  constructor(
    lamps: LampLightSpec[],
    sfX: number,
    sfZ: number,
    sfHeading: number,
    halfWidth: number
  ) {
    // 1. Instanced Streetlamp Volumetric Cones (1 single draw call for whole track!)
    const lampGeo = new THREE.CylinderGeometry(0.32, 3.35, 6.65, 16, 1, true);
    this.disposableGeos.push(lampGeo);
    this.lampMat = createVolumetricConeMaterial('#ffc875', 1.65, 2.25);

    this.lampCones = new THREE.InstancedMesh(lampGeo, this.lampMat, Math.max(1, lamps.length));
    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      const armOffX = Math.sin(l.rotation) * 1.1;
      const armOffZ = Math.cos(l.rotation) * 1.1;
      pos.set(l.x + armOffX * 1.85, 3.32, l.z + armOffZ * 1.85);
      mat4.compose(pos, quat, scale);
      this.lampCones.setMatrixAt(i, mat4);
    }
    this.lampCones.count = lamps.length;
    this.lampCones.computeBoundingSphere();
    this.lampCones.renderOrder = 2;
    this.lampCones.frustumCulled = false;
    this.group.add(this.lampCones);

    // 2. Overhead Start/Finish Gantry Spotlight Curtains
    const gantryGeo = new THREE.CylinderGeometry(0.75, 4.4, 9.6, 16, 1, true);
    this.disposableGeos.push(gantryGeo);
    this.gantryMat = createVolumetricConeMaterial('#fff0d0', 1.55, 2.1);
    this.gantryGroup.position.set(sfX, 0, sfZ);
    this.gantryGroup.rotation.y = sfHeading;
    const beamOffsets = [-0.62, -0.31, 0, 0.31, 0.62];
    for (const frac of beamOffsets) {
      const cone = new THREE.Mesh(gantryGeo, this.gantryMat);
      cone.position.set(frac * halfWidth * 1.85, 4.78, 0.15);
      cone.renderOrder = 2;
      this.gantryGroup.add(cone);
    }
    this.group.add(this.gantryGroup);

    // 3. Low-Sun / Golden-Hour Atmospheric God-Rays
    const rayGeo = new THREE.CylinderGeometry(5.5, 24.0, 150.0, 14, 1, true);
    this.disposableGeos.push(rayGeo);
    this.sunRayMat = createVolumetricConeMaterial('#ffd194', 1.25, 2.45);
    const rayOffsets = [
      { x: -38, z: -26, s: 0.95 },
      { x: -12, z: 18, s: 1.15 },
      { x: 16, z: -12, s: 1.0 },
      { x: 42, z: 24, s: 1.2 },
      { x: -24, z: 42, s: 0.85 },
    ];
    for (const r of rayOffsets) {
      const mesh = new THREE.Mesh(rayGeo, this.sunRayMat);
      mesh.position.set(r.x, 42, r.z);
      mesh.scale.set(r.s, 1, r.s);
      mesh.renderOrder = 1;
      this.sunRayGroup.add(mesh);
    }
    this.group.add(this.sunRayGroup);
  }

  /**
   * Creates a shared pair of forward-pointing twin volumetric headlight cones
   * for a vehicle rig (tracked cleanly for live updates & disposal).
   */
  public createHeadlightCones(halfL: number): THREE.Group {
    const g = new THREE.Group();
    const coneLen = 17.5;
    const coneGeo = new THREE.CylinderGeometry(0.16, 2.65, coneLen, 14, 1, true);
    // Point apex (+Y) back toward headlight bulb and flared end (-Y) forward (+Z)
    coneGeo.rotateX(-Math.PI / 2);
    this.disposableGeos.push(coneGeo);

    const mat = createVolumetricConeMaterial('#fff2d6', 2.05, 2.2);
    this.headlightMats.push(mat);

    for (const side of [-0.62, 0.62]) {
      const cone = new THREE.Mesh(coneGeo, mat);
      cone.position.set(side, 0.56, halfL + coneLen * 0.5 + 0.04);
      cone.rotation.x = 0.04; // Tilt subtly toward wet asphalt
      cone.renderOrder = 2;
      g.add(cone);
    }
    return g;
  }

  public update(
    dt: number,
    params: VolumetricLightParams,
    focusX: number,
    focusZ: number,
    sunPos: { x: number; y: number; z: number }
  ): void {
    this.timeSec += dt;
    this.group.visible = params.enabled;

    this.lampMat.uniforms.uTime.value = this.timeSec;
    this.lampMat.uniforms.uOpacity.value = params.lampOpacity;
    this.lampMat.uniforms.uColor.value.set(params.lampColor);
    this.lampCones.visible = params.enabled && params.lampOpacity > 0.004;

    this.gantryMat.uniforms.uTime.value = this.timeSec;
    this.gantryMat.uniforms.uOpacity.value = params.gantryOpacity;
    this.gantryGroup.visible = params.enabled && params.gantryOpacity > 0.004;

    this.sunRayMat.uniforms.uTime.value = this.timeSec;
    this.sunRayMat.uniforms.uOpacity.value = params.sunRayOpacity;
    this.sunRayMat.uniforms.uColor.value.set(params.sunRayColor);
    this.sunRayGroup.visible = params.enabled && params.sunRayOpacity > 0.004;

    if (this.sunRayGroup.visible) {
      // Orient shafts strictly along sun -> track direction
      const dx = focusX - sunPos.x;
      const dy = Math.min(-18, -sunPos.y);
      const dz = focusZ - sunPos.z;
      const len = Math.hypot(dx, dy, dz) || 1;
      const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
      const down = new THREE.Vector3(0, -1, 0);
      this.sunRayGroup.position.set(focusX, 0, focusZ);
      this.sunRayGroup.quaternion.setFromUnitVectors(down, dir);
    }

    for (const m of this.headlightMats) {
      m.uniforms.uTime.value = this.timeSec;
      m.uniforms.uOpacity.value = params.enabled ? params.headlightOpacity : 0;
      m.uniforms.uColor.value.set(params.headlightColor);
    }
  }

  public dispose(): void {
    for (const g of this.disposableGeos) g.dispose();
    this.lampMat.dispose();
    this.gantryMat.dispose();
    this.sunRayMat.dispose();
    for (const m of this.headlightMats) m.dispose();
  }
}
