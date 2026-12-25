import { EnvironmentState, TimePreset, WeatherType } from './types';

export const TIME_PRESET_HOURS: Record<TimePreset, number> = {
  dawn: 6.4,
  midday: 13.0,
  sunset: 18.6,
  night: 22.8,
};

export const WEATHER_META: Record<WeatherType, { label: string; grip: number; rain: number; fogBoost: number }> = {
  clear: { label: 'Clear', grip: 1.0, rain: 0, fogBoost: 0 },
  overcast: { label: 'Overcast', grip: 0.94, rain: 0, fogBoost: 0.0012 },
  rain: { label: 'Rain', grip: 0.77, rain: 1.0, fogBoost: 0.0022 },
  fog: { label: 'Fog', grip: 0.88, rain: 0.12, fogBoost: 0.0062 },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function lerpColor(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(lerp(ar, br, t), lerp(ag, bg, t), lerp(ab, bb, t));
}

interface Keyframe {
  hour: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  skyTop: string;
  skyHorizon: string;
  skyBottom: string;
  fogColor: string;
  fogDensity: number;
  lampFactor: number;
  windowGlow: number;
  exposure: number;
}

const KEYFRAMES: Keyframe[] = [
  {
    hour: 0,
    sunColor: '#6d88c4',
    sunIntensity: 0.55,
    hemiSky: '#233252',
    hemiGround: '#131620',
    hemiIntensity: 0.72,
    skyTop: '#070b14',
    skyHorizon: '#162136',
    skyBottom: '#0b0e16',
    fogColor: '#121b2e',
    fogDensity: 0.0026,
    lampFactor: 1.0,
    windowGlow: 1.0,
    exposure: 1.25,
  },
  {
    hour: 5.0,
    sunColor: '#7a8fc7',
    sunIntensity: 0.6,
    hemiSky: '#2d3b5c',
    hemiGround: '#161822',
    hemiIntensity: 0.75,
    skyTop: '#0d1426',
    skyHorizon: '#2a2e45',
    skyBottom: '#0e111a',
    fogColor: '#1d2438',
    fogDensity: 0.0025,
    lampFactor: 0.9,
    windowGlow: 0.88,
    exposure: 1.22,
  },
  {
    hour: 6.5,
    sunColor: '#ffb47b',
    sunIntensity: 1.9,
    hemiSky: '#9bb4d8',
    hemiGround: '#4a403a',
    hemiIntensity: 0.92,
    skyTop: '#315482',
    skyHorizon: '#f2ab79',
    skyBottom: '#3c393e',
    fogColor: '#c9957b',
    fogDensity: 0.0021,
    lampFactor: 0.35,
    windowGlow: 0.3,
    exposure: 1.08,
  },
  {
    hour: 9.0,
    sunColor: '#fff2de',
    sunIntensity: 2.5,
    hemiSky: '#99c9f5',
    hemiGround: '#545861',
    hemiIntensity: 1.0,
    skyTop: '#2b6cb0',
    skyHorizon: '#b9daf5',
    skyBottom: '#6a7482',
    fogColor: '#a7cbe6',
    fogDensity: 0.0014,
    lampFactor: 0.0,
    windowGlow: 0.05,
    exposure: 1.04,
  },
  {
    hour: 13.0,
    sunColor: '#fff6e8',
    sunIntensity: 2.7,
    hemiSky: '#a8d3fb',
    hemiGround: '#5a5f66',
    hemiIntensity: 1.05,
    skyTop: '#2364aa',
    skyHorizon: '#c5e0f7',
    skyBottom: '#6f7882',
    fogColor: '#b4d2ea',
    fogDensity: 0.0013,
    lampFactor: 0.0,
    windowGlow: 0.0,
    exposure: 1.02,
  },
  {
    hour: 17.2,
    sunColor: '#ffd4a1',
    sunIntensity: 2.25,
    hemiSky: '#9ab4d6',
    hemiGround: '#4f4640',
    hemiIntensity: 0.95,
    skyTop: '#2f578c',
    skyHorizon: '#eab98d',
    skyBottom: '#4e4847',
    fogColor: '#c9a68a',
    fogDensity: 0.0018,
    lampFactor: 0.2,
    windowGlow: 0.18,
    exposure: 1.06,
  },
  {
    hour: 18.8,
    sunColor: '#ffaa6b',
    sunIntensity: 1.95,
    hemiSky: '#6f82b8',
    hemiGround: '#323846',
    hemiIntensity: 0.9,
    skyTop: '#243a6e',
    skyHorizon: '#f09460',
    skyBottom: '#2b3240',
    fogColor: '#8d6e6e',
    fogDensity: 0.0019,
    lampFactor: 0.62,
    windowGlow: 0.65,
    exposure: 1.04,
  },
  {
    hour: 20.5,
    sunColor: '#768ec7',
    sunIntensity: 0.7,
    hemiSky: '#2a3759',
    hemiGround: '#151822',
    hemiIntensity: 0.78,
    skyTop: '#0a1020',
    skyHorizon: '#232e47',
    skyBottom: '#0d1018',
    fogColor: '#162033',
    fogDensity: 0.0026,
    lampFactor: 1.0,
    windowGlow: 0.96,
    exposure: 1.24,
  },
  {
    hour: 24.0,
    sunColor: '#6d88c4',
    sunIntensity: 0.55,
    hemiSky: '#233252',
    hemiGround: '#131620',
    hemiIntensity: 0.72,
    skyTop: '#070b14',
    skyHorizon: '#162136',
    skyBottom: '#0b0e16',
    fogColor: '#121b2e',
    fogDensity: 0.0026,
    lampFactor: 1.0,
    windowGlow: 1.0,
    exposure: 1.25,
  },
];

export function formatClockLabel(timeOfDay: number): string {
  const hWrapped = ((timeOfDay % 24) + 24) % 24;
  const hh = Math.floor(hWrapped);
  const mm = Math.floor((hWrapped - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function computeEnvironmentState(
  timeOfDay: number,
  weather: WeatherType
): EnvironmentState {
  const hour = ((timeOfDay % 24) + 24) % 24;
  let k0 = KEYFRAMES[0];
  let k1 = KEYFRAMES[1];
  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    if (hour >= KEYFRAMES[i].hour && hour <= KEYFRAMES[i + 1].hour) {
      k0 = KEYFRAMES[i];
      k1 = KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, k1.hour - k0.hour);
  const t = clamp01((hour - k0.hour) / span);

  const wMeta = WEATHER_META[weather];
  const isOvercast = weather === 'overcast' || weather === 'rain' || weather === 'fog';
  const moodMix = weather === 'rain' ? 0.55 : weather === 'overcast' ? 0.42 : weather === 'fog' ? 0.48 : 0;

  // Sun rises at 6:00, peaks at 12:30, sets at 19:00; moon takes over at night
  const dayPhase = ((hour - 6) / 13) * Math.PI;
  const isDay = hour >= 5.5 && hour <= 19.5;
  const elevAngle = isDay
    ? Math.max(0.14, Math.sin(clamp01((hour - 5.5) / 14) * Math.PI) * 1.15)
    : Math.max(0.32, Math.sin(clamp01(((hour + 4.5) % 24) / 10) * Math.PI) * 0.9);
  const azim = isDay ? dayPhase * 0.9 - 0.4 : Math.PI + ((hour - 19.5) / 10) * 1.1;

  const r = 180;
  const sunPosition = {
    x: Math.cos(elevAngle) * Math.sin(azim) * r,
    y: Math.sin(elevAngle) * r,
    z: Math.cos(elevAngle) * Math.cos(azim) * r,
  };

  let sunColor = lerpColor(k0.sunColor, k1.sunColor, t);
  let sunIntensity = lerp(k0.sunIntensity, k1.sunIntensity, t);
  let hemiSky = lerpColor(k0.hemiSky, k1.hemiSky, t);
  let hemiGround = lerpColor(k0.hemiGround, k1.hemiGround, t);
  let hemiIntensity = lerp(k0.hemiIntensity, k1.hemiIntensity, t);
  let skyTop = lerpColor(k0.skyTop, k1.skyTop, t);
  let skyHorizon = lerpColor(k0.skyHorizon, k1.skyHorizon, t);
  let skyBottom = lerpColor(k0.skyBottom, k1.skyBottom, t);
  let fogColor = lerpColor(k0.fogColor, k1.fogColor, t);
  let fogDensity = lerp(k0.fogDensity, k1.fogDensity, t) + wMeta.fogBoost;
  let lampFactor = lerp(k0.lampFactor, k1.lampFactor, t);
  const windowGlow = lerp(k0.windowGlow, k1.windowGlow, t);
  const exposure = lerp(k0.exposure, k1.exposure, t);

  if (isOvercast) {
    const cloudTint = lerpColor('#1d2633', '#7f8fa4', clamp01(1 - lampFactor));
    skyTop = lerpColor(skyTop, cloudTint, moodMix);
    skyHorizon = lerpColor(skyHorizon, lerpColor('#232e3d', '#9ba8b8', clamp01(1 - lampFactor)), moodMix);
    fogColor = lerpColor(fogColor, lerpColor('#1a2230', '#8f9cac', clamp01(1 - lampFactor)), moodMix * 0.9);
    sunColor = lerpColor(sunColor, '#d0dce8', moodMix * 0.65);
    sunIntensity *= 1 - moodMix * 0.55;
    hemiSky = lerpColor(hemiSky, cloudTint, moodMix * 0.7);
    hemiIntensity *= 1.05;
    if (weather === 'rain' || weather === 'fog') {
      lampFactor = Math.max(lampFactor, 0.55);
    }
  }

  const roadRoughness = weather === 'rain' ? 0.16 : weather === 'fog' ? 0.42 : weather === 'overcast' ? 0.62 : 0.76;
  const roadMetalness = weather === 'rain' ? 0.48 : weather === 'fog' ? 0.18 : 0.08;

  return {
    timeOfDay: hour,
    sunAngle: elevAngle,
    sunPosition,
    sunColor,
    sunIntensity,
    hemiSkyColor: hemiSky,
    hemiGroundColor: hemiGround,
    hemiIntensity,
    fogColor,
    fogDensity,
    skyTopColor: skyTop,
    skyHorizonColor: skyHorizon,
    skyBottomColor: skyBottom,
    lampFactor: clamp01(lampFactor),
    windowGlow: clamp01(windowGlow),
    roadRoughness,
    roadMetalness,
    gripMultiplier: wMeta.grip,
    rainIntensity: wMeta.rain,
    exposure,
    timeLabel: formatClockLabel(hour),
  };
}
