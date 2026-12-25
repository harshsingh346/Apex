import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  CameraMode,
  CAR_PRESETS,
  CarState,
  DEFAULT_VEHICLE_CONFIG,
  EnvironmentState,
  GameMode,
  GameScreen,
  HudSnapshot,
  InputState,
  LobbyPlayer,
  MinimapDot,
  NormalViewMode,
  RemoteCarSnapshot,
  TimePreset,
  VehicleConfig,
  WeatherType,
} from './types';
import { getCityTrack, getStartingGrid, projectOntoTrack, sampleTrackAtS, TrackData } from './track';
import { computeEnvironmentState, TIME_PRESET_HOURS } from './dayNight';
import {
  computeAiInput,
  createCarState,
  rankStandings,
  resolveCarCollision,
  respawnCarOnTrack,
  stepCarPhysics,
} from './physics';
import { createBillboardTexture, createTexturePack, ProceduralTexturePack } from './textures';
import {
  buildGrandstand,
  buildStartGantry,
  buildVehicleRig,
  CarMeshRig,
  ContactShadowEntry,
  NormalMaterialEntry,
} from './models';
import { attachInteriorMapping, INTERIOR_STYLES, InteriorMaterialController } from './interiorMapping';
import { CityIBLSystem, IblMode } from './ibl';
import { computeEmissiveLevels, EmissiveLevels } from './emissive';
import { computePlanarParams, PlanarReflectionParams, PlanarReflectionSystem } from './planarReflection';
import { computeGpuParticleParams, GpuParticleParams, GpuParticleSystem } from './gpuParticles';
import {
  ClearcoatMode,
  computeClearcoatParams,
  createClearcoatDropletNormalTexture,
} from './clearcoat';
import {
  computeVolumetricParams,
  VolumetricLightParams,
  VolumetricLightSystem,
} from './volumetricLight';
import { computeMotionBlurParams, createMotionBlurPass } from './motionBlur';
import { buildFractalTreeGeometries } from './fractalTree';
import { computeAdaptiveCamera } from './touchControls';
import { RaceAudioEngine } from './audio';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLocalRaceState: (snap: Omit<RemoteCarSnapshot, 'id' | 'timestamp'>) => void;
  onRaceFinished: (params: {
    mode: GameMode;
    position: number;
    finishTimeMs: number | null;
    bestLapMs: number | null;
    driftScore: number;
  }) => void;
  onPauseRequest: () => void;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();
const _color = new THREE.Color();

