import * as THREE from 'three';
import { EnvironmentState, WeatherType } from './types';

export interface PlanarReflectionParams {
  shouldRender: boolean;
  roadReflectivity: number;
  waterReflectivity: number;
  fresnelBias: number;
  fresnelPower: number;
  puddleCoverage: number;
  rippleDistortion: number;
}

/**
 * Pure scalar calculation for wet/dry asphalt & waterfront planar reflections.
 * Decoupled from WebGL so weather and slider response curves are unit-testable.
 */
export function computePlanarParams(
  env: EnvironmentState,
  weather: WeatherType,
  enabled = true,
  userIntensity = 1.0
): PlanarReflectionParams {
  const s = Math.max(0, Math.min(2, userIntensity));
  if (!enabled || s <= 0.01) {
    return {
      shouldRender: false,
      roadReflectivity: 0,
      waterReflectivity: 0,
      fresnelBias: 0,
      fresnelPower: 3.5,
      puddleCoverage: 0,
      rippleDistortion: 0,
    };
  }

  const nightBoost = 1 + env.lampFactor * 0.18;

  // Rain turns asphalt into organic puddle mirrors; dry stays a realistic subtle sheen
  const baseRoad =
    weather === 'rain'
      ? 0.72
      : weather === 'fog'
        ? 0.34
        : weather === 'overcast'
          ? 0.22
          : 0.14;

  const puddleCoverage =
    weather === 'rain'
      ? 0.68
      : weather === 'fog'
        ? 0.32
        : weather === 'overcast'
          ? 0.16
          : 0.0;

  const rippleDistortion =
    weather === 'rain' ? 0.0085 : weather === 'fog' ? 0.0035 : 0.0018;

  const fresnelBias = weather === 'rain' ? 0.12 : 0.04;
  const fresnelPower = weather === 'rain' ? 2.4 : 3.4;

  return {
    shouldRender: true,
    roadReflectivity: Math.min(0.92, baseRoad * nightBoost * s),
    waterReflectivity: Math.min(0.92, 0.78 * s),
    fresnelBias,
    fresnelPower,
    puddleCoverage,
    rippleDistortion,
  };
}

/**
 * Real-time horizontal Planar Reflection pass using a vertically mirrored virtual
 * camera and WebGL2 plane clipping at the asphalt surface.
 */
export class PlanarReflectionSystem {
  public readonly renderTarget: THREE.WebGLRenderTarget;
  public readonly roadMaterial: THREE.ShaderMaterial;
  public readonly waterMaterial: THREE.ShaderMaterial;

