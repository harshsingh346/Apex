export interface Vec2 {
  x: number;
  z: number;
}

export interface TrackSample {
  x: number;
  z: number;
  tx: number; // unit tangent X
  tz: number; // unit tangent Z
  nx: number; // unit right normal X
  nz: number; // unit right normal Z
  s: number; // cumulative arc length from start line
  halfWidth: number;
  curvature: number; // signed rad/m
  district: 'downtown' | 'waterfront' | 'midtown' | 'park';
}

export interface TrackProjection {
  index: number;
  s: number;
  offset: number; // signed lateral distance along right normal
  absOffset: number;
  sample: TrackSample;
  distSq: number;
}

export interface BuildingFootprint {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotation: number;
  style: 'glass' | 'concrete' | 'midrise' | 'tower';
  accent: string;
  district: 'downtown' | 'waterfront' | 'midtown' | 'park';
}

export interface TreePlacement {
  x: number;
  z: number;
  scale: number;
  variant: number;
}

export interface StreetLampPlacement {
  x: number;
  z: number;
  rotation: number;
  side: -1 | 1;
}

export interface BillboardPlacement {
  x: number;
  z: number;
  rotation: number;
  width: number;
  height: number;
  color: string;
  title: string;
  subtitle: string;
}

export interface TrackData {
  samples: TrackSample[];
  length: number;
  halfWidth: number;
  barrierHalfWidth: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  buildings: BuildingFootprint[];
  trees: TreePlacement[];
  lamps: StreetLampPlacement[];
  billboards: BillboardPlacement[];
  checkpoints: number[]; // arc lengths s for checkpoints 0..3
}

// Hand-crafted metropolitan circuit (~1.65 km lap) with:
// - wide start/finish straight along +Z
// - sweeping harbor curve
// - technical downtown chicane
// - fast back straight
// - hairpin corner back to start grid
const CONTROL_POINTS: Array<{ x: number; z: number; halfWidth?: number; district: TrackSample['district'] }> = [
  { x: 0, z: -90, halfWidth: 11.5, district: 'downtown' },
  { x: 0, z: 0, halfWidth: 11.5, district: 'downtown' },
  { x: 0, z: 115, halfWidth: 11.5, district: 'downtown' },
  { x: 26, z: 195, halfWidth: 11.0, district: 'waterfront' },
  { x: 105, z: 230, halfWidth: 11.0, district: 'waterfront' },
  { x: 195, z: 210, halfWidth: 11.0, district: 'waterfront' },
  { x: 255, z: 145, halfWidth: 10.5, district: 'waterfront' },
  { x: 250, z: 50, halfWidth: 10.5, district: 'park' },
  { x: 185, z: -5, halfWidth: 10.5, district: 'park' },
  { x: 215, z: -95, halfWidth: 10.5, district: 'midtown' },
  { x: 265, z: -180, halfWidth: 10.5, district: 'midtown' },
  { x: 195, z: -255, halfWidth: 11.0, district: 'midtown' },
  { x: 95, z: -245, halfWidth: 11.0, district: 'midtown' },
  { x: 25, z: -190, halfWidth: 11.5, district: 'downtown' },
];

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

// Deterministic pseudo-random generator for reproducible city skyline
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedTrack: TrackData | null = null;

