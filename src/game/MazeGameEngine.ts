import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  cellToWorld,
  computeBfsDistances,
  generateMaze,
  hasLineOfSight,
  SECTORS,
  worldToCell,
} from './maze';
import {
  type AgentRig,
  type BlackBoxRig,
  createAgentModel,
  createBeaconModel,
  createBlackBoxModel,
  createDataShardModel,
  createDecoyModel,
  createExitPortalModel,
  createGoonModel,
  createLaserGateModel,
  createSecurityCameraModel,
  type ExitPortalRig,
  type GoonRig,
  type LaserGateRig,
  type SecurityCameraRig,
} from './models';
import { ACTION_DIRS, RLBrain } from './rlAgent';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import type {
  CameraPreset,
  CellCoord,
  ControlMode,
  GamePhase,
  GoonAIState,
  HudSnapshot,
  MazeData,
  MissionStage,
  RewardBeacon,
  RLAlgorithm,
  UpgradeId,
  UpgradeLevels,
} from './types';

// Pre-allocated math scratchpads (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _hitPoint = new THREE.Vector3();

const MAX_RIBBON_POINTS = 260;
const BEST_SCORE_KEY = 'blackbox_rl_best_score_v1';
const ARMORY_KEY = 'blackbox_rl_armory_v1';

export const UPGRADE_COSTS: Record<UpgradeId, number[]> = {
  thrusters: [3, 6, 10],
  capacitor: [3, 6, 10],
  armor: [5, 10],
  decoy_mk2: [3, 6, 9],
};

interface GoonEntity {
  id: number;
  variant: 'enforcer' | 'sentinel';
  rig: GoonRig;
  x: number;
  z: number;
  yaw: number;
  waypoints: CellCoord[];
  wpIndex: number;
  baseSpeed: number;
  visionRange: number;
  visionHalfAngle: number;
  state: GoonAIState;
  stateTimer: number;
  targetX: number;
  targetZ: number;
  walkPhase: number;
  radioCooldown: number;
}

interface CameraTrapEntity {
  id: number;
  rig: SecurityCameraRig;
  mountX: number;
  mountZ: number;
  baseYaw: number;
  currentYaw: number;
  sweepAngle: number;
  sweepSpeed: number;
  range: number;
  stunTimer: number;
  alertCooldown: number;
}

interface LaserGateEntity {
  id: number;
  cell: CellCoord;
  x: number;
  z: number;
  rig: LaserGateRig;
  cycleDuration: number;
  phaseOffset: number;
  active: boolean;
  warning: boolean;
  empOffTimer: number;
}

interface DecoyEntity {
  mesh: THREE.Group;
  x: number;
  z: number;
  life: number;
  active: boolean;
}

interface BeaconEntity {
  data: RewardBeacon;
  mesh: THREE.Group;
}

interface ShardEntity {
  cell: CellCoord;
  mesh: THREE.Group;
  collected: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

export class MazeGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextures;
  private sound: SoundEngine;

  // Lighting refs for lockdown mood shifts
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private wallTrimMat!: THREE.MeshStandardMaterial;

  // World groups
  private mazeGroup: THREE.Group;
  private heatmapGroup: THREE.Group;
  private beaconGroup: THREE.Group;
  private particleGroup: THREE.Group;

  // Instanced RL Heatmap & Policy Arrows
  private heatTileMesh: THREE.InstancedMesh | null = null;
  private heatArrowMesh: THREE.InstancedMesh | null = null;
  private floorWalkableCells: CellCoord[] = [];
  private heatmapUpdateTimer = 0;

  // 3D Trajectory Ribbon (pre-allocated buffer)
  private ribbonLine: THREE.Line;
  private ribbonPositions: Float32Array;
  private ribbonMat: THREE.LineBasicMaterial;
  private ribbonCount = 0;
  private ribbonSampleTimer = 0;
  private showPathRibbon = true;

  // Game data & RL
  private maze: MazeData;
  private rlBrain: RLBrain;
  private dangerGrid: number[][] = [];
  private beacons: BeaconEntity[] = [];

  // Actors & Props
  private agentRig!: AgentRig;
  private blackBoxRig!: BlackBoxRig;
  private exitRig!: ExitPortalRig;
  private goons: GoonEntity[] = [];
  private cameras: CameraTrapEntity[] = [];
  private laserGates: LaserGateEntity[] = [];
  private shards: ShardEntity[] = [];
  private decoy: DecoyEntity | null = null;

  // Pooled particles & EMP ring
  private particles: Particle[] = [];
  private empWaveMesh!: THREE.Mesh;
  private empWaveTimer = 0;

  // Agent state
  private agentX = 0;
  private agentZ = 0;
  private agentYaw = 0;
  private agentWalkPhase = 0;
  private prevAgentCell: CellCoord = { r: 1, c: 1 };
  private rlTargetCell: CellCoord | null = null;
  private rlLastAction = 0;
  private isStealth = false;

  // Persistent Armory Progression
  private shardBank = 0;
  private upgrades: UpgradeLevels = {
    thrusters: 0,
    capacitor: 0,
    armor: 0,
    decoy_mk2: 0,
  };

  // Abilities & combat state
  private integrity = 3;
  private maxIntegrity = 3;
  private invulnTimer = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = 0;
  private empCooldown = 0;
  private decoyCooldown = 0;

  // Game progression & modes
  private phase: GamePhase = 'title';
  private missionStage: MissionStage = 'infiltrate';
  private controlMode: ControlMode = 'manual';
  private cameraPreset: CameraPreset = 'tactical';
  private speedMultiplier: 1 | 2 | 4 = 1;
  private showHeatmap = true;
  private sector = 1;
  private score = 0;
  private bestScore = 0;
  private timeElapsed = 0;
  private shardsCollected = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;

  // Juice: hitstop & camera shake
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private cameraCurrentPos = new THREE.Vector3(0, 26, 22);
  private cameraCurrentLook = new THREE.Vector3(0, 0, 0);

  // Input tracking
  private heldKeys = new Set<string>();
  private justPressed = new Set<string>();

  // Loop management
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private hudSyncTimer = 0;
  private elapsedTotal = 0;

  // Bound event handlers
  private handleKeyDown: (e: KeyboardEvent) => void;
  private handleKeyUp: (e: KeyboardEvent) => void;
  private handleBlur: () => void;
  private handleResize: () => void;
  private handlePointerDown: (e: PointerEvent) => void;
  private handleContextMenu: (e: MouseEvent) => void;