  private virtualCamera: THREE.PerspectiveCamera;
  private textureMatrix = new THREE.Matrix4();
  private biasMatrix = new THREE.Matrix4().set(
    0.5, 0, 0, 0.5,
    0, 0.5, 0, 0.5,
    0, 0, 0.5, 0.5,
    0, 0, 0, 1
  );
  private clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.045);

  private camPos = new THREE.Vector3();
  private camDir = new THREE.Vector3();
  private targetPos = new THREE.Vector3();
  private reflectPos = new THREE.Vector3();
  private reflectTarget = new THREE.Vector3();
  private planeY: number;

  constructor(
    width: number,
    height: number,
    waterNormalMap: THREE.Texture,
    planeY = 0.04,
    isSoftwareGl = false
  ) {
    this.planeY = planeY;
    this.clipPlane.set(new THREE.Vector3(0, 1, 0), -(planeY + 0.01));

    const rtW = Math.max(1, Math.floor(width * (isSoftwareGl ? 0.5 : 0.6)));
    const rtH = Math.max(1, Math.floor(height * (isSoftwareGl ? 0.5 : 0.6)));
    this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: isSoftwareGl ? THREE.UnsignedByteType : THREE.HalfFloatType,
      depthBuffer: true,
    });

    this.virtualCamera = new THREE.PerspectiveCamera();

    const makeShader = (isWater: boolean) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        uniforms: {
          tReflection: { value: this.renderTarget.texture },
          tNormal: { value: waterNormalMap },
          uTexMatrix: { value: this.textureMatrix },
          uTime: { value: 0 },
          uReflectivity: { value: isWater ? 0.78 : 0.14 },
          uFresnelBias: { value: isWater ? 0.14 : 0.05 },
          uFresnelPower: { value: isWater ? 2.6 : 3.4 },
          uPuddleCoverage: { value: 0.0 },
          uRippleStrength: { value: isWater ? 0.014 : 0.002 },
          uIsWater: { value: isWater ? 1.0 : 0.0 },
          uTint: { value: new THREE.Color(isWater ? '#94b8d4' : '#ffffff') },
        },
        vertexShader: `
          uniform mat4 uTexMatrix;
          varying vec4 vReflUv;
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vReflUv = uTexMatrix * wp;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D tReflection;
          uniform sampler2D tNormal;
          uniform float uTime;
          uniform float uReflectivity;
          uniform float uFresnelBias;
          uniform float uFresnelPower;
          uniform float uPuddleCoverage;
          uniform float uRippleStrength;
          uniform float uIsWater;
          uniform vec3 uTint;

          varying vec4 vReflUv;
          varying vec3 vWorldPos;

          // Lightweight world-space value noise for organic rain puddle islands
          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          void main() {
            vec2 projUv = vReflUv.xy / max(0.0001, vReflUv.w);

            // Animated ripple distortion from seamless waterNormal texture
            vec2 ripUv1 = vWorldPos.xz * (uIsWater > 0.5 ? 0.035 : 0.14) + vec2(uTime * 0.04, uTime * 0.025);
            vec2 ripUv2 = vWorldPos.xz * (uIsWater > 0.5 ? 0.052 : 0.21) - vec2(uTime * 0.03, -uTime * 0.04);
            vec2 n1 = texture2D(tNormal, ripUv1).xy * 2.0 - 1.0;
            vec2 n2 = texture2D(tNormal, ripUv2).xy * 2.0 - 1.0;
            vec2 ripple = (n1 + n2) * 0.5;

            float puddleMask = 1.0;
            if (uIsWater < 0.5) {
              // Blend organic FBM rain puddles across the asphalt track
              float pn = vnoise(vWorldPos.xz * 0.055) * 0.65 + vnoise(vWorldPos.xz * 0.14 + 7.3) * 0.35;
              float puddles = smoothstep(0.62 - uPuddleCoverage * 0.55, 0.85 - uPuddleCoverage * 0.35, pn);
              puddleMask = mix(0.28, 1.0, puddles * step(0.02, uPuddleCoverage));
            }

            // Puddles stay calmer & sharper than moving ripples
            float distScale = uIsWater > 0.5 ? 1.0 : mix(1.35, 0.65, puddleMask);
            vec2 uv = clamp(projUv + ripple * uRippleStrength * distScale, vec2(0.002), vec2(0.998));

            // 5-tap micro-softening on dry/rougher asphalt keeps reflections natural
            vec3 refl = texture2D(tReflection, uv).rgb;
            if (uIsWater < 0.5 && puddleMask < 0.85) {
              vec2 spread = vec2(0.0028, 0.0038) * (1.0 - puddleMask * 0.65);
              refl = refl * 0.44
                + texture2D(tReflection, clamp(uv + vec2(spread.x, 0.0), 0.002, 0.998)).rgb * 0.14
                + texture2D(tReflection, clamp(uv - vec2(spread.x, 0.0), 0.002, 0.998)).rgb * 0.14
                + texture2D(tReflection, clamp(uv + vec2(0.0, spread.y), 0.002, 0.998)).rgb * 0.14
                + texture2D(tReflection, clamp(uv - vec2(0.0, spread.y), 0.002, 0.998)).rgb * 0.14;
            }

            // Schlick Fresnel grazing-angle falloff so top-down road stays dark & textured
            vec3 viewDir = normalize(cameraPosition - vWorldPos);
            float ndotv = clamp(viewDir.y, 0.0, 1.0);
            float fresnel = clamp(uFresnelBias + (1.0 - uFresnelBias) * pow(1.0 - ndotv, uFresnelPower), 0.0, 1.0);

            float alpha = clamp(fresnel * uReflectivity * puddleMask, 0.0, 0.86);
            // Distance fade into atmospheric fog prevents horizon seams
            float camDist = length(cameraPosition - vWorldPos);
            float distFade = 1.0 - smoothstep(140.0, 420.0, camDist);
            alpha *= uIsWater > 0.5 ? mix(0.25, 1.0, distFade) : distFade;

            gl_FragColor = vec4(refl * uTint, alpha);
          }
        `,
      });

    this.roadMaterial = makeShader(false);
    this.waterMaterial = makeShader(true);
  }

  public setSize(width: number, height: number, isSoftwareGl = false): void {
    const scale = isSoftwareGl ? 0.5 : 0.6;
    this.renderTarget.setSize(
      Math.max(1, Math.floor(width * scale)),
      Math.max(1, Math.floor(height * scale))
    );
  }

  public updateParams(params: PlanarReflectionParams, timeSec: number): void {
    this.roadMaterial.uniforms.uTime.value = timeSec;
    this.roadMaterial.uniforms.uReflectivity.value = params.roadReflectivity;
    this.roadMaterial.uniforms.uFresnelBias.value = params.fresnelBias;
    this.roadMaterial.uniforms.uFresnelPower.value = params.fresnelPower;
    this.roadMaterial.uniforms.uPuddleCoverage.value = params.puddleCoverage;
    this.roadMaterial.uniforms.uRippleStrength.value = params.rippleDistortion;

    this.waterMaterial.uniforms.uTime.value = timeSec;
    this.waterMaterial.uniforms.uReflectivity.value = params.waterReflectivity;
  }

  /**
   * Renders the vertically mirrored reflection pass into renderTarget while
   * hiding self-overlay meshes and clipping geometry below the asphalt plane.
   */
  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hiddenMeshes: THREE.Object3D[]
  ): void {
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.camPos);
    camera.getWorldDirection(this.camDir);
    this.targetPos.copy(this.camPos).add(this.camDir);

    // Mirror camera position and forward target across y = planeY; keep up = +Y so X stays unflipped
    this.reflectPos.set(this.camPos.x, 2 * this.planeY - this.camPos.y, this.camPos.z);
    this.reflectTarget.set(this.targetPos.x, 2 * this.planeY - this.targetPos.y, this.targetPos.z);

    this.virtualCamera.fov = camera.fov;
    this.virtualCamera.aspect = camera.aspect;
    this.virtualCamera.near = camera.near;
    this.virtualCamera.far = camera.far;
    this.virtualCamera.position.copy(this.reflectPos);
    this.virtualCamera.up.set(0, 1, 0);
    this.virtualCamera.lookAt(this.reflectTarget);
    this.virtualCamera.updateMatrixWorld();
    this.virtualCamera.updateProjectionMatrix();

    // Build projective texture matrix mapping world coordinates directly into mirror UV space
    this.textureMatrix.copy(this.biasMatrix);
    this.textureMatrix.multiply(this.virtualCamera.projectionMatrix);
    this.textureMatrix.multiply(this.virtualCamera.matrixWorldInverse);
    this.roadMaterial.uniforms.uTexMatrix.value.copy(this.textureMatrix);
    this.waterMaterial.uniforms.uTexMatrix.value.copy(this.textureMatrix);

    // Save renderer state & hide self overlays to prevent recursive feedback
    const prevVisibility = hiddenMeshes.map((m) => m.visible);
    for (const m of hiddenMeshes) m.visible = false;

    const prevTarget = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevToneMapping = renderer.toneMapping;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;

    renderer.clippingPlanes = [this.clipPlane];
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, this.virtualCamera);

    // Restore state cleanly for main forward / bloom pass
    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevClip;
    renderer.toneMapping = prevToneMapping;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    for (let i = 0; i < hiddenMeshes.length; i++) {
      hiddenMeshes[i].visible = prevVisibility[i];
    }
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.roadMaterial.dispose();
    this.waterMaterial.dispose();
  }
}