export function getCityTrack(): TrackData {
  if (cachedTrack) return cachedTrack;

  const n = CONTROL_POINTS.length;
  const subdivs = 28;
  const rawPts: Array<{ x: number; z: number; halfWidth: number; district: TrackSample['district'] }> = [];

  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    const hw1 = p1.halfWidth ?? 11.0;
    const hw2 = p2.halfWidth ?? 11.0;

    for (let j = 0; j < subdivs; j++) {
      const t = j / subdivs;
      rawPts.push({
        x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
        z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
        halfWidth: hw1 + (hw2 - hw1) * t,
        district: t < 0.5 ? p1.district : p2.district,
      });
    }
  }

  const total = rawPts.length;
  const samples: TrackSample[] = [];
  let accumS = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < total; i++) {
    const prev = rawPts[(i - 1 + total) % total];
    const curr = rawPts[i];
    const next = rawPts[(i + 1) % total];

    if (i > 0) {
      accumS += Math.hypot(curr.x - prev.x, curr.z - prev.z);
    }

    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // Right-hand normal when heading along (tx, tz)
    const nx = -tz;
    const nz = tx;

    const prev2 = rawPts[(i - 3 + total) % total];
    const next2 = rawPts[(i + 3) % total];
    const a1 = Math.atan2(curr.x - prev2.x, curr.z - prev2.z);
    const a2 = Math.atan2(next2.x - curr.x, next2.z - curr.z);
    let dAngle = a2 - a1;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    while (dAngle < -Math.PI) dAngle += Math.PI * 2;
    const segLen = Math.hypot(curr.x - prev2.x, curr.z - prev2.z) || 1;
    const curvature = dAngle / segLen;

    minX = Math.min(minX, curr.x - curr.halfWidth);
    maxX = Math.max(maxX, curr.x + curr.halfWidth);
    minZ = Math.min(minZ, curr.z - curr.halfWidth);
    maxZ = Math.max(maxZ, curr.z + curr.halfWidth);

    samples.push({
      x: curr.x,
      z: curr.z,
      tx,
      tz,
      nx,
      nz,
      s: accumS,
      halfWidth: curr.halfWidth,
      curvature,
      district: curr.district,
    });
  }

  const last = samples[total - 1];
  const first = samples[0];
  const closingLen = Math.hypot(first.x - last.x, first.z - last.z);
  const length = accumS + closingLen;

  // Shift arc lengths so s=0 is at the straightaway start/finish line near (0, 0)
  let startIdx = 0;
  let bestStartDist = Infinity;
  for (let i = 0; i < total; i++) {
    const d = Math.hypot(samples[i].x - 0, samples[i].z - 0);
    if (d < bestStartDist) {
      bestStartDist = d;
      startIdx = i;
    }
  }
  const rotated: TrackSample[] = [];
  let sCursor = 0;
  for (let k = 0; k < total; k++) {
    const src = samples[(startIdx + k) % total];
    if (k > 0) {
      const prev = rotated[k - 1];
      sCursor += Math.hypot(src.x - prev.x, src.z - prev.z);
    }
    rotated.push({
      ...src,
      s: sCursor,
    });
  }

  const checkpoints = [length * 0.25, length * 0.5, length * 0.75];

  const trackCore: TrackData = {
    samples: rotated,
    length,
    halfWidth: 11.0,
    barrierHalfWidth: 12.6,
    bounds: { minX, maxX, minZ, maxZ },
    buildings: [],
    trees: [],
    lamps: [],
    billboards: [],
    checkpoints,
  };

  // Generate street lamps, trees, billboards, and skyline buildings with clear track setbacks
  const rand = mulberry32(20261225);

  // Street lamps along both edges
  for (let i = 0; i < rotated.length; i += 6) {
    const sm = rotated[i];
    const side: -1 | 1 = i % 12 === 0 ? 1 : -1;
    const dist = sm.halfWidth + 3.0;
    const angle = Math.atan2(sm.tx, sm.tz) + (side === 1 ? -Math.PI / 2 : Math.PI / 2);
    trackCore.lamps.push({
      x: sm.x + sm.nx * side * dist,
      z: sm.z + sm.nz * side * dist,
      rotation: angle,
      side,
    });
  }

  // Sponsor / district billboards near sweeping bends
  const billboardDefs = [
    { title: 'METRO GRAND PRIX', subtitle: 'CITY CIRCUIT', color: '#f59e0b' },
    { title: 'VELOCE MOTORS', subtitle: 'EST. 1998', color: '#dc2626' },
    { title: 'HARBOR DRIVE', subtitle: 'WATERFRONT SECTOR', color: '#0ea5e9' },
    { title: 'APEX TYRES', subtitle: 'ALL-WEATHER GRIP', color: '#e2e8f0' },
  ];
  for (let b = 0; b < 8; b++) {
    const idx = Math.floor(((b + 0.5) / 8) * rotated.length);
    const sm = rotated[idx];
    const side = b % 2 === 0 ? 1 : -1;
    const dist = sm.halfWidth + 7.5;
    const bx = sm.x + sm.nx * side * dist;
    const bz = sm.z + sm.nz * side * dist;
    const nearest = projectOntoTrack(trackCore, bx, bz);
    if (nearest.absOffset < sm.halfWidth + 5.2) continue;
    const def = billboardDefs[b % billboardDefs.length];
    trackCore.billboards.push({
      x: bx,
      z: bz,
      rotation: Math.atan2(-sm.tx, -sm.tz),
      width: 12,
      height: 4.4,
      color: def.color,
      title: def.title,
      subtitle: def.subtitle,
    });
  }

  // Helper to check if a footprint clears the entire track corridor
  const isClearOfTrack = (x: number, z: number, pad: number): boolean => {
    for (let i = 0; i < rotated.length; i += 2) {
      const sm = rotated[i];
      const d = Math.hypot(x - sm.x, z - sm.z);
      if (d < sm.halfWidth + pad) return false;
    }
    return true;
  };

  // Helper to avoid overlapping buildings
  const overlapsBuilding = (x: number, z: number, radius: number): boolean => {
    for (const b of trackCore.buildings) {
      const br = Math.hypot(b.width, b.depth) * 0.45;
      if (Math.hypot(x - b.x, z - b.z) < radius + br + 3) return true;
    }
    return false;
  };

  const accentPalette = ['#f59e0b', '#38bdf8', '#ef4444', '#e2e8f0', '#fb923c'];

  // Place roadside skyline buildings flanking every track segment
  for (let i = 0; i < rotated.length; i += 5) {
    const sm = rotated[i];
    for (const side of [-1, 1] as const) {
      const tierCount = sm.district === 'downtown' ? 2 : 1;
      for (let tier = 0; tier < tierCount; tier++) {
        const w = 16 + rand() * 18;
        const d = 14 + rand() * 16;
        const setback = sm.halfWidth + 16 + Math.max(w, d) * 0.55 + tier * 30 + rand() * 10;
        const bx = sm.x + sm.nx * side * setback;
        const bz = sm.z + sm.nz * side * setback;
        const radius = Math.hypot(w, d) * 0.48;

        if (!isClearOfTrack(bx, bz, radius + 5.5)) continue;
        if (overlapsBuilding(bx, bz, radius)) continue;

        let height = 22 + rand() * 38;
        let style: BuildingFootprint['style'] = 'midrise';
        if (sm.district === 'downtown') {
          height = 48 + rand() * 96 + tier * 18;
          style = rand() > 0.35 ? 'glass' : 'tower';
        } else if (sm.district === 'midtown') {
          height = 30 + rand() * 58;
          style = rand() > 0.5 ? 'concrete' : 'glass';
        } else if (sm.district === 'waterfront') {
          height = 18 + rand() * 34;
          style = rand() > 0.4 ? 'glass' : 'concrete';
        } else {
          if (rand() > 0.45) continue;
          height = 16 + rand() * 24;
          style = 'midrise';
        }

        const rot = Math.atan2(sm.tx, sm.tz) + (rand() > 0.5 ? 0 : Math.PI / 2);
        trackCore.buildings.push({
          x: bx,
          z: bz,
          width: w,
          depth: d,
          height,
          rotation: rot,
          style,
          accent: accentPalette[Math.floor(rand() * accentPalette.length)],
          district: sm.district,
        });
      }
    }
  }

  // Fill outer skyline ring for full horizon enclosure
  for (let i = 0; i < 65; i++) {
    const angle = (i / 65) * Math.PI * 2 + (rand() - 0.5) * 0.12;
    const dist = 340 + rand() * 140;
    const bx = 120 + Math.cos(angle) * dist;
    const bz = -10 + Math.sin(angle) * dist;
    const w = 24 + rand() * 28;
    const d = 24 + rand() * 28;
    const radius = Math.hypot(w, d) * 0.45;
    if (!isClearOfTrack(bx, bz, radius + 24)) continue;
    if (overlapsBuilding(bx, bz, radius)) continue;
    trackCore.buildings.push({
      x: bx,
      z: bz,
      width: w,
      depth: d,
      height: 45 + rand() * 120,
      rotation: angle,
      style: rand() > 0.4 ? 'glass' : 'tower',
      accent: accentPalette[Math.floor(rand() * accentPalette.length)],
      district: 'downtown',
    });
  }

  // Trees along park district and sidewalks
  for (let i = 0; i < rotated.length; i += 3) {
    const sm = rotated[i];
    const chance = sm.district === 'park' ? 0.92 : sm.district === 'waterfront' ? 0.65 : 0.35;
    for (const side of [-1, 1] as const) {
      if (rand() > chance) continue;
      const dist = sm.halfWidth + 5.0 + rand() * 4.5;
      const tx = sm.x + sm.nx * side * dist;
      const tz = sm.z + sm.nz * side * dist;
      if (!isClearOfTrack(tx, tz, 4.0)) continue;
      let hitBuilding = false;
      for (const b of trackCore.buildings) {
        if (Math.hypot(tx - b.x, tz - b.z) < Math.hypot(b.width, b.depth) * 0.45 + 2.5) {
          hitBuilding = true;
          break;
        }
      }
      if (hitBuilding) continue;
      trackCore.trees.push({
        x: tx,
        z: tz,
        scale: 0.85 + rand() * 0.35,
        variant: Math.floor(rand() * 3),
      });
    }
  }

  cachedTrack = trackCore;
  return trackCore;
}

