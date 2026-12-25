import * as THREE from 'three';
import { CAR_PRESETS, VehicleConfig } from './types';

export interface NormalMaterialEntry {
  mat: THREE.MeshStandardMaterial;
  baseScaleX: number;
  baseScaleY: number;
}

export interface ContactShadowEntry {
  mat: THREE.MeshBasicMaterial;
  baseOpacity: number;
}

export interface ClearcoatMaterialEntry {
  mat: THREE.MeshPhysicalMaterial;
  role: 'paint' | 'stripe' | 'carbon' | 'glass' | 'caliper';
  baseEnvIntensity: number;
}

export interface CarMeshRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  frontWheelPivots: THREE.Group[];
  wheelMeshes: THREE.Group[];
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  brakeMat: THREE.MeshStandardMaterial;
  underglowMesh: THREE.Mesh;
  underglowMat: THREE.MeshBasicMaterial;
  flameMeshes: THREE.Mesh[];
  headlightBeam: THREE.SpotLight | null;
  normalEntries: NormalMaterialEntry[];
  contactShadowMats: ContactShadowEntry[];
  clearcoatEntries: ClearcoatMaterialEntry[];
  chassisShadowMesh: THREE.Mesh;
  dispose: () => void;
}

export interface VehiclePbrMaps {
  carbonAlbedo: THREE.Texture;
  carbonNormal: THREE.Texture;
  carbonRoughness: THREE.Texture;
  tireNormal: THREE.Texture;
  paintFlakeNormal: THREE.Texture;
  brushedMetalNormal: THREE.Texture;
}

export interface FinishMaterialSpec {
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  iridescence: number;
  iridescenceIOR: number;
  iridescenceThicknessMinimum: number;
  iridescenceThicknessMaximum: number;
  envMapIntensity: number;
  useFlakeNormal: boolean;
  flakeNormalScale: number;
}

export function getFinishParams(finish: VehicleConfig['finish']): FinishMaterialSpec {
  switch (finish) {
    case 'matte':
      return {
        roughness: 0.72,
        metalness: 0.12,
        clearcoat: 0.05,
        clearcoatRoughness: 0.65,
        iridescence: 0,
        iridescenceIOR: 1.3,
        iridescenceThicknessMinimum: 100,
        iridescenceThicknessMaximum: 300,
        envMapIntensity: 0.62,
        useFlakeNormal: true,
        flakeNormalScale: 0.22,
      };
    case 'metallic':
      return {
        roughness: 0.2,
        metalness: 0.88,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        iridescence: 0,
        iridescenceIOR: 1.3,
        iridescenceThicknessMinimum: 100,
        iridescenceThicknessMaximum: 300,
        envMapIntensity: 1.15,
        useFlakeNormal: true,
        flakeNormalScale: 0.42,
      };
    case 'pearl':
      return {
        roughness: 0.16,
        metalness: 0.58,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        iridescence: 0.85,
        iridescenceIOR: 1.38,
        iridescenceThicknessMinimum: 180,
        iridescenceThicknessMaximum: 420,
        envMapIntensity: 1.2,
        useFlakeNormal: true,
        flakeNormalScale: 0.3,
      };
    case 'gloss':
    default:
      return {
        roughness: 0.18,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        iridescence: 0,
        iridescenceIOR: 1.3,
        iridescenceThicknessMinimum: 100,
        iridescenceThicknessMaximum: 300,
        envMapIntensity: 1.05,
        useFlakeNormal: false,
        flakeNormalScale: 0,
      };
  }
}

