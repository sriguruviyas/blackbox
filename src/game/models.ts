import * as THREE from 'three';

export interface AgentRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  visorMat: THREE.MeshStandardMaterial;
  coreMat: THREE.MeshStandardMaterial;
  carriedBlackBox: THREE.Group;
  shieldRing: THREE.Mesh;
}

export interface GoonRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  visorMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial;
  visionCone: THREE.Mesh;
  visionConeMat: THREE.MeshBasicMaterial;
  telegraphRing: THREE.Mesh;
  telegraphRingMat: THREE.MeshBasicMaterial;
}

export interface BlackBoxRig {
  root: THREE.Group;
  boxCore: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  beaconLight: THREE.PointLight;
}

export interface ExitPortalRig {
  root: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshStandardMaterial;
  padMat: THREE.MeshStandardMaterial;
  beaconLight: THREE.PointLight;
}

function createContactShadowMesh(shadowTex: THREE.CanvasTexture, radius: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  return mesh;
}

/**
 * 9-part composite cyber-infiltrator RL Agent model with bottom-center grounded pivot.
 */
export function createAgentModel(shadowTex: THREE.CanvasTexture): AgentRig {
  const root = new THREE.Group();
  root.add(createContactShadowMesh(shadowTex, 0.78));

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const armorDarkMat = new THREE.MeshStandardMaterial({
    color: 0x162032,
    roughness: 0.65,
    metalness: 0.35,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.22,
    metalness: 0.88,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 2.2,
    roughness: 0.12,
    metalness: 0.2,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.8,
    roughness: 0.2,
    metalness: 0.3,
  });

  // 1 & 2. Grounded articulated legs + boots (bottom at y = 0)
  const legGeo = new THREE.CapsuleGeometry(0.11, 0.34, 6, 10);
  const leftLeg = new THREE.Mesh(legGeo, armorDarkMat);
  leftLeg.position.set(-0.17, 0.32, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, armorDarkMat);
  rightLeg.position.set(0.17, 0.32, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  // 3. Tapered stealth torso (ExtrudeGeometry bevel)
  const torsoShape = new THREE.Shape();
  torsoShape.moveTo(-0.24, 0);
  torsoShape.lineTo(0.24, 0);
  torsoShape.lineTo(0.32, 0.56);
  torsoShape.lineTo(-0.32, 0.56);
  torsoShape.closePath();

  const torsoGeo = new THREE.ExtrudeGeometry(torsoShape, {
    depth: 0.3,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  torsoGeo.center();
  const torso = new THREE.Mesh(torsoGeo, armorDarkMat);
  torso.position.set(0, 0.88, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // 4. Glowing neural core plate on chest
  const coreGeo = new THREE.OctahedronGeometry(0.13, 0);
  const chestCore = new THREE.Mesh(coreGeo, coreMat);
  chestCore.scale.set(1, 1.3, 0.55);
  chestCore.position.set(0, 0.92, 0.2);
  bodyGroup.add(chestCore);

  // 5 & 6. Articulated arms with brushed titanium forearm guards
  const armGeo = new THREE.BoxGeometry(0.15, 0.44, 0.16);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.4, 1.04, 0);
  const leftArmMesh = new THREE.Mesh(armGeo, titaniumMat);
  leftArmMesh.position.y = -0.18;
  leftArmMesh.castShadow = true;
  leftArm.add(leftArmMesh);
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.4, 1.04, 0);
  const rightArmMesh = new THREE.Mesh(armGeo, titaniumMat);
  rightArmMesh.position.y = -0.18;
  rightArmMesh.castShadow = true;
  rightArm.add(rightArmMesh);
  bodyGroup.add(rightArm);

  // 7. Sloped cyber-stealth helmet + optical visor
  const headGeo = new THREE.CylinderGeometry(0.19, 0.23, 0.32, 8);
  const head = new THREE.Mesh(headGeo, titaniumMat);
  head.position.set(0, 1.38, 0.02);
  head.castShadow = true;
  bodyGroup.add(head);

  const visorGeo = new THREE.BoxGeometry(0.32, 0.09, 0.16);
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 1.39, 0.16);
  bodyGroup.add(visor);

  // 8. Dorsal neural antenna fin
  const finGeo = new THREE.BoxGeometry(0.06, 0.3, 0.22);
  const fin = new THREE.Mesh(finGeo, coreMat);
  fin.position.set(0, 1.48, -0.14);
  fin.rotation.x = -0.35;
  bodyGroup.add(fin);

  // 9. Carried Black Box pack (hidden until retrieved)
  const carriedBlackBox = new THREE.Group();
  carriedBlackBox.position.set(0, 0.94, -0.28);
  const packHull = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.38, 0.26),
    new THREE.MeshStandardMaterial({
      color: 0x090d16,
      roughness: 0.25,
      metalness: 0.9,
    }),
  );
  const packTrim = new THREE.Mesh(
    new THREE.BoxGeometry(0.41, 0.08, 0.29),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.8,
    }),
  );
  carriedBlackBox.add(packHull, packTrim);
  carriedBlackBox.visible = false;
  bodyGroup.add(carriedBlackBox);

  // Subtle floor ring under agent
  const ringGeo = new THREE.RingGeometry(0.46, 0.54, 28);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const shieldRing = new THREE.Mesh(ringGeo, ringMat);
  shieldRing.rotation.x = -Math.PI / 2;
  shieldRing.position.y = 0.03;
  root.add(shieldRing);

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    visorMat,
    coreMat,
    carriedBlackBox,
    shieldRing,
  };
}