export function sampleTrackAtS(track: TrackData, s: number): TrackSample {
  const wrapped = ((s % track.length) + track.length) % track.length;
  const samples = track.samples;
  // Binary search
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const segLen = lo === samples.length - 1 ? track.length - a.s : b.s - a.s;
  const t = segLen > 1e-4 ? (wrapped - a.s) / segLen : 0;

  const tx = a.tx + (b.tx - a.tx) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(tx, tz) || 1;
  const utx = tx / tLen;
  const utz = tz / tLen;

  return {
    x: a.x + (b.x - a.x) * t,
    z: a.z + (b.z - a.z) * t,
    tx: utx,
    tz: utz,
    nx: -utz,
    nz: utx,
    s: wrapped,
    halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * t,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    district: a.district,
  };
}

export function projectOntoTrack(
  track: TrackData,
  x: number,
  z: number,
  hintIndex?: number
): TrackProjection {
  const samples = track.samples;
  const n = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
    // Fast local window search
    const radius = 26;
    for (let d = -radius; d <= radius; d++) {
      const idx = (hintIndex + d + n) % n;
      const sm = samples[idx];
      const dx = x - sm.x;
      const dz = z - sm.z;
      const ds = dx * dx + dz * dz;
      if (ds < bestDistSq) {
        bestDistSq = ds;
        bestIdx = idx;
      }
    }
  }

  // Fallback full scan if too far or no hint
  if (bestDistSq > 1600) {
    for (let i = 0; i < n; i++) {
      const sm = samples[i];
      const dx = x - sm.x;
      const dz = z - sm.z;
      const ds = dx * dx + dz * dz;
      if (ds < bestDistSq) {
        bestDistSq = ds;
        bestIdx = i;
      }
    }
  }

  const sm = samples[bestIdx];
  const rx = x - sm.x;
  const rz = z - sm.z;
  const along = rx * sm.tx + rz * sm.tz;
  const offset = rx * sm.nx + rz * sm.nz;
  const s = ((sm.s + along) % track.length + track.length) % track.length;

  return {
    index: bestIdx,
    s,
    offset,
    absOffset: Math.abs(offset),
    sample: sm,
    distSq: bestDistSq,
  };
}

export interface GridSlot {
  x: number;
  z: number;
  heading: number;
  s: number;
  offset: number;
}

export function getStartingGrid(track: TrackData, count: number): GridSlot[] {
  const slots: GridSlot[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const offset = col === 0 ? -3.4 : 3.4;
    const s = ((track.length - 10 - row * 8.5) % track.length + track.length) % track.length;
    const sm = sampleTrackAtS(track, s);
    slots.push({
      x: sm.x + sm.nx * offset,
      z: sm.z + sm.nz * offset,
      heading: Math.atan2(sm.tx, sm.tz),
      s,
      offset,
    });
  }
  return slots;
}
