import * as THREE from 'three';

export interface ProceduralTextures {
  floorColor: THREE.CanvasTexture;
  floorRoughness: THREE.CanvasTexture;
  wallColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(
  renderer: THREE.WebGLRenderer,
): ProceduralTextures {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // 1. Corporate Slate & Brushed Steel Floor Tile Texture
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fctx = floorCanvas.getContext('2d')!;

  fctx.fillStyle = '#121926';
  fctx.fillRect(0, 0, 512, 512);

  // Subtle brushed grain
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 12 + Math.random() * 48;
    fctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(148, 163, 184, 0.03)' : 'rgba(15, 23, 42, 0.25)';
    fctx.fillRect(x, y, w, 1.5);
  }

  // Tile seam borders (2x2 sub-tiles per cell)
  fctx.strokeStyle = '#1e293b';
  fctx.lineWidth = 4;
  fctx.strokeRect(2, 2, 508, 508);
  fctx.beginPath();
  fctx.moveTo(256, 0);
  fctx.lineTo(256, 512);
  fctx.moveTo(0, 256);
  fctx.lineTo(512, 256);
  fctx.strokeStyle = '#0c121d';
  fctx.lineWidth = 3;
  fctx.stroke();

  // Corner tech bolts
  fctx.fillStyle = '#334155';
  const corners = [
    [18, 18],
    [238, 18],
    [18, 238],
    [238, 238],
    [274, 18],
    [494, 18],
    [274, 238],
    [494, 238],
    [18, 274],
    [238, 274],
    [18, 494],
    [238, 494],
    [274, 274],
    [494, 274],
    [274, 494],
    [494, 494],
  ];
  for (const [cx, cy] of corners) {
    fctx.beginPath();
    fctx.arc(cx, cy, 4, 0, Math.PI * 2);
    fctx.fill();
  }

  const floorColor = new THREE.CanvasTexture(floorCanvas);
  floorColor.colorSpace = THREE.SRGBColorSpace;
  floorColor.wrapS = THREE.RepeatWrapping;
  floorColor.wrapT = THREE.RepeatWrapping;
  floorColor.anisotropy = maxAniso;

  // 2. Floor Roughness Map (linear NoColorSpace)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#6e6e6e';
  rctx.fillRect(0, 0, 256, 256);
  rctx.strokeStyle = '#c8c8c8';
  rctx.lineWidth = 4;
  rctx.strokeRect(2, 2, 252, 252);
  const floorRoughness = new THREE.CanvasTexture(roughCanvas);
  floorRoughness.wrapS = THREE.RepeatWrapping;
  floorRoughness.wrapT = THREE.RepeatWrapping;
  floorRoughness.anisotropy = maxAniso;

  // 3. Corporate Carbon-Titanium Wall Panel Texture
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 512;
  wallCanvas.height = 512;
  const wctx = wallCanvas.getContext('2d')!;

  const wallGrad = wctx.createLinearGradient(0, 0, 0, 512);
  wallGrad.addColorStop(0, '#273244');
  wallGrad.addColorStop(0.18, '#1b2433');
  wallGrad.addColorStop(0.85, '#161e2b');
  wallGrad.addColorStop(1, '#0f1622');
  wctx.fillStyle = wallGrad;
  wctx.fillRect(0, 0, 512, 512);

  // Architectural recessed panel lines
  wctx.strokeStyle = '#334155';
  wctx.lineWidth = 4;
  wctx.strokeRect(24, 36, 464, 440);
  wctx.strokeStyle = '#0b1019';
  wctx.lineWidth = 2;
  wctx.strokeRect(32, 44, 448, 424);

  // Horizontal brushed grooves
  for (let y = 70; y < 450; y += 28) {
    wctx.fillStyle = 'rgba(255,255,255,0.025)';
    wctx.fillRect(48, y, 416, 2);
  }

  // Subtle cyan security accent stripe near top
  wctx.fillStyle = '#0ea5e9';
  wctx.fillRect(40, 56, 432, 6);

  // Baseboard hazard bar
  wctx.fillStyle = '#090d14';
  wctx.fillRect(0, 476, 512, 36);

  const wallColor = new THREE.CanvasTexture(wallCanvas);
  wallColor.colorSpace = THREE.SRGBColorSpace;
  wallColor.wrapS = THREE.RepeatWrapping;
  wallColor.wrapT = THREE.ClampToEdgeWrapping;
  wallColor.anisotropy = maxAniso;

  // 4. Radial Contact Shadow Texture (grounding plane under actors)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const radGrad = sctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  radGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  radGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  radGrad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  sctx.fillStyle = radGrad;
  sctx.fillRect(0, 0, 128, 128);

  const contactShadow = new THREE.CanvasTexture(shadowCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    floorColor,
    floorRoughness,
    wallColor,
    contactShadow,
    dispose: () => {
      floorColor.dispose();
      floorRoughness.dispose();
      wallColor.dispose();
      contactShadow.dispose();
    },
  };
}