export function buildVehicleRig(
  config: VehicleConfig,
  contactShadowTex: THREE.Texture,
  withHeadlightBeam = false,
  pbrMaps?: VehiclePbrMaps,
  contactMaps?: { body: THREE.Texture; wheel: THREE.Texture }
): CarMeshRig {
  const preset = CAR_PRESETS[config.body];
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Shaped chassis underbody contact AO footprint grounded flush above asphalt
  const chassisShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactMaps ? contactMaps.body : contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  const chassisShadowMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(preset.width * 1.46, preset.length * 1.28)),
    chassisShadowMat
  );
  chassisShadowMesh.rotation.x = -Math.PI / 2;
  chassisShadowMesh.position.y = 0.044;
  root.add(chassisShadowMesh);

  const contactShadowMats: ContactShadowEntry[] = [{ mat: chassisShadowMat, baseOpacity: 0.72 }];

  const finish = getFinishParams(config.finish);
  const paintNormalScale = finish.useFlakeNormal && pbrMaps ? finish.flakeNormalScale : 0;
  const paintMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.color),
      roughness: finish.roughness,
      metalness: finish.metalness,
      clearcoat: finish.clearcoat,
      clearcoatRoughness: finish.clearcoatRoughness,
      iridescence: finish.iridescence,
      iridescenceIOR: finish.iridescenceIOR,
      iridescenceThicknessMinimum: finish.iridescenceThicknessMinimum,
      iridescenceThicknessMaximum: finish.iridescenceThicknessMaximum,
      normalMap: finish.useFlakeNormal && pbrMaps ? pbrMaps.paintFlakeNormal : null,
      normalScale: new THREE.Vector2(paintNormalScale, paintNormalScale),
      envMapIntensity: finish.envMapIntensity,
    })
  );

  const stripeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.stripeColor),
      roughness: 0.22,
      metalness: 0.24,
      clearcoat: 0.95,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.0,
    })
  );

  const carbonMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: pbrMaps ? 0xffffff : 0x13171d,
      map: pbrMaps ? pbrMaps.carbonAlbedo : null,
      normalMap: pbrMaps ? pbrMaps.carbonNormal : null,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: pbrMaps ? pbrMaps.carbonRoughness : null,
      roughness: pbrMaps ? 1.0 : 0.48,
      metalness: 0.25,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.95,
    })
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0a111e,
      roughness: 0.04,
      metalness: 0.2,
      ior: 1.52,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.35,
    })
  );

  const tireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x14171c,
      normalMap: pbrMaps ? pbrMaps.tireNormal : null,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.4,
    })
  );

  const rimMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.wheelColor),
      roughness: 0.2,
      metalness: 0.96,
      anisotropy: 0.8,
      anisotropyRotation: Math.PI / 4,
      normalMap: pbrMaps ? pbrMaps.brushedMetalNormal : null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      envMapIntensity: 1.15,
    })
  );

  const caliperMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.caliperColor),
      roughness: 0.26,
      metalness: 0.45,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12,
    })
  );

  const chromeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd0d9e4,
      roughness: 0.14,
      metalness: 0.96,
      anisotropy: 0.8,
      anisotropyRotation: Math.PI / 4,
      normalMap: pbrMaps ? pbrMaps.brushedMetalNormal : null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      envMapIntensity: 1.25,
    })
  );

  const clearcoatEntries: ClearcoatMaterialEntry[] = [
    { mat: paintMat, role: 'paint', baseEnvIntensity: finish.envMapIntensity },
    { mat: stripeMat, role: 'stripe', baseEnvIntensity: 1.0 },
    { mat: carbonMat, role: 'carbon', baseEnvIntensity: 0.95 },
    { mat: glassMat, role: 'glass', baseEnvIntensity: 1.35 },
    { mat: caliperMat, role: 'caliper', baseEnvIntensity: 1.0 },
  ];

  const normalEntries: NormalMaterialEntry[] = [];
  if (pbrMaps) {
    if (finish.useFlakeNormal) {
      normalEntries.push({ mat: paintMat, baseScaleX: paintNormalScale, baseScaleY: paintNormalScale });
    }
    normalEntries.push(
      { mat: carbonMat, baseScaleX: 1.0, baseScaleY: 1.0 },
      { mat: tireMat, baseScaleX: 1.1, baseScaleY: 1.1 },
      { mat: rimMat, baseScaleX: 0.55, baseScaleY: 0.55 },
      { mat: chromeMat, baseScaleX: 0.45, baseScaleY: 0.45 }
    );
  }

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfefce8,
      emissive: 0xfff5dc,
      emissiveIntensity: 1.4,
      roughness: 0.06,
      metalness: 0.1,
    })
  );

  const taillightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xff2828,
      emissiveIntensity: 1.2,
      roughness: 0.12,
    })
  );

  const brakeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x450a0a,
      emissive: 0xff1a1a,
      emissiveIntensity: 0.22,
      roughness: 0.1,
    })
  );

  const halfW = preset.width * 0.5;
  const halfL = preset.length * 0.5;
  const wheelR = config.body === 'apex_hyper' ? 0.36 : 0.35;
  const bodyBottom = 0.28;
  const beltHeight = config.body === 'apex_hyper' ? 0.72 : config.body === 'rally_hatch' ? 0.88 : 0.82;
  const roofHeight = config.body === 'apex_hyper' ? 1.1 : config.body === 'rally_hatch' ? 1.44 : config.body === 'street_sedan' ? 1.35 : 1.22;

  // 1. Sleek curved lower chassis hull (ExtrudeGeometry with quadratic curves + bevels)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-halfL + 0.1, bodyBottom);
  hullShape.lineTo(halfL - 0.12, bodyBottom);
  hullShape.quadraticCurveTo(halfL + 0.08, bodyBottom + 0.08, halfL + 0.02, bodyBottom + 0.28);
  hullShape.quadraticCurveTo(halfL - 0.04, beltHeight - 0.06, halfL - 0.28, beltHeight - 0.02);
  hullShape.lineTo(halfL * 0.34, beltHeight + 0.05);
  hullShape.lineTo(-halfL * 0.85, beltHeight + 0.07);
  hullShape.quadraticCurveTo(-halfL - 0.02, beltHeight + 0.02, -halfL - 0.03, bodyBottom + 0.34);
  hullShape.quadraticCurveTo(-halfL - 0.02, bodyBottom + 0.1, -halfL + 0.1, bodyBottom);

  const hullWidth = preset.width - 0.22;
  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: hullWidth,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.06,
      bevelSegments: 3,
      curveSegments: 10,
    })
  );
  hullGeo.translate(0, 0, -hullWidth / 2);
  hullGeo.rotateY(-Math.PI / 2);
  const hullMesh = new THREE.Mesh(hullGeo, paintMat);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  bodyPivot.add(hullMesh);

  // 2. Sculpted upper greenhouse cabin (separate tapered glass canopy + painted roof cap)
  const cabinShape = new THREE.Shape();
  if (config.body === 'apex_hyper') {
    cabinShape.moveTo(-halfL * 0.72, beltHeight + 0.04);
    cabinShape.lineTo(halfL * 0.42, beltHeight + 0.04);
    cabinShape.quadraticCurveTo(halfL * 0.22, roofHeight, -halfL * 0.06, roofHeight);
    cabinShape.quadraticCurveTo(-halfL * 0.45, roofHeight - 0.02, -halfL * 0.72, beltHeight + 0.04);
  } else if (config.body === 'rally_hatch') {
    cabinShape.moveTo(-halfL * 0.9, beltHeight + 0.04);
    cabinShape.lineTo(halfL * 0.38, beltHeight + 0.04);
    cabinShape.lineTo(halfL * 0.1, roofHeight);
    cabinShape.lineTo(-halfL * 0.72, roofHeight);
    cabinShape.quadraticCurveTo(-halfL * 0.86, roofHeight - 0.12, -halfL * 0.9, beltHeight + 0.04);
  } else if (config.body === 'street_sedan') {
    cabinShape.moveTo(-halfL * 0.68, beltHeight + 0.04);
    cabinShape.lineTo(halfL * 0.38, beltHeight + 0.04);
    cabinShape.lineTo(halfL * 0.1, roofHeight);
    cabinShape.lineTo(-halfL * 0.38, roofHeight);
    cabinShape.lineTo(-halfL * 0.68, beltHeight + 0.04);
  } else {
    // gt_coupe fastback
    cabinShape.moveTo(-halfL * 0.82, beltHeight + 0.04);
    cabinShape.lineTo(halfL * 0.36, beltHeight + 0.04);
    cabinShape.lineTo(halfL * 0.06, roofHeight);
    cabinShape.lineTo(-halfL * 0.28, roofHeight);
    cabinShape.quadraticCurveTo(-halfL * 0.58, roofHeight - 0.06, -halfL * 0.82, beltHeight + 0.04);
  }

  const cabinWidth = hullWidth * 0.76;
  const cabinGeo = trackGeo(
    new THREE.ExtrudeGeometry(cabinShape, {
      depth: cabinWidth,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 10,
    })
  );
  cabinGeo.translate(0, 0, -cabinWidth / 2);
  cabinGeo.rotateY(-Math.PI / 2);
  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.castShadow = true;
  bodyPivot.add(cabinMesh);

  // Painted roof skin cap sitting flush over cabin top
  const roofLen = config.body === 'rally_hatch' ? halfL * 0.74 : config.body === 'apex_hyper' ? halfL * 0.36 : halfL * 0.44;
  const roofZ = config.body === 'rally_hatch' ? -halfL * 0.28 : -halfL * 0.12;
  const roofCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(cabinWidth * 0.94, 0.05, roofLen)),
    paintMat
  );
  roofCap.position.set(0, roofHeight + 0.03, roofZ);
  bodyPivot.add(roofCap);

  // Side wheel arch muscular flares (4 haunches)
  const archGeo = trackGeo(new THREE.CylinderGeometry(wheelR + 0.12, wheelR + 0.12, 0.16, 16, 1, false, 0, Math.PI));
  archGeo.rotateZ(Math.PI / 2);
  archGeo.rotateX(Math.PI / 2);
  const zFront = preset.wheelbase * 0.5;
  const zRear = -preset.wheelbase * 0.5;
  for (const s of [-1, 1]) {
    for (const zPos of [zFront, zRear]) {
      const arch = new THREE.Mesh(archGeo, paintMat);
      arch.position.set(s * (halfW - 0.1), wheelR + 0.04, zPos);
      bodyPivot.add(arch);
    }
  }

  // Carbon aero kit (splitter, side skirts, rear diffuser)
  const splitter = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(preset.width + 0.04, 0.06, 0.56)),
    carbonMat
  );
  splitter.position.set(0, bodyBottom - 0.02, halfL - 0.08);
  bodyPivot.add(splitter);

  const skirtGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.09, preset.length * 0.56));
  for (const s of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(s * (halfW - 0.05), bodyBottom + 0.01, 0);
    bodyPivot.add(skirt);
  }

  const diffuser = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(preset.width - 0.2, 0.18, 0.28)),
    carbonMat
  );
  diffuser.position.set(0, bodyBottom + 0.07, -halfL + 0.02);
  bodyPivot.add(diffuser);

  // Subtle racing stripe flush with hood & roof
  if (config.hasStripe) {
    const hoodStripeLen = halfL * 0.58;
    const stripeHood = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, 0.02, hoodStripeLen)),
      stripeMat
    );
    stripeHood.position.set(0, beltHeight + 0.075, halfL * 0.58);
    stripeHood.rotation.x = 0.065;
    bodyPivot.add(stripeHood);

    const stripeRoof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.28, 0.02, roofLen * 0.96)),
      stripeMat
    );
    stripeRoof.position.set(0, roofHeight + 0.062, roofZ);
    bodyPivot.add(stripeRoof);
  }

  // Side mirrors
  const mirrorGeo = trackGeo(new THREE.BoxGeometry(0.2, 0.08, 0.14));
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(mirrorGeo, paintMat);
    m.position.set(s * (halfW - 0.04), beltHeight + 0.14, halfL * 0.22);
    bodyPivot.add(m);
  }

  // Recessed front intake & sleek LED headlights positioned cleanly outside nose bevel
  const grille = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(preset.width * 0.54, 0.19, 0.14)),
    carbonMat
  );
  grille.position.set(0, bodyBottom + 0.18, halfL + 0.075);
  bodyPivot.add(grille);

  const hlGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.075, 0.16));
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(s * (halfW - 0.34), beltHeight - 0.14, halfL + 0.045);
    hl.rotation.y = s * -0.14;
    bodyPivot.add(hl);
  }

  // Full-width sculpted LED taillight signature bar
  const tailBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(preset.width * 0.84, 0.065, 0.08)),
    taillightMat
  );
  tailBar.position.set(0, beltHeight - 0.08, -halfL - 0.06);
  bodyPivot.add(tailBar);

  const brakeBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(preset.width * 0.56, 0.04, 0.08)),
    brakeMat
  );
  brakeBar.position.set(0, beltHeight + 0.02, -halfL - 0.04);
  bodyPivot.add(brakeBar);

  // Twin chrome exhausts + boost flames
  const exhaustGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.07, 0.22, 12));
  exhaustGeo.rotateX(Math.PI / 2);
  const flameGeo = trackGeo(new THREE.ConeGeometry(0.07, 0.65, 8));
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(0.55, 1.85, 3.2),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const flameMeshes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const ex = new THREE.Mesh(exhaustGeo, chromeMat);
    ex.position.set(s * 0.38, bodyBottom + 0.11, -halfL - 0.09);
    bodyPivot.add(ex);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(s * 0.38, bodyBottom + 0.11, -halfL - 0.48);
    flame.visible = false;
    bodyPivot.add(flame);
    flameMeshes.push(flame);
  }

  // Rear Spoiler
  if (config.spoiler !== 'none') {
    const spY = config.body === 'rally_hatch' ? roofHeight + 0.04 : beltHeight + 0.12;
    const spZ = config.body === 'rally_hatch' ? -halfL + 0.36 : -halfL + 0.22;
    if (config.spoiler === 'lip') {
      const lip = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(preset.width * 0.82, 0.07, 0.2)),
        carbonMat
      );
      lip.position.set(0, spY + 0.01, spZ - 0.08);
      lip.rotation.x = -0.25;
      bodyPivot.add(lip);
    } else if (config.spoiler === 'gt_wing' || config.spoiler === 'swan_neck') {
      const strutH = config.spoiler === 'swan_neck' ? 0.34 : 0.24;
      const strutGeo = trackGeo(new THREE.BoxGeometry(0.05, strutH, 0.18));
      for (const s of [-1, 1]) {
        const strut = new THREE.Mesh(strutGeo, carbonMat);
        strut.position.set(s * (halfW * 0.54), spY + strutH * 0.5, spZ);
        bodyPivot.add(strut);
      }
      const blade = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(preset.width + 0.1, 0.05, 0.3)),
        carbonMat
      );
      blade.position.set(0, spY + strutH + 0.02, spZ - 0.05);
      blade.rotation.x = 0.08;
      bodyPivot.add(blade);

      const endGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.18, 0.36));
      for (const s of [-1, 1]) {
        const ep = new THREE.Mesh(endGeo, paintMat);
        ep.position.set(s * (halfW + 0.05), spY + strutH + 0.02, spZ - 0.05);
        bodyPivot.add(ep);
      }
    }
  }

  // Soft radial underglow (uses radial contactShadow alpha map so edges never look boxy!)
  const underglowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(config.underglow),
      map: contactShadowTex,
      alphaMap: contactShadowTex,
      transparent: true,
      opacity: config.underglowEnabled ? 0.42 : 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const underglowMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(preset.width * 1.45, preset.length * 1.18)),
    underglowMat
  );
  underglowMesh.rotation.x = -Math.PI / 2;
  underglowMesh.position.y = 0.045;
  underglowMesh.visible = config.underglowEnabled;
  root.add(underglowMesh);

  // Build 4 articulated wheels
  const wheelW = 0.32;
  const tireGeo = trackGeo(new THREE.CylinderGeometry(wheelR, wheelR, wheelW, 20));
  tireGeo.rotateZ(Math.PI / 2);
  const rimRingGeo = trackGeo(new THREE.CylinderGeometry(wheelR * 0.68, wheelR * 0.68, wheelW + 0.02, 16));
  rimRingGeo.rotateZ(Math.PI / 2);
  const spokeCount = config.wheelStyle === 'mesh' ? 8 : config.wheelStyle === 'turbine' ? 6 : 5;
  const spokeGeo = trackGeo(new THREE.BoxGeometry(wheelW + 0.03, wheelR * 1.24, 0.05));
  const caliperGeo = trackGeo(new THREE.BoxGeometry(wheelW * 0.56, wheelR * 0.46, 0.14));

  const frontWheelPivots: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];
  const wheelX = halfW - 0.1;

  const wheelCoords: Array<{ x: number; z: number; front: boolean; side: number }> = [
    { x: -wheelX, z: zFront, front: true, side: -1 },
    { x: wheelX, z: zFront, front: true, side: 1 },
    { x: -wheelX, z: zRear, front: false, side: -1 },
    { x: wheelX, z: zRear, front: false, side: 1 },
  ];

  // Shared tight tire-patch contact AO material & plane for all 4 wheels
  const wheelShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactMaps ? contactMaps.wheel : contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const wheelShadowGeo = trackGeo(new THREE.PlaneGeometry(wheelW * 2.55, wheelR * 3.1));
  wheelShadowGeo.rotateX(-Math.PI / 2);
  contactShadowMats.push({ mat: wheelShadowMat, baseOpacity: 0.88 });

  for (const wc of wheelCoords) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, wheelR, wc.z);
    root.add(steerPivot);

    // Steering-coupled tire contact shadow anchored right at asphalt height
    const wShadow = new THREE.Mesh(wheelShadowGeo, wheelShadowMat);
    wShadow.position.set(0, -wheelR + 0.046, 0);
    steerPivot.add(wShadow);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wc.side * 0.04, wheelR * 0.12, wc.front ? -0.14 : 0.14);
    steerPivot.add(caliper);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(rimRingGeo, carbonMat);
    spinGroup.add(rim);

    for (let s = 0; s < spokeCount; s++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.rotation.x = (s / spokeCount) * Math.PI + (config.wheelStyle === 'turbine' ? 0.25 : 0);
      spinGroup.add(sp);
    }

    const hub = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(wheelR * 0.16, wheelR * 0.16, wheelW + 0.04, 10)).rotateZ(Math.PI / 2),
      chromeMat
    );
    spinGroup.add(hub);

    if (wc.front) frontWheelPivots.push(steerPivot);
    wheelMeshes.push(spinGroup);
  }

  let headlightBeam: THREE.SpotLight | null = null;
  if (withHeadlightBeam) {
    headlightBeam = new THREE.SpotLight(0xfff0cc, 0, 42, Math.PI / 5.2, 0.65, 1.8);
    headlightBeam.position.set(0, 0.85, halfL + 0.2);
    headlightBeam.target.position.set(0, 0.05, halfL + 20);
    root.add(headlightBeam);
    root.add(headlightBeam.target);
  }

  return {
    root,
    bodyPivot,
    frontWheelPivots,
    wheelMeshes,
    headlightMat,
    taillightMat,
    brakeMat,
    underglowMesh,
    underglowMat,
    flameMeshes,
    headlightBeam,
    normalEntries,
    contactShadowMats,
    clearcoatEntries,
    chassisShadowMesh,
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
    },
  };
}

