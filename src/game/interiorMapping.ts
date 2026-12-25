import * as THREE from 'three';

export interface InteriorStyleConfig {
  cacheKey: string;
  roomWidth: number;
  roomHeight: number;
  roomDepth: number;
  frameX: number;
  spandrelBottom: number;
  spandrelTop: number;
  frameColor: string;
  frameRoughness: number;
  frameMetalness: number;
  glassTint: string;
  reflectivity: number;
  litChance: number;
  seedOffset: number;
}

export interface InteriorShaderUniforms {
  uWindowGlow: { value: number };
  uInteriorEnabled: { value: number };
  uRoomDepthScale: { value: number };
  uLitOccupancy: { value: number };
  uSkyHorizon: { value: THREE.Color };
  uSkyTop: { value: THREE.Color };
  uRoomSize: { value: THREE.Vector3 };
  uFrameParams: { value: THREE.Vector3 };
  uFrameColor: { value: THREE.Color };
  uFrameRoughness: { value: number };
  uFrameMetalness: { value: number };
  uGlassTint: { value: THREE.Color };
  uReflectivity: { value: number };
  uSeedOffset: { value: number };
}

export interface InteriorMaterialController {
  material: THREE.MeshStandardMaterial;
  uniforms: InteriorShaderUniforms;
}

export const INTERIOR_STYLES: Record<'glass' | 'concrete' | 'midrise', InteriorStyleConfig> = {
  glass: {
    cacheKey: 'apex_interior_glass_v1',
    roomWidth: 4.4,
    roomHeight: 3.5,
    roomDepth: 5.8,
    frameX: 0.06,
    spandrelBottom: 0.14,
    spandrelTop: 0.09,
    frameColor: '#16202e',
    frameRoughness: 0.42,
    frameMetalness: 0.68,
    glassTint: '#8cb2cf',
    reflectivity: 0.68,
    litChance: 0.56,
    seedOffset: 1.7,
  },
  concrete: {
    cacheKey: 'apex_interior_concrete_v1',
    roomWidth: 5.0,
    roomHeight: 3.7,
    roomDepth: 5.4,
    frameX: 0.16,
    spandrelBottom: 0.24,
    spandrelTop: 0.16,
    frameColor: '#505866',
    frameRoughness: 0.84,
    frameMetalness: 0.08,
    glassTint: '#9fb4c7',
    reflectivity: 0.5,
    litChance: 0.5,
    seedOffset: 5.3,
  },
  midrise: {
    cacheKey: 'apex_interior_midrise_v1',
    roomWidth: 4.8,
    roomHeight: 3.6,
    roomDepth: 5.2,
    frameX: 0.18,
    spandrelBottom: 0.25,
    spandrelTop: 0.17,
    frameColor: '#5b534d',
    frameRoughness: 0.82,
    frameMetalness: 0.08,
    glassTint: '#b0b8bf',
    reflectivity: 0.42,
    litChance: 0.54,
    seedOffset: 9.1,
  },
};

const VERTEX_PARS = /* glsl */ `
varying vec3 vImWorldPos;
varying vec3 vImLocalPos;
varying vec3 vImLocalNorm;
varying vec3 vImBoxScale;
varying vec3 vImRight;
varying vec3 vImUp;
varying vec3 vImForward;
varying float vImSeed;
`;

const VERTEX_MAIN = /* glsl */ `
#include <worldpos_vertex>
vec3 imScale = vec3(
  length(modelMatrix[0].xyz),
  length(modelMatrix[1].xyz),
  length(modelMatrix[2].xyz)
);
vImBoxScale = imScale;
vImRight = modelMatrix[0].xyz / max(imScale.x, 0.001);
vImUp = modelMatrix[1].xyz / max(imScale.y, 0.001);
vImForward = modelMatrix[2].xyz / max(imScale.z, 0.001);
vImLocalPos = transformed * imScale;
vImLocalNorm = normal;
vImWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
vImSeed = dot(modelMatrix[3].xz, vec2(0.137, 0.293));
`;