  constructor(container: HTMLElement, onHudUpdate: (hud: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.loadPersistence();

    // 1. Software-WebGL probe
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Renderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    container.appendChild(this.renderer.domElement);

    // 3. Scene & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b12);
    this.scene.fog = new THREE.FogExp2(0x070b12, 0.0155);

    const aspect =
      (container.clientWidth || window.innerWidth) /
      (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.2, 180);

    // 4. Studio Environment Map
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    // 5. Textures & Sound
    this.textures = createProceduralTextures(this.renderer);
    this.sound = new SoundEngine();

    // 6. Lighting Rig
    this.setupLighting();

    // 7. Groups, Ribbon & Particle Pool
    this.mazeGroup = new THREE.Group();
    this.heatmapGroup = new THREE.Group();
    this.beaconGroup = new THREE.Group();
    this.particleGroup = new THREE.Group();
    this.scene.add(
      this.mazeGroup,
      this.heatmapGroup,
      this.beaconGroup,
      this.particleGroup,
    );

    this.ribbonPositions = new Float32Array(MAX_RIBBON_POINTS * 3);
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.ribbonPositions, 3),
    );
    ribbonGeo.setDrawRange(0, 0);
    this.ribbonMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    });
    this.ribbonLine = new THREE.Line(ribbonGeo, this.ribbonMat);
    this.ribbonLine.frustumCulled = false;
    this.scene.add(this.ribbonLine);

    this.initParticlePool();

    // 8. Generate Sector 1 Maze & RL Brain
    this.maze = generateMaze(1);
    this.rlBrain = new RLBrain(this.maze);
    this.buildMazeScene();
    this.spawnActors();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 9. Input, Floor Raycasting & Resize bindings
    this.handleKeyDown = (e: KeyboardEvent) => {
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(
          e.code,
        )
      ) {
        e.preventDefault();
      }
      if (!this.heldKeys.has(e.code)) {
        this.justPressed.add(e.code);
      }
      this.heldKeys.add(e.code);
    };
    this.handleKeyUp = (e: KeyboardEvent) => {
      this.heldKeys.delete(e.code);
    };
    this.handleBlur = () => {
      this.heldKeys.clear();
      this.justPressed.clear();
    };
    this.handleResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    this.handlePointerDown = (e: PointerEvent) => {
      if (this.phase !== 'playing') return;
      if (e.target !== this.renderer.domElement) return;
      this.onFloorClick(e);
    };
    this.handleContextMenu = (e: MouseEvent) => {
      if (this.phase === 'playing' && e.target === this.renderer.domElement) {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);

    this.emitHud();
    this.clock.start();
    this.tick();
  }

  private loadPersistence(): void {
    try {
      const savedScore = localStorage.getItem(BEST_SCORE_KEY);
      if (savedScore) this.bestScore = parseInt(savedScore, 10) || 0;
      const savedArmory = localStorage.getItem(ARMORY_KEY);
      if (savedArmory) {
        const parsed = JSON.parse(savedArmory);
        if (typeof parsed.shardBank === 'number') {
          this.shardBank = parsed.shardBank;
        }
        if (parsed.upgrades) {
          this.upgrades = {
            thrusters: parsed.upgrades.thrusters ?? 0,
            capacitor: parsed.upgrades.capacitor ?? 0,
            armor: parsed.upgrades.armor ?? 0,
            decoy_mk2: parsed.upgrades.decoy_mk2 ?? 0,
          };
        }
      }
    } catch {
      // ignore storage errors
    }
    this.maxIntegrity = 3 + this.upgrades.armor;
  }

  private saveArmory(): void {
    try {
      localStorage.setItem(
        ARMORY_KEY,
        JSON.stringify({ shardBank: this.shardBank, upgrades: this.upgrades }),
      );
    } catch {
      // ignore storage errors
    }
  }

  private getDashMaxCooldown(): number {
    return Math.max(1.2, 2.4 * Math.pow(0.85, this.upgrades.thrusters));
  }

  private getEmpMaxCooldown(): number {
    return 9.0;
  }

  private getDecoyMaxCooldown(): number {
    return Math.max(5.5, 11.0 - this.upgrades.decoy_mk2 * 1.6);
  }

  private setupLighting(): void {
    this.hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x090d16, 0.72);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff3dc, 2.0);
    this.keyLight.position.set(22, 38, 18);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    const d = 34;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 90;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    rimLight.position.set(-24, 20, -22);
    this.scene.add(rimLight);
  }

  private initParticlePool(): void {
    const pGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    for (let i = 0; i < 84; i++) {
      const pMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(pGeo, pMat);
      mesh.visible = false;
      this.particleGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        active: false,
      });
    }

    const empGeo = new THREE.RingGeometry(0.4, 0.65, 36);
    const empMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.empWaveMesh = new THREE.Mesh(empGeo, empMat);
    this.empWaveMesh.rotation.x = -Math.PI / 2;
    this.empWaveMesh.position.y = 0.12;
    this.empWaveMesh.visible = false;
    this.scene.add(this.empWaveMesh);
  }

  private spawnParticles(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
  ): void {
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.life = 0;
        p.maxLife = 0.3 + Math.random() * 0.35;
        const angle = Math.random() * Math.PI * 2;
        const spd = speed * (0.4 + Math.random() * 0.75);
        p.vx = Math.cos(angle) * spd;
        p.vy = 1.8 + Math.random() * 3.5;
        p.vz = Math.sin(angle) * spd;
        p.mesh.position.set(x, y, z);
        p.mesh.scale.setScalar(1);
        (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
        p.mesh.visible = true;
        spawned++;
      }
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
    }
  }

  private buildMazeScene(): void {
    this.clearGroup(this.mazeGroup);
    this.clearGroup(this.heatmapGroup);
    this.clearGroup(this.beaconGroup);
    this.beacons = [];
    this.rlBrain.setBeacons([]);

    const { rows, cols, cellSize, grid } = this.maze;
    const totalW = cols * cellSize;
    const totalH = rows * cellSize;

    const outerFloorGeo = new THREE.PlaneGeometry(totalW + 90, totalH + 90);
    const outerFloorMat = new THREE.MeshStandardMaterial({
      color: 0x090e17,
      roughness: 0.9,
      metalness: 0.15,
    });
    const outerFloor = new THREE.Mesh(outerFloorGeo, outerFloorMat);
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.03;
    outerFloor.receiveShadow = true;
    this.mazeGroup.add(outerFloor);

    this.textures.floorColor.repeat.set(cols, rows);
    this.textures.floorRoughness.repeat.set(cols, rows);
    const floorGeo = new THREE.PlaneGeometry(totalW, totalH);
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.textures.floorColor,
      roughnessMap: this.textures.floorRoughness,
      roughness: 0.72,
      metalness: 0.28,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    this.mazeGroup.add(floor);

    let wallCount = 0;
    this.floorWalkableCells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === 1) wallCount++;
        else this.floorWalkableCells.push({ r, c });
      }
    }

    const wallHeight = 2.65;
    const wallGeo = new THREE.BoxGeometry(cellSize, wallHeight, cellSize);
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.wallColor,
      roughness: 0.45,
      metalness: 0.55,
    });
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallCount);
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;

    const capGeo = new THREE.BoxGeometry(cellSize * 0.94, 0.12, cellSize * 0.94);
    this.wallTrimMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.75,
    });
    const capInst = new THREE.InstancedMesh(capGeo, this.wallTrimMat, wallCount);

    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === 1) {
          const pos = cellToWorld(r, c, rows, cols, cellSize);
          _dummy.position.set(pos.x, wallHeight / 2, pos.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          wallInst.setMatrixAt(idx, _dummy.matrix);

          _dummy.position.set(pos.x, wallHeight + 0.06, pos.z);
          _dummy.updateMatrix();
          capInst.setMatrixAt(idx, _dummy.matrix);
          idx++;
        }
      }
    }
    wallInst.instanceMatrix.needsUpdate = true;
    wallInst.computeBoundingSphere();
    capInst.instanceMatrix.needsUpdate = true;
    capInst.computeBoundingSphere();
    this.mazeGroup.add(wallInst, capInst);

    // Instanced RL Heatmap & Arrows
    const walkableCount = this.floorWalkableCells.length;
    const tileGeo = new THREE.PlaneGeometry(cellSize * 0.82, cellSize * 0.82);
    tileGeo.rotateX(-Math.PI / 2);
    const tileMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.heatTileMesh = new THREE.InstancedMesh(tileGeo, tileMat, walkableCount);

    const chevronShape = new THREE.Shape();
    chevronShape.moveTo(0, 0.34);
    chevronShape.lineTo(0.24, -0.2);
    chevronShape.lineTo(0, -0.06);
    chevronShape.lineTo(-0.24, -0.2);
    chevronShape.closePath();
    const arrowGeo = new THREE.ShapeGeometry(chevronShape);
    arrowGeo.rotateX(Math.PI / 2);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.heatArrowMesh = new THREE.InstancedMesh(
      arrowGeo,
      arrowMat,
      walkableCount,
    );

    for (let i = 0; i < walkableCount; i++) {
      const cell = this.floorWalkableCells[i];
      const pos = cellToWorld(cell.r, cell.c, rows, cols, cellSize);
      _dummy.position.set(pos.x, 0.025, pos.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.heatTileMesh.setMatrixAt(i, _dummy.matrix);
      this.heatTileMesh.setColorAt(i, _color.setHex(0x0f172a));

      _dummy.position.set(pos.x, 0.032, pos.z);
      _dummy.scale.set(0.001, 0.001, 0.001);
      _dummy.updateMatrix();
      this.heatArrowMesh.setMatrixAt(i, _dummy.matrix);
      this.heatArrowMesh.setColorAt(i, _color.setHex(0x38bdf8));
    }
    this.heatTileMesh.instanceMatrix.needsUpdate = true;
    if (this.heatTileMesh.instanceColor)
      this.heatTileMesh.instanceColor.needsUpdate = true;
    this.heatTileMesh.computeBoundingSphere();

    this.heatArrowMesh.instanceMatrix.needsUpdate = true;
    if (this.heatArrowMesh.instanceColor)
      this.heatArrowMesh.instanceColor.needsUpdate = true;
    this.heatArrowMesh.computeBoundingSphere();

    this.heatmapGroup.add(this.heatTileMesh, this.heatArrowMesh);
    this.heatmapGroup.visible = this.showHeatmap;

    this.dangerGrid = Array.from({ length: rows }, () => Array(cols).fill(0));
  }

  private spawnActors(): void {
    const { rows, cols, cellSize } = this.maze;

    // Exit Airlock
    this.exitRig = createExitPortalModel();
    const exitPos = cellToWorld(
      this.maze.exitCell.r,
      this.maze.exitCell.c,
      rows,
      cols,
      cellSize,
    );
    this.exitRig.root.position.set(exitPos.x, 0, exitPos.z);
    this.mazeGroup.add(this.exitRig.root);

    // Vault Core & Black Box
    this.blackBoxRig = createBlackBoxModel();
    const vaultPos = cellToWorld(
      this.maze.vaultCell.r,
      this.maze.vaultCell.c,
      rows,
      cols,
      cellSize,
    );
    this.blackBoxRig.root.position.set(vaultPos.x, 0, vaultPos.z);
    this.mazeGroup.add(this.blackBoxRig.root);

    // Data Shards
    this.shards = this.maze.shardCells.map((cell) => {
      const mesh = createDataShardModel();
      const pos = cellToWorld(cell.r, cell.c, rows, cols, cellSize);
      mesh.position.set(pos.x, 0, pos.z);
      this.mazeGroup.add(mesh);
      return { cell, mesh, collected: false };
    });

    // Security Cameras
    this.cameras = this.maze.cameraTraps.map((cam) => {
      const rig = createSecurityCameraModel(cam.range, 0.42);
      const mp = cellToWorld(
        cam.mountCell.r,
        cam.mountCell.c,
        rows,
        cols,
        cellSize,
      );
      const edgeOffset = cellSize * 0.48;
      const mx = mp.x + Math.sin(cam.baseYaw) * edgeOffset;
      const mz = mp.z + Math.cos(cam.baseYaw) * edgeOffset;
      rig.root.position.set(mx, 0, mz);
      rig.root.rotation.y = cam.baseYaw;
      this.mazeGroup.add(rig.root);

      return {
        id: cam.id,
        rig,
        mountX: mx,
        mountZ: mz,
        baseYaw: cam.baseYaw,
        currentYaw: cam.baseYaw,
        sweepAngle: cam.sweepAngle,
        sweepSpeed: cam.sweepSpeed,
        range: cam.range,
        stunTimer: 0,
        alertCooldown: 0,
      };
    });

    // Timed Laser Gates
    this.laserGates = this.maze.laserGates.map((lg) => {
      const rig = createLaserGateModel(cellSize, lg.orientation);
      const lp = cellToWorld(lg.cell.r, lg.cell.c, rows, cols, cellSize);
      rig.root.position.set(lp.x, 0, lp.z);
      this.mazeGroup.add(rig.root);
      return {
        id: lg.id,
        cell: lg.cell,
        x: lp.x,
        z: lp.z,
        rig,
        cycleDuration: lg.cycleDuration,
        phaseOffset: lg.phaseOffset,
        active: true,
        warning: false,
        empOffTimer: 0,
      };
    });

    // RL Agent
    this.agentRig = createAgentModel(this.textures.contactShadow);
    this.mazeGroup.add(this.agentRig.root);

    // Holographic Decoy (hidden until deployed)
    const decoyMesh = createDecoyModel();
    decoyMesh.visible = false;
    this.mazeGroup.add(decoyMesh);
    this.decoy = { mesh: decoyMesh, x: 0, z: 0, life: 0, active: false };

    // Corporate Security Goons
    this.goons = this.maze.goonRoutes.map((rt) => {
      const rig = createGoonModel(
        this.textures.contactShadow,
        rt.variant,
        rt.visionRange,
        rt.visionHalfAngle,
      );
      const startCell =
        rt.waypoints[0] ?? {
          r: Math.floor(rows / 2),
          c: Math.floor(cols / 2),
        };
      const pos = cellToWorld(startCell.r, startCell.c, rows, cols, cellSize);
      rig.root.position.set(pos.x, 0, pos.z);
      this.mazeGroup.add(rig.root);

      return {
        id: rt.id,
        variant: rt.variant,
        rig,
        x: pos.x,
        z: pos.z,
        yaw: 0,
        waypoints: rt.waypoints,
        wpIndex: rt.waypoints.length > 1 ? 1 : 0,
        baseSpeed: rt.speed,
        visionRange: rt.visionRange,
        visionHalfAngle: rt.visionHalfAngle,
        state: 'patrol' as GoonAIState,
        stateTimer: 0,
        targetX: pos.x,
        targetZ: pos.z,
        walkPhase: Math.random() * Math.PI * 2,
        radioCooldown: 0,
      };
    });

    this.resetEpisodeState(true);
    this.refreshHeatmapInstances();
  }

  private resetEpisodeState(fullReset: boolean): void {
    const { rows, cols, cellSize } = this.maze;
    const startPos = cellToWorld(
      this.maze.exitCell.r,
      this.maze.exitCell.c,
      rows,
      cols,
      cellSize,
    );
    this.agentX = startPos.x;
    this.agentZ = startPos.z;
    this.agentYaw = 0;
    this.prevAgentCell = { ...this.maze.exitCell };
    this.rlTargetCell = null;
    this.isStealth = false;

    this.agentRig.root.position.set(this.agentX, 0, this.agentZ);
    this.agentRig.carriedBlackBox.visible = false;
    this.missionStage = 'infiltrate';

    this.maxIntegrity = 3 + this.upgrades.armor;
    this.integrity = this.maxIntegrity;
    this.invulnTimer = 0.8;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.empCooldown = 0;
    this.decoyCooldown = 0;

    if (this.decoy) {
      this.decoy.active = false;
      this.decoy.mesh.visible = false;
    }

    // Reset Trajectory Ribbon
    this.ribbonCount = 0;
    this.ribbonLine.geometry.setDrawRange(0, 0);
    this.ribbonMat.color.setHex(0x38bdf8);
    this.appendRibbonPoint(this.agentX, this.agentZ);

    // Restore Black Box visual
    this.blackBoxRig.boxCore.visible = true;
    this.blackBoxRig.outerRing.visible = true;
    this.blackBoxRig.innerRing.visible = true;
    this.blackBoxRig.beaconLight.intensity = 3.5;

    // Reset wall trim & exit pad back to infiltrate state
    this.wallTrimMat.color.setHex(0x0ea5e9);
    this.wallTrimMat.emissive.setHex(0x0284c7);
    this.wallTrimMat.emissiveIntensity = 0.45;
    this.exitRig.padMat.color.setHex(0x0284c7);
    this.exitRig.padMat.emissive.setHex(0x0ea5e9);
    this.exitRig.ringMat.color.setHex(0x38bdf8);
    this.exitRig.ringMat.emissive.setHex(0x0284c7);

    if (fullReset) {
      this.score = 0;
      this.timeElapsed = 0;
      this.shardsCollected = 0;
      this.shards.forEach((s) => {
        s.collected = false;
        s.mesh.visible = true;
      });
    }

    // Reset cameras & laser gates
    for (const c of this.cameras) {
      c.stunTimer = 0;
      c.alertCooldown = 0;
      c.rig.cone.visible = true;
    }
    for (const lg of this.laserGates) {
      lg.empOffTimer = 0;
    }

    // Reset goons
    for (const g of this.goons) {
      const startCell = g.waypoints[0] ?? this.maze.vaultCell;
      const gp = cellToWorld(startCell.r, startCell.c, rows, cols, cellSize);
      g.x = gp.x;
      g.z = gp.z;
      g.wpIndex = g.waypoints.length > 1 ? 1 : 0;
      g.state = 'patrol';
      g.stateTimer = 0;
      g.radioCooldown = 0;
      g.rig.root.position.set(g.x, 0, g.z);
      g.rig.visionCone.visible = true;
      g.rig.telegraphRingMat.opacity = 0;
    }

    if (this.phase === 'title') {
      this.cameraCurrentPos.set(0, 30, 26);
      this.cameraCurrentLook.set(0, 0, 0);
    } else {
      this.cameraCurrentPos.set(this.agentX, 15, this.agentZ + 12);
      this.cameraCurrentLook.set(this.agentX, 0.8, this.agentZ);
    }
  }

  private appendRibbonPoint(x: number, z: number): void {
    if (!this.showPathRibbon) return;
    if (this.ribbonCount >= MAX_RIBBON_POINTS) {
      // Shift points left by 1
      this.ribbonPositions.copyWithin(0, 3);
      this.ribbonCount = MAX_RIBBON_POINTS - 1;
    }
    const base = this.ribbonCount * 3;
    this.ribbonPositions[base] = x;
    this.ribbonPositions[base + 1] = 0.08;
    this.ribbonPositions[base + 2] = z;
    this.ribbonCount++;
    const posAttr = this.ribbonLine.geometry.getAttribute(
      'position',
    ) as THREE.BufferAttribute;
    posAttr.needsUpdate = true;
    this.ribbonLine.geometry.setDrawRange(0, this.ribbonCount);
  }

  // --- Interactive Floor Beacon Placement ---

  private onFloorClick(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    if (!_raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) return;

    const cell = worldToCell(
      _hitPoint.x,
      _hitPoint.z,
      this.maze.rows,
      this.maze.cols,
      this.maze.cellSize,
    );
    if (this.maze.grid[cell.r]?.[cell.c] !== 0) return;

    const type: 'attract' | 'avoid' =
      e.button === 2 || e.altKey ? 'avoid' : 'attract';

    const existingIdx = this.beacons.findIndex(
      (b) => b.data.r === cell.r && b.data.c === cell.c,
    );

    if (existingIdx >= 0) {
      const existing = this.beacons[existingIdx];
      this.beaconGroup.remove(existing.mesh);
      this.disposeObject(existing.mesh);
      if (existing.data.type === type) {
        // Toggle off
        this.beacons.splice(existingIdx, 1);
      } else {
        // Replace type
        this.beacons.splice(existingIdx, 1);
        this.addBeacon(cell.r, cell.c, type);
      }
    } else {
      if (this.beacons.length >= 6) {
        const oldest = this.beacons.shift()!;
        this.beaconGroup.remove(oldest.mesh);
        this.disposeObject(oldest.mesh);
      }
      this.addBeacon(cell.r, cell.c, type);
    }

    this.rlBrain.setBeacons(this.beacons.map((b) => b.data));
    this.sound.playBeaconPlace(type === 'attract');
    this.refreshHeatmapInstances();
    this.emitHud();
  }

  private addBeacon(r: number, c: number, type: 'attract' | 'avoid'): void {
    const mesh = createBeaconModel(type);
    const wp = cellToWorld(
      r,
      c,
      this.maze.rows,
      this.maze.cols,
      this.maze.cellSize,
    );
    mesh.position.set(wp.x, 0, wp.z);
    this.beaconGroup.add(mesh);
    this.beacons.push({ data: { r, c, type }, mesh });
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
  }

  public clearBeacons(): void {
    this.clearGroup(this.beaconGroup);
    this.beacons = [];
    this.rlBrain.setBeacons([]);
    this.refreshHeatmapInstances();
    this.emitHud();
  }

  // --- Public UI Controls ---

  public startGame(mode: ControlMode, sector = this.sector): void {
    if (sector !== this.sector) {
      this.loadSector(sector);
    } else {
      this.resetEpisodeState(true);
    }
    this.controlMode = mode;
    this.phase = 'playing';
    this.showBanner(
      mode === 'rl_auto'
        ? 'RL AGENT DEPLOYED // AUTOPILOT ACTIVE'
        : 'INFILTRATE VAULT // SEIZE THE BLACK BOX',
      2.6,
    );
    this.emitHud();
  }

  public loadSector(sector: number, newSeed?: number): void {
    this.sector = Math.max(1, Math.min(SECTORS.length, sector));
    this.maze = generateMaze(this.sector, newSeed);
    this.rlBrain.resetForNewMaze(this.maze);
    this.buildMazeScene();
    this.spawnActors();
    this.emitHud();
  }

  public regenerateMaze(): void {
    this.loadSector(this.sector);
    if (this.phase === 'victory' || this.phase === 'gameover') {
      this.phase = 'playing';
    }
    this.showBanner('NEW MAZE TOPOLOGY GENERATED', 2.0);
    this.emitHud();
  }

  public retrySector(): void {
    this.resetEpisodeState(true);
    this.phase = 'playing';
    this.showBanner('MISSION RESTARTED', 1.8);
    this.emitHud();
  }

  public nextSector(): void {
    const next = this.sector < SECTORS.length ? this.sector + 1 : 1;
    this.loadSector(next);
    this.phase = 'playing';
    this.showBanner(`DEPLOYED TO SECTOR 0${next}`, 2.4);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.heldKeys.clear();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
    }
    this.emitHud();
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.resetEpisodeState(true);
    this.emitHud();
  }

  public setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    this.rlTargetCell = null;
    this.showBanner(
      mode === 'rl_auto' ? 'RL AUTOPILOT ENGAGED' : 'MANUAL OVERRIDE ENGAGED',
      1.8,
    );
    this.emitHud();
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.cameraPreset = preset;
    this.emitHud();
  }

  public setSpeedMultiplier(mult: 1 | 2 | 4): void {
    this.speedMultiplier = mult;
    this.emitHud();
  }

  public toggleHeatmap(): void {
    this.showHeatmap = !this.showHeatmap;
    this.heatmapGroup.visible = this.showHeatmap;
    if (this.showHeatmap) this.refreshHeatmapInstances();
    this.emitHud();
  }

  public togglePathRibbon(): void {
    this.showPathRibbon = !this.showPathRibbon;
    this.ribbonLine.visible = this.showPathRibbon;
    this.emitHud();
  }

  public toggleMute(): void {
    this.sound.toggleMute();
    this.emitHud();
  }

  public trainRLBatch(episodes = 25): void {
    this.rlBrain.trainEpisodes(episodes);
    this.refreshHeatmapInstances();
    this.sound.playShardPickup();
    this.showBanner(`RL POLICY TRAINED +${episodes} EPISODES`, 2.2);
    this.emitHud();
  }

  public setRLAlgorithm(algo: RLAlgorithm): void {
    this.rlBrain.setAlgorithm(algo);
    this.showBanner(`ALGORITHM: ${algo.replace('_', '-').toUpperCase()}`, 1.8);
    this.emitHud();
  }

  public setRLHyperparams(alpha: number, gamma: number, epsilon: number): void {
    this.rlBrain.setHyperparams(alpha, gamma, epsilon);
    this.emitHud();
  }

  public buyUpgrade(id: UpgradeId): boolean {
    const level = this.upgrades[id];
    const costs = UPGRADE_COSTS[id];
    if (level >= costs.length) return false;
    const cost = costs[level];
    if (this.shardBank < cost) return false;

    this.shardBank -= cost;
    this.upgrades = { ...this.upgrades, [id]: level + 1 };
    this.maxIntegrity = 3 + this.upgrades.armor;
    if (id === 'armor' && this.phase === 'playing') {
      this.integrity = Math.min(this.maxIntegrity, this.integrity + 1);
    }
    this.saveArmory();
    this.sound.playUpgradeBuy();
    this.emitHud();
    return true;
  }

  private showBanner(text: string, duration = 2.2): void {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  // --- Core Simulation Loop ---

  private tick = (): void => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.elapsedTotal += dt;

    if (this.justPressed.has('Escape')) {
      if (this.phase === 'playing' || this.phase === 'paused') {
        this.togglePause();
      }
    }
    if (this.phase === 'playing') {
      if (this.justPressed.has('KeyR')) {
        this.setControlMode(
          this.controlMode === 'manual' ? 'rl_auto' : 'manual',
        );
      }
      if (this.justPressed.has('KeyM')) {
        this.toggleHeatmap();
      }
    }

    if (this.phase === 'title') {
      this.updateTitleDiorama(dt);
    } else if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        const simSteps = this.controlMode === 'rl_auto' ? this.speedMultiplier : 1;
        for (let s = 0; s < simSteps; s++) {
          if (this.phase !== 'playing') break;
          this.stepSimulation(dt);
        }
      }
    }

    this.updateVisualAnimations(dt);
    this.updateCamera(dt);
    this.updateParticles(dt);

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
      }
    }

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.08) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }

    this.justPressed.clear();
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateTitleDiorama(dt: number): void {
    for (const g of this.goons) {
      this.advancePatrolGoon(g, dt * 0.75);
    }
    this.updateCamerasAndLasers(dt, false);
    const orbitAngle = this.elapsedTotal * 0.16;
    const radius = 26;
    _camTarget.set(
      Math.cos(orbitAngle) * radius,
      20 + Math.sin(this.elapsedTotal * 0.25) * 2.5,
      Math.sin(orbitAngle) * radius,
    );
    _camLook.set(0, 0.8, 0);
    this.cameraCurrentPos.lerp(_camTarget, 1 - Math.exp(-3 * dt));
    this.cameraCurrentLook.lerp(_camLook, 1 - Math.exp(-4 * dt));
  }

  private stepSimulation(dt: number): void {
    this.timeElapsed += dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.empCooldown > 0) this.empCooldown = Math.max(0, this.empCooldown - dt);
    if (this.decoyCooldown > 0) this.decoyCooldown = Math.max(0, this.decoyCooldown - dt);

    // Update Holographic Decoy timer
    if (this.decoy && this.decoy.active) {
      this.decoy.life -= dt;
      if (this.decoy.life <= 0) {
        this.decoy.active = false;
        this.decoy.mesh.visible = false;
      }
    }

    // 1. Update Cameras & Laser Gates
    this.updateCamerasAndLasers(dt, true);

    // 2. Update dynamic threat grid for RL danger shaping
    this.computeDangerGrid();

    // 3. Agent movement
    if (this.controlMode === 'manual') {
      this.stepManualAgent(dt);
    } else {
      this.stepRLAutoAgent(dt);
    }

    // Sample 3D Trajectory Ribbon
    this.ribbonSampleTimer += dt;
    if (this.ribbonSampleTimer >= 0.12) {
      this.ribbonSampleTimer = 0;
      this.appendRibbonPoint(this.agentX, this.agentZ);
    }

    // 4. Cell transitions for RL learning
    const curCell = worldToCell(
      this.agentX,
      this.agentZ,
      this.maze.rows,
      this.maze.cols,
      this.maze.cellSize,
    );
    const hasBox = this.missionStage === 'extract';

    if (curCell.r !== this.prevAgentCell.r || curCell.c !== this.prevAgentCell.c) {
      const dr = Math.sign(curCell.r - this.prevAgentCell.r);
      const dc = Math.sign(curCell.c - this.prevAgentCell.c);
      let action = this.rlLastAction;
      for (let a = 0; a < 4; a++) {
        if (ACTION_DIRS[a].r === dr && ACTION_DIRS[a].c === dc) {
          action = a;
          break;
        }
      }
      this.rlBrain.recordTransition(
        this.prevAgentCell.r,
        this.prevAgentCell.c,
        hasBox,
        action,
        curCell.r,
        curCell.c,
        hasBox,
        -0.18,
        false,
        this.rlBrain.getLastSarsaAction(),
      );
      this.prevAgentCell = { ...curCell };
    }

    // 5. Data Shard pickups
    for (const s of this.shards) {
      if (!s.collected && s.cell.r === curCell.r && s.cell.c === curCell.c) {
        s.collected = true;
        s.mesh.visible = false;
        this.shardsCollected++;
        this.shardBank += 1;
        this.saveArmory();
        this.score += 150;
        this.sound.playShardPickup();
        this.spawnParticles(
          s.mesh.position.x,
          0.7,
          s.mesh.position.z,
          0x34d399,
          14,
          4.5,
        );
      }
    }

    // 6. Black Box Vault retrieval
    if (
      this.missionStage === 'infiltrate' &&
      curCell.r === this.maze.vaultCell.r &&
      curCell.c === this.maze.vaultCell.c
    ) {
      this.onBlackBoxRetrieved();
    }

    // 7. Extraction Airlock victory check
    if (
      this.missionStage === 'extract' &&
      curCell.r === this.maze.exitCell.r &&
      curCell.c === this.maze.exitCell.c
    ) {
      this.onExtractionSuccess();
      return;
    }

    // 8. Laser Gate Hazard collision
    for (const lg of this.laserGates) {
      if (lg.active && lg.empOffTimer <= 0) {
        const d = Math.hypot(lg.x - this.agentX, lg.z - this.agentZ);
        if (d < 0.92 && this.invulnTimer <= 0) {
          this.onAgentDamaged(lg.x, lg.z, 'LASER BARRIER HIT');
          if (this.phase !== 'playing') return;
        }
      }
    }

    // 9. Update Corporate Goons AI & collision
    this.updateGoons(dt);

    // 10. Periodically refresh RL heatmap on floor
    this.heatmapUpdateTimer += dt;
    if (this.showHeatmap && this.heatmapUpdateTimer >= 0.3) {
      this.heatmapUpdateTimer = 0;
      this.refreshHeatmapInstances();
    }
  }

  private stepManualAgent(dt: number): void {
    this.isStealth =
      this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');

    // Dash (Space)
    if (
      this.justPressed.has('Space') &&
      this.dashCooldown <= 0 &&
      this.dashTimer <= 0
    ) {
      let dx = 0;
      let dz = 0;
      if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) dz -= 1;
      if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) dz += 1;
      if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) dx -= 1;
      if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) dx += 1;
      if (dx === 0 && dz === 0) {
        dx = Math.sin(this.agentYaw);
        dz = Math.cos(this.agentYaw);
      }
      const len = Math.hypot(dx, dz) || 1;
      this.triggerDash(dx / len, dz / len);
    }

    // EMP Pulse (E)
    if (this.justPressed.has('KeyE') && this.empCooldown <= 0) {
      this.triggerEmp();
    }

    // Holographic Decoy (Q)
    if (this.justPressed.has('KeyQ') && this.decoyCooldown <= 0) {
      this.triggerDecoy();
    }

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.moveAgentWithCollision(
        this.dashDirX * 15.8 * dt,
        this.dashDirZ * 15.8 * dt,
      );
      this.spawnParticles(this.agentX, 0.7, this.agentZ, 0x22d3ee, 1, 1.5);
      return;
    }

    let ix = 0;
    let iz = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) iz -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) iz += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) ix -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) ix += 1;

    const mag = Math.hypot(ix, iz);
    if (mag > 0.01) {
      ix /= mag;
      iz /= mag;
      const thrusterBonus = 1 + this.upgrades.thrusters * 0.08;
      const stealthFactor = this.isStealth ? 0.68 : 1.0;
      const baseSpeed =
        (this.missionStage === 'extract' ? 6.6 : 6.1) *
        thrusterBonus *
        stealthFactor;
      this.moveAgentWithCollision(ix * baseSpeed * dt, iz * baseSpeed * dt);
      const targetYaw = Math.atan2(ix, iz);
      this.agentYaw = this.lerpAngle(
        this.agentYaw,
        targetYaw,
        1 - Math.exp(-16 * dt),
      );
      this.agentWalkPhase += dt * (this.isStealth ? 8 : 13);
      if (!this.isStealth) this.sound.playFootstep(dt, 1);
    }
  }

  private stepRLAutoAgent(dt: number): void {
    this.isStealth = false;
    const curCell = worldToCell(
      this.agentX,
      this.agentZ,
      this.maze.rows,
      this.maze.cols,
      this.maze.cellSize,
    );
    const hasBox = this.missionStage === 'extract';

    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.moveAgentWithCollision(
        this.dashDirX * 15.8 * dt,
        this.dashDirZ * 15.8 * dt,
      );
      this.spawnParticles(this.agentX, 0.7, this.agentZ, 0x22d3ee, 1, 1.5);
      return;
    }

    if (
      !this.rlTargetCell ||
      (this.rlTargetCell.r === curCell.r && this.rlTargetCell.c === curCell.c)
    ) {
      const targetCenter = cellToWorld(
        curCell.r,
        curCell.c,
        this.maze.rows,
        this.maze.cols,
        this.maze.cellSize,
      );
      const distToCenter = Math.hypot(
        targetCenter.x - this.agentX,
        targetCenter.z - this.agentZ,
      );
      if (distToCenter < 0.48 || !this.rlTargetCell) {
        const decision = this.rlBrain.chooseLiveAction(
          curCell.r,
          curCell.c,
          hasBox,
          this.dangerGrid,
          this.dashCooldown <= 0,
          this.empCooldown <= 0,
          this.decoyCooldown <= 0,
        );
        this.rlLastAction = decision.action;
        this.rlTargetCell = decision.targetCell;

        if (decision.useEmp) {
          this.triggerEmp();
        } else if (decision.useDecoy) {
          this.triggerDecoy();
        } else if (decision.useDash) {
          const tp = cellToWorld(
            decision.targetCell.r,
            decision.targetCell.c,
            this.maze.rows,
            this.maze.cols,
            this.maze.cellSize,
          );
          const dx = tp.x - this.agentX;
          const dz = tp.z - this.agentZ;
          const len = Math.hypot(dx, dz) || 1;
          this.triggerDash(dx / len, dz / len);
          return;
        }
      }
    }

    if (this.rlTargetCell) {
      const wp = cellToWorld(
        this.rlTargetCell.r,
        this.rlTargetCell.c,
        this.maze.rows,
        this.maze.cols,
        this.maze.cellSize,
      );
      const dx = wp.x - this.agentX;
      const dz = wp.z - this.agentZ;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const thrusterBonus = 1 + this.upgrades.thrusters * 0.08;
        const speed = (hasBox ? 6.5 : 6.0) * thrusterBonus;
        this.moveAgentWithCollision(dirX * speed * dt, dirZ * speed * dt);
        const targetYaw = Math.atan2(dirX, dirZ);
        this.agentYaw = this.lerpAngle(
          this.agentYaw,
          targetYaw,
          1 - Math.exp(-15 * dt),
        );
        this.agentWalkPhase += dt * 13;
        this.sound.playFootstep(dt, 0.9);
      }
    }
  }

  private triggerDash(dirX: number, dirZ: number): void {
    this.dashDirX = dirX;
    this.dashDirZ = dirZ;
    this.dashTimer = 0.19;
    this.dashCooldown = this.getDashMaxCooldown();
    this.invulnTimer = Math.max(this.invulnTimer, 0.25);
    this.sound.playDash();
    this.spawnParticles(this.agentX, 0.7, this.agentZ, 0x22d3ee, 10, 5.5);
  }

  private triggerEmp(): void {
    this.empCooldown = this.getEmpMaxCooldown();
    this.empWaveTimer = 0.45;
    this.empWaveMesh.position.set(this.agentX, 0.14, this.agentZ);
    this.empWaveMesh.scale.setScalar(1);
    this.empWaveMesh.visible = true;
    this.sound.playEmp();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);

    const empRadius = 7.2 + this.upgrades.capacitor * 1.4;
    const stunDur = 2.8 + this.upgrades.capacitor * 0.7;
    let disabledAny = false;

    for (const g of this.goons) {
      if (Math.hypot(g.x - this.agentX, g.z - this.agentZ) <= empRadius) {
        g.state = 'stunned';
        g.stateTimer = stunDur;
        disabledAny = true;
        this.spawnParticles(g.x, 1.0, g.z, 0x38bdf8, 12, 4.5);
      }
    }
    for (const cam of this.cameras) {
      if (Math.hypot(cam.mountX - this.agentX, cam.mountZ - this.agentZ) <= empRadius) {
        cam.stunTimer = stunDur + 1.5;
        disabledAny = true;
      }
    }
    for (const lg of this.laserGates) {
      if (Math.hypot(lg.x - this.agentX, lg.z - this.agentZ) <= empRadius) {
        lg.empOffTimer = stunDur + 1.2;
        disabledAny = true;
      }
    }

    if (disabledAny) {
      this.score += 60;
      this.showBanner('EMP DISCHARGE // SECURITY SYSTEMS DISABLED', 1.6);
    }
  }

  private triggerDecoy(): void {
    if (!this.decoy) return;
    this.decoyCooldown = this.getDecoyMaxCooldown();
    this.decoy.active = true;
    this.decoy.life = 3.5 + this.upgrades.decoy_mk2 * 0.8;
    this.decoy.x = this.agentX;
    this.decoy.z = this.agentZ;
    this.decoy.mesh.position.set(this.agentX, 0, this.agentZ);
    this.decoy.mesh.visible = true;
    this.sound.playDecoy();
    this.spawnParticles(this.agentX, 0.8, this.agentZ, 0x22d3ee, 10, 3.2);
    this.showBanner('HOLOGRAPHIC DECOY DEPLOYED // LURING UNITS', 1.6);
  }

  private moveAgentWithCollision(dx: number, dz: number): void {
    const radius = 0.46;
    const nextX = this.agentX + dx;
    if (!this.collidesWithWall(nextX, this.agentZ, radius)) {
      this.agentX = nextX;
    }
    const nextZ = this.agentZ + dz;
    if (!this.collidesWithWall(this.agentX, nextZ, radius)) {
      this.agentZ = nextZ;
    }
  }

  private collidesWithWall(x: number, z: number, radius: number): boolean {
    const { rows, cols, cellSize, grid } = this.maze;
    const halfW = (cols * cellSize) / 2;
    const halfH = (rows * cellSize) / 2;

    const minC = Math.floor((x - radius + halfW) / cellSize);
    const maxC = Math.floor((x + radius + halfW) / cellSize);
    const minR = Math.floor((z - radius + halfH) / cellSize);
    const maxR = Math.floor((z + radius + halfH) / cellSize);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (r < 0 || r >= rows || c < 0 || c >= cols || grid[r][c] === 1) {
          return true;
        }
      }
    }
    return false;
  }

  private onBlackBoxRetrieved(): void {
    this.missionStage = 'extract';
    this.score += 500;
    this.rlTargetCell = null;

    const vc = this.maze.vaultCell;
    this.rlBrain.recordTransition(vc.r, vc.c, false, 0, vc.r, vc.c, true, 120, false);

    this.blackBoxRig.boxCore.visible = false;
    this.blackBoxRig.outerRing.visible = false;
    this.blackBoxRig.innerRing.visible = false;
    this.blackBoxRig.beaconLight.intensity = 0.5;
    this.agentRig.carriedBlackBox.visible = true;

    this.wallTrimMat.color.setHex(0xef4444);
    this.wallTrimMat.emissive.setHex(0xdc2626);
    this.wallTrimMat.emissiveIntensity = 1.1;

    this.ribbonMat.color.setHex(0xfbbf24);

    this.exitRig.padMat.color.setHex(0x10b981);
    this.exitRig.padMat.emissive.setHex(0x34d399);
    this.exitRig.ringMat.color.setHex(0x6ee7b7);
    this.exitRig.ringMat.emissive.setHex(0x10b981);

    this.sound.playBlackBoxSeized();
    this.hitstopTimer = 0.055;
    this.shakeIntensity = 0.45;
    this.spawnParticles(this.agentX, 1.1, this.agentZ, 0xfbbf24, 24, 6.2);
    this.showBanner('BLACK BOX SEIZED // CORPORATE LOCKDOWN! RETURN TO EXIT', 3.2);
    this.refreshHeatmapInstances();
    this.emitHud();
  }

  private onExtractionSuccess(): void {
    const ec = this.maze.exitCell;
    this.rlBrain.recordTransition(ec.r, ec.c, true, 0, ec.r, ec.c, true, 250, true);
    this.rlBrain.endEpisode(true, 'EXTRACTED');

    const timeBonus = Math.max(0, Math.round((120 - this.timeElapsed) * 8));
    const integrityBonus = this.integrity * 150;
    this.score += 1000 + timeBonus + integrityBonus;

    // Bonus shard credit for extraction
    this.shardBank += 2;
    this.saveArmory();

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
      } catch {
        // ignore storage errors
      }
    }

    this.sound.playVictory();
    this.spawnParticles(this.agentX, 1.2, this.agentZ, 0x34d399, 32, 7.0);
    this.phase = 'victory';
    this.refreshHeatmapInstances();
    this.emitHud();
  }

  private updateCamerasAndLasers(dt: number, detectAgent: boolean): void {
    const stealthMult = this.isStealth ? 0.65 : 1.0;

    for (const cam of this.cameras) {
      if (cam.alertCooldown > 0) cam.alertCooldown -= dt;
      if (cam.stunTimer > 0) {
        cam.stunTimer -= dt;
        cam.rig.cone.visible = false;
        cam.rig.lensMat.color.setHex(0x38bdf8);
        cam.rig.lensMat.emissive.setHex(0x0284c7);
        continue;
      }

      cam.rig.cone.visible = true;
      cam.currentYaw =
        cam.baseYaw + Math.sin(this.elapsedTotal * cam.sweepSpeed) * cam.sweepAngle;
      cam.rig.turret.rotation.y = cam.currentYaw - cam.baseYaw;

      if (detectAgent) {
        const dx = this.agentX - cam.mountX;
        const dz = this.agentZ - cam.mountZ;
        const dist = Math.hypot(dx, dz);
        let spotted = false;
        if (dist <= cam.range * stealthMult) {
          const fx = Math.sin(cam.currentYaw);
          const fz = Math.cos(cam.currentYaw);
          const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
          if (
            dot >= Math.cos(0.42) &&
            hasLineOfSight(this.maze, cam.mountX, cam.mountZ, this.agentX, this.agentZ)
          ) {
            spotted = true;
          }
        }

        if (spotted) {
          cam.rig.coneMat.color.setHex(0xff1e38);
          cam.rig.coneMat.opacity = 0.32;
          cam.rig.lensMat.color.setHex(0xff1e38);
          cam.rig.lensMat.emissive.setHex(0xff1122);
          if (cam.alertCooldown <= 0) {
            cam.alertCooldown = 2.6;
            this.sound.playCameraPing();
            this.radioNearestGoon(this.agentX, this.agentZ);
            this.showBanner('CAMERA TRIPPED // SQUAD DISPATCHED', 1.5);
          }
        } else {
          cam.rig.coneMat.color.setHex(0xf59e0b);
          cam.rig.coneMat.opacity = 0.15;
          cam.rig.lensMat.color.setHex(0xf59e0b);
          cam.rig.lensMat.emissive.setHex(0xd97706);
        }
      }
    }

    for (const lg of this.laserGates) {
      if (lg.empOffTimer > 0) {
        lg.empOffTimer -= dt;
        lg.active = false;
        lg.warning = false;
        lg.rig.beamsGroup.visible = false;
        continue;
      }

      const cycleT = (this.elapsedTotal + lg.phaseOffset) % lg.cycleDuration;
      const ratio = cycleT / lg.cycleDuration;
      if (ratio < 0.52) {
        lg.active = true;
        lg.warning = false;
        lg.rig.beamsGroup.visible = true;
        lg.rig.beamMat.color.setHex(0xff1e38);
        lg.rig.beamMat.opacity = 0.85;
      } else if (ratio < 0.64) {
        // Warning flicker
        lg.active = false;
        lg.warning = true;
        lg.rig.beamsGroup.visible = Math.floor(this.elapsedTotal * 18) % 2 === 0;
        lg.rig.beamMat.color.setHex(0xfbbf24);
        lg.rig.beamMat.opacity = 0.45;
      } else {
        lg.active = false;
        lg.warning = false;
        lg.rig.beamsGroup.visible = false;
      }
    }
  }

  private radioNearestGoon(tx: number, tz: number): void {
    let nearest: GoonEntity | null = null;
    let bestD = Infinity;
    for (const g of this.goons) {
      if (g.state === 'stunned') continue;
      const d = Math.hypot(g.x - tx, g.z - tz);
      if (d < bestD) {
        bestD = d;
        nearest = g;
      }
    }
    if (nearest && bestD < 20) {
      nearest.targetX = tx;
      nearest.targetZ = tz;
      if (nearest.state === 'patrol') {
        nearest.state = 'chase';
        nearest.stateTimer = 4.2;
      }
    }
  }

  private computeDangerGrid(): void {
    const { rows, cols, cellSize } = this.maze;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        this.dangerGrid[r][c] = 0;
      }
    }

    // Laser gates danger
    for (const lg of this.laserGates) {
      if (lg.active || lg.warning) {
        this.dangerGrid[lg.cell.r][lg.cell.c] = Math.max(
          this.dangerGrid[lg.cell.r][lg.cell.c],
          lg.active ? 0.95 : 0.4,
        );
      }
    }

    // Goons danger
    for (const g of this.goons) {
      if (g.state === 'stunned') continue;
      const gCell = worldToCell(g.x, g.z, rows, cols, cellSize);
      const forwardX = Math.sin(g.yaw);
      const forwardZ = Math.cos(g.yaw);

      const rad = 3;
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nr = gCell.r + dr;
          const nc = gCell.c + dc;
          if (
            nr < 0 ||
            nr >= rows ||
            nc < 0 ||
            nc >= cols ||
            this.maze.grid[nr][nc] === 1
          ) {
            continue;
          }
          const wp = cellToWorld(nr, nc, rows, cols, cellSize);
          const vx = wp.x - g.x;
          const vz = wp.z - g.z;
          const dist = Math.hypot(vx, vz);
          if (dist < 1.2) {
            this.dangerGrid[nr][nc] = Math.max(this.dangerGrid[nr][nc], 1.0);
          } else if (
            dist <= g.visionRange &&
            hasLineOfSight(this.maze, g.x, g.z, wp.x, wp.z)
          ) {
            const dot = (vx * forwardX + vz * forwardZ) / dist;
            const inCone = dot >= Math.cos(g.visionHalfAngle + 0.15);
            const threat = inCone
              ? 0.92 * (1 - dist / (g.visionRange + 1.5))
              : 0.32 * (1 - dist / (g.visionRange + 1.5));
            this.dangerGrid[nr][nc] = Math.max(this.dangerGrid[nr][nc], threat);
          }
        }
      }
    }
  }

  private updateGoons(dt: number): void {
    const lockdownMult = this.missionStage === 'extract' ? 1.22 : 1.0;
    const stealthMult = this.isStealth ? 0.65 : 1.0;

    for (const g of this.goons) {
      if (g.radioCooldown > 0) g.radioCooldown -= dt;
      if (g.state === 'stunned') {
        g.stateTimer -= dt;
        g.rig.visionCone.visible = false;
        g.rig.telegraphRingMat.opacity = 0;
        g.rig.visorMat.color.setHex(0x38bdf8);
        g.rig.visorMat.emissive.setHex(0x0284c7);
        if (g.stateTimer <= 0) {
          g.state = 'patrol';
          g.rig.visionCone.visible = true;
          g.rig.visorMat.color.setHex(0xff2a3a);
          g.rig.visorMat.emissive.setHex(0xff1122);
        }
        continue;
      }

      // Check Holographic Decoy lure first
      const decoyDist =
        this.decoy && this.decoy.active
          ? Math.hypot(this.decoy.x - g.x, this.decoy.z - g.z)
          : Infinity;

      const dx = this.agentX - g.x;
      const dz = this.agentZ - g.z;
      const dist = Math.hypot(dx, dz);
      const effRange =
        g.visionRange * (this.missionStage === 'extract' ? 1.16 : 1.0) * stealthMult;
      const effAngle =
        g.visionHalfAngle * (this.missionStage === 'extract' ? 1.15 : 1.0);

      let seesAgent = false;
      if (decoyDist > 12 && dist <= effRange) {
        const fx = Math.sin(g.yaw);
        const fz = Math.cos(g.yaw);
        const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
        if (dot >= Math.cos(effAngle) || dist < 1.8 * stealthMult) {
          if (hasLineOfSight(this.maze, g.x, g.z, this.agentX, this.agentZ)) {
            seesAgent = true;
          }
        }
      }

      if (decoyDist <= 12 && this.decoy && this.decoy.active) {
        g.targetX = this.decoy.x;
        g.targetZ = this.decoy.z;
        g.state = 'chase';
        g.stateTimer = 1.0;
      } else if (seesAgent) {
        g.targetX = this.agentX;
        g.targetZ = this.agentZ;
        if (g.state === 'patrol') {
          g.state = 'telegraph';
          g.stateTimer = 0.42;
          this.sound.playAlertTelegraph();
        }
        // Squad Radio: alert nearby patrolling unit
        if (g.state === 'chase' && g.radioCooldown <= 0) {
          g.radioCooldown = 5.0;
          for (const ally of this.goons) {
            if (ally.id !== g.id && ally.state === 'patrol') {
              if (Math.hypot(ally.x - g.x, ally.z - g.z) < 14) {
                ally.targetX = this.agentX;
                ally.targetZ = this.agentZ;
                ally.state = 'chase';
                ally.stateTimer = 3.2;
              }
            }
          }
        }
      }

      if (g.state === 'telegraph') {
        g.stateTimer -= dt;
        const targetYaw = Math.atan2(g.targetX - g.x, g.targetZ - g.z);
        g.yaw = this.lerpAngle(g.yaw, targetYaw, 1 - Math.exp(-14 * dt));
        const progress = 1 - Math.max(0, g.stateTimer / 0.42);
        g.rig.telegraphRing.scale.setScalar(1 + progress * 1.4);
        g.rig.telegraphRingMat.opacity = 0.85 * (1 - progress * 0.4);
        g.rig.visionConeMat.color.setHex(0xfbbf24);
        g.rig.visionConeMat.opacity = 0.32;

        if (g.stateTimer <= 0) {
          g.state = 'chase';
          g.stateTimer = 4.0;
          g.rig.telegraphRingMat.opacity = 0;
        }
      } else if (g.state === 'chase') {
        g.rig.visionConeMat.color.setHex(0xff1e38);
        g.rig.visionConeMat.opacity = 0.3;
        g.stateTimer -= dt;

        this.moveGoonToward(
          g,
          g.targetX,
          g.targetZ,
          g.baseSpeed * 1.36 * lockdownMult,
          dt,
        );

        if (!seesAgent && g.stateTimer <= 0) {
          g.state = 'patrol';
        }
      } else {
        g.rig.visionConeMat.color.setHex(0xef4444);
        g.rig.visionConeMat.opacity = 0.17;
        g.rig.telegraphRingMat.opacity = 0;
        this.advancePatrolGoon(g, dt * lockdownMult);
      }

      if (dist < 1.04 && this.invulnTimer <= 0) {
        this.onAgentDamaged(g.x, g.z, 'HIT BY ENFORCER');
        if (this.phase !== 'playing') return;
      }

      g.rig.root.position.set(g.x, 0, g.z);
      g.rig.root.rotation.y = g.yaw;
    }
  }

  private advancePatrolGoon(g: GoonEntity, dt: number): void {
    if (g.waypoints.length === 0) return;
    const wp = g.waypoints[g.wpIndex];
    const target = cellToWorld(
      wp.r,
      wp.c,
      this.maze.rows,
      this.maze.cols,
      this.maze.cellSize,
    );
    const dx = target.x - g.x;
    const dz = target.z - g.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 0.25) {
      g.wpIndex = (g.wpIndex + 1) % g.waypoints.length;
    } else {
      const dirX = dx / dist;
      const dirZ = dz / dist;
      g.x += dirX * g.baseSpeed * dt;
      g.z += dirZ * g.baseSpeed * dt;
      const targetYaw = Math.atan2(dirX, dirZ);
      g.yaw = this.lerpAngle(g.yaw, targetYaw, 1 - Math.exp(-10 * dt));
      g.walkPhase += dt * 9;
    }
  }

  private moveGoonToward(
    g: GoonEntity,
    tx: number,
    tz: number,
    speed: number,
    dt: number,
  ): void {
    let steerX = tx;
    let steerZ = tz;

    if (!hasLineOfSight(this.maze, g.x, g.z, tx, tz)) {
      const gCell = worldToCell(
        g.x,
        g.z,
        this.maze.rows,
        this.maze.cols,
        this.maze.cellSize,
      );
      const tCell = worldToCell(
        tx,
        tz,
        this.maze.rows,
        this.maze.cols,
        this.maze.cellSize,
      );
      const distMap = computeBfsDistances(this.maze.grid, tCell);
      let bestR = gCell.r;
      let bestC = gCell.c;
      let bestD = distMap[gCell.r][gCell.c];
      for (const dir of ACTION_DIRS) {
        const nr = gCell.r + dir.r;
        const nc = gCell.c + dir.c;
        if (
          nr >= 0 &&
          nr < this.maze.rows &&
          nc >= 0 &&
          nc < this.maze.cols &&
          this.maze.grid[nr][nc] === 0 &&
          distMap[nr][nc] < bestD
        ) {
          bestD = distMap[nr][nc];
          bestR = nr;
          bestC = nc;
        }
      }
      const nextWorld = cellToWorld(
        bestR,
        bestC,
        this.maze.rows,
        this.maze.cols,
        this.maze.cellSize,
      );
      steerX = nextWorld.x;
      steerZ = nextWorld.z;
    }

    const dx = steerX - g.x;
    const dz = steerZ - g.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const nx = g.x + dirX * speed * dt;
      const nz = g.z + dirZ * speed * dt;
      if (!this.collidesWithWall(nx, g.z, 0.42)) g.x = nx;
      if (!this.collidesWithWall(g.x, nz, 0.42)) g.z = nz;
      const targetYaw = Math.atan2(dirX, dirZ);
      g.yaw = this.lerpAngle(g.yaw, targetYaw, 1 - Math.exp(-12 * dt));
      g.walkPhase += dt * 13;
    }
  }

  private onAgentDamaged(sourceX: number, sourceZ: number, reason: string): void {
    this.integrity = Math.max(0, this.integrity - 1);
    this.invulnTimer = 1.5;
    this.hitstopTimer = 0.055;
    this.shakeIntensity = 0.55;
    this.sound.playHit();
    this.spawnParticles(this.agentX, 1.0, this.agentZ, 0xef4444, 22, 6.0);

    const cell = worldToCell(
      this.agentX,
      this.agentZ,
      this.maze.rows,
      this.maze.cols,
      this.maze.cellSize,
    );
    const hasBox = this.missionStage === 'extract';
    const isTerminal = this.integrity <= 0;
    this.rlBrain.recordTransition(
      cell.r,
      cell.c,
      hasBox,
      this.rlLastAction,
      cell.r,
      cell.c,
      hasBox,
      isTerminal ? -120 : -55,
      isTerminal,
    );

    const pushX = this.agentX - sourceX;
    const pushZ = this.agentZ - sourceZ;
    const len = Math.hypot(pushX, pushZ) || 1;
    this.moveAgentWithCollision((pushX / len) * 0.9, (pushZ / len) * 0.9);

    if (this.integrity <= 0) {
      this.rlBrain.endEpisode(false, 'CAPTURED');
      this.refreshHeatmapInstances();

      if (this.controlMode === 'rl_auto') {
        this.showBanner(
          `EPISODE ${this.rlBrain.episode - 1} TERMINATED // REDEPLOYING RL AGENT`,
          2.2,
        );
        this.resetEpisodeState(false);
      } else {
        this.sound.playGameOver();
        this.phase = 'gameover';
      }
    } else {
      this.showBanner(`${reason} · HP ${this.integrity}/${this.maxIntegrity}`, 1.4);
    }
    this.emitHud();
  }

  private refreshHeatmapInstances(): void {
    if (!this.heatTileMesh || !this.heatArrowMesh) return;
    const hasBox = this.missionStage === 'extract';
    const { rows, cols, cellSize } = this.maze;

    for (let i = 0; i < this.floorWalkableCells.length; i++) {
      const cell = this.floorWalkableCells[i];
      const policy = this.rlBrain.getCellPolicy(cell.r, cell.c, hasBox);
      const danger = this.dangerGrid[cell.r]?.[cell.c] ?? 0;

      if (danger > 0.45) {
        _color.setHex(0xef4444);
      } else if (!policy.visited) {
        _color.setHex(0x0f172a);
      } else if (policy.value >= 0.25) {
        _color.setRGB(0.05, 0.45 + policy.value * 0.4, 0.85);
      } else if (policy.value >= 0) {
        _color.setHex(0x0e7490);
      } else {
        _color.setHex(0x7f1d1d);
      }
      this.heatTileMesh.setColorAt(i, _color);

      const pos = cellToWorld(cell.r, cell.c, rows, cols, cellSize);
      if (policy.visited && policy.bestAction >= 0) {
        const rotY =
          policy.bestAction === 0
            ? Math.PI
            : policy.bestAction === 1
              ? 0
              : policy.bestAction === 2
                ? -Math.PI / 2
                : Math.PI / 2;
        _dummy.position.set(pos.x, 0.032, pos.z);
        _dummy.rotation.set(0, rotY, 0);
        _dummy.scale.set(0.85, 1, 0.85);
        _dummy.updateMatrix();
        this.heatArrowMesh.setMatrixAt(i, _dummy.matrix);
        this.heatArrowMesh.setColorAt(
          i,
          _color.setHex(hasBox ? 0x34d399 : 0x38bdf8),
        );
      } else {
        _dummy.position.set(pos.x, 0.032, pos.z);
        _dummy.scale.set(0.001, 0.001, 0.001);
        _dummy.updateMatrix();
        this.heatArrowMesh.setMatrixAt(i, _dummy.matrix);
      }
    }

    this.heatTileMesh.instanceMatrix.needsUpdate = true;
    if (this.heatTileMesh.instanceColor)
      this.heatTileMesh.instanceColor.needsUpdate = true;
    this.heatArrowMesh.instanceMatrix.needsUpdate = true;
    if (this.heatArrowMesh.instanceColor)
      this.heatArrowMesh.instanceColor.needsUpdate = true;
  }

  private updateVisualAnimations(dt: number): void {
    const t = this.elapsedTotal;

    // Agent procedural stride, stealth crouch & lockdown wall pulse
    this.agentRig.root.position.set(this.agentX, 0, this.agentZ);
    this.agentRig.root.rotation.y = this.agentYaw;
    const legSwing = Math.sin(this.agentWalkPhase) * 0.42;
    this.agentRig.leftLeg.rotation.x = legSwing;
    this.agentRig.rightLeg.rotation.x = -legSwing;
    this.agentRig.leftArm.rotation.x = -legSwing * 0.8;
    this.agentRig.rightArm.rotation.x = legSwing * 0.8;
    this.agentRig.bodyGroup.position.y =
      Math.abs(Math.sin(this.agentWalkPhase)) * 0.05;
    this.agentRig.bodyGroup.scale.y = THREE.MathUtils.damp(
      this.agentRig.bodyGroup.scale.y,
      this.isStealth ? 0.78 : 1.0,
      14,
      dt,
    );

    if (this.invulnTimer > 0 && this.phase === 'playing') {
      this.agentRig.bodyGroup.visible = Math.floor(t * 16) % 2 === 0;
    } else {
      this.agentRig.bodyGroup.visible = true;
    }

    // Emergency lockdown pulse on wall trims
    if (this.missionStage === 'extract' && this.phase === 'playing') {
      this.wallTrimMat.emissiveIntensity = 0.75 + Math.sin(t * 6.5) * 0.45;
    }

    // Black Box rotation
    this.blackBoxRig.boxCore.rotation.y += dt * 1.4;
    this.blackBoxRig.boxCore.position.y = 1.28 + Math.sin(t * 2.4) * 0.1;
    this.blackBoxRig.outerRing.rotation.x = t * 1.1;
    this.blackBoxRig.outerRing.rotation.y = t * 0.7;
    this.blackBoxRig.innerRing.rotation.y = -t * 1.5;
    this.blackBoxRig.innerRing.rotation.z = t * 0.9;

    // Exit Portal beacon ring
    this.exitRig.ring.position.y = 1.05 + Math.sin(t * 2.6) * 0.12;
    this.exitRig.ring.rotation.z += dt * 1.2;

    // Data shards & Reward beacons
    for (const s of this.shards) {
      if (!s.collected) {
        const prism = s.mesh.getObjectByName('prism');
        const ring = s.mesh.getObjectByName('ring');
        if (prism) {
          prism.rotation.y += dt * 2.0;
          prism.position.y = 0.68 + Math.sin(t * 3 + s.cell.r) * 0.1;
        }
        if (ring) {
          ring.rotation.z -= dt * 1.5;
        }
      }
    }
    for (const b of this.beacons) {
      const spire = b.mesh.getObjectByName('spire');
      if (spire) {
        spire.rotation.y += dt * 2.4;
        spire.position.y = 0.55 + Math.sin(t * 3.5) * 0.08;
      }
    }

    // Holographic decoy spin
    if (this.decoy && this.decoy.active) {
      this.decoy.mesh.rotation.y += dt * 3.5;
    }

    // Goons walk stride or stunned wobble
    for (const g of this.goons) {
      if (g.state === 'stunned') {
        g.rig.bodyGroup.rotation.z = Math.sin(t * 24) * 0.12;
        g.rig.leftLeg.rotation.x = 0;
        g.rig.rightLeg.rotation.x = 0;
      } else {
        g.rig.bodyGroup.rotation.z = 0;
        const gs = Math.sin(g.walkPhase) * 0.36;
        g.rig.leftLeg.rotation.x = gs;
        g.rig.rightLeg.rotation.x = -gs;
      }
    }

    // EMP Expanding Wave
    if (this.empWaveTimer > 0) {
      this.empWaveTimer -= dt;
      const p = 1 - Math.max(0, this.empWaveTimer / 0.45);
      const maxScale = (7.2 + this.upgrades.capacitor * 1.4) * 1.75;
      this.empWaveMesh.scale.setScalar(1 + p * maxScale);
      (this.empWaveMesh.material as THREE.MeshBasicMaterial).opacity =
        (1 - p) * 0.85;
      if (this.empWaveTimer <= 0) {
        this.empWaveMesh.visible = false;
      }
    }
  }

  private updateCamera(dt: number): void {
    if (this.phase !== 'title') {
      if (this.cameraPreset === 'tactical') {
        _camTarget.set(this.agentX, 16.5, this.agentZ + 12.5);
        _camLook.set(this.agentX, 0.7, this.agentZ - 0.8);
      } else if (this.cameraPreset === 'chase') {
        const backX = -Math.sin(this.agentYaw) * 8.2;
        const backZ = -Math.cos(this.agentYaw) * 8.2;
        _camTarget.set(this.agentX + backX, 7.2, this.agentZ + backZ);
        _camLook.set(
          this.agentX + Math.sin(this.agentYaw) * 3.2,
          1.1,
          this.agentZ + Math.cos(this.agentYaw) * 3.2,
        );
      } else {
        const span = Math.max(this.maze.rows, this.maze.cols) * this.maze.cellSize;
        _camTarget.set(0, span * 0.96, 4.5);
        _camLook.set(0, 0, 0);
      }

      const damp = 1 - Math.exp(-7.5 * dt);
      this.cameraCurrentPos.lerp(_camTarget, damp);
      this.cameraCurrentLook.lerp(_camLook, damp);
    }

    _v1.copy(this.cameraCurrentPos);
    if (this.shakeIntensity > 0.005) {
      _v1.x += (Math.random() - 0.5) * this.shakeIntensity * 1.2;
      _v1.y += (Math.random() - 0.5) * this.shakeIntensity * 0.8;
      _v1.z += (Math.random() - 0.5) * this.shakeIntensity * 1.2;
      this.shakeIntensity *= Math.exp(-10 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.copy(_v1);
    this.camera.lookAt(this.cameraCurrentLook);
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 9.5 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.06) {
        p.mesh.position.y = 0.06;
        p.vy *= -0.35;
      }
      const alpha = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(alpha);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = alpha;
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  private emitHud(): void {
    const cfg = SECTORS[this.sector - 1] ?? SECTORS[0];
    let alertCount = 0;
    for (const g of this.goons) {
      if (g.state === 'telegraph' || g.state === 'chase') alertCount++;
    }

    this.onHudUpdate({
      phase: this.phase,
      missionStage: this.missionStage,
      controlMode: this.controlMode,
      cameraPreset: this.cameraPreset,
      sector: this.sector,
      sectorName: cfg.name,
      integrity: this.integrity,
      maxIntegrity: this.maxIntegrity,
      score: this.score,
      shardsCollected: this.shardsCollected,
      shardsTotal: this.shards.length,
      shardBank: this.shardBank,
      upgrades: { ...this.upgrades },
      timeElapsed: this.timeElapsed,
      bestScore: this.bestScore,
      dashReadyPct: 1 - this.dashCooldown / this.getDashMaxCooldown(),
      empReadyPct: 1 - this.empCooldown / this.getEmpMaxCooldown(),
      decoyReadyPct: 1 - this.decoyCooldown / this.getDecoyMaxCooldown(),
      isStealth: this.isStealth,
      alertCount,
      isLockdown: this.missionStage === 'extract',
      showHeatmap: this.showHeatmap,
      showPathRibbon: this.showPathRibbon,
      speedMultiplier: this.speedMultiplier,
      muted: this.sound.isMuted(),
      rlAlgorithm: this.rlBrain.algorithm,
      rlAlpha: this.rlBrain.alpha,
      rlGamma: this.rlBrain.gamma,
      rlEpisode: this.rlBrain.episode,
      rlEpsilon: this.rlBrain.epsilon,
      rlStatesLearned: this.rlBrain.getStatesLearned(),
      rlEpisodeReward: Math.round(this.rlBrain.episodeReward),
      rlSuccessCount: this.rlBrain.successCount,
      rlLastOutcome: this.rlBrain.lastOutcome,
      rlHistory: [...this.rlBrain.history],
      beaconCount: this.beacons.length,
      bannerText: this.bannerText,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener(
      'pointerdown',
      this.handlePointerDown,
    );
    this.renderer.domElement.removeEventListener(
      'contextmenu',
      this.handleContextMenu,
    );

    this.clearGroup(this.mazeGroup);
    this.clearGroup(this.heatmapGroup);
    this.clearGroup(this.beaconGroup);
    this.clearGroup(this.particleGroup);
    this.ribbonLine.geometry.dispose();
    this.ribbonMat.dispose();
    this.textures.dispose();
    this.sound.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
