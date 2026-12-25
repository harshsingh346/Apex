import * as THREE from 'three';

export interface ProceduralTexturePack {
  roadAlbedo: THREE.CanvasTexture;
  roadNormal: THREE.DataTexture;
  roadRoughness: THREE.CanvasTexture;
  curbAlbedo: THREE.CanvasTexture;
  curbNormal: THREE.DataTexture;
  barrierAlbedo: THREE.CanvasTexture;
  barrierNormal: THREE.DataTexture;
  startLineAlbedo: THREE.CanvasTexture;
  startLineNormal: THREE.DataTexture;
  glassFacadeAlbedo: THREE.CanvasTexture;
  glassFacadeNormal: THREE.DataTexture;
  glassFacadeRoughness: THREE.CanvasTexture;
  glassFacadeMetalness: THREE.CanvasTexture;
  glassFacadeEmissive: THREE.CanvasTexture;
  concreteFacadeAlbedo: THREE.CanvasTexture;
  concreteFacadeNormal: THREE.DataTexture;
  concreteFacadeRoughness: THREE.CanvasTexture;
  concreteFacadeEmissive: THREE.CanvasTexture;
  midriseFacadeAlbedo: THREE.CanvasTexture;
  midriseFacadeNormal: THREE.DataTexture;
  midriseFacadeRoughness: THREE.CanvasTexture;
  midriseFacadeEmissive: THREE.CanvasTexture;
  cityGroundAlbedo: THREE.CanvasTexture;
  cityGroundNormal: THREE.DataTexture;
  carbonAlbedo: THREE.CanvasTexture;
  carbonNormal: THREE.DataTexture;
  carbonRoughness: THREE.CanvasTexture;
  tireNormal: THREE.DataTexture;
  paintFlakeNormal: THREE.DataTexture;
  brushedMetalNormal: THREE.DataTexture;
  waterNormal: THREE.DataTexture;
  panelNormal: THREE.DataTexture;
  contactShadow: THREE.CanvasTexture;
  contactShadowBody: THREE.CanvasTexture;
  contactShadowWheel: THREE.CanvasTexture;
  contactShadowBox: THREE.CanvasTexture;
  contactShadowStrip: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Convert a grayscale heightfield canvas (0..255) into a seamless tangent-space normal DataTexture
function heightCanvasToNormal(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Sobel filter in OpenGL tangent space (+X right, +Y up, +Z out)
      // Canvas y=0 is top (v=1); DataTexture flipY=false puts row 0 at v=0, so flip outY below.
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dHdu = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dHdv = (tl + 2 * t + tr - (bl + 2 * b + br)) * strength;
      const nx = -dHdu;
      const ny = -dHdv;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const outY = h - 1 - y;
      const i = (outY * w + x) * 4;
      out[i] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function hash2d(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function createTexturePack(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // 1. Road Asphalt PBR Set (Albedo + Height -> Normal + Calibrated Roughness)
  const [roadC, rCtx] = makeCanvas(512, 512);
  const [roadH, rhCtx] = makeCanvas(512, 512);
  const [roughC, rgCtx] = makeCanvas(512, 512);

  rCtx.fillStyle = '#20242b';
  rCtx.fillRect(0, 0, 512, 512);
  rhCtx.fillStyle = '#808080';
  rhCtx.fillRect(0, 0, 512, 512);
  // High base roughness so dry asphalt looks gritty dark tarmac instead of reflective silver
  rgCtx.fillStyle = '#dcdcdc';
  rgCtx.fillRect(0, 0, 512, 512);

  // Fine stone aggregate speckle in albedo + subtle micro-grain height
  for (let i = 0; i < 36000; i++) {
    const px = Math.floor(hash2d(i, 1.3) * 512);
    const py = Math.floor(hash2d(i, 7.9) * 512);
    const n = hash2d(px, py);
    const shade = 25 + Math.floor(n * 24);
    rCtx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    rCtx.fillRect(px, py, 1, 1);

    const hVal = 118 + Math.floor(n * 20);
    rhCtx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
    rhCtx.fillRect(px, py, 1, 1);
  }

  // Subtle dark rubber tire wear tracks
  const drawWear = (cx: number, w: number, alpha: number) => {
    const grad = rCtx.createLinearGradient(cx - w, 0, cx + w, 0);
    grad.addColorStop(0, 'rgba(10,12,16,0)');
    grad.addColorStop(0.5, `rgba(10,12,16,${alpha})`);
    grad.addColorStop(1, 'rgba(10,12,16,0)');
    rCtx.fillStyle = grad;
    rCtx.fillRect(cx - w, 0, w * 2, 512);

    const rGrad = rgCtx.createLinearGradient(cx - w, 0, cx + w, 0);
    rGrad.addColorStop(0, 'rgba(150,150,150,0)');
    rGrad.addColorStop(0.5, 'rgba(135,135,135,0.45)');
    rGrad.addColorStop(1, 'rgba(150,150,150,0)');
    rgCtx.fillStyle = rGrad;
    rgCtx.fillRect(cx - w, 0, w * 2, 512);
  };
  drawWear(136, 30, 0.42);
  drawWear(204, 28, 0.34);
  drawWear(308, 28, 0.34);
  drawWear(376, 30, 0.42);

  // Subtle recessed drainage cracks & puddle zones in roughness map
  for (let i = 0; i < 24; i++) {
    const px = hash2d(i * 3.1, 4.7) * 512;
    const py = hash2d(i * 2.7, 9.3) * 512;
    const rx = 28 + hash2d(i, 2.2) * 44;
    const ry = 42 + hash2d(i, 5.5) * 76;
    const pGrad = rgCtx.createRadialGradient(px, py, 4, px, py, Math.max(rx, ry));
    pGrad.addColorStop(0, 'rgba(72,72,72,0.58)');
    pGrad.addColorStop(1, 'rgba(220,220,220,0)');
    rgCtx.fillStyle = pGrad;
    rgCtx.beginPath();
    rgCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    rgCtx.fill();
  }

  // Painted shoulders
  rCtx.fillStyle = '#313742';
  rCtx.fillRect(0, 0, 22, 512);
  rCtx.fillRect(490, 0, 22, 512);

  // Crisp edge lines & double amber center lines (slightly raised in height map)
  rCtx.fillStyle = '#dfe5ec';
  rCtx.fillRect(26, 0, 9, 512);
  rCtx.fillRect(477, 0, 9, 512);
  rhCtx.fillStyle = '#a8a8a8';
  rhCtx.fillRect(26, 0, 9, 512);
  rhCtx.fillRect(477, 0, 9, 512);

  rCtx.fillStyle = '#eab308';
  rCtx.fillRect(247, 0, 5, 512);
  rCtx.fillRect(260, 0, 5, 512);
  rhCtx.fillStyle = '#a8a8a8';
  rhCtx.fillRect(247, 0, 5, 512);
  rhCtx.fillRect(260, 0, 5, 512);

  rCtx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  for (let y = 18; y < 512; y += 128) {
    rCtx.fillRect(136, y, 5, 58);
    rCtx.fillRect(371, y, 5, 58);
  }

  const roadAlbedo = finalizeTexture(roadC, true, aniso, 1, 1);
  const roadNormal = heightCanvasToNormal(roadH, 0.45, aniso, 1, 1);
  const roadRoughness = finalizeTexture(roughC, false, aniso, 1, 1);

  // 2. Curb Rumble Strip PBR Set
  const [curbC, cCtx] = makeCanvas(128, 256);
  const [curbH, chCtx] = makeCanvas(128, 256);
  chCtx.fillStyle = '#909090';
  chCtx.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 64) {
    cCtx.fillStyle = y % 128 === 0 ? '#dc2626' : '#e5eaf0';
    cCtx.fillRect(0, y, 128, 64);
    // Beveled concrete seam
    chCtx.fillStyle = '#404040';
    chCtx.fillRect(0, y, 128, 4);
    chCtx.fillStyle = '#c8c8c8';
    chCtx.fillRect(6, y + 6, 116, 52);
    // Subtle serrated rumble ribs
    for (let ry = y + 10; ry < y + 58; ry += 12) {
      chCtx.fillStyle = '#e0e0e0';
      chCtx.fillRect(10, ry, 108, 4);
      cCtx.fillStyle = 'rgba(0,0,0,0.08)';
      cCtx.fillRect(10, ry + 4, 108, 2);
    }
  }
  const curbAlbedo = finalizeTexture(curbC, true, aniso, 1, 1);
  const curbNormal = heightCanvasToNormal(curbH, 3.4, aniso, 1, 1);

  // 3. Concrete Barrier PBR Set
  const [barC, bCtx] = makeCanvas(256, 128);
  const [barH, bhCtx] = makeCanvas(256, 128);
  bCtx.fillStyle = '#6c7684';
  bCtx.fillRect(0, 0, 256, 128);
  bhCtx.fillStyle = '#989898';
  bhCtx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 4000; i++) {
    const px = Math.floor(hash2d(i, 3.1) * 256);
    const py = Math.floor(hash2d(i, 8.4) * 128);
    const n = hash2d(px, py);
    const s = 88 + Math.floor(n * 38);
    bCtx.fillStyle = `rgb(${s},${s + 6},${s + 14})`;
    bCtx.fillRect(px, py, 2, 2);
    const h = 110 + Math.floor(n * 60);
    bhCtx.fillStyle = `rgb(${h},${h},${h})`;
    bhCtx.fillRect(px, py, 2, 2);
  }
  // Vertical expansion joints + amber reflector strip
  for (let x = 0; x < 256; x += 64) {
    bCtx.fillStyle = 'rgba(15,23,42,0.45)';
    bCtx.fillRect(x, 0, 3, 128);
    bhCtx.fillStyle = '#303030';
    bhCtx.fillRect(x, 0, 3, 128);
  }
  bCtx.fillStyle = '#d97706';
  bCtx.fillRect(0, 14, 256, 8);
  bCtx.fillStyle = '#1e293b';
  bCtx.fillRect(0, 108, 256, 20);
  const barrierAlbedo = finalizeTexture(barC, true, aniso, 1, 1);
  const barrierNormal = heightCanvasToNormal(barH, 2.8, aniso, 1, 1);

  // 4. Start/Finish checkered strip + raised paint normal map
  const [sfC, sfCtx] = makeCanvas(512, 128);
  const [sfH, sfhCtx] = makeCanvas(512, 128);
  sfhCtx.fillStyle = '#707070';
  sfhCtx.fillRect(0, 0, 512, 128);
  const cols = 16;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 128 / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isWhite = (r + c) % 2 === 0;
      sfCtx.fillStyle = isWhite ? '#f1f5f9' : '#111827';
      sfCtx.fillRect(c * cw, r * ch, cw, ch);
      sfhCtx.fillStyle = isWhite ? '#b8b8b8' : '#787878';
      sfhCtx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
    }
  }
  const startLineAlbedo = finalizeTexture(sfC, true, aniso, 1, 1);
  startLineAlbedo.wrapT = THREE.ClampToEdgeWrapping;
  const startLineNormal = heightCanvasToNormal(sfH, 1.8, aniso, 1, 1);
  startLineNormal.wrapT = THREE.ClampToEdgeWrapping;

  // 5. Building Facade Full PBR Sets (Albedo, Normal, Roughness, Metalness, Emissive)
  const makeFacadePbr = (
    baseColor: string,
    mullionColor: string,
    wallRough: string,
    glassRough: string,
    colsN: number,
    rowsN: number,
    litChance: number,
    seed: number
  ) => {
    const [albC, aCtx] = makeCanvas(256, 512);
    const [hC, hCtx] = makeCanvas(256, 512);
    const [rC, rgfCtx] = makeCanvas(256, 512);
    const [mC, mCtx] = makeCanvas(256, 512);
    const [emiC, eCtx] = makeCanvas(256, 512);

    aCtx.fillStyle = baseColor;
    aCtx.fillRect(0, 0, 256, 512);
    hCtx.fillStyle = '#d0d0d0'; // walls/spandrels raised above recessed windows
    hCtx.fillRect(0, 0, 256, 512);
    rgfCtx.fillStyle = wallRough;
    rgfCtx.fillRect(0, 0, 256, 512);
    mCtx.fillStyle = '#383838';
    mCtx.fillRect(0, 0, 256, 512);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 256, 512);

    const cellW = 256 / colsN;
    const cellH = 512 / rowsN;
    const padX = Math.max(3, cellW * 0.16);
    const padY = Math.max(4, cellH * 0.22);
    const warmColors = ['#ffdfaa', '#ffd089', '#fff1d6', '#b8dcff', '#9ecaff'];

    for (let r = 0; r < rowsN; r++) {
      for (let c = 0; c < colsN; c++) {
        const hVal = Math.abs(Math.sin((r * 37.3 + c * 17.7 + seed) * 1.91));
        const x = c * cellW + padX;
        const y = r * cellH + padY;
        const w = cellW - padX * 2;
        const h = cellH - padY * 2;

        // Recessed window pane in height map
        hCtx.fillStyle = '#383838';
        hCtx.fillRect(x, y, w, h);

        // Smooth mirror-like glass roughness & metallic tint
        rgfCtx.fillStyle = glassRough;
        rgfCtx.fillRect(x, y, w, h);
        mCtx.fillStyle = '#dcdcdc';
        mCtx.fillRect(x, y, w, h);

        const tint = 26 + Math.floor(hVal * 30);
        aCtx.fillStyle = `rgb(${tint + 8},${tint + 18},${tint + 34})`;
        aCtx.fillRect(x, y, w, h);

        if (hVal < litChance) {
          const ci = Math.floor(Math.abs(Math.sin(r * 13.1 + c * 29.7 + seed)) * warmColors.length);
          eCtx.fillStyle = warmColors[ci];
          eCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
        }
      }
      // Raised floor slab / mullion bar
      aCtx.fillStyle = mullionColor;
      aCtx.fillRect(0, r * cellH, 256, 3);
      hCtx.fillStyle = '#f0f0f0';
      hCtx.fillRect(0, r * cellH, 256, 3);
      mCtx.fillStyle = '#a0a0a0';
      mCtx.fillRect(0, r * cellH, 256, 3);
    }

    return {
      albedo: finalizeTexture(albC, true, aniso, 1, 1),
      normal: heightCanvasToNormal(hC, 4.2, aniso, 1, 1),
      roughness: finalizeTexture(rC, false, aniso, 1, 1),
      metalness: finalizeTexture(mC, false, aniso, 1, 1),
      emissive: finalizeTexture(emiC, true, aniso, 1, 1),
    };
  };

  const glassPbr = makeFacadePbr('#1e2c3d', '#0f172a', '#707070', '#181818', 8, 18, 0.56, 1.3);
  const concretePbr = makeFacadePbr('#5a6270', '#3a414d', '#d8d8d8', '#242424', 6, 14, 0.46, 5.7);
  const midrisePbr = makeFacadePbr('#68615b', '#443f3c', '#e0e0e0', '#2a2a2a', 5, 10, 0.52, 9.2);

  // 6. City Ground Paver PBR Set
  const [grdC, gCtx] = makeCanvas(512, 512);
  const [grdH, ghCtx] = makeCanvas(512, 512);
  gCtx.fillStyle = '#252b34';
  gCtx.fillRect(0, 0, 512, 512);
  ghCtx.fillStyle = '#989898';
  ghCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i <= 512; i += 64) {
    gCtx.strokeStyle = 'rgba(15,23,42,0.45)';
    gCtx.lineWidth = 3;
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 512);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(512, i);
    gCtx.stroke();

    ghCtx.strokeStyle = '#383838';
    ghCtx.lineWidth = 3;
    ghCtx.beginPath();
    ghCtx.moveTo(i, 0);
    ghCtx.lineTo(i, 512);
    ghCtx.stroke();
    ghCtx.beginPath();
    ghCtx.moveTo(0, i);
    ghCtx.lineTo(512, i);
    ghCtx.stroke();
  }
  for (let i = 0; i < 6000; i++) {
    const px = Math.floor(hash2d(i, 1.1) * 512);
    const py = Math.floor(hash2d(i, 4.9) * 512);
    const n = hash2d(px, py);
    gCtx.fillStyle = n > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    gCtx.fillRect(px, py, 2, 2);
    const hv = 115 + Math.floor(n * 55);
    ghCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    ghCtx.fillRect(px, py, 2, 2);
  }
  const cityGroundAlbedo = finalizeTexture(grdC, true, aniso, 28, 28);
  const cityGroundNormal = heightCanvasToNormal(grdH, 2.4, aniso, 28, 28);

  // 7. Carbon Fiber Smooth 2x2 Diagonal Twill Weave PBR Set
  const [cfC, cfCtx] = makeCanvas(128, 128);
  const [cfH, cfhCtx] = makeCanvas(128, 128);
  const [cfR, cfrCtx] = makeCanvas(128, 128);
  const cell = 16;
  const cfImg = cfCtx.createImageData(128, 128);
  const cfHImg = cfhCtx.createImageData(128, 128);
  const cfRImg = cfrCtx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      const lx = (x % cell) / cell;
      const ly = (y % cell) / cell;
      // 2x2 diagonal twill weave pattern
      const overWarp = ((gx + gy) % 4) < 2;
      const crown = overWarp
        ? Math.sin(lx * Math.PI) * (0.65 + 0.35 * Math.sin(ly * Math.PI))
        : Math.sin(ly * Math.PI) * (0.65 + 0.35 * Math.sin(lx * Math.PI));
      const base = overWarp ? 16 : 9;
      const shade = Math.round(base + crown * (overWarp ? 30 : 20));
      const hVal = Math.round(52 + crown * 182);
      const rVal = Math.round(170 - crown * 110);
      const idx = (y * 128 + x) * 4;
      cfImg.data[idx] = shade;
      cfImg.data[idx + 1] = shade + 2;
      cfImg.data[idx + 2] = shade + 6;
      cfImg.data[idx + 3] = 255;
      cfHImg.data[idx] = hVal;
      cfHImg.data[idx + 1] = hVal;
      cfHImg.data[idx + 2] = hVal;
      cfHImg.data[idx + 3] = 255;
      cfRImg.data[idx] = rVal;
      cfRImg.data[idx + 1] = rVal;
      cfRImg.data[idx + 2] = rVal;
      cfRImg.data[idx + 3] = 255;
    }
  }
  cfCtx.putImageData(cfImg, 0, 0);
  cfhCtx.putImageData(cfHImg, 0, 0);
  cfrCtx.putImageData(cfRImg, 0, 0);
  const carbonAlbedo = finalizeTexture(cfC, true, aniso, 6, 6);
  const carbonNormal = heightCanvasToNormal(cfH, 2.8, aniso, 6, 6);
  const carbonRoughness = finalizeTexture(cfR, false, aniso, 6, 6);

  // 8. Tire Tread Normal Map (aligned to CylinderGeometry: u = circumference, v = tread width)
  const [tH, thCtx] = makeCanvas(128, 128);
  thCtx.fillStyle = '#dcdcdc';
  thCtx.fillRect(0, 0, 128, 128);
  // Longitudinal water channels running along u (x-axis) around the circumference
  thCtx.fillStyle = '#242424';
  thCtx.fillRect(0, 26, 128, 8);
  thCtx.fillRect(0, 60, 128, 8);
  thCtx.fillRect(0, 94, 128, 8);
  // Angled shoulder sipes repeating seamlessly around circumference
  thCtx.strokeStyle = '#2e2e2e';
  thCtx.lineWidth = 4;
  for (let x = 0; x < 128; x += 16) {
    thCtx.beginPath();
    thCtx.moveTo(x, 2);
    thCtx.lineTo(x + 9, 23);
    thCtx.stroke();

    thCtx.beginPath();
    thCtx.moveTo(x + 4, 126);
    thCtx.lineTo(x + 13, 105);
    thCtx.stroke();

    thCtx.beginPath();
    thCtx.moveTo(x + 2, 37);
    thCtx.lineTo(x + 10, 57);
    thCtx.stroke();

    thCtx.beginPath();
    thCtx.moveTo(x + 8, 71);
    thCtx.lineTo(x + 16, 91);
    thCtx.stroke();
  }
  const tireNormal = heightCanvasToNormal(tH, 3.8, aniso, 2, 1);

  // 9. Metallic Automotive Paint Micro-Flake Tangent-Space Normal Map
  const [pfC, pfCtx] = makeCanvas(128, 128);
  pfCtx.fillStyle = '#808080';
  pfCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 11000; i++) {
    const px = Math.floor(hash2d(i, 6.2) * 128);
    const py = Math.floor(hash2d(i, 2.8) * 128);
    const v = 96 + Math.floor(hash2d(px, py) * 68);
    pfCtx.fillStyle = `rgb(${v},${v},${v})`;
    pfCtx.fillRect(px, py, 1, 1);
  }
  const paintFlakeNormal = heightCanvasToNormal(pfC, 0.85, aniso, 4, 4);

  // 10. Brushed Metal Directional Normal Map (rims, exhausts, trim)
  const [bmC, bmCtx] = makeCanvas(128, 128);
  for (let y = 0; y < 128; y++) {
    const v = 104 + Math.floor(hash2d(y, 3.7) * 56);
    bmCtx.fillStyle = `rgb(${v},${v},${v})`;
    bmCtx.fillRect(0, y, 128, 1);
  }
  const brushedMetalNormal = heightCanvasToNormal(bmC, 1.4, aniso, 2, 2);

  // 11. Seamless Waterfront Ripple Normal Map (animated via UV offset in engine)
  const [wH, whCtx] = makeCanvas(256, 256);
  const wImg = whCtx.createImageData(256, 256);
  const twoPi = Math.PI * 2;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * twoPi;
      const v = (y / 256) * twoPi;
      const wave =
        Math.sin(u * 2 + v * 1) * 0.35 +
        Math.sin(u * 3 - v * 2 + 1.1) * 0.25 +
        Math.sin(u * 5 + v * 4 + 2.4) * 0.2 +
        Math.cos(u * 7 - v * 6 + 0.5) * 0.12 +
        Math.sin(u * 11 + v * 9) * 0.08;
      const hVal = Math.round(128 + wave * 96);
      const idx = (y * 256 + x) * 4;
      wImg.data[idx] = hVal;
      wImg.data[idx + 1] = hVal;
      wImg.data[idx + 2] = hVal;
      wImg.data[idx + 3] = 255;
    }
  }
  whCtx.putImageData(wImg, 0, 0);
  const waterNormal = heightCanvasToNormal(wH, 1.9, aniso, 8, 12);

  // 12. Architectural Steel / Concrete Panel Normal Map (grandstand, gantry, rooftop crowns)
  const [pnH, pnhCtx] = makeCanvas(128, 128);
  pnhCtx.fillStyle = '#a0a0a0';
  pnhCtx.fillRect(0, 0, 128, 128);
  pnhCtx.strokeStyle = '#383838';
  pnhCtx.lineWidth = 3;
  pnhCtx.strokeRect(1.5, 1.5, 61, 61);
  pnhCtx.strokeRect(65.5, 1.5, 61, 61);
  pnhCtx.strokeRect(1.5, 65.5, 61, 61);
  pnhCtx.strokeRect(65.5, 65.5, 61, 61);
  // Subtle panel corner rivets
  pnhCtx.fillStyle = '#e0e0e0';
  for (const bx of [0, 64]) {
    for (const by of [0, 64]) {
      for (const rx of [bx + 7, bx + 57]) {
        for (const ry of [by + 7, by + 57]) {
          pnhCtx.fillRect(rx - 1, ry - 1, 3, 3);
        }
      }
    }
  }
  const panelNormal = heightCanvasToNormal(pnH, 2.2, aniso, 2, 2);

  // 13. Soft radial contact shadow disc (trees, lamps, billboard posts, underglow)
  const [shC, sCtx] = makeCanvas(128, 128);
  const sGrad = sCtx.createRadialGradient(64, 64, 14, 64, 64, 60);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.88)');
  sGrad.addColorStop(0.5, 'rgba(0,0,0,0.46)');
  sGrad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;

  // 14. Shaped car underbody contact AO footprint (rounded rect with tight sill penumbra)
  const [sbC, sbCtx] = makeCanvas(256, 512);
  sbCtx.clearRect(0, 0, 256, 512);
  sbCtx.filter = 'blur(18px)';
  sbCtx.fillStyle = 'rgba(0,0,0,0.94)';
  sbCtx.beginPath();
  sbCtx.roundRect(42, 46, 172, 420, 48);
  sbCtx.fill();
  sbCtx.filter = 'blur(8px)';
  sbCtx.fillStyle = 'rgba(0,0,0,0.98)';
  sbCtx.beginPath();
  sbCtx.roundRect(56, 68, 144, 376, 36);
  sbCtx.fill();
  sbCtx.filter = 'none';
  const contactShadowBody = new THREE.CanvasTexture(sbC);
  contactShadowBody.colorSpace = THREE.SRGBColorSpace;
  contactShadowBody.needsUpdate = true;

  // 15. Tight elliptical per-wheel tire contact shadow patch
  const [swC, swCtx] = makeCanvas(128, 128);
  swCtx.clearRect(0, 0, 128, 128);
  const wGrad = swCtx.createRadialGradient(64, 64, 6, 64, 64, 56);
  wGrad.addColorStop(0, 'rgba(0,0,0,0.96)');
  wGrad.addColorStop(0.42, 'rgba(0,0,0,0.72)');
  wGrad.addColorStop(0.75, 'rgba(0,0,0,0.22)');
  wGrad.addColorStop(1, 'rgba(0,0,0,0)');
  swCtx.fillStyle = wGrad;
  swCtx.save();
  swCtx.translate(64, 64);
  swCtx.scale(0.68, 1.0);
  swCtx.beginPath();
  swCtx.arc(0, 0, 56, 0, Math.PI * 2);
  swCtx.fill();
  swCtx.restore();
  const contactShadowWheel = new THREE.CanvasTexture(swC);
  contactShadowWheel.colorSpace = THREE.SRGBColorSpace;
  contactShadowWheel.needsUpdate = true;

  // 16. Rectangular building / grandstand / gantry base perimeter AO skirt
  const [bxC, bxCtx] = makeCanvas(256, 256);
  bxCtx.clearRect(0, 0, 256, 256);
  bxCtx.filter = 'blur(22px)';
  bxCtx.fillStyle = 'rgba(0,0,0,0.92)';
  bxCtx.beginPath();
  bxCtx.roundRect(38, 38, 180, 180, 14);
  bxCtx.fill();
  bxCtx.filter = 'none';
  const contactShadowBox = new THREE.CanvasTexture(bxC);
  contactShadowBox.colorSpace = THREE.SRGBColorSpace;
  contactShadowBox.needsUpdate = true;

  // 17. Barrier & curb base 1D contact AO gradient strip (dark at u=0 wall edge, fades to 0 at u=1)
  const [stC, stCtx] = makeCanvas(64, 64);
  const stGrad = stCtx.createLinearGradient(0, 0, 64, 0);
  stGrad.addColorStop(0, 'rgba(0,0,0,0.82)');
  stGrad.addColorStop(0.32, 'rgba(0,0,0,0.44)');
  stGrad.addColorStop(0.75, 'rgba(0,0,0,0.12)');
  stGrad.addColorStop(1, 'rgba(0,0,0,0)');
  stCtx.fillStyle = stGrad;
  stCtx.fillRect(0, 0, 64, 64);
  const contactShadowStrip = new THREE.CanvasTexture(stC);
  contactShadowStrip.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowStrip.wrapT = THREE.RepeatWrapping;
  contactShadowStrip.colorSpace = THREE.SRGBColorSpace;
  contactShadowStrip.needsUpdate = true;

  return {
    roadAlbedo,
    roadNormal,
    roadRoughness,
    curbAlbedo,
    curbNormal,
    barrierAlbedo,
    barrierNormal,
    startLineAlbedo,
    startLineNormal,
    glassFacadeAlbedo: glassPbr.albedo,
    glassFacadeNormal: glassPbr.normal,
    glassFacadeRoughness: glassPbr.roughness,
    glassFacadeMetalness: glassPbr.metalness,
    glassFacadeEmissive: glassPbr.emissive,
    concreteFacadeAlbedo: concretePbr.albedo,
    concreteFacadeNormal: concretePbr.normal,
    concreteFacadeRoughness: concretePbr.roughness,
    concreteFacadeEmissive: concretePbr.emissive,
    midriseFacadeAlbedo: midrisePbr.albedo,
    midriseFacadeNormal: midrisePbr.normal,
    midriseFacadeRoughness: midrisePbr.roughness,
    midriseFacadeEmissive: midrisePbr.emissive,
    cityGroundAlbedo,
    cityGroundNormal,
    carbonAlbedo,
    carbonNormal,
    carbonRoughness,
    tireNormal,
    paintFlakeNormal,
    brushedMetalNormal,
    waterNormal,
    panelNormal,
    contactShadow,
    contactShadowBody,
    contactShadowWheel,
    contactShadowBox,
    contactShadowStrip,
    dispose: () => {
      roadAlbedo.dispose();
      roadNormal.dispose();
      roadRoughness.dispose();
      curbAlbedo.dispose();
      curbNormal.dispose();
      barrierAlbedo.dispose();
      barrierNormal.dispose();
      startLineAlbedo.dispose();
      startLineNormal.dispose();
      glassPbr.albedo.dispose();
      glassPbr.normal.dispose();
      glassPbr.roughness.dispose();
      glassPbr.metalness.dispose();
      glassPbr.emissive.dispose();
      concretePbr.albedo.dispose();
      concretePbr.normal.dispose();
      concretePbr.roughness.dispose();
      concretePbr.emissive.dispose();
      midrisePbr.albedo.dispose();
      midrisePbr.normal.dispose();
      midrisePbr.roughness.dispose();
      midrisePbr.emissive.dispose();
      cityGroundAlbedo.dispose();
      cityGroundNormal.dispose();
      carbonAlbedo.dispose();
      carbonNormal.dispose();
      carbonRoughness.dispose();
      tireNormal.dispose();
      paintFlakeNormal.dispose();
      brushedMetalNormal.dispose();
      waterNormal.dispose();
      panelNormal.dispose();
      contactShadow.dispose();
      contactShadowBody.dispose();
      contactShadowWheel.dispose();
      contactShadowBox.dispose();
      contactShadowStrip.dispose();
    },
  };
}

export function createBillboardTexture(
  title: string,
  subtitle: string,
  accent: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = '#0f1621';
  ctx.fillRect(0, 0, 512, 192);

  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 14, 192);
  ctx.fillRect(0, 178, 512, 14);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 46px "Chakra Petch", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 36, 82);

  ctx.fillStyle = accent;
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtitle, 38, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