const FRAGMENT_PARS = /* glsl */ `
uniform float uWindowGlow;
uniform float uInteriorEnabled;
uniform float uRoomDepthScale;
uniform float uLitOccupancy;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyTop;
uniform vec3 uRoomSize;
uniform vec3 uFrameParams;
uniform vec3 uFrameColor;
uniform float uFrameRoughness;
uniform float uFrameMetalness;
uniform vec3 uGlassTint;
uniform float uReflectivity;
uniform float uSeedOffset;

varying vec3 vImWorldPos;
varying vec3 vImLocalPos;
varying vec3 vImLocalNorm;
varying vec3 vImBoxScale;
varying vec3 vImRight;
varying vec3 vImUp;
varying vec3 vImForward;
varying float vImSeed;

float imHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

vec3 imEvaluateRoom(
  vec2 cellUv,
  vec2 roomId,
  vec2 rayUv,
  float rayD,
  float roomW,
  float roomH,
  float openW,
  float openH,
  float effectiveDepth
) {
  float h1 = imHash(roomId + uSeedOffset);
  float h2 = imHash(roomId * 1.73 + 11.4 + uSeedOffset);
  float h3 = imHash(roomId * 2.41 + 27.9 + uSeedOffset);
  float h4 = imHash(roomId * 3.19 + 41.2 + uSeedOffset);

  // Room palette: corporate cool slate-blue, warm residential amber, or studio olive-grey
  vec3 wallTint;
  vec3 lightCol;
  if (h2 < 0.38) {
    // Warm residential loft
    wallTint = mix(vec3(0.66, 0.54, 0.42), vec3(0.52, 0.43, 0.34), h3);
    lightCol = vec3(1.0, 0.68, 0.34);
  } else if (h2 < 0.74) {
    // Modern corporate office
    wallTint = mix(vec3(0.46, 0.56, 0.66), vec3(0.36, 0.46, 0.56), h3);
    lightCol = vec3(0.76, 0.88, 1.0);
  } else {
    // Warm-neutral creative studio
    wallTint = mix(vec3(0.58, 0.54, 0.48), vec3(0.44, 0.50, 0.48), h3);
    lightCol = vec3(1.0, 0.80, 0.52);
  }

  float isLit = step(1.0 - uLitOccupancy, h1);
  float roomLightLevel = mix(0.09, 0.42 + uWindowGlow * 0.58, isLit);

  // Normalized ray inside virtual 3D room box [0..1] x [0..1] x [0..1]
  vec3 p0 = vec3(cellUv.x, cellUv.y, 0.0);
  vec3 r = vec3(
    rayUv.x / max(roomW * openW, 0.1),
    rayUv.y / max(roomH * openH, 0.1),
    max(rayD, 0.001) / max(effectiveDepth, 0.25)
  );

  float tBack = (1.0 - p0.z) / max(r.z, 0.0001);
  float tWall = r.x > 0.0 ? (1.0 - p0.x) / max(r.x, 0.0001) : -p0.x / min(r.x, -0.0001);
  float tFC = r.y > 0.0 ? (1.0 - p0.y) / max(r.y, 0.0001) : -p0.y / min(r.y, -0.0001);

  float tMin = min(tBack, min(tWall, tFC));
  vec3 hit = clamp(p0 + r * tMin, 0.0, 1.0);

  // Smooth corner & depth ambient occlusion for genuine 3D cavity depth
  float depthAO = mix(1.0, 0.44, hit.z * hit.z);
  float edgeAOX = smoothstep(0.0, 0.16, hit.x) * smoothstep(0.0, 0.16, 1.0 - hit.x);
  float edgeAOY = smoothstep(0.0, 0.16, hit.y) * smoothstep(0.0, 0.16, 1.0 - hit.y);
  float cornerAO = mix(0.48, 1.0, 0.45 + 0.55 * edgeAOX * edgeAOY);

  vec3 col = wallTint * 0.65;

  if (tFC <= tWall && tFC <= tBack) {
    if (r.y > 0.0) {
      // Ceiling with acoustic tile grid and recessed LED light panels
      vec3 ceilCol = wallTint * 0.78;
      float tileGrid = step(0.94, fract(hit.x * 4.0)) + step(0.94, fract(hit.z * 4.0));
      ceilCol *= mix(1.0, 0.80, clamp(tileGrid, 0.0, 1.0));
      float fixture =
        step(0.22, hit.x) * step(hit.x, 0.78) *
        (step(0.22, hit.z) * step(hit.z, 0.36) + step(0.62, hit.z) * step(hit.z, 0.76));
      col = mix(ceilCol * roomLightLevel, lightCol * (isLit > 0.5 ? (0.78 + uWindowGlow * 0.62) : 0.12), clamp(fixture, 0.0, 1.0));
    } else {
      // Floor: hardwood planks or dark office carpet with subtle bounce pool
      vec3 floorCol = h2 < 0.38
        ? vec3(0.28, 0.17, 0.10) * (0.9 + 0.1 * sin(hit.x * 28.0))
        : vec3(0.16, 0.19, 0.23) * (0.92 + 0.08 * step(0.5, fract(hit.x * 4.0 + hit.z * 4.0)));
      float pool = exp(-length((hit.xz - vec2(0.5, 0.45)) * vec2(1.8, 2.2)));
      col = floorCol * (roomLightLevel * (0.58 + 0.68 * pool)) * lightCol;
    }
  } else if (tWall <= tBack) {
    // Left / right partition walls with baseboard molding & framed poster
    float baseBoard = step(hit.y, 0.075);
    vec3 wCol = mix(wallTint * 0.72, wallTint * 0.34, baseBoard);
    if (h3 > 0.45 && hit.z > 0.32 && hit.z < 0.68 && hit.y > 0.42 && hit.y < 0.76) {
      vec3 artCol = h4 > 0.5 ? vec3(0.18, 0.30, 0.44) : vec3(0.48, 0.28, 0.18);
      wCol = mix(artCol, vec3(0.10, 0.10, 0.12), step(0.92, abs(hit.z - 0.5) / 0.18));
    }
    col = wCol * roomLightLevel * lightCol;
  } else {
    // Back wall: doorway, bookshelf, or framed accent wall + warm lamp bounce
    vec3 bCol = wallTint * 0.58;
    float baseBoard = step(hit.y, 0.075);
    bCol = mix(bCol, wallTint * 0.30, baseBoard);
    if (h3 < 0.38) {
      // Recessed office corridor doorway
      float doorMask = step(0.14, hit.x) * step(hit.x, 0.38) * step(hit.y, 0.74);
      bCol = mix(bCol, vec3(0.18, 0.14, 0.12), doorMask);
    } else if (h3 < 0.72) {
      // Bookshelf / storage wall with horizontal shelf ribs
      float shelfMask = step(0.58, hit.x) * step(hit.x, 0.90) * step(0.08, hit.y) * step(hit.y, 0.78);
      float shelfRib = step(0.84, fract(hit.y * 7.5));
      bCol = mix(bCol, mix(vec3(0.14, 0.13, 0.16), vec3(0.40, 0.32, 0.24), shelfRib), shelfMask);
    } else {
      // Wide landscape painting or backlit monitor display
      float frameMask = step(0.28, hit.x) * step(hit.x, 0.72) * step(0.40, hit.y) * step(hit.y, 0.70);
      vec3 artCol = isLit > 0.5 ? mix(vec3(0.22, 0.38, 0.52), lightCol * 0.55, 0.4) : vec3(0.12, 0.16, 0.21);
      bCol = mix(bCol, artCol, frameMask);
    }
    col = bCol * roomLightLevel * lightCol;
    if (isLit > 0.5) {
      float sconce = exp(-length((hit.xy - vec2(0.5, 0.62)) * vec2(2.6, 2.2)));
      col += lightCol * sconce * (0.16 + uWindowGlow * 0.24);
    }
  }

  col *= depthAO * cornerAO;

  // Mid-room furniture silhouette plane at z = 0.52 (desks, sofa, or table + glowing laptop/lamp)
  float tMid = (0.52 - p0.z) / max(r.z, 0.0001);
  if (tMid > 0.0 && tMid < tMin && h4 > 0.28) {
    vec2 mUv = p0.xy + r.xy * tMid;
    if (mUv.x > 0.0 && mUv.x < 1.0 && mUv.y > 0.0 && mUv.y < 1.0) {
      // Desk or sofa silhouette anchored on floor
      float desk = step(0.20, mUv.x) * step(mUv.x, 0.80) * step(mUv.y, 0.28);
      float deskLeg = step(0.22, mUv.x) * step(mUv.x, 0.26) * step(mUv.y, 0.24)
                    + step(0.74, mUv.x) * step(mUv.x, 0.78) * step(mUv.y, 0.24);
      float chair = step(0.42, mUv.x) * step(mUv.x, 0.58) * step(0.24, mUv.y) * step(mUv.y, 0.46);
      float monitor = step(0.40, mUv.x) * step(mUv.x, 0.56) * step(0.29, mUv.y) * step(mUv.y, 0.42);
      float furn = clamp(desk * step(0.22, mUv.y) + deskLeg + chair * 0.8, 0.0, 1.0);
      if (furn > 0.5) {
        col = mix(col, vec3(0.08, 0.09, 0.11) * (0.6 + roomLightLevel * 0.5), 0.78);
      } else if (monitor > 0.5 && isLit > 0.5 && h2 >= 0.36) {
        col = mix(col, vec3(0.46, 0.78, 1.0) * (0.55 + uWindowGlow * 0.85), 0.68);
      }
    }
  }

  // Optional upper Venetian blinds near glass plane for realistic architectural variation
  if (h4 < 0.34) {
    float blindDrop = 0.58 + h3 * 0.28;
    if (cellUv.y > blindDrop) {
      float slat = 0.65 + 0.35 * sin(cellUv.y * 130.0);
      vec3 blindCol = mix(vec3(0.22, 0.24, 0.28), lightCol * (0.28 + roomLightLevel * 0.45), isLit);
      col = mix(col, blindCol * slat, 0.78);
    }
  }

  return col;
}
`;

