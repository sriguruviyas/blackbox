export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type MissionStage = 'infiltrate' | 'extract';

export type ControlMode = 'manual' | 'rl_auto';

export type CameraPreset = 'tactical' | 'chase' | 'overhead';

export type GoonAIState = 'patrol' | 'telegraph' | 'chase' | 'stunned';

export type RLAlgorithm = 'q_learning' | 'sarsa' | 'double_q';

export type UpgradeId = 'thrusters' | 'capacitor' | 'armor' | 'decoy_mk2';

export interface UpgradeLevels {
  thrusters: number; // 0..3
  capacitor: number; // 0..3
  armor: number;     // 0..2
  decoy_mk2: number; // 0..3
}

export interface RLHyperparams {
  algorithm: RLAlgorithm;
  alpha: number;
  gamma: number;
  epsilon: number;
}

export interface EpisodeMetric {
  episode: number;
  reward: number;
  steps: number;
  succeeded: boolean;
}

export interface RewardBeacon {
  r: number;
  c: number;
  type: 'attract' | 'avoid';
}

export interface CellCoord {
  r: number;
  c: number;
}

export interface GoonRoute {
  id: number;
  variant: 'enforcer' | 'sentinel';
  waypoints: CellCoord[];
  speed: number;
  visionRange: number;
  visionHalfAngle: number;
}

export interface CameraTrapDef {
  id: number;
  mountCell: CellCoord;
  watchCell: CellCoord;
  baseYaw: number;
  sweepAngle: number;
  sweepSpeed: number;
  range: number;
}

export interface LaserGateDef {
  id: number;
  cell: CellCoord;
  orientation: 'ns' | 'ew';
  cycleDuration: number;
  phaseOffset: number;
}

export interface MazeData {
  rows: number;
  cols: number;
  cellSize: number;
  /** 1 = wall, 0 = floor */
  grid: number[][];
  exitCell: CellCoord;
  vaultCell: CellCoord;
  shardCells: CellCoord[];
  goonRoutes: GoonRoute[];
  cameraTraps: CameraTrapDef[];
  laserGates: LaserGateDef[];
  /** Shortest step distance from each cell to vaultCell */
  distToVault: number[][];
  /** Shortest step distance from each cell to exitCell */
  distToExit: number[][];
  sector: number;
  seed: number;
}

export interface SectorConfig {
  sector: number;
  name: string;
  subtitle: string;
  rows: number;
  cols: number;
  goonCount: number;
  cameraCount: number;
  laserCount: number;
  shardCount: number;
  loopFactor: number;
  goonSpeedMult: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  missionStage: MissionStage;
  controlMode: ControlMode;
  cameraPreset: CameraPreset;
  sector: number;
  sectorName: string;
  integrity: number;
  maxIntegrity: number;
  score: number;
  shardsCollected: number;
  shardsTotal: number;
  shardBank: number;
  upgrades: UpgradeLevels;
  timeElapsed: number;
  bestScore: number;
  dashReadyPct: number;
  empReadyPct: number;
  decoyReadyPct: number;
  isStealth: boolean;
  alertCount: number;
  isLockdown: boolean;
  showHeatmap: boolean;
  showPathRibbon: boolean;
  speedMultiplier: 1 | 2 | 4;
  muted: boolean;
  // RL Telemetry
  rlAlgorithm: RLAlgorithm;
  rlAlpha: number;
  rlGamma: number;
  rlEpisode: number;
  rlEpsilon: number;
  rlStatesLearned: number;
  rlEpisodeReward: number;
  rlSuccessCount: number;
  rlLastOutcome: string;
  rlHistory: EpisodeMetric[];
  beaconCount: number;
  // Transient banner message
  bannerText: string | null;
}