/**
 * 8-part Corporate Security Goon model + floor Vision Cone + telegraph ring.
 */
export function createGoonModel(
  shadowTex: THREE.CanvasTexture,
  variant: 'enforcer' | 'sentinel',
  visionRange: number,
  visionHalfAngle: number,
): GoonRig {
  const root = new THREE.Group();
  root.add(createContactShadowMesh(shadowTex, 0.85));

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const suitMat = new THREE.MeshStandardMaterial({
    color: variant === 'sentinel' ? 0x1e1b2e : 0x27272a,
    roughness: 0.62,
    metalness: 0.25,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: variant === 'sentinel' ? 0x52525b : 0x3f3f46,
    roughness: 0.26,
    metalness: 0.82,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: variant === 'sentinel' ? 0xf97316 : 0xef4444,
    emissive: variant === 'sentinel' ? 0xea580c : 0xdc2626,
    emissiveIntensity: 1.4,
    roughness: 0.3,
    metalness: 0.4,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0xff2a3a,
    emissive: 0xff1122,
    emissiveIntensity: 2.5,
    roughness: 0.1,
    metalness: 0.2,
  });

  // 1 & 2. Heavy armored legs
  const legGeo = new THREE.BoxGeometry(0.19, 0.56, 0.22);
  const leftLeg = new THREE.Mesh(legGeo, suitMat);
  leftLeg.position.set(-0.18, 0.28, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, suitMat);
  rightLeg.position.set(0.18, 0.28, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  // 3. Broad corporate armor torso
  const torsoGeo = new THREE.BoxGeometry(0.64, 0.62, 0.38);
  const torso = new THREE.Mesh(torsoGeo, plateMat);
  torso.position.set(0, 0.88, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // 4 & 5. Heavy shoulder pauldrons
  const pauldronGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.24, 6);
  const leftPauldron = new THREE.Mesh(pauldronGeo, trimMat);
  leftPauldron.position.set(-0.4, 1.12, 0);
  leftPauldron.rotation.z = 0.25;
  leftPauldron.castShadow = true;
  bodyGroup.add(leftPauldron);

  const rightPauldron = new THREE.Mesh(pauldronGeo, trimMat);
  rightPauldron.position.set(0.4, 1.12, 0);
  rightPauldron.rotation.z = -0.25;
  rightPauldron.castShadow = true;
  bodyGroup.add(rightPauldron);

  // 6. Corporate tactical helmet + laser visor slit
  const helmetGeo = new THREE.BoxGeometry(0.36, 0.34, 0.36);
  const helmet = new THREE.Mesh(helmetGeo, plateMat);
  helmet.position.set(0, 1.38, 0);
  helmet.castShadow = true;
  bodyGroup.add(helmet);

  const visorGeo = new THREE.BoxGeometry(0.38, 0.08, 0.14);
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.position.set(0, 1.4, 0.14);
  bodyGroup.add(visor);

  // 7. Right-arm shock baton / stun carbine
  const weaponGroup = new THREE.Group();
  weaponGroup.position.set(0.4, 0.86, 0.22);
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.06, 0.56, 8),
    plateMat,
  );
  barrel.rotation.x = Math.PI / 2;
  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.065, 8, 8),
    visorMat,
  );
  tip.position.z = 0.28;
  weaponGroup.add(barrel, tip);
  bodyGroup.add(weaponGroup);

  // 8. Floor Vision Cone sector mesh (pointing along +Z local forward)
  const coneGeo = new THREE.CircleGeometry(
    visionRange,
    24,
    Math.PI / 2 - visionHalfAngle,
    visionHalfAngle * 2,
  );
  // CircleGeometry lies on XY; rotate so +Y maps to +Z forward on XZ ground plane
  coneGeo.rotateX(Math.PI / 2);
  const visionConeMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const visionCone = new THREE.Mesh(coneGeo, visionConeMat);
  visionCone.position.y = 0.04;
  root.add(visionCone);

  // Telegraph warning ring (expands during windup before chase)
  const teleGeo = new THREE.RingGeometry(0.65, 0.85, 28);
  const telegraphRingMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const telegraphRing = new THREE.Mesh(teleGeo, telegraphRingMat);
  telegraphRing.rotation.x = -Math.PI / 2;
  telegraphRing.position.y = 0.06;
  root.add(telegraphRing);

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    visorMat,
    trimMat,
    visionCone,
    visionConeMat,
    telegraphRing,
    telegraphRingMat,
  };
}

