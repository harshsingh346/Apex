import * as THREE from 'three';

export type FractalTreeSpecies = 'oak' | 'elm' | 'birch';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface FractalBranchSegment {
  start: Vec3Tuple;
  end: Vec3Tuple;
  rBottom: number;
  rTop: number;
  depth: number;
  isRootFlare?: boolean;
  isTip: boolean;
  shade: number;
}

export interface FractalFoliageCluster {
  pos: Vec3Tuple;
  dir: Vec3Tuple;
  radius: number;
  depth: number;
  crownHeightNorm: number;
  crownRadialNorm: number;
  seed: number;
}

export interface FractalTreeOptions {
  species: FractalTreeSpecies;
  trunkLength: number;
  baseRadius: number;
  maxDepth: number;
  initialBranches: number;
  branchFactor: number;
  lengthDecay: number;
  radiusDecay: number;
  spreadAngleRad: number;
  upBias: number;
  twistJitter: number;
}

export interface FractalTreeSkeleton {
  species: FractalTreeSpecies;
  branches: FractalBranchSegment[];
  foliage: FractalFoliageCluster[];
  height: number;
  crownRadius: number;
  crownCenterY: number;
}

export const FRACTAL_TREE_PRESETS: Record<FractalTreeSpecies, FractalTreeOptions> = {
  oak: {
    species: 'oak',
    trunkLength: 2.05,
    baseRadius: 0.3,
    maxDepth: 4,
    initialBranches: 3,
    branchFactor: 2,
    lengthDecay: 0.75,
    radiusDecay: 0.66,
    spreadAngleRad: 0.72,
    upBias: 0.14,
    twistJitter: 0.42,
  },
  elm: {
    species: 'elm',
    trunkLength: 2.35,
    baseRadius: 0.27,
    maxDepth: 4,
    initialBranches: 3,
    branchFactor: 2,
    lengthDecay: 0.74,
    radiusDecay: 0.65,
    spreadAngleRad: 0.56,
    upBias: 0.26,
    twistJitter: 0.35,
  },
  birch: {
    species: 'birch',
    trunkLength: 2.25,
    baseRadius: 0.19,
    maxDepth: 4,
    initialBranches: 3,
    branchFactor: 2,
    lengthDecay: 0.73,
    radiusDecay: 0.67,
    spreadAngleRad: 0.46,
    upBias: 0.3,
    twistJitter: 0.48,
  },
};

export const FRACTAL_SPECIES_ORDER: readonly FractalTreeSpecies[] = ['oak', 'elm', 'birch'] as const;

