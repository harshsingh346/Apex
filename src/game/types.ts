export type GameScreen = 'title' | 'garage' | 'multiplayer' | 'playing' | 'paused' | 'results';

export type GameMode = 'circuit' | 'time_trial' | 'free_roam' | 'multiplayer';

export type CarBodyId = 'gt_coupe' | 'apex_hyper' | 'street_sedan' | 'rally_hatch';

export type PaintFinish = 'gloss' | 'metallic' | 'matte' | 'pearl';

export type WheelStyle = 'five_spoke' | 'turbine' | 'mesh';

export type SpoilerStyle = 'none' | 'lip' | 'gt_wing' | 'swan_neck';

export type WeatherType = 'clear' | 'overcast' | 'rain' | 'fog';

export type TimePreset = 'dawn' | 'midday' | 'sunset' | 'night';

export type CameraMode = 'chase' | 'close' | 'hood';

export type NormalViewMode = 'lit' | 'flat' | 'normals';

export interface VehicleTuning {
  engine: number; // 0..100
  tires: number; // 0..100
  aero: number; // 0..100
  brakes: number; // 0..100
}

export interface VehicleConfig {
  name: string;
  body: CarBodyId;
  color: string;
  finish: PaintFinish;
  stripeColor: string;
  hasStripe: boolean;
  wheelStyle: WheelStyle;
  wheelColor: string;
  caliperColor: string;
  spoiler: SpoilerStyle;
  underglow: string;
  underglowEnabled: boolean;
  tuning: VehicleTuning;
}

export interface CarPresetMeta {
  id: CarBodyId;
  label: string;
  subtitle: string;
  basePower: number;
  baseMass: number;
  baseGrip: number;
  baseDrag: number;
  length: number;
  width: number;
  wheelbase: number;
}

export const CAR_PRESETS: Record<CarBodyId, CarPresetMeta> = {
  gt_coupe: {
    id: 'gt_coupe',
    label: 'Veloce GT',
    subtitle: 'Balanced rear-drive coupe',
    basePower: 1.0,
    baseMass: 1.0,
    baseGrip: 1.0,
    baseDrag: 1.0,
    length: 4.55,
    width: 1.98,
    wheelbase: 2.75,
  },
  apex_hyper: {
    id: 'apex_hyper',
    label: 'Kestrel RS',
    subtitle: 'Low-slung track hypercar',
    basePower: 1.15,
    baseMass: 0.9,
    baseGrip: 1.12,
    baseDrag: 0.88,
    length: 4.72,
    width: 2.08,
    wheelbase: 2.86,
  },
  street_sedan: {
    id: 'street_sedan',
    label: 'Monarch S4',
    subtitle: 'Heavyweight drift saloon',
    basePower: 1.04,
    baseMass: 1.12,
    baseGrip: 0.92,
    baseDrag: 1.05,
    length: 4.78,
    width: 1.96,
    wheelbase: 2.9,
  },
  rally_hatch: {
    id: 'rally_hatch',
    label: 'Boreal AWD',
    subtitle: 'Nimble wet-weather hatch',
    basePower: 0.95,
    baseMass: 0.92,
    baseGrip: 1.18,
    baseDrag: 1.08,
    length: 4.18,
    width: 1.92,
    wheelbase: 2.58,
  },
};

export const PAINT_SWATCHES = [
  { name: 'Signal Amber', hex: '#f59e0b' },
  { name: 'Corsa Red', hex: '#dc2626' },
  { name: 'Glacier White', hex: '#e8eef5' },
  { name: 'Cobalt Blue', hex: '#2563eb' },
  { name: 'Graphite Slate', hex: '#334155' },
  { name: 'British Green', hex: '#15803d' },
  { name: 'Burnt Copper', hex: '#c2410c' },
  { name: 'Titanium Silver', hex: '#94a3b8' },
  { name: 'Obsidian Black', hex: '#111827' },
  { name: 'Cerulean Teal', hex: '#0891b2' },
];

export const DEFAULT_VEHICLE_CONFIG: VehicleConfig = {
  name: 'Driver',
  body: 'gt_coupe',
  color: '#dc2626',
  finish: 'metallic',
  stripeColor: '#f8fafc',
  hasStripe: true,
  wheelStyle: 'five_spoke',
  wheelColor: '#1e293b',
  caliperColor: '#f59e0b',
  spoiler: 'gt_wing',
  underglow: '#f59e0b',
  underglowEnabled: false,
  tuning: {
    engine: 60,
    tires: 60,
    aero: 55,
    brakes: 65,
  },
};

