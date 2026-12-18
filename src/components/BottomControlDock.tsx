import { useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Grid,
  Pause,
  RefreshCw,
  Shield,
  User,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { CameraPreset, ControlMode, HudSnapshot } from '../game/types';

interface BottomControlDockProps {
  hud: HudSnapshot;
  labOpen: boolean;
  onToggleLab: () => void;
  onOpenArmory: () => void;
  onSetControlMode: (mode: ControlMode) => void;
  onTrainBatch: () => void;
  onToggleHeatmap: () => void;
  onSetSpeed: (mult: 1 | 2 | 4) => void;
  onSetCamera: (preset: CameraPreset) => void;
  onRegenerateMaze: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

export function BottomControlDock({
  hud,
  labOpen,
  onToggleLab,
  onOpenArmory,
  onSetControlMode,
  onTrainBatch,
  onToggleHeatmap,
  onSetSpeed,
  onSetCamera,
  onRegenerateMaze,
  onToggleMute,
  onTogglePause,
}: BottomControlDockProps) {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') {
        setCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (hud.phase === 'title') return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center transition-transform duration-200"
      style={{
        maxWidth: 'min(980px, 96vw)',
        transform: collapsed
          ? 'translate(-50%, calc(100% - 26px))'
          : 'translate(-50%, 0)',
      }}
    >
      {/* Collapse / Expand Toggle Tab */}
      <button
        type="button"
        onClick={() => setCollapsed((c) => !c)}
        className="pointer-events-auto mb-1 flex items-center gap-1.5 rounded-t-md border border-b-0 border-slate-700/80 px-3 py-1 text-[11px] font-medium tracking-wider text-slate-300 hover:text-cyan-300"
        style={{ backgroundColor: 'rgba(9, 14, 23, 0.9)' }}
      >
        {collapsed ? (
          <>
            <ChevronUp className="h-3.5 w-3.5" />
            <span>CONTROLS (H)</span>
          </>
        ) : (
          <>
            <ChevronDown className="h-3.5 w-3.5" />
            <span>HIDE CONTROLS (H)</span>
          </>
        )}
      </button>

      {/* Main Unified Control Dock */}
      <div
        className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-lg border border-slate-700/80 px-2.5 py-2 shadow-2xl"
        style={{ backgroundColor: 'rgba(9, 14, 23, 0.92)' }}
      >
        {/* Mode Switcher: Manual vs RL Autopilot */}
        <div className="flex items-center rounded-md border border-slate-700/80 bg-slate-900/90 p-0.5">
          <button
            type="button"
            onClick={() => onSetControlMode('manual')}
            className={`flex items-center gap-1 rounded-xs px-2 py-1 text-xs font-semibold transition-colors ${
              hud.controlMode === 'manual'
                ? 'border border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
            title="Manual WASD Control (R)"
          >
            <User className="h-3.5 w-3.5" />
            <span>Manual</span>
          </button>
          <button
            type="button"
            onClick={() => onSetControlMode('rl_auto')}
            className={`flex items-center gap-1 rounded-xs px-2 py-1 text-xs font-semibold transition-colors ${
              hud.controlMode === 'rl_auto'
                ? 'border border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
            title="Autonomous RL Agent (R)"
          >
            <Bot className="h-3.5 w-3.5" />
            <span>RL Auto</span>
          </button>
        </div>

        {/* Train RL +25 Episodes */}
        <button
          type="button"
          onClick={onTrainBatch}
          className="flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
          title="Run 25 headless Q-Learning episodes"
        >
          <Cpu className="h-3.5 w-3.5" />
          <span>+25 Ep</span>
        </button>

        {/* RL Lab Drawer Toggle */}
        <button
          type="button"
          onClick={onToggleLab}
          className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${
            labOpen
              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
              : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:text-white'
          }`}
          title="Open RL Policy Lab & Reward Shaping"
        >
          <Activity className="h-3.5 w-3.5" />
          <span>RL Lab</span>
        </button>

        {/* Q-Value Floor Heatmap Toggle */}
        <button
          type="button"
          onClick={onToggleHeatmap}
          className={`flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${
            hud.showHeatmap
              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700 bg-slate-900/80 text-slate-400 hover:text-slate-200'
          }`}
          title="Toggle RL Q-Value Heatmap (M)"
        >
          <Grid className="h-3.5 w-3.5" />
          <span>Q-Map</span>
        </button>

        {/* Shard Armory Button */}
        <button
          type="button"
          onClick={onOpenArmory}
          className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
          title="Spend Data Shards on Upgrades"
        >
          <Shield className="h-3.5 w-3.5" />
          <span className="font-mono-num">Armory ({hud.shardBank})</span>
        </button>

        {/* Simulation Speed */}
        <div className="flex items-center gap-0.5 rounded-md border border-slate-700/80 bg-slate-900/90 p-0.5">
          <Zap className="mx-1 h-3.5 w-3.5 text-slate-400" />
          {([1, 2, 4] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              onClick={() => onSetSpeed(spd)}
              className={`font-mono-num rounded-xs px-1.5 py-1 text-[11px] font-bold ${
                hud.speedMultiplier === spd
                  ? 'bg-slate-700 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title={`Simulation Speed ${spd}x`}
            >
              {spd}x
            </button>
          ))}
        </div>

        {/* Camera Presets */}
        <div className="flex items-center gap-0.5 rounded-md border border-slate-700/80 bg-slate-900/90 p-0.5">
          <Camera className="mx-1 h-3.5 w-3.5 text-slate-400" />
          {(
            [
              { id: 'tactical', label: 'Iso' },
              { id: 'chase', label: 'Chase' },
              { id: 'overhead', label: 'Top' },
            ] as const
          ).map((cam) => (
            <button
              key={cam.id}
              type="button"
              onClick={() => onSetCamera(cam.id)}
              className={`rounded-xs px-1.5 py-1 text-[11px] font-semibold ${
                hud.cameraPreset === cam.id
                  ? 'bg-slate-700 text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cam.label}
            </button>
          ))}
        </div>

        {/* New Maze, Mute, Pause */}
        <button
          type="button"
          onClick={onRegenerateMaze}
          className="flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/80 px-2 py-1.5 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
          title="Generate New Maze Layout"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className="rounded-md border border-slate-700 bg-slate-900/80 p-1.5 text-slate-300 hover:border-slate-500 hover:text-white"
          title={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
        >
          {hud.muted ? (
            <VolumeX className="h-4 w-4 text-red-400" />
          ) : (
            <Volume2 className="h-4 w-4 text-cyan-300" />
          )}
        </button>

        <button
          type="button"
          onClick={onTogglePause}
          className="rounded-md border border-slate-700 bg-slate-900/80 p-1.5 text-slate-300 hover:border-slate-500 hover:text-white"
          title="Pause (Esc)"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