const AI_ROSTER: Array<{ name: string; policy: 'apex_racer' | 'overtaker' | 'smooth_cruiser'; vehicle: VehicleConfig }> = [
  {
    name: 'V. Rossi',
    policy: 'apex_racer',
    vehicle: {
      ...DEFAULT_VEHICLE_CONFIG,
      name: 'V. Rossi',
      body: 'apex_hyper',
      color: '#2563eb',
      finish: 'metallic',
      stripeColor: '#f8fafc',
      hasStripe: true,
      wheelStyle: 'turbine',
      wheelColor: '#cbd5e1',
      caliperColor: '#ef4444',
      spoiler: 'swan_neck',
      underglow: '#38bdf8',
      underglowEnabled: true,
      tuning: { engine: 58, tires: 62, aero: 60, brakes: 60 },
    },
  },
  {
    name: 'K. Sato',
    policy: 'overtaker',
    vehicle: {
      ...DEFAULT_VEHICLE_CONFIG,
      name: 'K. Sato',
      body: 'street_sedan',
      color: '#f59e0b',
      finish: 'pearl',
      stripeColor: '#111827',
      hasStripe: true,
      wheelStyle: 'mesh',
      wheelColor: '#1f2937',
      caliperColor: '#f59e0b',
      spoiler: 'gt_wing',
      underglow: '#f59e0b',
      underglowEnabled: false,
      tuning: { engine: 55, tires: 56, aero: 52, brakes: 58 },
    },
  },
  {
    name: 'M. Lindqvist',
    policy: 'smooth_cruiser',
    vehicle: {
      ...DEFAULT_VEHICLE_CONFIG,
      name: 'M. Lindqvist',
      body: 'rally_hatch',
      color: '#15803d',
      finish: 'gloss',
      stripeColor: '#f8fafc',
      hasStripe: false,
      wheelStyle: 'five_spoke',
      wheelColor: '#e2e8f0',
      caliperColor: '#dc2626',
      spoiler: 'lip',
      underglow: '#22c55e',
      underglowEnabled: false,
      tuning: { engine: 50, tires: 60, aero: 50, brakes: 55 },
    },
  },
];

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class ApexMetroEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private track: TrackData;
  private audio = new RaceAudioEngine();

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private skyMat: THREE.ShaderMaterial;
  private roadMat!: THREE.MeshStandardMaterial;
  private buildingMats: THREE.MeshStandardMaterial[] = [];
  private interiorControllers: InteriorMaterialController[] = [];
  private interiorEnabled = true;
  private interiorDepth = 1.2;
  private interiorOccupancy = 0.56;
  private lampBulbMat!: THREE.MeshStandardMaterial;
  private gantryLightMat!: THREE.MeshStandardMaterial;
  private worldNormalEntries: NormalMaterialEntry[] = [];
  private worldContactShadowMats: ContactShadowEntry[] = [];
  private contactShadowsEnabled = true;
  private contactShadowStrength = 1.0;
  private envAoFactor = 1.0;
  private ibl!: CityIBLSystem;
  private iblMode: IblMode = 'city';
  private iblIntensity = 1.0;
  private composer!: EffectComposer;
  private composerTarget!: THREE.WebGLRenderTarget;
  private bloomPass!: UnrealBloomPass;
  private motionBlurPass!: ReturnType<typeof createMotionBlurPass>;
  private motionBlurEnabled = true;
  private motionBlurStrength = 1.0;
  private motionBlurActive = false;
  private bloomEnabled = true;
  private bloomStrengthScale = 1.0;
  private bloomThreshold = 1.22;
  private bloomRadius = 0.3;
  private emissiveIntensity = 1.0;
  private emissivePulsePhase = 0;
  private latestEmissive!: EmissiveLevels;
  private beaconMat!: THREE.MeshStandardMaterial;
  private barrierReflectorMats: THREE.MeshStandardMaterial[] = [];
  private billboardMats: THREE.MeshStandardMaterial[] = [];
  private planar!: PlanarReflectionSystem;
  private planarEnabled = true;
  private planarIntensity = 1.0;
  private planarParams!: PlanarReflectionParams;
  private roadReflMesh!: THREE.Mesh;
  private waterReflMesh!: THREE.Mesh;
  private normalIntensity = 1.0;
  private normalViewMode: NormalViewMode = 'lit';
  private isRoadWet = false;
  private savedMeshMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private debugNormalMatCache = new Map<THREE.Material, THREE.MeshNormalMaterial>();
  private defaultNormalMat = new THREE.MeshNormalMaterial();

  private cars: CarState[] = [];
  private carRigs = new Map<string, CarMeshRig>();
  private remoteTargets = new Map<string, RemoteCarSnapshot>();

  // GPU weather & particle system
  private gpuParticles!: GpuParticleSystem;
  private gpuParticlesEnabled = true;
  private gpuParticleDensity = 1.0;
  private gpuParticleParams!: GpuParticleParams;
  private exhaustEmitAccum = 0;

  // Multi-layer automotive clearcoat & rain-droplet micro-normal
  private clearcoatMode: ClearcoatMode = 'factory';
  private clearcoatStrength = 1.0;
  private clearcoatRoughness = 0.04;
  private clearcoatDropletNormal!: THREE.CanvasTexture;

  // Volumetric light shafts (lamps, gantry, car headlights, low-sun god-rays)
  private volumetric!: VolumetricLightSystem;
  private volumetricEnabled = true;
  private volumetricIntensity = 1.0;
  private volumetricParams!: VolumetricLightParams;
  private carVolumetricCones = new Map<string, THREE.Group>();
  private fractalTreeDisposables: Array<{ dispose(): void }> = [];

  // Game state
  private screen: GameScreen = 'title';
  private mode: GameMode = 'circuit';
  private totalLaps = 3;
  private playerVehicle: VehicleConfig = DEFAULT_VEHICLE_CONFIG;
  private localPlayerId = 'local';
  private savedBestLapMs: number | null = null;

  private timeOfDay = TIME_PRESET_HOURS.sunset;
  private autoCycle = true;
  private weather: WeatherType = 'clear';
  private cameraMode: CameraMode = 'chase';
  private muted = false;

  private raceTimeMs = 0;
  private countdown = -1;
  private countdownTimer = 0;
  private countdownLastInt = 4;
  private lapBanner: string | null = null;
  private lapBannerTimer = 0;
  private topSpeedKmh = 0;
  private collisions = 0;
  private finishNotified = false;

  // Camera smoothing
  private camPos = new THREE.Vector3(0, 6, -24);
  private camLook = new THREE.Vector3(0, 1.5, 0);
  private camInit = false;
  private shakeTrauma = 0;
  private orbitAngle = 0.55;
  private garageOrbitAngle = 0.65;
  private garageDragActive = false;
  private garageLastX = 0;

  // Inputs
  private keys = new Set<string>();
  private touchInput: Partial<InputState> = {};

  // Loop management
  private frameId = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private netEmitAccum = 0;
  private frameCounter = 0;
  private isMobileGpu = false;
  private lastSyncedAoFactor = -1;
  private lastAppliedFov = -1;
  private disposed = false;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialVehicle: VehicleConfig,
    savedBestLapMs: number | null,
    muted: boolean,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.playerVehicle = { ...initialVehicle, tuning: { ...initialVehicle.tuning } };
    this.savedBestLapMs = savedBestLapMs;
    this.muted = muted;
    this.audio.setMuted(muted);

    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobileGpu =
      !this.isSoftwareGl &&
      (window.matchMedia?.('(pointer: coarse)').matches === true ||
        ((navigator.maxTouchPoints ?? 0) > 0 && window.innerWidth <= 1024));
    this.track = getCityTrack();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobileGpu,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const maxDpr = this.isSoftwareGl ? 1 : this.isMobileGpu ? 1.25 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = this.isMobileGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.domElement.setAttribute('data-testid', 'race-canvas');
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x805752, 0.0024);
    this.scene.fog = this.fog;

    // Dynamic procedural HDR city IBL reflections synced to sky, sun, skyline, lamps & weather
    this.ibl = new CityIBLSystem(this.renderer);
    this.clearcoatDropletNormal = createClearcoatDropletNormalTexture(256);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.35, 950);

    // Linear HDR Bloom pipeline (disable FP16 MSAA resolve blit for smooth frame rates across mobile & desktop)
    const hdrType = this.renderer.capabilities.isWebGL2
      ? THREE.HalfFloatType
      : THREE.UnsignedByteType;
    this.composerTarget = new THREE.WebGLRenderTarget(width, height, {
      type: hdrType,
      samples: 0,
    });
    this.composer = new EffectComposer(this.renderer, this.composerTarget);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const bloomScale = this.isMobileGpu ? 0.35 : 0.45;
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * bloomScale)), Math.max(1, Math.floor(height * bloomScale))),
      0.26,
      0.3,
      1.22
    );
    this.composer.addPass(this.bloomPass);
    this.motionBlurPass = createMotionBlurPass();
    this.composer.addPass(this.motionBlurPass);
    this.composer.addPass(new OutputPass());

    // Custom sky dome gradient shader with matching sun/moon disc & Mie scattering halo
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#1c2b52') },
        horizonColor: { value: new THREE.Color('#e07a52') },
        bottomColor: { value: new THREE.Color('#242029') },
        sunColor: { value: new THREE.Color('#ffaa6b') },
        sunDir: { value: new THREE.Vector3(0.5, 0.35, 0.75).normalize() },
        sunDiscStrength: { value: 1.0 },
        sunCloudSoftness: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        uniform float sunDiscStrength;
        uniform float sunCloudSoftness;
        varying vec3 vWorldPos;
        void main() {
          vec3 d = normalize(vWorldPos);
          float h = d.y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
            : mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.45));
          if (h > -0.05) {
            float sunCos = max(dot(d, normalize(sunDir)), 0.0);
            float halo = pow(sunCos, mix(14.0, 4.5, sunCloudSoftness)) * (0.28 + 0.14 * sunDiscStrength);
            float disc = smoothstep(0.9965, 0.9992, sunCos) * (1.0 - sunCloudSoftness * 0.85) * sunDiscStrength;
            col += sunColor * (halo + disc * 1.45);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(780, 24, 16), this.skyMat);
    this.scene.add(skyDome);

    // Balanced lighting rig (1 shadow-casting directional key + hemisphere fill)
    this.sunLight = new THREE.DirectionalLight(0xff8a4d, 1.9);
    this.sunLight.position.set(120, 90, 60);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      const shadowSize = this.isMobileGpu ? 512 : 1024;
      this.sunLight.shadow.mapSize.width = shadowSize;
      this.sunLight.shadow.mapSize.height = shadowSize;
      const d = 65;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 360;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x636d99, 0x322929, 0.85);
    this.scene.add(this.hemiLight);

    // Procedural PBR textures & real-time planar reflections
    this.textures = createTexturePack(this.isMobileGpu ? 2 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy()));
    this.planar = new PlanarReflectionSystem(width, height, this.textures.waterNormal, 0.04, this.isSoftwareGl, this.isMobileGpu);

    // Build city world, track, rain, and pooled particles
    this.buildWorld();
    this.buildWeatherAndParticles();
    this.applyEnvironment(0);

    // Spawn initial title showcase lineup
    this.setupSoloRace('circuit', false);

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event bindings
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Start render loop
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private buildWorld(): void {
    const t = this.track;

    // 1. Expansive urban ground plane beyond playable track
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.cityGroundAlbedo,
      normalMap: this.textures.cityGroundNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.04,
    });
    this.worldNormalEntries.push({ mat: groundMat, baseScaleX: 0.85, baseScaleY: 0.85 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(120, 0, -10);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Subtle waterfront bay area on the far east side with animated ripple normal map
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f324d,
      normalMap: this.textures.waterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.14,
      metalness: 0.65,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
    });
    this.worldNormalEntries.push({ mat: waterMat, baseScaleX: 0.55, baseScaleY: 0.55 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(520, 720), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(540, 0.015, 60);
    this.scene.add(water);

    this.waterReflMesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 720), this.planar.waterMaterial);
    this.waterReflMesh.rotation.x = -Math.PI / 2;
    this.waterReflMesh.position.set(540, 0.018, 60);
    this.scene.add(this.waterReflMesh);

    // 2. Closed-loop asphalt ribbon mesh along track samples
    const n = t.samples.length;
    const roadPositions: number[] = [];
    const roadNormals: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];

    const curbPositions: number[] = [];
    const curbUvs: number[] = [];
    const curbIndices: number[] = [];

    const barPositions: number[] = [];
    const barUvs: number[] = [];
    const barIndices: number[] = [];
    const barNormals: number[] = [];

    const curbAoPositions: number[] = [];
    const curbAoUvs: number[] = [];
    const curbAoIndices: number[] = [];

    const barAoPositions: number[] = [];
    const barAoUvs: number[] = [];
    const barAoIndices: number[] = [];

    const pushQuadIndices = (arr: number[], base: number) => {
      arr.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    };

    const roadY = 0.04;
    const curbY = 0.07;

    for (let i = 0; i <= n; i++) {
      const sm = t.samples[i % n];
      const vCoord = i === n ? t.length / 26 : sm.s / 26;
      const hw = sm.halfWidth;

      // Left / Right road edge
      const lx = sm.x - sm.nx * hw;
      const lz = sm.z - sm.nz * hw;
      const rx = sm.x + sm.nx * hw;
      const rz = sm.z + sm.nz * hw;

      roadPositions.push(lx, roadY, lz, rx, roadY, rz);
      roadNormals.push(0, 1, 0, 0, 1, 0);
      roadUvs.push(0, vCoord, 1, vCoord);

      if (i < n) {
        pushQuadIndices(roadIndices, i * 2);
      }

      // Curbs (left & right rumble strips)
      const cWidth = 1.15;
      const clOutX = sm.x - sm.nx * (hw + cWidth);
      const clOutZ = sm.z - sm.nz * (hw + cWidth);
      const crOutX = sm.x + sm.nx * (hw + cWidth);
      const crOutZ = sm.z + sm.nz * (hw + cWidth);

      const cV = i === n ? t.length / 5.2 : sm.s / 5.2;
      curbPositions.push(
        clOutX, curbY, clOutZ,
        lx, curbY, lz,
        rx, curbY, rz,
        crOutX, curbY, crOutZ
      );
      curbUvs.push(0, cV, 1, cV, 0, cV, 1, cV);

      if (i < n) {
        const b = i * 4;
        curbIndices.push(b, b + 1, b + 4, b + 1, b + 5, b + 4);
        curbIndices.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
      }

      // Concrete safety barrier walls flanking outside of curbs
      const bw = hw + cWidth + 0.55;
      const bh = 1.05;
      const blx = sm.x - sm.nx * bw;
      const blz = sm.z - sm.nz * bw;
      const brx = sm.x + sm.nx * bw;
      const brz = sm.z + sm.nz * bw;

      const barU = i === n ? t.length / 10 : sm.s / 10;
      barPositions.push(
        blx, 0, blz,
        blx, bh, blz,
        brx, 0, brz,
        brx, bh, brz
      );
      barUvs.push(
        barU, 0,
        barU, 1,
        barU, 0,
        barU, 1
      );
      barNormals.push(
        sm.nx, 0.15, sm.nz,
        sm.nx, 0.15, sm.nz,
        -sm.nx, 0.15, -sm.nz,
        -sm.nx, 0.15, -sm.nz
      );

      if (i < n) {
        const b = i * 4;
        barIndices.push(b, b + 4, b + 1, b + 1, b + 4, b + 5);
        barIndices.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
      }

      // Contact AO gutter strip along curb-to-road seam
      const aoV = i === n ? t.length / 12 : sm.s / 12;
      const curbAoW = 0.95;
      const curbAoY = 0.045;
      curbAoPositions.push(
        lx, curbAoY, lz,
        lx + sm.nx * curbAoW, curbAoY, lz + sm.nz * curbAoW,
        rx, curbAoY, rz,
        rx - sm.nx * curbAoW, curbAoY, rz - sm.nz * curbAoW
      );
      curbAoUvs.push(0, aoV, 1, aoV, 0, aoV, 1, aoV);
      if (i < n) {
        const b = i * 4;
        curbAoIndices.push(b, b + 1, b + 4, b + 1, b + 5, b + 4);
        curbAoIndices.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
      }

      // Contact AO strip hugging barrier base across curb toward road
      const barAoW = 1.35;
      const barAoY = 0.073;
      const blAoInX = sm.x - sm.nx * (bw - barAoW);
      const blAoInZ = sm.z - sm.nz * (bw - barAoW);
      const brAoInX = sm.x + sm.nx * (bw - barAoW);
      const brAoInZ = sm.z + sm.nz * (bw - barAoW);
      barAoPositions.push(
        blx, barAoY, blz,
        blAoInX, barAoY, blAoInZ,
        brx, barAoY, brz,
        brAoInX, barAoY, brAoInZ
      );
      barAoUvs.push(0, aoV, 1, aoV, 0, aoV, 1, aoV);
      if (i < n) {
        const b = i * 4;
        barAoIndices.push(b, b + 1, b + 4, b + 1, b + 5, b + 4);
        barAoIndices.push(b + 2, b + 3, b + 6, b + 3, b + 7, b + 6);
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    roadGeo.computeTangents();

    this.roadMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.roadAlbedo,
      normalMap: this.textures.roadNormal,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: this.textures.roadRoughness,
      roughness: 0.95,
      metalness: 0.04,
      envMapIntensity: 0.18,
      side: THREE.DoubleSide,
    });
    const roadMesh = new THREE.Mesh(roadGeo, this.roadMat);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);

    // Coplanar wet/dry asphalt planar reflection overlay (above road 0.04, below contact AO 0.044)
    const roadReflGeo = roadGeo.clone();
    roadReflGeo.translate(0, 0.002, 0);
    this.roadReflMesh = new THREE.Mesh(roadReflGeo, this.planar.roadMaterial);
    this.scene.add(this.roadReflMesh);

    const curbGeo = new THREE.BufferGeometry();
    curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbPositions, 3));
    curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
    curbGeo.setIndex(curbIndices);
    curbGeo.computeVertexNormals();
    curbGeo.computeTangents();
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.curbAlbedo,
      normalMap: this.textures.curbNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.78,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });
    this.worldNormalEntries.push({ mat: curbMat, baseScaleX: 0.95, baseScaleY: 0.95 });
    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;
    this.scene.add(curbMesh);

    const barGeo = new THREE.BufferGeometry();
    barGeo.setAttribute('position', new THREE.Float32BufferAttribute(barPositions, 3));
    barGeo.setAttribute('normal', new THREE.Float32BufferAttribute(barNormals, 3));
    barGeo.setAttribute('uv', new THREE.Float32BufferAttribute(barUvs, 2));
    barGeo.setIndex(barIndices);
    barGeo.computeTangents();
    const barMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.barrierAlbedo,
      normalMap: this.textures.barrierNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.85,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });
    this.worldNormalEntries.push({ mat: barMat, baseScaleX: 0.9, baseScaleY: 0.9 });
    this.scene.add(new THREE.Mesh(barGeo, barMat));

    const curbAoGeo = new THREE.BufferGeometry();
    curbAoGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbAoPositions, 3));
    curbAoGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbAoUvs, 2));
    curbAoGeo.setIndex(curbAoIndices);
    const curbAoMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadowStrip,
      transparent: true,
      depthWrite: false,
      opacity: 0.48,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      side: THREE.DoubleSide,
    });
    this.worldContactShadowMats.push({ mat: curbAoMat, baseOpacity: 0.48 });
    this.scene.add(new THREE.Mesh(curbAoGeo, curbAoMat));

    const barAoGeo = new THREE.BufferGeometry();
    barAoGeo.setAttribute('position', new THREE.Float32BufferAttribute(barAoPositions, 3));
    barAoGeo.setAttribute('uv', new THREE.Float32BufferAttribute(barAoUvs, 2));
    barAoGeo.setIndex(barAoIndices);
    const barAoMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadowStrip,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      side: THREE.DoubleSide,
    });
    this.worldContactShadowMats.push({ mat: barAoMat, baseOpacity: 0.58 });
    this.scene.add(new THREE.Mesh(barAoGeo, barAoMat));

    // Rhythmic emissive safety LED reflector dashes hugging top of track barriers
    const leftRefMat = new THREE.MeshStandardMaterial({
      color: 0x452b0e,
      emissive: 0xffa833,
      emissiveIntensity: 1.2,
      roughness: 0.16,
      metalness: 0.25,
    });
    const rightRefMat = new THREE.MeshStandardMaterial({
      color: 0x4a1212,
      emissive: 0xff3b30,
      emissiveIntensity: 1.2,
      roughness: 0.16,
      metalness: 0.25,
    });
    this.barrierReflectorMats = [leftRefMat, rightRefMat];
    const refStep = Math.max(3, Math.floor(n / 64));
    const leftMatrices: THREE.Matrix4[] = [];
    const rightMatrices: THREE.Matrix4[] = [];
    for (let i = 0; i < n; i += refStep) {
      const sm = t.samples[i];
      const bw = sm.halfWidth + 1.15 + 0.42;
      const yaw = Math.atan2(sm.tx, sm.tz);
      _euler.set(0, yaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(1, 1, 1);

      _vecA.set(sm.x - sm.nx * bw, 0.86, sm.z - sm.nz * bw);
      _mat4.compose(_vecA, _quat, _scale);
      leftMatrices.push(_mat4.clone());

      _vecA.set(sm.x + sm.nx * bw, 0.86, sm.z + sm.nz * bw);
      _mat4.compose(_vecA, _quat, _scale);
      rightMatrices.push(_mat4.clone());
    }
    const refGeo = new THREE.BoxGeometry(0.11, 0.16, 0.92);
    const leftRefInst = new THREE.InstancedMesh(refGeo, leftRefMat, leftMatrices.length);
    const rightRefInst = new THREE.InstancedMesh(refGeo, rightRefMat, rightMatrices.length);
    for (let i = 0; i < leftMatrices.length; i++) leftRefInst.setMatrixAt(i, leftMatrices[i]);
    for (let i = 0; i < rightMatrices.length; i++) rightRefInst.setMatrixAt(i, rightMatrices[i]);
    leftRefInst.computeBoundingSphere();
    rightRefInst.computeBoundingSphere();
    this.scene.add(leftRefInst, rightRefInst);

    // 3. Start / Finish checkered strip & gantry + grandstand
    const sfSample = sampleTrackAtS(t, 0);
    const sfHeading = Math.atan2(sfSample.tx, sfSample.tz);
    const sfMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.startLineAlbedo,
      normalMap: this.textures.startLineNormal,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.worldNormalEntries.push({ mat: sfMat, baseScaleX: 0.65, baseScaleY: 0.65 });
    const sfStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(sfSample.halfWidth * 2, 4.6),
      sfMat
    );
    sfStrip.rotation.x = -Math.PI / 2;
    sfStrip.rotation.z = -sfHeading;
    sfStrip.position.set(sfSample.x, roadY + 0.025, sfSample.z);
    this.scene.add(sfStrip);

    const {
      group: gantry,
      lightMat: gantryLightMat,
      normalEntries: gantryNormals,
      contactShadowMats: gantryAo,
    } = buildStartGantry(
      sfSample.halfWidth,
      this.textures.panelNormal,
      this.textures.contactShadowBox
    );
    gantry.position.set(sfSample.x, 0, sfSample.z);
    gantry.rotation.y = sfHeading;
    this.gantryLightMat = gantryLightMat;
    this.worldNormalEntries.push(...gantryNormals);
    this.worldContactShadowMats.push(...gantryAo);
    this.scene.add(gantry);

    const {
      group: stand,
      normalEntries: standNormals,
      contactShadowMats: standAo,
    } = buildGrandstand(
      this.textures.panelNormal,
      this.textures.barrierNormal,
      this.textures.contactShadowBox
    );
    stand.position.set(sfSample.x + sfSample.nx * (sfSample.halfWidth + 13), 0, sfSample.z + sfSample.nz * (sfSample.halfWidth + 13));
    stand.rotation.y = sfHeading;
    this.worldNormalEntries.push(...standNormals);
    this.worldContactShadowMats.push(...standAo);
    this.scene.add(stand);

    // 4. City Buildings (grouped materials so window emissive toggles efficiently)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.glassFacadeAlbedo,
      normalMap: this.textures.glassFacadeNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.textures.glassFacadeRoughness,
      metalnessMap: this.textures.glassFacadeMetalness,
      emissive: 0xfff0d1,
      emissiveMap: this.textures.glassFacadeEmissive,
      emissiveIntensity: 0.4,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: 1.15,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.concreteFacadeAlbedo,
      normalMap: this.textures.concreteFacadeNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: this.textures.concreteFacadeRoughness,
      emissive: 0xffdfab,
      emissiveMap: this.textures.concreteFacadeEmissive,
      emissiveIntensity: 0.35,
      roughness: 1.0,
      metalness: 0.08,
    });
    const midriseMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.midriseFacadeAlbedo,
      normalMap: this.textures.midriseFacadeNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: this.textures.midriseFacadeRoughness,
      emissive: 0xffd599,
      emissiveMap: this.textures.midriseFacadeEmissive,
      emissiveIntensity: 0.35,
      roughness: 1.0,
      metalness: 0.08,
    });
    const roofCapMat = new THREE.MeshStandardMaterial({
      color: 0x1e2530,
      normalMap: this.textures.panelNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.68,
      metalness: 0.32,
    });
    this.worldNormalEntries.push(
      { mat: glassMat, baseScaleX: 0.95, baseScaleY: 0.95 },
      { mat: concreteMat, baseScaleX: 0.95, baseScaleY: 0.95 },
      { mat: midriseMat, baseScaleX: 0.9, baseScaleY: 0.9 },
      { mat: roofCapMat, baseScaleX: 0.75, baseScaleY: 0.75 }
    );
    this.interiorControllers = [
      attachInteriorMapping(glassMat, INTERIOR_STYLES.glass),
      attachInteriorMapping(concreteMat, INTERIOR_STYLES.concrete),
      attachInteriorMapping(midriseMat, INTERIOR_STYLES.midrise),
    ];
    this.syncInteriorUniforms();
    this.buildingMats = [glassMat, concreteMat, midriseMat];

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const beaconGeo = new THREE.BoxGeometry(1.05, 1.05, 1.05);
    this.beaconMat = new THREE.MeshStandardMaterial({
      color: 0x5f1111,
      emissive: 0xff2b2b,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });
    const beaconMat = this.beaconMat;

    const aoQuadGeo = new THREE.PlaneGeometry(1, 1);
    aoQuadGeo.rotateX(-Math.PI / 2);
    const bldgAoMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadowBox,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.worldContactShadowMats.push({ mat: bldgAoMat, baseOpacity: 0.62 });
    const bldgAoInst = new THREE.InstancedMesh(aoQuadGeo, bldgAoMat, t.buildings.length);

    for (let bi = 0; bi < t.buildings.length; bi++) {
      const b = t.buildings[bi];
      const mat = b.style === 'glass' || b.style === 'tower' ? glassMat : b.style === 'concrete' ? concreteMat : midriseMat;
      const mesh = new THREE.Mesh(unitBox, mat);
      mesh.scale.set(b.width, b.height, b.depth);
      mesh.position.set(b.x, b.height * 0.5, b.z);
      mesh.rotation.y = b.rotation;
      mesh.castShadow = !this.isSoftwareGl && b.height < 90;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      // Grounded building base contact AO skirt
      _euler.set(0, b.rotation, 0);
      _quat.setFromEuler(_euler);
      _vecA.set(b.x, 0.022, b.z);
      _scale.set(b.width + 6.5, 1, b.depth + 6.5);
      _mat4.compose(_vecA, _quat, _scale);
      bldgAoInst.setMatrixAt(bi, _mat4);

      // Stepped architectural crown / rooftop penthouse for richer skyline silhouette
      const crown = new THREE.Mesh(unitBox, roofCapMat);
      crown.scale.set(b.width * 0.72, 2.2, b.depth * 0.72);
      crown.position.set(b.x, b.height + 1.1, b.z);
      crown.rotation.y = b.rotation;
      this.scene.add(crown);

      if (b.height > 72) {
        const spire = new THREE.Mesh(unitBox, roofCapMat);
        spire.scale.set(0.45, 14, 0.45);
        spire.position.set(b.x, b.height + 9, b.z);
        this.scene.add(spire);
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(b.x, b.height + 16.2, b.z);
        this.scene.add(beacon);
      }
    }
    bldgAoInst.computeBoundingSphere();
    this.scene.add(bldgAoInst);

    // 5. Instanced Street Lamps
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.75 });
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff7dc,
      emissive: 0xffd27d,
      emissiveIntensity: 0.8,
      roughness: 0.15,
    });
    const lampCount = t.lamps.length;
    const poleInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 6.8, 0.22), poleMat, lampCount);
    const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.18, 2.4), poleMat, lampCount);
    const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.16, 0.85), this.lampBulbMat, lampCount);

    const lampAoMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.worldContactShadowMats.push({ mat: lampAoMat, baseOpacity: 0.58 });
    const lampAoInst = new THREE.InstancedMesh(aoQuadGeo, lampAoMat, lampCount);

    for (let i = 0; i < lampCount; i++) {
      const l = t.lamps[i];
      _euler.set(0, l.rotation, 0);
      _quat.setFromEuler(_euler);

      _vecA.set(l.x, 3.4, l.z);
      _scale.set(1, 1, 1);
      _mat4.compose(_vecA, _quat, _scale);
      poleInst.setMatrixAt(i, _mat4);

      const armOffX = Math.sin(l.rotation) * 1.1;
      const armOffZ = Math.cos(l.rotation) * 1.1;
      _vecA.set(l.x + armOffX, 6.8, l.z + armOffZ);
      _mat4.compose(_vecA, _quat, _scale);
      armInst.setMatrixAt(i, _mat4);

      _vecA.set(l.x + armOffX * 1.85, 6.62, l.z + armOffZ * 1.85);
      _mat4.compose(_vecA, _quat, _scale);
      bulbInst.setMatrixAt(i, _mat4);

      _vecA.set(l.x, 0.029, l.z);
      _scale.set(1.85, 1, 1.85);
      _mat4.compose(_vecA, _quat, _scale);
      lampAoInst.setMatrixAt(i, _mat4);
    }
    poleInst.computeBoundingSphere();
    armInst.computeBoundingSphere();
    bulbInst.computeBoundingSphere();
    lampAoInst.computeBoundingSphere();
    this.scene.add(poleInst, armInst, bulbInst, lampAoInst);

    // 5b. Volumetric light shafts (instanced streetlamp cones + gantry + god-rays)
    this.volumetric = new VolumetricLightSystem(
      t.lamps,
      sfSample.x,
      sfSample.z,
      sfHeading,
      sfSample.halfWidth
    );
    this.scene.add(this.volumetric.group);

    // 6. Instanced Procedural Recursive Fractal Trees (3 species variants: oak, elm, birch)
    const treeCount = t.trees.length;
    if (treeCount > 0) {
      const buckets: Array<typeof t.trees> = [[], [], []];
      for (let i = 0; i < treeCount; i++) {
        const tr = t.trees[i];
        const v = ((tr.variant % 3) + 3) % 3;
        buckets[v].push(tr);
      }

      const barkMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0,
      });
      const foliageMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });
      this.fractalTreeDisposables.push(barkMat, foliageMat);

      const treeAoMat = new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.58,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      this.worldContactShadowMats.push({ mat: treeAoMat, baseOpacity: 0.58 });
      const treeAoInst = new THREE.InstancedMesh(aoQuadGeo, treeAoMat, treeCount);
      this.fractalTreeDisposables.push(treeAoMat);

      // Subtle per-instance multiplicative tints over vertex-colored species palettes
      const barkTints = [0xffffff, 0xf2eae2, 0xe8e0d8, 0xfff5eb];
      const leafTints = [0xffffff, 0xdff5dc, 0xf2f0cf, 0xcce8d6, 0xffe9c2];
      let aoIdx = 0;

      for (let v = 0; v < 3; v++) {
        const list = buckets[v];
        if (list.length === 0) continue;

        const built = buildFractalTreeGeometries(v);
        this.fractalTreeDisposables.push(built.barkGeo, built.foliageGeo);

        const barkInst = new THREE.InstancedMesh(built.barkGeo, barkMat, list.length);
        const foliageInst = new THREE.InstancedMesh(built.foliageGeo, foliageMat, list.length);

        for (let i = 0; i < list.length; i++) {
          const tr = list[i];
          const yaw = (aoIdx * 2.39996 + v * 0.95) % (Math.PI * 2);
          // Slight natural vertical/radial variance so same-species trees read unique
          const stretchY = tr.scale * (0.94 + ((aoIdx * 17) % 10) * 0.015);
          const stretchXZ = tr.scale * (0.92 + ((aoIdx * 13) % 9) * 0.02);

          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _vecA.set(tr.x, 0, tr.z);
          _scale.set(stretchXZ, stretchY, stretchXZ);
          _mat4.compose(_vecA, _quat, _scale);
          barkInst.setMatrixAt(i, _mat4);
          foliageInst.setMatrixAt(i, _mat4);

          _color.setHex(barkTints[(aoIdx + v) % barkTints.length]);
          barkInst.setColorAt(i, _color);

          // Occasional warm golden-olive accent on oak/elm while keeping metro lush green
          const tintIdx = v === 2 ? (aoIdx % 3) : (aoIdx * 3 + v) % leafTints.length;
          _color.setHex(leafTints[tintIdx]);
          foliageInst.setColorAt(i, _color);

          _vecA.set(tr.x, 0.026, tr.z);
          const aoRadius = stretchXZ * Math.max(4.4, built.skeleton.crownRadius * 2.1);
          _scale.set(aoRadius, 1, aoRadius);
          _mat4.compose(_vecA, _quat, _scale);
          treeAoInst.setMatrixAt(aoIdx, _mat4);
          aoIdx++;
        }

        barkInst.computeBoundingSphere();
        foliageInst.computeBoundingSphere();
        if (barkInst.instanceColor) barkInst.instanceColor.needsUpdate = true;
        if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
        this.scene.add(barkInst, foliageInst);
      }

      treeAoInst.computeBoundingSphere();
      this.scene.add(treeAoInst);
    }

    // 7. Trackside Billboards
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.7 });
    for (const bb of t.billboards) {
      const group = new THREE.Group();
      const postGeo = new THREE.CylinderGeometry(0.22, 0.26, 6.2, 8);
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(s * (bb.width * 0.36), 3.1, 0);
        group.add(post);
      }
      const tex = createBillboardTexture(bb.title, bb.subtitle, bb.color);
      const panelMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      });
      this.billboardMats.push(panelMat);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(bb.width, bb.height, 0.35), [
        postMat, postMat, postMat, postMat, panelMat, panelMat,
      ]);
      panel.position.set(0, 6.2, 0);
      group.add(panel);
      group.position.set(bb.x, 0, bb.z);
      group.rotation.y = bb.rotation;
      this.scene.add(group);
    }
  }

  private buildWeatherAndParticles(): void {
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.gpuParticles = new GpuParticleSystem(this.renderer.getPixelRatio());
    this.gpuParticles.setViewportHeight(h, this.renderer.getPixelRatio());
    this.scene.add(this.gpuParticles.group);
  }

  private emitCarAmbientExhaust(dt: number, env: EnvironmentState): void {
    if (!this.gpuParticlesEnabled || this.gpuParticleDensity <= 0.01) return;
    this.exhaustEmitAccum += dt;
    const rate = 0.095 / Math.max(0.45, Math.min(1.6, this.gpuParticleDensity));
    if (this.exhaustEmitAccum < rate) return;
    this.exhaustEmitAccum = 0;

    const smokeShade = env.lampFactor > 0.6 ? 0.52 : 0.78;
    for (const car of this.cars) {
      if (this.screen === 'garage' && !car.isPlayer) continue;
      const sinH = Math.sin(car.heading);
      const cosH = Math.cos(car.heading);
      const backX = car.x - sinH * 2.28;
      const backZ = car.z - cosH * 2.28;

      for (const side of [-0.38, 0.38]) {
        const ex = backX + cosH * side;
        const ez = backZ - sinH * side;

        if (car.isBoosting) {
          this.gpuParticles.emit(
            'nitro',
            ex,
            0.39,
            ez,
            -sinH * (7 + Math.random() * 5) + (Math.random() - 0.5) * 1.4,
            0.25 + (Math.random() - 0.5) * 0.6,
            -cosH * (7 + Math.random() * 5) + (Math.random() - 0.5) * 1.4,
            0.22 + Math.random() * 0.14,
            0.22 + Math.random() * 0.12,
            0.55,
            1.65,
            2.85
          );
        } else {
          // Gentle warm exhaust vapor wisps curling out even at idle / garage
          this.gpuParticles.emit(
            'exhaust',
            ex,
            0.39,
            ez,
            -sinH * (1.2 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.45,
            0.55 + Math.random() * 0.45,
            -cosH * (1.2 + Math.random() * 0.8) + (Math.random() - 0.5) * 0.45,
            0.34 + Math.random() * 0.16,
            0.78 + Math.random() * 0.45,
            smokeShade,
            smokeShade + 0.03,
            smokeShade + 0.08
          );
        }
      }
    }
  }

  private clearCars(): void {
    for (const rig of this.carRigs.values()) {
      rig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          this.savedMeshMaterials.delete(obj);
        }
      });
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.carRigs.clear();
    this.carVolumetricCones.clear();
    this.cars = [];
    this.remoteTargets.clear();
  }

  private addCarMesh(car: CarState): CarMeshRig {
    const rig = buildVehicleRig(
      car.vehicle,
      this.textures.contactShadow,
      car.isPlayer,
      {
        carbonAlbedo: this.textures.carbonAlbedo,
        carbonNormal: this.textures.carbonNormal,
        carbonRoughness: this.textures.carbonRoughness,
        tireNormal: this.textures.tireNormal,
        paintFlakeNormal: this.textures.paintFlakeNormal,
        brushedMetalNormal: this.textures.brushedMetalNormal,
      },
      {
        body: this.textures.contactShadowBody,
        wheel: this.textures.contactShadowWheel,
      }
    );
    rig.root.position.set(car.x, car.y, car.z);
    rig.root.rotation.y = car.heading;
    const preset = CAR_PRESETS[car.vehicle.body];
    const cones = this.volumetric.createHeadlightCones(preset.length * 0.5);
    rig.root.add(cones);
    this.carVolumetricCones.set(car.id, cones);
    this.scene.add(rig.root);
    this.carRigs.set(car.id, rig);
    this.applyNormalScaleToRig(rig);
    const factor = (this.contactShadowsEnabled ? this.contactShadowStrength : 0) * this.envAoFactor;
    for (const entry of rig.contactShadowMats) {
      entry.mat.opacity = Math.min(1, entry.baseOpacity * factor);
      entry.mat.visible = factor > 0.01;
    }
    if (this.normalViewMode === 'normals') {
      this.applyNormalDebugToRoot(rig.root);
    }
    return rig;
  }

  public setupSoloRace(mode: GameMode, startCountdown: boolean): void {
    this.clearCars();
    this.mode = mode;
    this.totalLaps = mode === 'circuit' ? 3 : mode === 'time_trial' ? 3 : 99;
    this.raceTimeMs = 0;
    this.topSpeedKmh = 0;
    this.collisions = 0;
    this.finishNotified = false;
    this.lapBanner = null;
    this.lapBannerTimer = 0;
    this.camInit = false;

    const slots = getStartingGrid(this.track, mode === 'circuit' ? 4 : 1);
    const pSlot = slots[0];
    const pProj = projectOntoTrack(this.track, pSlot.x, pSlot.z);

    const playerCar = createCarState({
      id: 'local',
      name: this.playerVehicle.name || 'You',
      isPlayer: true,
      vehicle: this.playerVehicle,
      x: pSlot.x,
      z: pSlot.z,
      heading: pSlot.heading,
      s: pSlot.s,
      offset: pSlot.offset,
      trackIndex: pProj.index,
    });
    this.cars.push(playerCar);
    this.addCarMesh(playerCar);

    if (mode === 'circuit') {
      for (let i = 0; i < AI_ROSTER.length; i++) {
        const ai = AI_ROSTER[i];
        const s = slots[i + 1];
        const proj = projectOntoTrack(this.track, s.x, s.z);
        const aiCar = createCarState({
          id: `ai_${i}`,
          name: ai.name,
          isPlayer: false,
          aiPolicy: ai.policy,
          vehicle: ai.vehicle,
          x: s.x,
          z: s.z,
          heading: s.heading,
          s: s.s,
          offset: s.offset,
          trackIndex: proj.index,
        });
        this.cars.push(aiCar);
        this.addCarMesh(aiCar);
      }
    }

    if (startCountdown && mode !== 'free_roam') {
      this.countdown = 3;
      this.countdownTimer = 3.0;
      this.countdownLastInt = 4;
    } else {
      this.countdown = -1;
      this.countdownTimer = 0;
    }
    this.emitHud(true);
  }

  public setupMultiplayerRace(
    localPlayerId: string,
    players: LobbyPlayer[],
    laps: number,
    weather: WeatherType,
    timePreset: TimePreset,
    autoCycle: boolean
  ): void {
    this.clearCars();
    this.localPlayerId = localPlayerId;
    this.mode = 'multiplayer';
    this.totalLaps = laps;
    this.weather = weather;
    this.timeOfDay = TIME_PRESET_HOURS[timePreset];
    this.autoCycle = autoCycle;
    this.raceTimeMs = 0;
    this.topSpeedKmh = 0;
    this.collisions = 0;
    this.finishNotified = false;
    this.lapBanner = null;
    this.lapBannerTimer = 0;
    this.camInit = false;
    this.countdown = -1;
    this.countdownTimer = 0;

    const slots = getStartingGrid(this.track, Math.max(1, players.length));
    players.forEach((p, idx) => {
      const slot = slots[idx % slots.length];
      const proj = projectOntoTrack(this.track, slot.x, slot.z);
      const isMe = p.id === localPlayerId;
      const car = createCarState({
        id: p.id,
        name: p.name,
        isPlayer: isMe,
        isRemote: !isMe,
        vehicle: isMe ? this.playerVehicle : p.vehicle,
        x: slot.x,
        z: slot.z,
        heading: slot.heading,
        s: slot.s,
        offset: slot.offset,
        trackIndex: proj.index,
      });
      this.cars.push(car);
      this.addCarMesh(car);
    });

    this.screen = 'playing';
    this.emitHud(true);
  }

  public applyRemoteSnapshots(snaps: RemoteCarSnapshot[]): void {
    for (const snap of snaps) {
      if (snap.id === this.localPlayerId) continue;
      this.remoteTargets.set(snap.id, snap);
    }
  }

  public setScreen(screen: GameScreen): void {
    const prev = this.screen;
    this.screen = screen;
    if (screen === 'playing' && prev !== 'playing') {
      this.audio.unlock();
      this.keys.clear();
      this.touchInput = {};
      if (this.normalViewMode === 'normals') {
        this.setNormalViewMode('lit');
      }
    }
    if (screen === 'garage') {
      this.garageOrbitAngle = -0.58;
    }
    this.emitHud(true);
  }

  private applyNormalScaleToRig(rig: CarMeshRig): void {
    const factor = this.normalViewMode === 'flat' ? 0 : this.normalIntensity;
    for (const entry of rig.normalEntries) {
      entry.mat.normalScale.set(entry.baseScaleX * factor, entry.baseScaleY * factor);
      const dbg = this.debugNormalMatCache.get(entry.mat);
      if (dbg) dbg.normalScale.copy(entry.mat.normalScale);
    }
  }

  private syncAllNormalScales(): void {
    const factor = this.normalViewMode === 'flat' ? 0 : this.normalIntensity;
    for (const entry of this.worldNormalEntries) {
      entry.mat.normalScale.set(entry.baseScaleX * factor, entry.baseScaleY * factor);
      const dbg = this.debugNormalMatCache.get(entry.mat);
      if (dbg) dbg.normalScale.copy(entry.mat.normalScale);
    }
    const baseRoad = this.isRoadWet ? 0.09 : 0.28;
    this.roadMat.normalScale.set(baseRoad * factor, baseRoad * factor);
    const roadDbg = this.debugNormalMatCache.get(this.roadMat);
    if (roadDbg) roadDbg.normalScale.copy(this.roadMat.normalScale);

    for (const rig of this.carRigs.values()) {
      this.applyNormalScaleToRig(rig);
    }
  }

  private getDebugNormalMat(orig: THREE.Material): THREE.MeshNormalMaterial {
    const existing = this.debugNormalMatCache.get(orig);
    if (existing) return existing;
    if (orig instanceof THREE.MeshStandardMaterial && orig.normalMap) {
      const mat = new THREE.MeshNormalMaterial({
        normalMap: orig.normalMap,
        normalScale: orig.normalScale.clone(),
        side: orig.side,
      });
      this.debugNormalMatCache.set(orig, mat);
      return mat;
    }
    return this.defaultNormalMat;
  }

  private applyNormalDebugToRoot(root: THREE.Object3D): void {
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat || mat instanceof THREE.MeshBasicMaterial || mat instanceof THREE.ShaderMaterial) return;
      if (!this.savedMeshMaterials.has(obj)) {
        this.savedMeshMaterials.set(obj, obj.material);
      }
      obj.material = this.getDebugNormalMat(mat);
    });
  }

  private restoreOriginalMaterials(): void {
    for (const [mesh, orig] of this.savedMeshMaterials.entries()) {
      mesh.material = orig;
    }
    this.savedMeshMaterials.clear();
  }

  public setNormalIntensity(intensity: number): void {
    this.normalIntensity = Math.max(0, Math.min(2, intensity));
    this.syncAllNormalScales();
  }

  public setNormalViewMode(mode: NormalViewMode): void {
    if (this.normalViewMode === mode) return;
    this.normalViewMode = mode;
    if (mode === 'normals') {
      this.syncAllNormalScales();
      this.applyNormalDebugToRoot(this.scene);
    } else {
      this.restoreOriginalMaterials();
      this.syncAllNormalScales();
    }
  }

  private syncInteriorUniforms(): void {
    for (const ctrl of this.interiorControllers) {
      ctrl.uniforms.uInteriorEnabled.value = this.interiorEnabled ? 1.0 : 0.0;
      ctrl.uniforms.uRoomDepthScale.value = this.interiorDepth;
      ctrl.uniforms.uLitOccupancy.value = this.interiorOccupancy;
    }
  }

  public setInteriorEnabled(enabled: boolean): void {
    this.interiorEnabled = enabled;
    this.syncInteriorUniforms();
  }

  public setInteriorDepth(depth: number): void {
    this.interiorDepth = Math.max(0.5, Math.min(2.2, depth));
    this.syncInteriorUniforms();
  }

  public setInteriorOccupancy(occupancy: number): void {
    this.interiorOccupancy = Math.max(0, Math.min(1, occupancy));
    this.syncInteriorUniforms();
  }

  private syncContactShadows(): void {
    const factor = (this.contactShadowsEnabled ? this.contactShadowStrength : 0) * this.envAoFactor;
    const isVisible = factor > 0.01;
    for (const entry of this.worldContactShadowMats) {
      entry.mat.opacity = Math.min(1, entry.baseOpacity * factor);
      entry.mat.visible = isVisible;
    }
    for (const rig of this.carRigs.values()) {
      for (const entry of rig.contactShadowMats) {
        entry.mat.opacity = Math.min(1, entry.baseOpacity * factor);
        entry.mat.visible = isVisible;
      }
    }
  }

  public setContactShadowsEnabled(enabled: boolean): void {
    this.contactShadowsEnabled = enabled;
    this.syncContactShadows();
  }

  public setContactShadowStrength(strength: number): void {
    this.contactShadowStrength = Math.max(0, Math.min(1.5, strength));
    this.syncContactShadows();
  }

  public setIblMode(mode: IblMode): void {
    this.iblMode = mode;
    const env = computeEnvironmentState(this.timeOfDay, this.weather);
    this.ibl.update(this.scene, env, this.weather, this.iblMode, this.iblIntensity, true);
  }

  public setIblIntensity(intensity: number): void {
    this.iblIntensity = Math.max(0, Math.min(2, intensity));
    const env = computeEnvironmentState(this.timeOfDay, this.weather);
    this.ibl.update(this.scene, env, this.weather, this.iblMode, this.iblIntensity);
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.applyEnvironment(0);
  }

  public setEmissiveIntensity(intensity: number): void {
    this.emissiveIntensity = Math.max(0, Math.min(2, intensity));
    this.applyEnvironment(0);
  }

  public setBloomStrength(strengthScale: number): void {
    this.bloomStrengthScale = Math.max(0, Math.min(2, strengthScale));
    this.applyEnvironment(0);
  }

  public setBloomThreshold(threshold: number): void {
    this.bloomThreshold = Math.max(0.6, Math.min(2.4, threshold));
    this.applyEnvironment(0);
  }

  public setBloomRadius(radius: number): void {
    this.bloomRadius = Math.max(0, Math.min(1, radius));
    this.applyEnvironment(0);
  }

  public setPlanarEnabled(enabled: boolean): void {
    this.planarEnabled = enabled;
    this.applyEnvironment(0);
  }

  public setPlanarIntensity(intensity: number): void {
    this.planarIntensity = Math.max(0, Math.min(2, intensity));
    this.applyEnvironment(0);
  }

  public setGpuParticlesEnabled(enabled: boolean): void {
    this.gpuParticlesEnabled = enabled;
    this.gpuParticles.setSettings(enabled, this.gpuParticleDensity);
    this.applyEnvironment(0);
  }

  public setGpuParticleDensity(density: number): void {
    this.gpuParticleDensity = Math.max(0, Math.min(2, density));
    this.gpuParticles.setSettings(this.gpuParticlesEnabled, this.gpuParticleDensity);
    this.applyEnvironment(0);
  }

  public setMotionBlurEnabled(enabled: boolean): void {
    this.motionBlurEnabled = enabled;
  }

  public setMotionBlurStrength(strength: number): void {
    this.motionBlurStrength = Math.max(0, Math.min(2, strength));
  }

  public setClearcoatMode(mode: ClearcoatMode): void {
    this.clearcoatMode = mode;
    this.applyEnvironment(0);
  }

  public setClearcoatStrength(strength: number): void {
    this.clearcoatStrength = Math.max(0, Math.min(1.5, strength));
    this.applyEnvironment(0);
  }

  public setClearcoatRoughness(roughness: number): void {
    this.clearcoatRoughness = Math.max(0, Math.min(0.6, roughness));
    this.applyEnvironment(0);
  }

  public setVolumetricEnabled(enabled: boolean): void {
    this.volumetricEnabled = enabled;
    this.applyEnvironment(0);
  }

  public setVolumetricIntensity(intensity: number): void {
    this.volumetricIntensity = Math.max(0, Math.min(2, intensity));
    this.applyEnvironment(0);
  }

  public updatePlayerVehicle(vehicle: VehicleConfig): void {
    this.playerVehicle = { ...vehicle, tuning: { ...vehicle.tuning } };
    const pCar = this.cars.find((c) => c.isPlayer);
    if (!pCar) return;
    pCar.vehicle = this.playerVehicle;
    const oldRig = this.carRigs.get(pCar.id);
    if (oldRig) {
      oldRig.root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          this.savedMeshMaterials.delete(obj);
        }
      });
      this.scene.remove(oldRig.root);
      oldRig.dispose();
    }
    this.addCarMesh(pCar);
  }

  public setWeather(weather: WeatherType): void {
    this.weather = weather;
    this.applyEnvironment(0);
    this.emitHud(true);
  }

  public setTimePreset(preset: TimePreset): void {
    this.timeOfDay = TIME_PRESET_HOURS[preset];
    this.applyEnvironment(0);
    this.emitHud(true);
  }

  public setTimeOfDay(hour: number): void {
    this.timeOfDay = ((hour % 24) + 24) % 24;
    this.applyEnvironment(0);
    this.emitHud(true);
  }

  public setAutoCycle(enabled: boolean): void {
    this.autoCycle = enabled;
    this.emitHud(true);
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'close', 'hood'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.emitHud(true);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.audio.setMuted(muted);
    this.emitHud(true);
  }

  public setSavedBestLapMs(ms: number | null): void {
    this.savedBestLapMs = ms;
  }

  public respawnPlayer(): void {
    const pCar = this.cars.find((c) => c.isPlayer);
    if (pCar) respawnCarOnTrack(pCar, this.track);
  }

  public setTouchInput(partial: Partial<InputState>): void {
    this.touchInput = { ...this.touchInput, ...partial };
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  private getPlayerInput(): InputState {
    const throttle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || (this.touchInput.throttle ?? 0) > 0.1
        ? 1
        : 0;
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || (this.touchInput.brake ?? 0) > 0.1
        ? 1
        : 0;
    let steer = this.touchInput.steer ?? 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
    steer = Math.max(-1, Math.min(1, steer));
    const handbrake = this.keys.has('Space') || Boolean(this.touchInput.handbrake);
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Boolean(this.touchInput.boost);
    return { throttle, brake, steer, handbrake, boost };
  }

  private applyEnvironment(dt: number): EnvironmentState {
    if (this.autoCycle && (this.screen === 'playing' || this.screen === 'title')) {
      // Smooth ~4 minute full 24h cycle during races
      this.timeOfDay = (this.timeOfDay + dt * 0.085) % 24;
    }

    const env = computeEnvironmentState(this.timeOfDay, this.weather);
    this.renderer.toneMappingExposure = env.exposure;

    this.skyMat.uniforms.topColor.value.set(env.skyTopColor);
    this.skyMat.uniforms.horizonColor.value.set(env.skyHorizonColor);
    this.skyMat.uniforms.bottomColor.value.set(env.skyBottomColor);
    this.skyMat.uniforms.sunColor.value.set(env.sunColor);
    this.skyMat.uniforms.sunDir.value
      .set(env.sunPosition.x, env.sunPosition.y, env.sunPosition.z)
      .normalize();
    const iblParams = this.ibl.update(this.scene, env, this.weather, this.iblMode, this.iblIntensity);
    this.skyMat.uniforms.sunDiscStrength.value = 0.25 + (1 - env.lampFactor) * 0.95;
    this.skyMat.uniforms.sunCloudSoftness.value =
      this.weather === 'overcast' ? 0.65 : this.weather === 'rain' ? 0.72 : this.weather === 'fog' ? 0.85 : 0;
    void iblParams;

    this.fog.color.set(env.fogColor);
    this.fog.density = env.fogDensity;

    this.sunLight.color.set(env.sunColor);
    this.sunLight.intensity = env.sunIntensity;

    const pCar = this.cars.find((c) => c.isPlayer);
    const focusX = pCar ? pCar.x : 0;
    const focusZ = pCar ? pCar.z : 0;
    this.sunLight.position.set(
      focusX + env.sunPosition.x,
      Math.max(25, env.sunPosition.y),
      focusZ + env.sunPosition.z
    );
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.target.updateMatrixWorld();

    this.hemiLight.color.set(env.hemiSkyColor);
    this.hemiLight.groundColor.set(env.hemiGroundColor);
    this.hemiLight.intensity = env.hemiIntensity;

    const isWet = env.rainIntensity > 0.5;
    this.isRoadWet = isWet;
    this.roadMat.roughness = isWet ? 0.28 : 0.95;
    this.roadMat.metalness = isWet ? 0.34 : 0.04;
    this.roadMat.envMapIntensity = isWet ? 0.78 : 0.18;
    const roadFactor = this.normalViewMode === 'flat' ? 0 : this.normalIntensity;
    const baseRoad = isWet ? 0.09 : 0.28;
    this.roadMat.normalScale.set(baseRoad * roadFactor, baseRoad * roadFactor);
    const roadDbg = this.debugNormalMatCache.get(this.roadMat);
    if (roadDbg) roadDbg.normalScale.copy(this.roadMat.normalScale);

    this.emissivePulsePhase += dt;
    const em = computeEmissiveLevels(
      env,
      this.weather,
      this.emissiveIntensity,
      this.bloomEnabled,
      this.emissivePulsePhase,
      {
        strengthScale: this.bloomStrengthScale,
        threshold: this.bloomThreshold,
        radius: this.bloomRadius,
      }
    );
    this.latestEmissive = em;

    this.planarParams = computePlanarParams(env, this.weather, this.planarEnabled, this.planarIntensity);
    this.planar.updateParams(this.planarParams, this.emissivePulsePhase);
    const showPlanar = this.planarParams.shouldRender && this.normalViewMode !== 'normals';
    if (this.roadReflMesh) this.roadReflMesh.visible = showPlanar;
    if (this.waterReflMesh) this.waterReflMesh.visible = showPlanar;

    if (this.bloomPass) {
      this.bloomPass.strength = em.bloomStrength;
      this.bloomPass.threshold = em.bloomThreshold;
      this.bloomPass.radius = em.bloomRadius;
    }

    for (const bm of this.buildingMats) {
      bm.emissiveIntensity = em.buildingWindow;
    }
    for (const ctrl of this.interiorControllers) {
      ctrl.uniforms.uWindowGlow.value = env.windowGlow * this.emissiveIntensity;
      ctrl.uniforms.uSkyHorizon.value.set(env.skyHorizonColor);
      ctrl.uniforms.uSkyTop.value.set(env.skyTopColor);
    }
    this.lampBulbMat.emissiveIntensity = em.lampBulb;
    this.gantryLightMat.emissiveIntensity = em.gantryLight;
    for (const rmat of this.barrierReflectorMats) rmat.emissiveIntensity = em.barrierReflector;
    if (this.beaconMat) this.beaconMat.emissiveIntensity = em.beaconBase;
    for (const bbm of this.billboardMats) {
      bbm.emissiveIntensity = em.billboard;
    }

    // Modulate contact AO opacity with weather & time of day
    const overcastBoost = this.weather === 'overcast' ? 1.15 : this.weather === 'fog' ? 1.05 : 1.0;
    const nightSoften = env.lampFactor > 0.6 ? 1.0 - (env.lampFactor - 0.6) * 0.68 : 1.0;
    const rainSoften = 1.0 - env.rainIntensity * 0.16;
    this.envAoFactor = overcastBoost * nightSoften * rainSoften;
    if (Math.abs(this.envAoFactor - this.lastSyncedAoFactor) > 0.005) {
      this.lastSyncedAoFactor = this.envAoFactor;
      this.syncContactShadows();
    }

    // Compute world-space horizontal sun vector for subtle chassis AO shift
    const sunDx = this.sunLight.position.x - focusX;
    const sunDy = Math.max(25, this.sunLight.position.y);
    const sunDz = this.sunLight.position.z - focusZ;
    const sunHorizLen = Math.hypot(sunDx, sunDz) || 1;
    const sunDirX = sunDx / sunHorizLen;
    const sunDirZ = sunDz / sunHorizLen;
    const lowSunFactor = Math.max(0, Math.min(1, 1 - sunDy / 145));
    const shadowShift = 0.24 * lowSunFactor;

    const carById = new Map<string, CarState>();
    for (const c of this.cars) carById.set(c.id, c);

    // Update vehicle headlights, taillights, underglow & sun-shifted chassis contact shadow
    for (const [id, rig] of this.carRigs.entries()) {
      const car = carById.get(id);
      rig.root.visible = this.screen === 'garage' ? Boolean(car?.isPlayer) : true;
      rig.headlightMat.emissiveIntensity = em.headlight;
      rig.taillightMat.emissiveIntensity = em.taillight;
      if (car?.vehicle.underglowEnabled) {
        rig.underglowMat.opacity = Math.min(0.85, 0.42 * em.underglowBoost * Math.min(1.4, this.emissiveIntensity));
      }
      if (car) {
        const c = Math.cos(-car.heading);
        const s = Math.sin(-car.heading);
        const localSunX = sunDirX * c + sunDirZ * s;
        const localSunZ = -sunDirX * s + sunDirZ * c;
        rig.chassisShadowMesh.position.x = Math.max(-0.26, Math.min(0.26, -localSunX * shadowShift));
        rig.chassisShadowMesh.position.z = Math.max(-0.26, Math.min(0.26, -localSunZ * shadowShift));

        // Update multi-layer dielectric clearcoat & independent beaded droplet micro-normal
        const coat = computeClearcoatParams(
          car.vehicle.finish,
          env,
          this.clearcoatMode,
          this.clearcoatStrength,
          this.clearcoatRoughness
        );
        const useDropletMap = coat.dropletNormalScale > 0.01 && this.normalViewMode !== 'flat';
        for (const entry of rig.clearcoatEntries) {
          const m = entry.mat;
          if (entry.role === 'paint') {
            m.clearcoat = coat.paintCoat;
            m.clearcoatRoughness = coat.paintCoatRoughness;
          } else if (entry.role === 'stripe') {
            m.clearcoat = coat.stripeCoat;
            m.clearcoatRoughness = coat.secondaryRoughness;
          } else if (entry.role === 'carbon') {
            m.clearcoat = coat.carbonCoat;
            m.clearcoatRoughness = Math.min(0.45, coat.secondaryRoughness + 0.05);
          } else if (entry.role === 'glass') {
            m.clearcoat = coat.glassCoat;
            m.clearcoatRoughness = Math.max(0.01, coat.paintCoatRoughness * 0.65);
          } else {
            m.clearcoat = coat.caliperCoat;
            m.clearcoatRoughness = Math.min(0.45, coat.secondaryRoughness + 0.04);
          }
          const wantsMap = useDropletMap && (entry.role === 'paint' || entry.role === 'stripe' || entry.role === 'glass');
          const nextMap = wantsMap ? this.clearcoatDropletNormal : null;
          if (m.clearcoatNormalMap !== nextMap) {
            m.clearcoatNormalMap = nextMap;
            m.needsUpdate = true;
          }
          if (wantsMap) {
            const ds = entry.role === 'glass' ? coat.dropletNormalScale * 0.72 : coat.dropletNormalScale;
            m.clearcoatNormalScale.set(ds, ds);
          }
          m.envMapIntensity = entry.baseEnvIntensity * coat.envBoost;
        }
      }
      if (rig.headlightBeam) {
        // Keep headlight SpotLight gentle so daylight/sunset asphalt never washes out
        rig.headlightBeam.intensity =
          env.lampFactor > 0.8 ? (env.lampFactor - 0.7) * 55 * Math.min(1.5, this.emissiveIntensity) : 0;
      }
    }

    this.gpuParticleParams = computeGpuParticleParams(
      env,
      this.weather,
      this.gpuParticlesEnabled,
      this.gpuParticleDensity
    );
    this.volumetricParams = computeVolumetricParams(
      env,
      this.weather,
      this.volumetricEnabled && this.normalViewMode !== 'normals',
      this.volumetricIntensity
    );
    return env;
  }

  private stepSimulation(dt: number): void {
    const env = this.applyEnvironment(dt);
    // Scroll waterfront ripple normal map continuously for organic reflections
    this.textures.waterNormal.offset.x = (this.textures.waterNormal.offset.x + dt * 0.03) % 1;
    this.textures.waterNormal.offset.y = (this.textures.waterNormal.offset.y + dt * 0.018) % 1;
    const pCar = this.cars.find((c) => c.isPlayer);
    const focusX = pCar ? pCar.x : 0;
    const focusZ = pCar ? pCar.z : 0;
    this.emitCarAmbientExhaust(dt, env);
    this.gpuParticles.update(dt, focusX, focusZ, this.gpuParticleParams);
    this.volumetric.update(dt, this.volumetricParams, focusX, focusZ, env.sunPosition);
    for (const cones of this.carVolumetricCones.values()) {
      cones.visible = this.volumetricParams.enabled && this.volumetricParams.headlightOpacity > 0.004;
    }

    const mb = computeMotionBlurParams(
      pCar ? pCar.speedAbs * 3.6 : 0,
      Boolean(pCar?.isBoosting),
      pCar ? pCar.angularVel : 0,
      this.screen === 'playing' && this.normalViewMode !== 'normals',
      this.motionBlurEnabled,
      this.motionBlurStrength
    );
    this.motionBlurActive = mb.shouldApply;
    this.motionBlurPass.enabled = mb.shouldApply;
    if (mb.shouldApply) {
      this.motionBlurPass.uniforms.uAmount.value = mb.amount;
      this.motionBlurPass.uniforms.uPan.value.set(mb.panX, mb.panY);
      this.motionBlurPass.uniforms.uCenter.value.set(mb.centerX, mb.centerY);
    }

    if (this.screen === 'playing') {
      if (this.countdown > 0) {
        this.countdownTimer -= dt;
        const ceilVal = Math.max(0, Math.ceil(this.countdownTimer));
        if (ceilVal !== this.countdownLastInt && ceilVal > 0) {
          this.countdownLastInt = ceilVal;
          this.countdown = ceilVal;
          this.audio.playBeep(false);
          this.emitHud(true);
        }
        if (this.countdownTimer <= 0) {
          this.countdown = 0;
          this.audio.playBeep(true);
          this.emitHud(true);
        }
      } else {
        if (this.countdown === 0) {
          this.countdownTimer -= dt;
          if (this.countdownTimer < -0.75) {
            this.countdown = -1;
          }
        }
        this.raceTimeMs += dt * 1000;
      }

      if (this.lapBannerTimer > 0) {
        this.lapBannerTimer -= dt;
        if (this.lapBannerTimer <= 0) this.lapBanner = null;
      }

      const canDrive = this.countdown <= 0;
      const pInput = canDrive ? this.getPlayerInput() : { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };

      for (const car of this.cars) {
        if (car.isRemote) {
          const target = this.remoteTargets.get(car.id);
          if (target) {
            const blend = 1 - Math.exp(-12 * dt);
            car.x += (target.x - car.x) * blend;
            car.z += (target.z - car.z) * blend;
            let dh = target.heading - car.heading;
            while (dh > Math.PI) dh -= Math.PI * 2;
            while (dh < -Math.PI) dh += Math.PI * 2;
            car.heading += dh * blend;
            car.steerAngle += (target.steerAngle - car.steerAngle) * blend;
            car.speed = target.speed;
            car.speedAbs = Math.abs(target.speed);
            car.wheelSpin += (target.speed / 0.36) * dt;
            car.braking = target.braking;
            car.isBoosting = target.isBoosting;
            car.isDrifting = target.isDrifting;
            car.lap = target.lap;
            car.totalProgress = target.totalProgress;
            car.finished = target.finished;
            car.finishTimeMs = target.finishTimeMs;
            car.bestLapMs = target.bestLapMs;
            car.driftScoreTotal = target.driftScore;
          }
          continue;
        }

        const input = car.isPlayer
          ? pInput
          : canDrive
          ? computeAiInput(car, this.track, this.cars, env.gripMultiplier)
          : { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false };

        const res = stepCarPhysics(
          car,
          input,
          this.track,
          env.gripMultiplier,
          dt,
          this.raceTimeMs,
          this.totalLaps,
          this.mode === 'free_roam'
        );

        if (car.isPlayer) {
          const kmh = car.speedAbs * 3.6;
          if (kmh > this.topSpeedKmh) this.topSpeedKmh = kmh;

          if (res.hitWall && car.impactStrength > 0.25) {
            this.collisions += 1;
            this.shakeTrauma = Math.min(1, this.shakeTrauma + car.impactStrength * 0.55);
            this.audio.playImpact(car.impactStrength);
            for (let s = 0; s < 16; s++) {
              this.gpuParticles.emit(
                'spark',
                car.x + (Math.random() - 0.5) * 0.6,
                0.55 + Math.random() * 0.25,
                car.z + (Math.random() - 0.5) * 0.6,
                (Math.random() - 0.5) * 12,
                3.0 + Math.random() * 4.8,
                (Math.random() - 0.5) * 12,
                0.18 + Math.random() * 0.14,
                0.45 + Math.random() * 0.3,
                2.5,
                1.4,
                0.35
              );
            }
          }

          if (res.lapCompleted && !res.finishedNow) {
            this.lapBanner =
              this.mode === 'free_roam'
                ? `LAP ${car.lap} · ${((car.lastLapMs ?? 0) / 1000).toFixed(2)}s`
                : `LAP ${car.lap} / ${this.totalLaps}`;
            this.lapBannerTimer = 2.2;
            this.audio.playLapChime(false);
          }

          if (res.finishedNow && !this.finishNotified) {
            this.finishNotified = true;
            this.audio.playLapChime(true);
            const ranked = rankStandings(this.cars);
            const me = ranked.find((r) => r.isPlayer);
            this.callbacks.onRaceFinished({
              mode: this.mode,
              position: me?.position ?? 1,
              finishTimeMs: car.finishTimeMs,
              bestLapMs: car.bestLapMs,
              driftScore: Math.round(car.driftScoreTotal + car.driftScoreCurrent),
            });
          }

          // Emit GPU rear tire smoke & wet rain spray particles on slip/drift/speed
          if (car.slipRatio > 0.35 && car.speedAbs > 10 && Math.random() < 0.72) {
            const sinH = Math.sin(car.heading);
            const cosH = Math.cos(car.heading);
            const sTone = this.gpuParticleParams.smokeTint;
            for (const side of [-0.75, 0.75]) {
              const rx = car.x - sinH * 1.45 + cosH * side;
              const rz = car.z - cosH * 1.45 - sinH * side;
              this.gpuParticles.emit(
                'smoke',
                rx,
                0.24,
                rz,
                (Math.random() - 0.5) * 1.6,
                0.85 + Math.random() * 0.5,
                (Math.random() - 0.5) * 1.6,
                0.55 + Math.random() * 0.28,
                0.65 + Math.random() * 0.35,
                sTone,
                sTone + 0.02,
                sTone + 0.06
              );
            }
          }
          if (env.rainIntensity > 0.25 && car.speedAbs > 6 && Math.random() < 0.65) {
            const sinH = Math.sin(car.heading);
            const cosH = Math.cos(car.heading);
            for (const side of [-0.78, 0.78]) {
              const rx = car.x - sinH * 1.5 + cosH * side;
              const rz = car.z - cosH * 1.5 - sinH * side;
              this.gpuParticles.emit(
                'spray',
                rx,
                0.18,
                rz,
                -sinH * (2.5 + Math.random() * 2.5) + cosH * side * 1.2,
                1.4 + Math.random() * 1.1,
                -cosH * (2.5 + Math.random() * 2.5) - sinH * side * 1.2,
                0.42 + Math.random() * 0.24,
                0.42 + Math.random() * 0.22,
                0.76,
                0.84,
                0.94
              );
            }
          }
        }
      }

      // Car-to-car collisions with GPU HDR spark bursts
      for (let i = 0; i < this.cars.length; i++) {
        for (let j = i + 1; j < this.cars.length; j++) {
          const a = this.cars[i];
          const b = this.cars[j];
          if (a.isRemote && b.isRemote) continue;
          if (resolveCarCollision(a, b)) {
            const midX = (a.x + b.x) * 0.5;
            const midZ = (a.z + b.z) * 0.5;
            for (let k = 0; k < 14; k++) {
              this.gpuParticles.emit(
                'spark',
                midX + (Math.random() - 0.5) * 0.8,
                0.55 + Math.random() * 0.35,
                midZ + (Math.random() - 0.5) * 0.8,
                (Math.random() - 0.5) * 11,
                3.2 + Math.random() * 4.5,
                (Math.random() - 0.5) * 11,
                0.18 + Math.random() * 0.14,
                0.45 + Math.random() * 0.3,
                2.4,
                1.35,
                0.35
              );
            }
            if (a.isPlayer || b.isPlayer) {
              this.collisions += 1;
              const str = Math.max(a.impactStrength, b.impactStrength);
              this.shakeTrauma = Math.min(1, this.shakeTrauma + str * 0.45);
              this.audio.playImpact(str);
            }
          }
        }
      }

      if (pCar) {
        this.audio.updateTelemetry({
          active: true,
          rpm: pCar.rpm,
          throttle: pInput.throttle,
          slipRatio: pCar.slipRatio,
          isBoosting: pCar.isBoosting,
          rainIntensity: env.rainIntensity,
        });
      }

      // Broadcast local player snapshot in multiplayer (~20Hz)
      if (this.mode === 'multiplayer' && pCar) {
        this.netEmitAccum += dt;
        if (this.netEmitAccum >= 0.05) {
          this.netEmitAccum = 0;
          this.callbacks.onLocalRaceState({
            x: pCar.x,
            z: pCar.z,
            vx: pCar.vx,
            vz: pCar.vz,
            heading: pCar.heading,
            steerAngle: pCar.steerAngle,
            speed: pCar.speed,
            lap: pCar.lap,
            totalProgress: pCar.totalProgress,
            braking: pCar.braking,
            isBoosting: pCar.isBoosting,
            isDrifting: pCar.isDrifting,
            finished: pCar.finished,
            finishTimeMs: pCar.finishTimeMs,
            bestLapMs: pCar.bestLapMs,
            driftScore: Math.round(pCar.driftScoreTotal + pCar.driftScoreCurrent),
          });
        }
      }
    } else {
      this.audio.updateTelemetry({
        active: false,
        rpm: 0,
        throttle: 0,
        slipRatio: 0,
        isBoosting: false,
        rainIntensity: env.rainIntensity,
      });
    }

    // Sync 3D car rigs from simulation state
    for (const car of this.cars) {
      const rig = this.carRigs.get(car.id);
      if (!rig) continue;
      rig.root.position.set(car.x, car.y, car.z);
      rig.root.rotation.y = car.heading;
      rig.bodyPivot.rotation.z = car.chassisRoll;
      rig.bodyPivot.rotation.x = car.chassisPitch;

      for (const fp of rig.frontWheelPivots) {
        fp.rotation.y = -car.steerAngle * 0.42;
      }
      for (const wm of rig.wheelMeshes) {
        wm.rotation.x = car.wheelSpin;
      }
      rig.brakeMat.emissiveIntensity = car.braking
        ? this.latestEmissive.brakeOn
        : this.latestEmissive.brakeOff;
      for (const fl of rig.flameMeshes) {
        fl.visible = car.isBoosting;
        if (car.isBoosting) {
          fl.scale.setScalar(0.85 + Math.random() * 0.45);
        }
      }
    }

    this.updateCamera(dt, pCar);
  }

  private updateCamera(dt: number, pCar: CarState | undefined): void {
    const cx = pCar ? pCar.x : 0;
    const cz = pCar ? pCar.z : 0;
    const heading = pCar ? pCar.heading : 0;
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);

    if (this.screen === 'title') {
      // Sweeping hero camera framing car + open grandstand seats + glowing Start Gantry + skyline
      this.orbitAngle += dt * 0.12;
      const baseDist = 10.6;
      const adaptiveTitle = computeAdaptiveCamera(52, baseDist, this.camera.aspect);
      const dist = adaptiveTitle.dist;
      const ang = heading - 0.56 + Math.sin(this.orbitAngle) * 0.34;
      _vecA.set(cx + Math.sin(ang) * dist, 2.85 + Math.sin(this.orbitAngle * 0.7) * 0.45, cz + Math.cos(ang) * dist);
      // Offset look target right on wide screens; center on narrow portrait phones
      const sideBias = this.camera.aspect < 1.0 ? 0.15 : 2.1;
      _vecB.set(cx + Math.cos(ang) * sideBias, 1.4 + adaptiveTitle.lookYOffset, cz - Math.sin(ang) * sideBias);
      if (!this.camInit) {
        this.camPos.copy(_vecA);
        this.camLook.copy(_vecB);
        this.camInit = true;
      } else {
        const k = 1 - Math.exp(-3.5 * dt);
        this.camPos.lerp(_vecA, k);
        this.camLook.lerp(_vecB, k);
      }
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, adaptiveTitle.fov, 4, dt);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.screen === 'garage') {
      if (!this.garageDragActive) {
        this.garageOrbitAngle += dt * 0.22;
      }
      const adaptiveGarage = computeAdaptiveCamera(46, 6.8, this.camera.aspect);
      const dist = adaptiveGarage.dist;
      _vecA.set(
        cx + Math.sin(heading + this.garageOrbitAngle) * dist,
        2.15 + (this.camera.aspect < 1.0 ? 0.35 : 0),
        cz + Math.cos(heading + this.garageOrbitAngle) * dist
      );
      // Shift look target down on portrait so car sits cleanly above the bottom customization dock
      _vecB.set(cx, 0.75 + adaptiveGarage.lookYOffset * 1.5, cz);
      const k = 1 - Math.exp(-6.5 * dt);
      this.camPos.lerp(_vecA, k);
      this.camLook.lerp(_vecB, k);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, adaptiveGarage.fov, 5, dt);
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (!pCar) return;

    const speedRatio = Math.min(1, pCar.speedAbs / 62);
    const baseTargetFov = 60 + speedRatio * 14 + (pCar.isBoosting ? 7 : 0);
    let targetFov = baseTargetFov;

    if (this.cameraMode === 'hood') {
      _vecA.set(cx + sinH * 0.65, 1.38, cz + cosH * 0.65);
      _vecB.set(cx + sinH * 28, 1.15, cz + cosH * 28);
      targetFov = computeAdaptiveCamera(68 + speedRatio * 12, 1, this.camera.aspect).fov;
      this.camPos.copy(_vecA);
      this.camLook.copy(_vecB);
    } else {
      const baseDist = this.cameraMode === 'close' ? 6.2 : 8.6 + speedRatio * 1.6;
      const adaptiveDrive = computeAdaptiveCamera(baseTargetFov, baseDist, this.camera.aspect);
      const dist = adaptiveDrive.dist;
      targetFov = adaptiveDrive.fov;
      const height = (this.cameraMode === 'close' ? 2.55 : 3.55 + speedRatio * 0.35) + (this.camera.aspect < 1.0 ? 0.5 : 0);
      const sideOffset = -pCar.steerAngle * 0.65;
      _vecC.set(cosH, 0, -sinH);
      _vecA.set(
        cx - sinH * dist + _vecC.x * sideOffset,
        height,
        cz - cosH * dist + _vecC.z * sideOffset
      );
      _vecB.set(cx + sinH * 9, 1.25 + adaptiveDrive.lookYOffset * 0.6, cz + cosH * 9);
      if (!this.camInit) {
        this.camPos.copy(_vecA);
        this.camLook.copy(_vecB);
        this.camInit = true;
      } else {
        const k = 1 - Math.exp(-8.5 * dt);
        this.camPos.lerp(_vecA, k);
        this.camLook.lerp(_vecB, k);
      }
    }

    // Apply decaying trauma^2 impact shake
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    const shakeMag = this.shakeTrauma * this.shakeTrauma * 0.48;
    const sx = shakeMag > 0.001 ? (Math.random() - 0.5) * shakeMag : 0;
    const sy = shakeMag > 0.001 ? (Math.random() - 0.5) * shakeMag : 0;

    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
    if (Math.abs(this.camera.fov - this.lastAppliedFov) > 0.01) {
      this.lastAppliedFov = this.camera.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private emitHud(force = false): void {
    const pCar = this.cars.find((c) => c.isPlayer);
    const standings = rankStandings(this.cars);
    const myStanding = standings.find((s) => s.isPlayer);
    const env = computeEnvironmentState(this.timeOfDay, this.weather);

    const dots: MinimapDot[] = this.cars.map((c) => ({
      id: c.id,
      x: c.x,
      z: c.z,
      heading: c.heading,
      isPlayer: c.isPlayer,
      color: c.vehicle.color,
    }));

    const countdownLabel =
      this.countdown > 0 ? String(this.countdown) : this.countdown === 0 ? 'GO!' : '';

    if (!force && !pCar) return;

    this.callbacks.onHudUpdate({
      screen: this.screen,
      mode: this.mode,
      speedKmh: Math.round((pCar?.speedAbs ?? 0) * 3.6),
      gear: pCar?.gear ?? 1,
      rpm: pCar?.rpm ?? 0.14,
      nitro: Math.round(pCar?.nitro ?? 100),
      isBoosting: pCar?.isBoosting ?? false,
      isDrifting: pCar?.isDrifting ?? false,
      driftCurrent: Math.round(pCar?.driftScoreCurrent ?? 0),
      driftTotal: Math.round(pCar?.driftScoreTotal ?? 0),
      driftCombo: pCar?.driftCombo ?? 1,
      lap: Math.min(this.totalLaps, pCar?.lap ?? 1),
      totalLaps: this.totalLaps,
      position: myStanding?.position ?? 1,
      totalRacers: this.cars.length,
      raceTimeMs: this.raceTimeMs,
      currentLapMs: Math.max(0, this.raceTimeMs - (pCar?.lapStartTime ?? 0)),
      bestLapMs: pCar?.bestLapMs ?? null,
      lastLapMs: pCar?.lastLapMs ?? null,
      wrongWay: pCar?.wrongWay ?? false,
      countdown: this.countdown,
      countdownLabel,
      lapBanner: this.lapBanner,
      cameraMode: this.cameraMode,
      weather: this.weather,
      timeOfDay: this.timeOfDay,
      timeLabel: env.timeLabel,
      autoCycle: this.autoCycle,
      muted: this.muted,
      standings,
      minimapDots: dots,
      playerFinished: pCar?.finished ?? false,
      finishTimeMs: pCar?.finishTimeMs ?? null,
      savedBestLapMs: this.savedBestLapMs,
      topSpeedKmh: Math.round(this.topSpeedKmh),
      collisions: this.collisions,
    });
  }

  private tick = (): void => {
    if (this.disposed) return;
    this.frameCounter++;
    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);

    // Throttle directional shadow map updates to slash GPU shadow pass cost without flicker
    if (!this.isSoftwareGl) {
      const shadowStride = this.isMobileGpu ? 3 : 2;
      if (this.frameCounter === 1 || this.frameCounter % shadowStride === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }

    // Update real-time planar reflections every 2nd frame (30Hz on 60fps) to cut draw calls nearly in half
    const shouldRenderPlanar =
      this.planarParams.shouldRender &&
      this.normalViewMode !== 'normals' &&
      (this.frameCounter === 1 || this.frameCounter % (this.isMobileGpu ? 3 : 2) === 0);
    if (shouldRenderPlanar) {
      this.planar.render(this.renderer, this.scene, this.camera, [
        this.roadReflMesh,
        this.waterReflMesh,
        this.gpuParticles.rainLines,
        this.gpuParticles.motePoints,
        this.volumetric.group,
        ...this.carVolumetricCones.values(),
      ]);
    }
    const needsComposer =
      this.normalViewMode !== 'normals' &&
      ((this.bloomEnabled && this.latestEmissive.bloomStrength > 0.01) || this.motionBlurActive);
    if (needsComposer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.lastAppliedFov = this.camera.fov;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    const bloomScale = this.isMobileGpu ? 0.35 : 0.45;
    this.bloomPass.setSize(Math.max(1, Math.floor(w * bloomScale)), Math.max(1, Math.floor(h * bloomScale)));
    this.planar.setSize(w, h, this.isSoftwareGl, this.isMobileGpu);
    this.gpuParticles.setViewportHeight(h, this.renderer.getPixelRatio());
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      if (this.screen === 'playing') e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.repeat) return;
    if (this.screen === 'playing') {
      if (e.code === 'KeyC') this.cycleCamera();
      else if (e.code === 'KeyR') this.respawnPlayer();
      else if (e.code === 'KeyM') this.setMuted(!this.muted);
      else if (e.code === 'Escape' || e.code === 'KeyP') this.callbacks.onPauseRequest();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.touchInput = {};
    this.garageDragActive = false;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.screen !== 'garage') return;
    this.garageDragActive = true;
    this.garageLastX = e.clientX;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.garageDragActive || this.screen !== 'garage') return;
    const dx = e.clientX - this.garageLastX;
    this.garageLastX = e.clientX;
    this.garageOrbitAngle -= dx * 0.008;
  };

  private onPointerUp = (): void => {
    this.garageDragActive = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
  }

  public getTrackData(): TrackData {
    return this.track;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.restoreOriginalMaterials();
    for (const dm of this.debugNormalMatCache.values()) dm.dispose();
    this.debugNormalMatCache.clear();
    this.defaultNormalMat.dispose();
    this.clearCars();
    this.volumetric.dispose();
    this.gpuParticles.dispose();
    this.planar.dispose();
    this.composer.dispose();
    this.composerTarget.dispose();
    this.clearcoatDropletNormal.dispose();
    for (const d of this.fractalTreeDisposables) d.dispose();
    this.fractalTreeDisposables.length = 0;
    this.ibl.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