const FRAGMENT_EMISSIVE_INJECT = /* glsl */ `
#include <emissivemap_fragment>
// Apply real-time ray-AABB Interior Mapping on vertical building walls
if (uInteriorEnabled > 0.5 && abs(vImLocalNorm.y) < 0.5) {
  vec3 imWorldRay = normalize(vImWorldPos - cameraPosition);
  vec3 imLocalRay = vec3(
    dot(imWorldRay, vImRight),
    dot(imWorldRay, vImUp),
    dot(imWorldRay, vImForward)
  );

  float imWallU;
  float imFaceW;
  float imRayU;
  float imRayD;
  if (abs(vImLocalNorm.z) > 0.5) {
    float s = sign(vImLocalNorm.z);
    imWallU = vImLocalPos.x * s + vImBoxScale.x * 0.5;
    imFaceW = vImBoxScale.x;
    imRayU = imLocalRay.x * s;
    imRayD = -imLocalRay.z * s;
  } else {
    float s = sign(vImLocalNorm.x);
    imWallU = -vImLocalPos.z * s + vImBoxScale.z * 0.5;
    imFaceW = vImBoxScale.z;
    imRayU = -imLocalRay.z * s;
    imRayD = -imLocalRay.x * s;
  }
  float imWallV = vImLocalPos.y + vImBoxScale.y * 0.5;

  float imCols = max(2.0, floor(imFaceW / uRoomSize.x + 0.5));
  float imRows = max(2.0, floor(vImBoxScale.y / uRoomSize.y + 0.5));
  float imRoomW = imFaceW / imCols;
  float imRoomH = vImBoxScale.y / imRows;

  vec2 imRoomId = vec2(floor(imWallU / imRoomW), floor(imWallV / imRoomH)) + floor(vImSeed * 19.0);
  vec2 imF = vec2(fract(imWallU / imRoomW), fract(imWallV / imRoomH));

  float imFx = uFrameParams.x;
  float imSb = uFrameParams.y;
  float imSt = uFrameParams.z;
  float imOpenW = max(0.1, 1.0 - imFx * 2.0);
  float imOpenH = max(0.1, 1.0 - imSb - imSt);

  bool inGlass =
    imF.x > imFx && imF.x < (1.0 - imFx) &&
    imF.y > imSb && imF.y < (1.0 - imSt) &&
    imRayD > 0.001;

  // Thin center vertical mullion bar inside glass curtain bays
  bool isCenterMullion = imOpenW > 0.7 && abs(imF.x - 0.5) < 0.016;

  if (inGlass && !isCenterMullion) {
    vec2 imCellUv = vec2((imF.x - imFx) / imOpenW, (imF.y - imSb) / imOpenH);
    vec3 roomCol = imEvaluateRoom(
      imCellUv,
      imRoomId,
      vec2(imRayU, imLocalRay.y),
      imRayD,
      imRoomW,
      imRoomH,
      imOpenW,
      imOpenH,
      uRoomSize.z * uRoomDepthScale
    );

    // Physical Schlick Fresnel exterior glass reflection blending sky & room interior
    float fresnel = 0.08 + 0.88 * pow(1.0 - clamp(imRayD, 0.0, 1.0), 4.0);
    float skyGrad = clamp(reflect(imWorldRay, normalize(
      vImLocalNorm.x * vImRight + vImLocalNorm.y * vImUp + vImLocalNorm.z * vImForward
    )).y * 0.5 + 0.5, 0.0, 1.0);
    vec3 reflSky = mix(uSkyHorizon, uSkyTop, pow(skyGrad, 0.75)) * uGlassTint;

    vec3 finalGlass = mix(roomCol, reflSky, clamp(fresnel * uReflectivity, 0.0, 0.82));
    // Override base diffuse, PBR roughness/metalness cleanly so glass shows raytraced room + Fresnel reflection
    diffuseColor.rgb = vec3(0.04, 0.05, 0.07);
    roughnessFactor = 0.08;
    metalnessFactor = 0.22;
    totalEmissiveRadiance = finalGlass;
  } else {
    // Crisp architectural mullion/spandrel frame
    diffuseColor.rgb = uFrameColor;
    roughnessFactor = uFrameRoughness;
    metalnessFactor = uFrameMetalness;
    totalEmissiveRadiance = vec3(0.0);
  }
}
`;