/**
 * 6-part Vault Pedestal + rotating gyro rings + obsidian-gold Encrypted Black Box.
 */
export function createBlackBoxModel(): BlackBoxRig {
  const root = new THREE.Group();

  const pedestalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.85,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.7,
    roughness: 0.18,
    metalness: 0.94,
  });
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.16,
    metalness: 0.88,
  });

  // 1. Stepped vault base
  const base1 = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.18, 0.18, 8), pedestalMat);
  base1.position.y = 0.09;
  base1.receiveShadow = true;
  root.add(base1);

  const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 0.32, 8), pedestalMat);
  base2.position.y = 0.34;
  base2.castShadow = true;
  base2.receiveShadow = true;
  root.add(base2);

  // 2. Glowing containment emitter pad
  const pad = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.62, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.51;
  root.add(pad);

  // 3. Floating Black Box core group
  const boxCore = new THREE.Group();
  boxCore.position.y = 1.28;
  root.add(boxCore);

  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.58), obsidianMat);
  cube.castShadow = true;
  boxCore.add(cube);

  // Gold edge trim bands
  const band1 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.62), goldMat);
  const band2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.62), goldMat);
  boxCore.add(band1, band2);

  // 4 & 5. Orbiting containment gyro rings
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.032, 10, 36), goldMat);
  outerRing.position.y = 1.28;
  root.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.024, 10, 32),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.8,
    }),
  );
  innerRing.position.y = 1.28;
  root.add(innerRing);

  const beaconLight = new THREE.PointLight(0xfbbf24, 3.5, 9.5, 1.6);
  beaconLight.position.set(0, 1.8, 0);
  root.add(beaconLight);

  return {
    root,
    boxCore,
    outerRing,
    innerRing,
    beaconLight,
  };
}

/**
 * 6-part Extraction Airlock Exit Pad + corner pylons + floating beacon ring.
 */
export function createExitPortalModel(): ExitPortalRig {
  const root = new THREE.Group();

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.85,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.4,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.7,
  });

  // Recessed extraction pad
  const outerFrame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 2.35), frameMat);
  outerFrame.position.y = 0.04;
  outerFrame.receiveShadow = true;
  root.add(outerFrame);

  const innerPad = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.88, 0.09, 24), padMat);
  innerPad.position.y = 0.045;
  root.add(innerPad);

  // 4 corner beacon pylons
  const pylonGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.95, 6);
  const offsets = [
    [-0.95, -0.95],
    [0.95, -0.95],
    [-0.95, 0.95],
    [0.95, 0.95],
  ];
  for (const [px, pz] of offsets) {
    const pylon = new THREE.Mesh(pylonGeo, frameMat);
    pylon.position.set(px, 0.48, pz);
    pylon.castShadow = true;
    root.add(pylon);
  }

  // Floating extraction chevron ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.045, 10, 32), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 1.1;
  root.add(ring);

  const beaconLight = new THREE.PointLight(0x38bdf8, 2.5, 8.5, 1.6);
  beaconLight.position.set(0, 1.5, 0);
  root.add(beaconLight);

  return {
    root,
    ring,
    ringMat,
    padMat,
    beaconLight,
  };
}

/**
 * 3-part floating Data Shard pickup.
 */
