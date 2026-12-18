import { Trash2, X } from 'lucide-react';
import type { HudSnapshot, RLAlgorithm } from '../game/types';

interface RLLabDrawerProps {
  open: boolean;
  hud: HudSnapshot;
  onClose: () => void;
  onSetAlgorithm: (algo: RLAlgorithm) => void;
  onSetHyperparams: (alpha: number, gamma: number, epsilon: number) => void;
  onClearBeacons: () => void;
  onToggleRibbon: () => void;
}

export function RLLabDrawer({
  open,
  hud,
  onClose,
  onSetAlgorithm,
  onSetHyperparams,
  onClearBeacons,
  onToggleRibbon,
}: RLLabDrawerProps) {
  if (!open || hud.phase === 'title') return null;

  const history = hud.rlHistory;
  const maxAbs = Math.max(
    60,
    ...history.map((h) => Math.abs(h.reward)),
  );
  const w = 260;
  const h = 58;

  const points =
    history.length > 1
      ? history
          .map((item, idx) => {
            const x = (idx / (history.length - 1)) * w;
            const norm = (item.reward + maxAbs) / (maxAbs * 2);
            const y = h - Math.max(0.05, Math.min(0.95, norm)) * h;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ')
      : `0,${h / 2} ${w},${h / 2}`;

  const successRate =
    hud.rlEpisode > 1
      ? Math.round((hud.rlSuccessCount / (hud.rlEpisode - 1)) * 100)
      : 0;

  return (
    <div
      className="pointer-events-auto fixed bottom-20 left-1/2 z-20 w-[min(640px,94vw)] -translate-x-1/2 rounded-xl border border-slate-700/85 p-4 shadow-2xl"
      style={{ backgroundColor: 'rgba(9, 14, 23, 0.95)' }}
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
        <div>
          <div className="font-mono-num text-[10px] tracking-widest text-cyan-400">
            REINFORCEMENT LEARNING TELEMETRY & SHAPING
          </div>
          <div className="text-sm font-bold text-white">
            RL POLICY LAB
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Left: Algorithm & Reward Sparkline */}
        <div className="flex flex-col gap-2.5">
          <div className="flex gap-1 rounded-md border border-slate-800 bg-slate-900/90 p-1">
            {(
              [
                { id: 'q_learning', label: 'Q-Learn' },
                { id: 'sarsa', label: 'SARSA' },
                { id: 'double_q', label: 'Double-Q' },
              ] as const
            ).map((algo) => (
              <button
                key={algo.id}
                type="button"
                onClick={() => onSetAlgorithm(algo.id)}
                className={`flex-1 rounded-xs py-1 text-[11px] font-bold transition-colors ${
                  hud.rlAlgorithm === algo.id
                    ? 'border border-cyan-500/50 bg-cyan-500/20 text-cyan-300'
                    : 'border border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {algo.label}
              </button>
            ))}
          </div>

          {/* Episode Reward Sparkline */}
          <div className="rounded-md border border-slate-800 bg-slate-950/80 p-2.5">
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span className="font-mono-num text-slate-400">
                EPISODE REWARD CURVE ({history.length} EP)
              </span>
              <span className="font-mono-num font-bold text-emerald-400">
                WIN {successRate}%
              </span>
            </div>
            <svg
              viewBox={`0 0 ${w} ${h}`}
              className="h-14 w-full overflow-visible"
            >
              <line
                x1="0"
                y1={h / 2}
                x2={w}
                y2={h / 2}
                stroke="#1e293b"
                strokeDasharray="3 3"
              />
              <polyline
                fill="none"
                stroke="#22d3ee"
                strokeWidth="2"
                points={points}
              />
              {history.map((item, idx) => {
                if (history.length <= 1) return null;
                const x = (idx / (history.length - 1)) * w;
                const norm = (item.reward + maxAbs) / (maxAbs * 2);
                const y = h - Math.max(0.05, Math.min(0.95, norm)) * h;
                return (
                  <circle
                    key={item.episode}
                    cx={x}
                    cy={y}
                    r="2.3"
                    fill={item.succeeded ? '#34d399' : '#f43f5e'}
                  />
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right: Hyperparameter Sliders & Beacons */}
        <div className="flex flex-col justify-between gap-2.5">
          <div className="space-y-2">
            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="font-mono-num text-slate-300">
                α Learning Rate ({hud.rlAlpha.toFixed(2)})
              </span>
              <input
                type="range"
                min={0.05}
                max={0.9}
                step={0.05}
                value={hud.rlAlpha}
                onChange={(e) =>
                  onSetHyperparams(
                    parseFloat(e.target.value),
                    hud.rlGamma,
                    hud.rlEpsilon,
                  )
                }
                className="w-28 accent-cyan-400"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="font-mono-num text-slate-300">
                γ Discount ({hud.rlGamma.toFixed(2)})
              </span>
              <input
                type="range"
                min={0.55}
                max={0.99}
                step={0.01}
                value={hud.rlGamma}
                onChange={(e) =>
                  onSetHyperparams(
                    hud.rlAlpha,
                    parseFloat(e.target.value),
                    hud.rlEpsilon,
                  )
                }
                className="w-28 accent-cyan-400"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-xs">
              <span className="font-mono-num text-slate-300">
                ε Explore ({Math.round(hud.rlEpsilon * 100)}%)
              </span>
              <input
                type="range"
                min={0.02}
                max={0.9}
                step={0.02}
                value={hud.rlEpsilon}
                onChange={(e) =>
                  onSetHyperparams(
                    hud.rlAlpha,
                    hud.rlGamma,
                    parseFloat(e.target.value),
                  )
                }
                className="w-28 accent-amber-400"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
            <span className="font-mono-num text-[10px] text-slate-400">
              L-Click Floor: +Target · R-Click: -Avoid
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleRibbon}
                className={`rounded-xs border px-2 py-1 text-[11px] font-semibold ${
                  hud.showPathRibbon
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                Path Trail
              </button>
              {hud.beaconCount > 0 && (
                <button
                  type="button"
                  onClick={onClearBeacons}
                  className="flex items-center gap-1 rounded-xs border border-red-500/40 bg-red-500/10 px-2 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Clear ({hud.beaconCount})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