export function attachInteriorMapping(
  material: THREE.MeshStandardMaterial,
  style: InteriorStyleConfig
): InteriorMaterialController {
  const uniforms: InteriorShaderUniforms = {
    uWindowGlow: { value: 0.45 },
    uInteriorEnabled: { value: 1.0 },
    uRoomDepthScale: { value: 1.2 },
    uLitOccupancy: { value: style.litChance },
    uSkyHorizon: { value: new THREE.Color('#c97a4b') },
    uSkyTop: { value: new THREE.Color('#273859') },
    uRoomSize: { value: new THREE.Vector3(style.roomWidth, style.roomHeight, style.roomDepth) },
    uFrameParams: { value: new THREE.Vector3(style.frameX, style.spandrelBottom, style.spandrelTop) },
    uFrameColor: { value: new THREE.Color(style.frameColor) },
    uFrameRoughness: { value: style.frameRoughness },
    uFrameMetalness: { value: style.frameMetalness },
    uGlassTint: { value: new THREE.Color(style.glassTint) },
    uReflectivity: { value: style.reflectivity },
    uSeedOffset: { value: style.seedOffset },
  };

  material.customProgramCacheKey = () => style.cacheKey;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <worldpos_vertex>', VERTEX_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace(
        '#include <normal_fragment_maps>',
        `if (uInteriorEnabled < 0.5) {\n#include <normal_fragment_maps>\n}`
      )
      .replace('#include <emissivemap_fragment>', FRAGMENT_EMISSIVE_INJECT);
  };
  material.needsUpdate = true;

  return { material, uniforms };
}