export function buildStartGantry(
  halfWidth: number,
  panelNormal?: THREE.Texture,
  contactBoxTex?: THREE.Texture
): {
  group: THREE.Group;
  lightMat: THREE.MeshStandardMaterial;
  normalEntries: NormalMaterialEntry[];
  contactShadowMats: ContactShadowEntry[];
} {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x1a2230,
    normalMap: panelNormal ?? null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.42,
    metalness: 0.78,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.5,
  });
  const lightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff1d6,
    emissiveIntensity: 0.6,
    roughness: 0.15,
  });
  const normalEntries: NormalMaterialEntry[] = panelNormal
    ? [{ mat: metalMat, baseScaleX: 0.85, baseScaleY: 0.85 }]
    : [];
  const contactShadowMats: ContactShadowEntry[] = [];
  const pillarAoMat = contactBoxTex
    ? new THREE.MeshBasicMaterial({
        map: contactBoxTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    : null;
  if (pillarAoMat) contactShadowMats.push({ mat: pillarAoMat, baseOpacity: 0.72 });

  const pillarX = halfWidth + 2.4;
  const pillarGeo = new THREE.BoxGeometry(1.1, 10.6, 1.4);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, metalMat);
    p.position.set(s * pillarX, 5.3, 0);
    p.castShadow = true;
    group.add(p);

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 2.2), accentMat);
    base.position.set(s * pillarX, 0.35, 0);
    group.add(base);

    if (pillarAoMat) {
      const ao = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.8), pillarAoMat);
      ao.rotation.x = -Math.PI / 2;
      ao.position.set(s * pillarX, 0.032, 0);
      group.add(ao);
    }
  }

  const spanW = pillarX * 2 + 1.6;
  const truss = new THREE.Mesh(new THREE.BoxGeometry(spanW, 2.1, 2.0), metalMat);
  truss.position.set(0, 9.8, 0);
  truss.castShadow = true;
  group.add(truss);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(spanW + 0.1, 0.22, 2.15), accentMat);
  trim.position.set(0, 10.9, 0);
  group.add(trim);

  const barGeo = new THREE.BoxGeometry(2.6, 0.2, 0.45);
  for (let i = -3; i <= 3; i++) {
    const bar = new THREE.Mesh(barGeo, lightMat);
    bar.position.set(i * 3.1, 8.68, 0);
    group.add(bar);
  }

  // Properly proportioned 2048x160 banner so text is never horizontally stretched
  const bc = document.createElement('canvas');
  bc.width = 2048;
  bc.height = 160;
  const ctx = bc.getContext('2d')!;
  ctx.fillStyle = '#0c121b';
  ctx.fillRect(0, 0, 2048, 160);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 0, 2048, 10);
  ctx.fillRect(0, 150, 2048, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 76px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('APEX METRO  ·  START / FINISH', 1024, 80);
  const tex = new THREE.CanvasTexture(bc);
  tex.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshStandardMaterial({
    map: tex,
    emissive: 0xffffff,
    emissiveMap: tex,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const signGeo = new THREE.PlaneGeometry(spanW - 2.6, 1.9);
  const frontSign = new THREE.Mesh(signGeo, signMat);
  frontSign.position.set(0, 9.8, -1.03);
  frontSign.rotation.y = Math.PI;
  group.add(frontSign);

  const backSign = new THREE.Mesh(signGeo, signMat);
  backSign.position.set(0, 9.8, 1.03);
  group.add(backSign);

  return { group, lightMat, normalEntries, contactShadowMats };
}

export function buildGrandstand(
  panelNormal?: THREE.Texture,
  concreteNormal?: THREE.Texture,
  contactBoxTex?: THREE.Texture
): { group: THREE.Group; normalEntries: NormalMaterialEntry[]; contactShadowMats: ContactShadowEntry[] } {
  const g = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({
    color: 0x334155,
    normalMap: concreteNormal ?? null,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.82,
    metalness: 0.08,
  });
  const darkPanel = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    normalMap: panelNormal ?? null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.55,
    metalness: 0.35,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ea,
    normalMap: panelNormal ?? null,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.38,
    metalness: 0.35,
  });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.72, metalness: 0.05 });
  const amberTrim = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.32, metalness: 0.45 });
  const normalEntries: NormalMaterialEntry[] = [];
  if (concreteNormal) normalEntries.push({ mat: concrete, baseScaleX: 0.8, baseScaleY: 0.8 });
  if (panelNormal) {
    normalEntries.push(
      { mat: darkPanel, baseScaleX: 0.85, baseScaleY: 0.85 },
      { mat: roofMat, baseScaleX: 0.6, baseScaleY: 0.6 }
    );
  }

  // Tiered grandstand facing -X (toward track when placed on +X right side)
  const base = new THREE.Mesh(new THREE.BoxGeometry(14, 2.0, 54), concrete);
  base.position.set(0, 1.0, 0);
  g.add(base);

  for (let i = 0; i < 6; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.75, 52), i % 2 === 0 ? seatMat : darkPanel);
    step.position.set(-4.5 + i * 1.75, 2.3 + i * 0.74, 0);
    g.add(step);
  }

  // Open steel columns supporting cantilevered roof
  const colGeo = new THREE.BoxGeometry(0.65, 10.2, 0.65);
  for (let z = -24; z <= 24; z += 12) {
    const col = new THREE.Mesh(colGeo, darkPanel);
    col.position.set(6.4, 5.1, z);
    g.add(col);
  }

  // Architectural glass hospitality box behind upper rows
  const boxGlass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.2, 48), new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    emissive: 0xffd08a,
    emissiveIntensity: 0.25,
    roughness: 0.14,
    metalness: 0.75,
  }));
  boxGlass.position.set(5.6, 8.2, 0);
  g.add(boxGlass);

  // Amber fascia stripe along front overhang
  const roof = new THREE.Mesh(new THREE.BoxGeometry(16.8, 0.52, 56), roofMat);
  roof.position.set(0.3, 10.4, 0);
  roof.rotation.z = 0.08;
  roof.castShadow = true;
  g.add(roof);

  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.68, 56.2), amberTrim);
  fascia.position.set(-7.9, 9.75, 0);
  g.add(fascia);

  const contactShadowMats: ContactShadowEntry[] = [];
  if (contactBoxTex) {
    const standAoMat = new THREE.MeshBasicMaterial({
      map: contactBoxTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.68,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const standAo = new THREE.Mesh(new THREE.PlaneGeometry(21.5, 62), standAoMat);
    standAo.rotation.x = -Math.PI / 2;
    standAo.position.set(0.4, 0.028, 0);
    g.add(standAo);
    contactShadowMats.push({ mat: standAoMat, baseOpacity: 0.68 });
  }

  return { group: g, normalEntries, contactShadowMats };
}
