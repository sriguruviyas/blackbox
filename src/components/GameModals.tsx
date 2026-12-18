import { useEffect, useState } from 'react';
import { Bot, Play, RotateCcw, Shield, ShieldAlert, Trophy } from 'lucide-react';
import { SECTORS } from '../game/maze';
import type { ControlMode, HudSnapshot } from '../game/types';

interface GameModalsProps {
  hud: HudSnapshot;
  onStart: (mode: ControlMode, sector: number) => void;
  onResume: () => void;
  onRetry: () => void;
  onNextSector: () => void;
  onReturnTitle: () => void;
  onSwitchToRL: () => void;
  onOpenArmory: () => void;
}

export function GameModals({
  hud,
  onStart,
  onResume,
  onRetry,
  onNextSector,
  onReturnTitle,
  onSwitchToRL,
  onOpenArmory,
}: GameModalsProps) {
  const [selectedSector, setSelectedSector] = useState(1);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (hud.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        onStart('manual', selectedSector);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.phase, onStart, selectedSector]);

  // 1. Title Screen Overlay
  if (hud.phase === 'title') {
    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-10">
        <div className="pointer-events-auto max-w-xl">
          <div
            className="inline-flex flex-col gap-4 rounded-xl border border-slate-700/75 p-6 shadow-2xl"
            style={{ backgroundColor: 'rgba(7, 11, 18, 0.84)' }}
          >
            <div className="flex items-center gap-3.5">
              <svg
                width="48"
                height="48"
                viewBox="0 0 48 48"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <polygon
                  points="24,3 43,13.5 43,34.5 24,45 5,34.5 5,13.5"
                  fill="#0f172a"
                  stroke="#38bdf8"
                  strokeWidth="2"
                />
                <polygon
                  points="24,11 35,17.2 35,30.8 24,37 13,30.8 13,17.2"
                  fill="#090d16"
                  stroke="#f59e0b"
                  strokeWidth="2"
                />
                <rect x="20" y="20" width="8" height="8" fill="#f59e0b" />
              </svg>
              <div>
                <div className="font-mono-num text-[11px] font-semibold tracking-[0.26em] text-cyan-400">
                  REINFORCEMENT LEARNING HEIST
                </div>
                <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                  BLACKBOX <span className="text-amber-400">//</span> RL
                </h1>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-slate-300">
              Infiltrate corporate vaults guarded by patrolling squads, security
              cameras, and laser gates. Seize the Black Box, shape the Q-Learning
              agent with live floor beacons, and extract back to the airlock.
            </p>

            {/* Sector Selector */}
            <div className="flex flex-wrap gap-2">
              {SECTORS.map((s) => (
                <button
                  key={s.sector}
                  type="button"
                  onClick={() => setSelectedSector(s.sector)}
                  className={`font-mono-num rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    selectedSector === s.sector
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900/90 text-slate-400 hover:border-slate-500 hover:text-slate-200'
                  }`}
                >
                  SECTOR 0{s.sector}
                </button>
              ))}
            </div>

            {/* Primary & Secondary Launch CTAs */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onStart('manual', selectedSector)}
                className="flex items-center gap-2 rounded-md border border-cyan-300/60 bg-cyan-500 px-5 py-2.5 text-sm font-bold tracking-wide text-slate-950 shadow-lg hover:bg-cyan-400"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>DEPLOY AGENT</span>
              </button>

              <button
                type="button"
                onClick={() => onStart('rl_auto', selectedSector)}
                className="flex items-center gap-2 rounded-md border border-amber-400/60 bg-amber-500/15 px-4 py-2.5 text-sm font-bold tracking-wide text-amber-300 hover:bg-amber-500/25"
              >
                <Bot className="h-4 w-4" />
                <span>WATCH RL AUTOPILOT</span>
              </button>

              <button
                type="button"
                onClick={onOpenArmory}
                className="flex items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/10 px-3.5 py-2.5 text-sm font-bold text-emerald-300 hover:bg-emerald-500/20"
              >
                <Shield className="h-4 w-4" />
                <span className="font-mono-num">ARMORY ({hud.shardBank})</span>
              </button>
            </div>

            {hud.bestScore > 0 && (
              <div className="font-mono-num text-xs text-slate-400">
                HIGHEST EXTRACTION SCORE:{' '}
                <span className="font-bold text-amber-300">{hud.bestScore}</span>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Single Flat Control Hint Line */}
        <div className="pointer-events-none flex justify-center">
          <div
            className="font-mono-num rounded-md border border-slate-800 px-4 py-1.5 text-xs tracking-wider text-slate-300"
            style={{ backgroundColor: 'rgba(7, 11, 18, 0.85)' }}
          >
            WASD Move · Shift Stealth · Space Dash · E EMP · Q Decoy · R RL Auto · Click Floor Beacons
          </div>
        </div>
      </div>
    );
  }

  // 2. Pause Modal
  if (hud.phase === 'paused') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(5, 8, 14, 0.72)' }}
      >
        <div
          className="w-full max-w-sm rounded-xl border border-slate-700 p-6 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 14, 23, 0.96)' }}
        >
          <div className="font-mono-num text-[11px] tracking-widest text-cyan-400">
            SIMULATION SUSPENDED
          </div>
          <h2 className="mt-1 text-2xl font-bold text-white">MISSION PAUSED</h2>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-cyan-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-400"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>RESUME MISSION</span>
            </button>
            <button
              type="button"
              onClick={onOpenArmory}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/20"
            >
              <Shield className="h-4 w-4" />
              <span>OPEN SHARD ARMORY ({hud.shardBank})</span>
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:border-slate-500"
            >
              <RotateCcw className="h-4 w-4" />
              <span>RESTART SECTOR</span>
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full rounded-md border border-slate-800 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
            >
              RETURN TO BRIEFING
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Victory Modal
  if (hud.phase === 'victory') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(5, 8, 14, 0.74)' }}
      >
        <div
          className="w-full max-w-md rounded-xl border border-emerald-500/60 p-6 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 14, 23, 0.96)' }}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-400/50 bg-emerald-500/15 text-emerald-300">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <div className="font-mono-num text-[11px] tracking-widest text-emerald-400">
                BLACK BOX SECURED · +2 BONUS SHARDS
              </div>
              <h2 className="text-2xl font-bold text-white">
                MISSION ACCOMPLISHED
              </h2>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <div className="rounded-md border border-slate-800 bg-slate-900/90 p-3">
              <div className="font-mono-num text-[10px] text-slate-400">
                FINAL SCORE
              </div>
              <div className="font-mono-num mt-0.5 text-xl font-bold text-cyan-300">
                {hud.score}
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-slate-900/90 p-3">
              <div className="font-mono-num text-[10px] text-slate-400">
                EXTRACTION TIME
              </div>
              <div className="font-mono-num mt-0.5 text-xl font-bold text-slate-100">
                {hud.timeElapsed.toFixed(1)}s
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-slate-900/90 p-3">
              <div className="font-mono-num text-[10px] text-slate-400">
                SHARD BANK
              </div>
              <div className="font-mono-num mt-0.5 text-lg font-bold text-emerald-400">
                {hud.shardBank} CREDITS
              </div>
            </div>
            <div className="rounded-md border border-slate-800 bg-slate-900/90 p-3">
              <div className="font-mono-num text-[10px] text-slate-400">
                RL Q-STATES
              </div>
              <div className="font-mono-num mt-0.5 text-lg font-bold text-amber-300">
                {hud.rlStatesLearned} (EP {hud.rlEpisode - 1})
              </div>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onNextSector}
              className="w-full rounded-md bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400"
            >
              {hud.sector < SECTORS.length
                ? `DEPLOY TO SECTOR 0${hud.sector + 1}`
                : 'LOOP TO SECTOR 01'}
            </button>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onOpenArmory}
                className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                ARMORY
              </button>
              <button
                type="button"
                onClick={onRetry}
                className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500"
              >
                REPLAY
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="rounded-md border border-slate-800 px-3 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
              >
                BRIEFING
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 4. Game Over Modal
  if (hud.phase === 'gameover') {
    return (
      <div
        className="fixed inset-0 z-30 flex items-center justify-center p-4"
        style={{ backgroundColor: 'rgba(10, 4, 6, 0.78)' }}
      >
        <div
          className="w-full max-w-md rounded-xl border border-red-500/60 p-6 shadow-2xl"
          style={{ backgroundColor: 'rgba(9, 14, 23, 0.96)' }}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-red-400/50 bg-red-500/15 text-red-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="font-mono-num text-[11px] tracking-widest text-red-400">
                AGENT TERMINATED BY CORPORATE SECURITY
              </div>
              <h2 className="text-2xl font-bold text-white">SIGNAL LOST</h2>
            </div>
          </div>

          <p className="mt-3 text-sm text-slate-300">
            Corporate security neutralized the agent before extraction. Your
            trajectory updated{' '}
            <span className="font-mono-num font-bold text-cyan-300">
              {hud.rlStatesLearned}
            </span>{' '}
            Q-states for the next deployment.
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onRetry}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-red-500 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-400"
            >
              <RotateCcw className="h-4 w-4" />
              <span>REDEPLOY AGENT</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToRL}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-cyan-500/50 bg-cyan-500/15 px-4 py-2.5 text-sm font-bold text-cyan-300 hover:bg-cyan-500/25"
            >
              <Bot className="h-4 w-4" />
              <span>LET RL AUTOPILOT SOLVE</span>
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="w-full rounded-md border border-slate-800 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-slate-200"
            >
              RETURN TO BRIEFING
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