export interface InputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. 1 (right)
  handbrake: boolean;
  boost: boolean;
}

export type AiPolicy = 'apex_racer' | 'overtaker' | 'smooth_cruiser';

export interface CarState {
  id: string;
  name: string;
  isPlayer: boolean;
  isRemote: boolean;
  aiPolicy?: AiPolicy;
  vehicle: VehicleConfig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number; // radians, 0 = +Z, +PI/2 = +X
  angularVel: number;
  steerAngle: number;
  speed: number; // signed forward speed (m/s)
  speedAbs: number;
  lateralSpeed: number;
  wheelSpin: number;
  gear: number; // -1 = R, 1..6
  rpm: number; // 0..1
  nitro: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  driftScoreCurrent: number;
  driftScoreTotal: number;
  driftCombo: number;
  driftComboTimer: number;
  chassisRoll: number;
  chassisPitch: number;
  braking: boolean;
  slipRatio: number; // 0..1 for tire smoke/audio
  trackS: number; // 0..trackLength
  trackOffset: number; // signed lateral offset from centerline
  trackIndex: number;
  lap: number; // 1-based current lap
  checkpointIndex: number; // highest checkpoint crossed this lap (0..3)
  totalProgress: number; // lap * trackLength + trackS
  lapStartTime: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finished: boolean;
  finishTimeMs: number | null;
  wrongWay: boolean;
  impactStrength: number; // transient 0..1 pulse for shake/audio
}

export interface MinimapDot {
  id: string;
  x: number;
  z: number;
  heading: number;
  isPlayer: boolean;
  color: string;
}

export interface StandingEntry {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  position: number;
  lap: number;
  totalProgress: number;
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  driftScore: number;
}

export interface HudSnapshot {
  screen: GameScreen;
  mode: GameMode;
  speedKmh: number;
  gear: number;
  rpm: number;
  nitro: number;
  isBoosting: boolean;
  isDrifting: boolean;
  driftCurrent: number;
  driftTotal: number;
  driftCombo: number;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  raceTimeMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  wrongWay: boolean;
  countdown: number; // >0 means counting down (3,2,1), 0 = GO flash, -1 = racing
  countdownLabel: string;
  lapBanner: string | null;
  cameraMode: CameraMode;
  weather: WeatherType;
  timeOfDay: number;
  timeLabel: string;
  autoCycle: boolean;
  muted: boolean;
  standings: StandingEntry[];
  minimapDots: MinimapDot[];
  playerFinished: boolean;
  finishTimeMs: number | null;
  savedBestLapMs: number | null;
  topSpeedKmh: number;
  collisions: number;
}

export interface RoomSettings {
  laps: number;
  weather: WeatherType;
  timePreset: TimePreset;
  autoCycle: boolean;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  vehicle: VehicleConfig;
  connected: boolean;
}

export interface RemoteCarSnapshot {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  steerAngle: number;
  speed: number;
  lap: number;
  totalProgress: number;
  braking: boolean;
  isBoosting: boolean;
  isDrifting: boolean;
  finished: boolean;
  finishTimeMs: number | null;
  bestLapMs: number | null;
  driftScore: number;
  timestamp: number;
}

export interface RoomState {
  code: string;
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  hostId: string;
  settings: RoomSettings;
  players: LobbyPlayer[];
  countdownRemaining: number;
  raceStartedAt: number | null;
  standings: StandingEntry[];
}

export interface EnvironmentState {
  timeOfDay: number; // 0..24
  sunAngle: number;
  sunPosition: { x: number; y: number; z: number };
  sunColor: string;
  sunIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  skyTopColor: string;
  skyHorizonColor: string;
  skyBottomColor: string;
  lampFactor: number; // 0 (day) .. 1 (night)
  windowGlow: number; // 0..1
  roadRoughness: number; // lower when wet
  roadMetalness: number;
  gripMultiplier: number; // 1.0 clear, ~0.78 rain
  rainIntensity: number; // 0..1
  exposure: number;
  timeLabel: string;
}

export interface SavedProgress {
  vehicle: VehicleConfig;
  bestLapMs: number | null;
  bestCircuitMs: number | null;
  bestDriftScore: number;
  racesWon: number;
  racesCompleted: number;
  muted: boolean;
  touchButtons?: boolean;
}