export const FRACTAL_VARIANT_SEEDS = [104729, 224737, 350377] as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function vNorm(v: Vec3Tuple): Vec3Tuple {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function vCross(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function makeBasis(dir: Vec3Tuple): { u: Vec3Tuple; v: Vec3Tuple } {
  const ref = Math.abs(dir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  const u = vNorm(vCross(dir, ref));
  const v = vNorm(vCross(dir, u));
  return { u, v };
}

/**
 * Pure deterministic recursive 3D fractal tree skeleton generator.
 * Uses only plain JS math so topology invariants can be unit-tested in Node.
 */
export function generateFractalTreeSkeleton(
  seed: number,
  options: FractalTreeOptions
): FractalTreeSkeleton {
  const rng = mulberry32(seed);
  const branches: FractalBranchSegment[] = [];
  const rawFoliage: Array<{ pos: Vec3Tuple; dir: Vec3Tuple; radius: number; depth: number; seed: number }> = [];

  // Root flare anchored slightly beneath y = 0 so slopes/seams never show a gap
  branches.push({
    start: { x: 0, y: -0.06, z: 0 },
    end: { x: 0, y: 0.58, z: 0 },
    rBottom: options.baseRadius * 1.48,
    rTop: options.baseRadius * 1.02,
    depth: 0,
    isRootFlare: true,
    isTip: false,
    shade: 0.0,
  });

  // Lower trunk splits into two slightly curved segments for organic silhouette
  const leanX = (rng() - 0.5) * 0.09;
  const leanZ = (rng() - 0.5) * 0.09;
  const midLen = options.trunkLength * 0.52;
  const midPos: Vec3Tuple = { x: leanX * midLen, y: 0.52 + midLen, z: leanZ * midLen };
  const midRadius = options.baseRadius * 0.88;

  branches.push({
    start: { x: 0, y: 0.5, z: 0 },
    end: midPos,
    rBottom: options.baseRadius * 1.02,
    rTop: midRadius,
    depth: 0,
    isTip: false,
    shade: 0.08,
  });

  const topDir = vNorm({
    x: leanX * 0.4 + (rng() - 0.5) * 0.1,
    y: 1.0,
    z: leanZ * 0.4 + (rng() - 0.5) * 0.1,
  });
  const remLen = options.trunkLength * 0.5;
  const crownStart: Vec3Tuple = {
    x: midPos.x + topDir.x * remLen,
    y: midPos.y + topDir.y * remLen,
    z: midPos.z + topDir.z * remLen,
  };
  const crownBaseRadius = options.baseRadius * 0.78;

  branches.push({
    start: { x: midPos.x, y: midPos.y - 0.06, z: midPos.z },
    end: crownStart,
    rBottom: midRadius,
    rTop: crownBaseRadius,
    depth: 0,
    isTip: false,
    shade: 0.18,
  });

  const grow = (
    origin: Vec3Tuple,
    parentDir: Vec3Tuple,
    len: number,
    radius: number,
    depth: number,
    azimuthPhase: number
  ): void => {
    const isTipLevel = depth >= options.maxDepth;
    const count =
      depth === 1
        ? options.initialBranches
        : depth === 2
          ? options.species === 'oak'
            ? rng() > 0.35
              ? 3
              : 2
            : options.branchFactor
          : options.branchFactor;

    const { u, v } = makeBasis(parentDir);

    // Birch retains a slightly stronger central leader at depth 1
    for (let i = 0; i < count; i++) {
      const isLeader = options.species === 'birch' && depth === 1 && i === 0;
      const az =
        azimuthPhase + (i / count) * Math.PI * 2 + (rng() - 0.5) * options.twistJitter;
      const spreadJitter = 0.78 + rng() * 0.44;
      const tilt = isLeader
        ? options.spreadAngleRad * 0.35
        : options.spreadAngleRad * spreadJitter * (0.94 + depth * 0.08);

      const sinT = Math.sin(tilt);
      const cosT = Math.cos(tilt);
      const radialX = u.x * Math.cos(az) + v.x * Math.sin(az);
      const radialY = u.y * Math.cos(az) + v.y * Math.sin(az);
      const radialZ = u.z * Math.cos(az) + v.z * Math.sin(az);

      // Phototropism pulls outer/upper limbs slightly upward toward sunlight
      const upWeight = options.upBias * (1.0 - depth * 0.08);
      const dir = vNorm({
        x: parentDir.x * cosT + radialX * sinT,
        y: parentDir.y * cosT + radialY * sinT + upWeight,
        z: parentDir.z * cosT + radialZ * sinT,
      });

      const segLen = len * (isLeader ? 1.12 : 0.84 + rng() * 0.32);
      const rBottom = radius * (isLeader ? 0.88 : 0.82 + rng() * 0.14);
      const rTop = Math.max(0.022, rBottom * options.radiusDecay);

      // Slight tuck into parent endpoint prevents gaps at forks
      const tuck = Math.min(0.08, len * 0.09);
      const start: Vec3Tuple = {
        x: origin.x - parentDir.x * tuck,
        y: origin.y - parentDir.y * tuck,
        z: origin.z - parentDir.z * tuck,
      };
      const end: Vec3Tuple = {
        x: origin.x + dir.x * segLen,
        y: origin.y + dir.y * segLen,
        z: origin.z + dir.z * segLen,
      };

      branches.push({
        start,
        end,
        rBottom,
        rTop,
        depth,
        isTip: isTipLevel,
        shade: Math.min(1, 0.22 + depth * 0.19 + rng() * 0.08),
      });

      if (isTipLevel) {
        const baseClusterR =
          options.species === 'oak' ? 0.88 : options.species === 'elm' ? 0.82 : 0.68;
        rawFoliage.push({
          pos: {
            x: end.x + dir.x * 0.08,
            y: end.y + dir.y * 0.06,
            z: end.z + dir.z * 0.08,
          },
          dir,
          radius: baseClusterR * (0.86 + rng() * 0.38),
          depth,
          seed: rng(),
        });
      } else {
        // Lush yet airy sub-crown sprouts on outer secondary twigs so interior forks stay visible
        if (depth === options.maxDepth - 1 && rng() > 0.18) {
          const midR = options.species === 'birch' ? 0.48 : 0.6;
          rawFoliage.push({
            pos: {
              x: (origin.x + end.x) * 0.55 + dir.x * 0.12,
              y: (origin.y + end.y) * 0.55 + 0.08,
              z: (origin.z + end.z) * 0.55 + dir.z * 0.12,
            },
            dir,
            radius: midR * (0.85 + rng() * 0.34),
            depth,
            seed: rng(),
          });
        }

        const nextLen = segLen * options.lengthDecay;
        const nextRad = Math.max(0.025, rTop * 1.02);
        grow(end, dir, nextLen, nextRad, depth + 1, az + 1.15 + rng() * 0.5);
      }
    }
  };

  grow(
    crownStart,
    topDir,
    options.trunkLength * options.lengthDecay,
    crownBaseRadius,
    1,
    rng() * Math.PI * 2
  );

  // Measure height and crown bounds for lighting normals & AO grading
  let maxY = 0;
  let minFoliageY = Infinity;
  let maxFoliageY = -Infinity;
  let maxRadial = 0.01;
  for (const b of branches) {
    if (b.end.y > maxY) maxY = b.end.y;
  }
  for (const f of rawFoliage) {
    if (f.pos.y < minFoliageY) minFoliageY = f.pos.y;
    if (f.pos.y > maxFoliageY) maxFoliageY = f.pos.y;
    const rad = Math.hypot(f.pos.x, f.pos.z);
    if (rad > maxRadial) maxRadial = rad;
  }
  if (!Number.isFinite(minFoliageY)) {
    minFoliageY = options.trunkLength;
    maxFoliageY = maxY;
  }
  const spanY = Math.max(0.5, maxFoliageY - minFoliageY);
  const crownCenterY = (minFoliageY + maxFoliageY) * 0.46;

  const foliage: FractalFoliageCluster[] = rawFoliage.map((f) => ({
    ...f,
    crownHeightNorm: Math.max(0, Math.min(1, (f.pos.y - minFoliageY) / spanY)),
    crownRadialNorm: Math.max(0, Math.min(1, Math.hypot(f.pos.x, f.pos.z) / maxRadial)),
  }));

  return {
    species: options.species,
    branches,
    foliage,
    height: maxY,
    crownRadius: maxRadial,
    crownCenterY,
  };
}

interface BarkPalette {
  root: THREE.Color;
  trunk: THREE.Color;
  twig: THREE.Color;
}

interface FoliagePalette {
  inner: THREE.Color;
  mid: THREE.Color;
  sunTip: THREE.Color;
}

function getPalettes(species: FractalTreeSpecies): { bark: BarkPalette; foliage: FoliagePalette } {
  if (species === 'oak') {
    return {
      bark: {
        root: new THREE.Color(0x281c14),
        trunk: new THREE.Color(0x4f3b2c),
        twig: new THREE.Color(0x6e5642),
      },
      foliage: {
        inner: new THREE.Color(0x18341f),
        mid: new THREE.Color(0x2f6336),
        sunTip: new THREE.Color(0x5c964d),
      },
    };
  }
  if (species === 'elm') {
    return {
      bark: {
        root: new THREE.Color(0x2a221b),
        trunk: new THREE.Color(0x52453a),
        twig: new THREE.Color(0x746454),
      },
      foliage: {
        inner: new THREE.Color(0x1a3826),
        mid: new THREE.Color(0x326b42),
        sunTip: new THREE.Color(0x63a258),
      },
    };
  }
  // Birch: warm silvery bark contrasting with dark base & fine warm twigs
  return {
    bark: {
      root: new THREE.Color(0x36312c),
      trunk: new THREE.Color(0xcac2b6),
      twig: new THREE.Color(0x7c6a56),
    },
    foliage: {
      inner: new THREE.Color(0x1f4324),
      mid: new THREE.Color(0x3f7d3a),
      sunTip: new THREE.Color(0x78b856),
    },
  };
}

function buildBarkGeometry(skeleton: FractalTreeSkeleton, palette: BarkPalette): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upAxis = new THREE.Vector3(0, 1, 0);
  const segDir = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const cBot = new THREE.Color();
  const cTop = new THREE.Color();

  for (const seg of skeleton.branches) {
    const dx = seg.end.x - seg.start.x;
    const dy = seg.end.y - seg.start.y;
    const dz = seg.end.z - seg.start.z;
    const length = Math.hypot(dx, dy, dz);
    if (length < 0.001) continue;

    segDir.set(dx / length, dy / length, dz / length);
    q.setFromUnitVectors(upAxis, segDir);

    const radialSegs = seg.isRootFlare ? 7 : seg.depth === 0 ? 6 : seg.depth <= 2 ? 5 : 4;
    const slope = (seg.rBottom - seg.rTop) / length;

    if (skeleton.species === 'birch') {
      if (seg.isRootFlare) {
        cBot.copy(palette.root);
        cTop.copy(palette.trunk).lerp(palette.root, 0.25);
      } else if (seg.depth === 0) {
        cBot.copy(palette.trunk).lerp(palette.root, seg.shade < 0.1 ? 0.25 : 0.05);
        cTop.copy(palette.trunk);
      } else if (seg.depth === 1) {
        cBot.copy(palette.trunk).lerp(palette.twig, 0.22);
        cTop.copy(palette.trunk).lerp(palette.twig, 0.58);
      } else {
        cBot.copy(palette.twig).multiplyScalar(0.88 + seg.shade * 0.18);
        cTop.copy(palette.twig).multiplyScalar(0.95 + seg.shade * 0.2);
      }
    } else {
      cBot.copy(palette.root).lerp(palette.trunk, Math.min(1, seg.shade * 1.35));
      cTop.copy(palette.trunk).lerp(palette.twig, Math.min(1, seg.shade));
    }

    const baseVert = positions.length / 3;
    for (let ring = 0; ring <= 1; ring++) {
      const r = ring === 0 ? seg.rBottom : seg.rTop;
      const yLocal = ring === 0 ? 0 : length;
      const col = ring === 0 ? cBot : cTop;
      const vCoord = ring;

      for (let i = 0; i <= radialSegs; i++) {
        const theta = (i / radialSegs) * Math.PI * 2;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);

        // Subtle organic fluting on root flare
        const flute = seg.isRootFlare && ring === 0 ? 1 + Math.sin(theta * 4) * 0.14 : 1;
        p.set(cos * r * flute, yLocal, sin * r * flute).applyQuaternion(q);
        positions.push(seg.start.x + p.x, seg.start.y + p.y, seg.start.z + p.z);

        n.set(cos, slope, sin).normalize().applyQuaternion(q).normalize();
        normals.push(n.x, n.y, n.z);

        // Darken crevices between root flutes gently
        const fluteShade = seg.isRootFlare && ring === 0 ? 0.9 + Math.sin(theta * 4) * 0.1 : 1;
        colors.push(col.r * fluteShade, col.g * fluteShade, col.b * fluteShade);
        uvs.push(i / radialSegs, vCoord);
      }
    }

    const row = radialSegs + 1;
    for (let i = 0; i < radialSegs; i++) {
      const a = baseVert + i;
      const b = baseVert + i + 1;
      const c = baseVert + row + i;
      const d = baseVert + row + i + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds layered arched botanical leaf-frond clusters (not solid blobs!) so light
 * filters naturally between visible fractal branches and silhouettes read crisp.
 */
function buildFoliageGeometry(skeleton: FractalTreeSkeleton, palette: FoliagePalette): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const localPos = new THREE.Vector3();
  const worldPos = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const col = new THREE.Color();

  // Slightly arched broader diamond leaf-sprig template (5 vertices, 4 triangles, double-sided)
  const sprigVerts: Array<[number, number, number, number, number]> = [
    [0.0, 0.0, -0.66, 0.5, 0.0], // base
    [-0.68, 0.18, 0.02, 0.0, 0.5], // left wing
    [0.0, 0.28, 0.04, 0.5, 0.5], // arched center ridge
    [0.68, 0.18, 0.02, 1.0, 0.5], // right wing
    [0.0, -0.06, 0.84, 0.5, 1.0], // drooping tip
  ];
  const sprigTris: Array<[number, number, number]> = [
    [0, 1, 2],
    [0, 2, 3],
    [1, 4, 2],
    [2, 4, 3],
  ];

  const cardsPerCluster = skeleton.species === 'birch' ? 4 : 5;

  for (let ci = 0; ci < skeleton.foliage.length; ci++) {
    const cl = skeleton.foliage[ci];
    const baseHueJitter = (cl.seed - 0.5) * 0.16;

    for (let k = 0; k < cardsPerCluster; k++) {
      const a = (k / cardsPerCluster) * Math.PI * 2 + cl.seed * 6.283;
      const pitch = k === 0 ? -0.35 + cl.seed * 0.3 : 0.22 + ((cl.seed * 13 + k * 0.37) % 1) * 0.65;
      const roll = (((cl.seed * 7 + k * 0.61) % 1) - 0.5) * 0.75;
      euler.set(pitch, a, roll, 'YXZ');
      q.setFromEuler(euler);

      const scale = cl.radius * (k === 0 ? 1.12 : 0.88 + ((cl.seed * 17 + k * 0.29) % 1) * 0.36);
      const offsetR = cl.radius * (k === 0 ? 0.06 : 0.28);
      const ox = Math.cos(a) * offsetR;
      const oy = (k === 0 ? 0.16 : -0.02 + (k % 2) * 0.11) * cl.radius;
      const oz = Math.sin(a) * offsetR;

      // Ambient occlusion + sunlit crown grading
      const sunFactor = Math.max(
        0,
        Math.min(1, cl.crownHeightNorm * 0.62 + cl.crownRadialNorm * 0.32 + (k === 0 ? 0.14 : 0) + baseHueJitter)
      );
      if (sunFactor < 0.45) {
        col.copy(palette.inner).lerp(palette.mid, sunFactor / 0.45);
      } else {
        col.copy(palette.mid).lerp(palette.sunTip, (sunFactor - 0.45) / 0.55);
      }

      const baseVert = positions.length / 3;
      for (const [vx, vy, vz, u, v] of sprigVerts) {
        localPos.set(vx * scale, vy * scale, vz * scale).applyQuaternion(q);
        worldPos.set(cl.pos.x + ox + localPos.x, cl.pos.y + oy + localPos.y, cl.pos.z + oz + localPos.z);
        positions.push(worldPos.x, worldPos.y, worldPos.z);

        // Transferred canopy normals: radiate from crown interior biased upward for lush rim/sunlight wrap
        normal
          .set(worldPos.x, (worldPos.y - skeleton.crownCenterY) * 1.15 + 0.85, worldPos.z)
          .normalize();
        normals.push(normal.x, normal.y, normal.z);

        // Subtle darkening toward base of each frond sprig
        const sprigAO = 0.82 + v * 0.24;
        colors.push(
          Math.min(1, col.r * sprigAO),
          Math.min(1, col.g * sprigAO),
          Math.min(1, col.b * sprigAO)
        );
        uvs.push(u, v);
      }

      for (const [i0, i1, i2] of sprigTris) {
        indices.push(baseVert + i0, baseVert + i1, baseVert + i2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export interface FractalTreeGeometries {
  species: FractalTreeSpecies;
  barkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
  skeleton: FractalTreeSkeleton;
}

export function buildFractalTreeGeometries(variantIndex: number): FractalTreeGeometries {
  const safeIdx = ((Math.floor(variantIndex) % 3) + 3) % 3;
  const species = FRACTAL_SPECIES_ORDER[safeIdx];
  const seed = FRACTAL_VARIANT_SEEDS[safeIdx];
  const options = FRACTAL_TREE_PRESETS[species];
  const skeleton = generateFractalTreeSkeleton(seed, options);
  const palettes = getPalettes(species);
  return {
    species,
    barkGeo: buildBarkGeometry(skeleton, palettes.bark),
    foliageGeo: buildFoliageGeometry(skeleton, palettes.foliage),
    skeleton,
  };
}
