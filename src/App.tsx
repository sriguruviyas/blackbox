import { useCallback, useEffect, useRef, useState } from 'react';
import { ArmoryModal } from './components/ArmoryModal';
import { BottomControlDock } from './components/BottomControlDock';
import { GameHud } from './components/GameHud';
import { GameModals } from './components/GameModals';
import { RLLabDrawer } from './components/RLLabDrawer';
import { SECTORS } from './game/maze';
import { MazeGameEngine } from './game/MazeGameEngine';
import type {
  CameraPreset,
  ControlMode,
  HudSnapshot,
  RLAlgorithm,
  UpgradeId,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  missionStage: 'infiltrate',
  controlMode: 'manual',
  cameraPreset: 'tactical',
  sector: 1,
  sectorName: SECTORS[0].name,
  integrity: 3,
  maxIntegrity: 3,
  score: 0,
  shardsCollected: 0,
  shardsTotal: SECTORS[0].shardCount,
  shardBank: 0,
  upgrades: { thrusters: 0, capacitor: 0, armor: 0, decoy_mk2: 0 },
  timeElapsed: 0,
  bestScore: 0,
  dashReadyPct: 1,
  empReadyPct: 1,
  decoyReadyPct: 1,
  isStealth: false,
  alertCount: 0,
  isLockdown: false,
  showHeatmap: true,
  showPathRibbon: true,
  speedMultiplier: 1,
  muted: false,
  rlAlgorithm: 'q_learning',
  rlAlpha: 0.35,
  rlGamma: 0.94,
  rlEpisode: 1,
  rlEpsilon: 0.45,
  rlStatesLearned: 0,
  rlEpisodeReward: 0,
  rlSuccessCount: 0,
  rlLastOutcome: 'LEARNING',
  rlHistory: [],
  beaconCount: 0,
  bannerText: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MazeGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [labOpen, setLabOpen] = useState(false);
  const [armoryOpen, setArmoryOpen] = useState(false);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new MazeGameEngine(mount, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback((mode: ControlMode, sector: number) => {
    engineRef.current?.startGame(mode, sector);
  }, []);

  const handleSetControlMode = useCallback((mode: ControlMode) => {
    engineRef.current?.setControlMode(mode);
  }, []);

  const handleTrainBatch = useCallback(() => {
    engineRef.current?.trainRLBatch(25);
  }, []);

  const handleToggleHeatmap = useCallback(() => {
    engineRef.current?.toggleHeatmap();
  }, []);

  const handleToggleRibbon = useCallback(() => {
    engineRef.current?.togglePathRibbon();
  }, []);

  const handleSetSpeed = useCallback((mult: 1 | 2 | 4) => {
    engineRef.current?.setSpeedMultiplier(mult);
  }, []);

  const handleSetCamera = useCallback((preset: CameraPreset) => {
    engineRef.current?.setCameraPreset(preset);
  }, []);

  const handleRegenerateMaze = useCallback(() => {
    engineRef.current?.regenerateMaze();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleRetry = useCallback(() => {
    engineRef.current?.retrySector();
  }, []);

  const handleNextSector = useCallback(() => {
    engineRef.current?.nextSector();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setLabOpen(false);
    engineRef.current?.returnToTitle();
  }, []);

  const handleSwitchToRL = useCallback(() => {
    engineRef.current?.startGame('rl_auto', hud.sector);
  }, [hud.sector]);

  const handleSetAlgorithm = useCallback((algo: RLAlgorithm) => {
    engineRef.current?.setRLAlgorithm(algo);
  }, []);

  const handleSetHyperparams = useCallback(
    (alpha: number, gamma: number, epsilon: number) => {
      engineRef.current?.setRLHyperparams(alpha, gamma, epsilon);
    },
    [],
  );

  const handleClearBeacons = useCallback(() => {
    engineRef.current?.clearBeacons();
  }, []);

  const handleBuyUpgrade = useCallback((id: UpgradeId) => {
    engineRef.current?.buyUpgrade(id);
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#070b12]">
      {/* Isolated WebGL Canvas Mount */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {/* Minimal Perimeter HUD */}
      <GameHud hud={hud} />

      {/* Collapsible RL Policy Lab Drawer */}
      <RLLabDrawer
        open={labOpen}
        hud={hud}
        onClose={() => setLabOpen(false)}
        onSetAlgorithm={handleSetAlgorithm}
        onSetHyperparams={handleSetHyperparams}
        onClearBeacons={handleClearBeacons}
        onToggleRibbon={handleToggleRibbon}
      />

      {/* Collapsible Bottom Control Dock */}
      <BottomControlDock
        hud={hud}
        labOpen={labOpen}
        onToggleLab={() => setLabOpen((v) => !v)}
        onOpenArmory={() => setArmoryOpen(true)}
        onSetControlMode={handleSetControlMode}
        onTrainBatch={handleTrainBatch}
        onToggleHeatmap={handleToggleHeatmap}
        onSetSpeed={handleSetSpeed}
        onSetCamera={handleSetCamera}
        onRegenerateMaze={handleRegenerateMaze}
        onToggleMute={handleToggleMute}
        onTogglePause={handleTogglePause}
      />

      {/* Title / Pause / Victory / Game Over Modals */}
      <GameModals
        hud={hud}
        onStart={handleStart}
        onResume={handleTogglePause}
        onRetry={handleRetry}
        onNextSector={handleNextSector}
        onReturnTitle={handleReturnTitle}
        onSwitchToRL={handleSwitchToRL}
        onOpenArmory={() => setArmoryOpen(true)}
      />

      {/* Data Shard Armory Upgrades Modal */}
      <ArmoryModal
        open={armoryOpen}
        hud={hud}
        onClose={() => setArmoryOpen(false)}
        onBuyUpgrade={handleBuyUpgrade}
      />
    </div>
  );
}