export function createDataShardModel(): THREE.Group {
  const root = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.34, 0.06, 12),
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.35,
      metalness: 0.85,
    }),
  );
  base.position.y = 0.03;
  root.add(base);

  const prism = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.6,
    }),
  );
  prism.position.y = 0.68;
  prism.name = 'prism';
  root.add(prism);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.02, 8, 24),
    new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.7,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.68;
  ring.name = 'ring';
  root.add(ring);

  return root;
}

export interface SecurityCameraRig {
  root: THREE.Group;
  turret: THREE.Group;
  lensMat: THREE.MeshStandardMaterial;
  cone: THREE.Mesh;
  coneMat: THREE.MeshBasicMaterial;
}

/**
 * 4-part wall-mounted Corporate Security Camera with sweeping vision cone.
 */
export function createSecurityCameraModel(
  range: number,
  halfAngle: number,
): SecurityCameraRig {
  const root = new THREE.Group();

  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.35,
    metalness: 0.85,
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 2.0,
    roughness: 0.15,
    metalness: 0.3,
  });

  // Wall arm mount
  const mount = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.35), housingMat);
  mount.position.set(0, 2.25, 0.12);
  root.add(mount);

  const turret = new THREE.Group();
  turret.position.set(0, 2.15, 0.32);
  root.add(turret);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.46), housingMat);
  body.rotation.x = 0.28;
  turret.add(body);

  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.1, 10), lensMat);
  lens.rotation.x = Math.PI / 2 + 0.28;
  lens.position.set(0, -0.06, 0.24);
  turret.add(lens);

  // Sweeping floor detection cone
  const coneGeo = new THREE.CircleGeometry(
    range,
    20,
    Math.PI / 2 - halfAngle,
    halfAngle * 2,
  );
  coneGeo.rotateX(Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.15,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.y = -2.1; // sits at y = 0.05 on floor
  turret.add(cone);

  return { root, turret, lensMat, cone, coneMat };
}

export interface LaserGateRig {
  root: THREE.Group;
  beamsGroup: THREE.Group;
  beamMat: THREE.MeshBasicMaterial;
}

/**
 * 5-part corridor Laser Security Gate with emitter pylons and triple beams.
 */
export function createLaserGateModel(
  cellSize: number,
  orientation: 'ns' | 'ew',
): LaserGateRig {
  const root = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.3,
    metalness: 0.85,
  });

  const half = cellSize * 0.46;
  const postGeo = new THREE.CylinderGeometry(0.09, 0.12, 2.2, 8);
  const p1 = new THREE.Mesh(postGeo, postMat);
  p1.position.set(0, 1.1, -half);
  const p2 = new THREE.Mesh(postGeo, postMat);
  p2.position.set(0, 1.1, half);
  root.add(p1, p2);

  const beamsGroup = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xff1e38,
    transparent: true,
    opacity: 0.85,
  });
  const beamGeo = new THREE.CylinderGeometry(0.032, 0.032, cellSize * 0.9, 8);
  beamGeo.rotateX(Math.PI / 2);

  [0.55, 1.1, 1.65].forEach((h) => {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = h;
    beamsGroup.add(beam);
  });
  root.add(beamsGroup);

  if (orientation === 'ew') {
    root.rotation.y = Math.PI / 2;
  }

  return { root, beamsGroup, beamMat };
}

/**
 * 4-part Holographic Decoy projection deployed to lure corporate goons.
 */
export function createDecoyModel(): THREE.Group {
  const root = new THREE.Group();
  const holoMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.65,
    wireframe: true,
  });

  const base = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.46, 20),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
    }),
  );
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.04;
  root.add(base);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.8, 8), holoMat);
  torso.position.y = 0.72;
  torso.name = 'holoBody';
  root.add(torso);

  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), holoMat);
  head.position.y = 1.32;
  head.name = 'holoHead';
  root.add(head);

  return root;
}

/**
 * 3-part Interactive Reward Shaping Beacon (Attract = emerald, Avoid = crimson).
 */
export function createBeaconModel(type: 'attract' | 'avoid'): THREE.Group {
  const root = new THREE.Group();
  const color = type === 'attract' ? 0x34d399 : 0xf43f5e;

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.72, 24),
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  root.add(ring);

  const spire = new THREE.Mesh(
    type === 'attract'
      ? new THREE.OctahedronGeometry(0.22, 0)
      : new THREE.ConeGeometry(0.22, 0.46, 4),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      metalness: 0.5,
    }),
  );
  spire.position.y = 0.55;
  spire.name = 'spire';
  root.add(spire);

  return root;
}

