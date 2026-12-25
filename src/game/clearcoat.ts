import * as THREE from 'three';
import { EnvironmentState, PaintFinish } from './types';

export type ClearcoatMode = 'off' | 'factory' | 'wet';

export interface ClearcoatParams {
  mode: ClearcoatMode;
  enabled: boolean;
  paintCoat: number;
  paintCoatRoughness: number;
  stripeCoat: number;
  carbonCoat: number;
  glassCoat: number;
  caliperCoat: number;
  secondaryRoughness: number;
  dropletNormalScale: number;
  envBoost: number;
}

/**
 * Pure multi-layer automotive clearcoat calculation combining paint finish,
 * dynamic weather wetness (rain beading), and live Garage user controls.
 */
export function computeClearcoatParams(
  finish: PaintFinish,
  env: EnvironmentState,
  mode: ClearcoatMode = 'factory',
  userStrength = 1.0,
  userRoughness = 0.04
): ClearcoatParams {
  const s = Math.max(0, Math.min(1.5, userStrength));
  const r = Math.max(0.0, Math.min(0.6, userRoughness));
  const wet = Math.max(0, Math.min(1, env.rainIntensity));

  if (mode === 'off' || s <= 0.01) {
    return {
      mode,
      enabled: false,
      paintCoat: 0,
      paintCoatRoughness: 0.5,
      stripeCoat: 0,
      carbonCoat: 0,
      glassCoat: 0,
      caliperCoat: 0,
      secondaryRoughness: 0.5,
      dropletNormalScale: 0,
      envBoost: 0.85,
    };
  }

  const baseFinishCoat =
    finish === 'matte' ? 0.14 : finish === 'pearl' ? 1.0 : finish === 'metallic' ? 1.0 : 0.96;
  const baseFinishRoughness =
    finish === 'matte' ? Math.max(r, 0.42) : finish === 'pearl' ? r * 0.9 : r;

  if (mode === 'wet') {
    // Ultra-glossy showroom wet-wax lacquer with crisp beaded water droplets
    const paintCoat = Math.min(1.0, Math.max(0.75, baseFinishCoat) * Math.max(0.6, s));
    const paintCoatRoughness = Math.max(0.01, Math.min(0.18, r * 0.4 + 0.008));
    const dropletNormalScale = Math.min(0.45, 0.18 + wet * 0.24) * Math.min(1.15, s);
    return {
      mode,
      enabled: true,
      paintCoat,
      paintCoatRoughness,
      stripeCoat: Math.min(1.0, 0.98 * s),
      carbonCoat: Math.min(1.0, 0.96 * s),
      glassCoat: Math.min(1.0, 1.0 * s),
      caliperCoat: Math.min(1.0, 0.92 * s),
      secondaryRoughness: Math.max(0.015, paintCoatRoughness + 0.01),
      dropletNormalScale,
      envBoost: 1.08,
    };
  }

  // Factory mode: preserves matte vs gloss/metallic/pearl identity while reacting to rain
  const rainCoatLift = finish === 'matte' ? wet * 0.55 : wet * 0.12;
  const paintCoat = Math.min(1.0, (baseFinishCoat + rainCoatLift) * s);
  const paintCoatRoughness = Math.max(
    0.015,
    Math.min(0.68, baseFinishRoughness * (1 - wet * 0.55))
  );
  const dropletNormalScale = wet > 0.05 ? Math.min(0.4, wet * 0.34 * Math.min(1.15, s)) : 0;

  return {
    mode,
    enabled: true,
    paintCoat,
    paintCoatRoughness,
    stripeCoat: Math.min(1.0, (0.95 + wet * 0.05) * s),
    carbonCoat: Math.min(1.0, (0.85 + wet * 0.12) * s),
    glassCoat: Math.min(1.0, 1.0 * s),
    caliperCoat: Math.min(1.0, (0.82 + wet * 0.14) * s),
    secondaryRoughness: Math.max(0.02, Math.min(0.45, paintCoatRoughness + 0.03)),
    dropletNormalScale,
    envBoost: 1.0 + wet * 0.08,
  };
}

/**
 * Generates a seamless procedural normal map of fine rain droplets and soft
 * curved clearcoat polish beads for MeshPhysicalMaterial.clearcoatNormalMap.
 * Because Three.js evaluates clearcoatNormalMap separately from base normalMap,
 * metallic paint flakes stay beneath the glossy top lacquer layer.
 */
export function createClearcoatDropletNormalTexture(size = 256): THREE.CanvasTexture {
  const height = new Float32Array(size * size);

  // Deterministic pseudo-random helper for repeatable beads
  let seed = 133791;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Layer 1: very subtle mirror-buffed lacquer wave
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      height[y * size + x] =
        (Math.sin(u * 3 + v * 2) * 0.5 + Math.cos(u * 2 - v * 4) * 0.5) * 0.018;
    }
  }

  // Layer 2: seamless wrapped spherical water droplets (varying radii)
  const addDroplet = (cx: number, cy: number, radius: number, peak: number) => {
    const rCeil = Math.ceil(radius);
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      const py = (cy + dy + size * 2) % size;
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const px = (cx + dx + size * 2) % size;
        const dist = Math.hypot(dx, dy);
        if (dist >= radius) continue;
        const t = 1 - dist / radius;
        const dome = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t))) * t * 1.25 * peak;
        const idx = py * size + px;
        if (dome > height[idx]) height[idx] = dome;
      }
    }
  };

  // Sparse mist beads so flat panels keep liquid deep base color between droplets
  for (let i = 0; i < 95; i++) {
    addDroplet(Math.floor(rand() * size), Math.floor(rand() * size), 2.4 + rand() * 2.4, 0.36 + rand() * 0.28);
  }
  // Distinct larger rain droplets catching crisp sky/lamp glints
  for (let i = 0; i < 38; i++) {
    addDroplet(Math.floor(rand() * size), Math.floor(rand() * size), 5.2 + rand() * 4.8, 0.65 + rand() * 0.38);
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const strength = 1.65;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dX = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dY = (height[ym * size + x] - height[yp * size + x]) * strength; // OpenGL +Y tangent up
      const nx = -dX;
      const ny = -dY;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.needsUpdate = true;
  return tex;
}
