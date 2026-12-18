import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${ms}`;
}

export function GameHud({ hud }: GameHudProps) {
  if (hud.phase === 'title') return null;

  const isExtract = hud.missionStage === 'extract';
  const algoLabel =
    hud.rlAlgorithm === 'double_q'
      ? 'DOUBLE-Q'
      : hud.rlAlgorithm === 'sarsa'
        ? 'SARSA'
        : 'Q-LEARN';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
      {/* Top Perimeter Clusters */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Objective, Integrity & Tactical Abilities */}
        <div
          className="flex flex-col gap-2 rounded-lg border px-3.5 py-2.5 shadow-lg"
          style={{
            backgroundColor: 'rgba(9, 14, 23, 0.86)',
            borderColor: isExtract
              ? 'rgba(239, 68, 68, 0.55)'
              : 'rgba(56, 189, 248, 0.35)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              className="shrink-0"
            >
              {isExtract ? (
                <path
                  d="M8 1.5L14.5 13H1.5L8 1.5Z"
                  stroke="#f87171"
                  strokeWidth="1.6"
                  fill="rgba(239,68,68,0.22)"
                />
              ) : (
                <rect
                  x="2.5"
                  y="2.5"
                  width="11"
                  height="11"
                  rx="1.5"
                  stroke="#f59e0b"
                  strokeWidth="1.6"
                  fill="rgba(245,158,11,0.18)"
                />
              )}
            </svg>
            <div className="flex flex-col">
              <span className="font-mono-num text-[10px] tracking-widest text-slate-400">
                {hud.sectorName}
              </span>
              <span
                className={`text-xs font-bold tracking-wider uppercase ${
                  isExtract ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {isExtract
                  ? 'LOCKDOWN ACTIVE · RETURN TO AIRLOCK'
                  : 'OBJ // SEIZE ENCRYPTED BLACK BOX'}
              </span>
            </div>
          </div>

          {/* Shield Integrity + Dash / EMP / Decoy Bars */}
          <div className="flex flex-wrap items-center gap-3 pt-0.5">
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-[10px] tracking-wider text-slate-400">
                HP
              </span>
              <div className="flex gap-1">
                {Array.from({ length: hud.maxIntegrity }).map((_, idx) => {
                  const active = idx < hud.integrity;
                  return (
                    <div
                      key={idx}
                      className={`h-2.5 w-4 rounded-xs border transition-colors ${
                        active
                          ? hud.integrity === 1
                            ? 'border-red-400 bg-red-500'
                            : 'border-cyan-300 bg-cyan-400'
                          : 'border-slate-700 bg-slate-900'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-1">
              <span className="font-mono-num text-[10px] tracking-wider text-slate-400">
                DASH
              </span>
              <div className="h-2 w-10 overflow-hidden rounded-xs bg-slate-800">
                <div
                  className="h-full bg-cyan-400 transition-all duration-75"
                  style={{ width: `${Math.round(hud.dashReadyPct * 100)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-1">
              <span className="font-mono-num text-[10px] tracking-wider text-slate-400">
                EMP
              </span>
              <div className="h-2 w-10 overflow-hidden rounded-xs bg-slate-800">
                <div
                  className="h-full bg-amber-400 transition-all duration-75"
                  style={{ width: `${Math.round(hud.empReadyPct * 100)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-1">
              <span className="font-mono-num text-[10px] tracking-wider text-slate-400">
                DECOY
              </span>
              <div className="h-2 w-10 overflow-hidden rounded-xs bg-slate-800">
                <div
                  className="h-full bg-sky-400 transition-all duration-75"
                  style={{ width: `${Math.round(hud.decoyReadyPct * 100)}%` }}
                />
              </div>
            </div>

            {hud.isStealth && (
              <span className="font-mono-num rounded-xs border border-cyan-500/50 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                STEALTH
              </span>
            )}
          </div>
        </div>

        {/* Top-Right: Score, Shards, Timer & RL Telemetry */}
        <div
          className="flex flex-col items-end gap-1.5 rounded-lg border px-3.5 py-2.5 shadow-lg"
          style={{
            backgroundColor: 'rgba(9, 14, 23, 0.86)',
            borderColor: 'rgba(51, 65, 85, 0.85)',
          }}
        >
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end">
              <span className="font-mono-num text-[10px] tracking-wider text-slate-400">
                SHARDS
              </span>
              <span className="font-mono-num text-sm font-bold text-emerald-400">
                {hud.shardsCollected}/{hud.shardsTotal}
              </span>
            </div>
            <div className="h-6 w-px bg-slate-800" />
            <div className="flex flex-col items-end">
              <span className="font-mono-num text-[10px] tracking-wider text-slate-400">
                TIME
              </span>
              <span className="font-mono-num text-sm font-bold text-slate-100">
                {formatTime(hud.timeElapsed)}
              </span>
            </div>
            <div className="h-6 w-px bg-slate-800" />
            <div className="flex flex-col items-end">
              <span className="font-mono-num text-[10px] tracking-wider text-slate-400">
                SCORE
              </span>
              <span className="font-mono-num text-sm font-bold text-cyan-300">
                {hud.score}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 border-t border-slate-800/90 pt-1 text-[11px]">
            <span
              className={`font-mono-num font-bold tracking-wider ${
                hud.controlMode === 'rl_auto'
                  ? 'text-cyan-400'
                  : 'text-slate-300'
              }`}
            >
              {hud.controlMode === 'rl_auto' ? 'RL AUTO' : 'MANUAL'} · {algoLabel}
            </span>
            <span className="font-mono-num text-slate-400">
              EP {hud.rlEpisode}
            </span>
            <span className="font-mono-num text-slate-400">
              ε {Math.round(hud.rlEpsilon * 100)}%
            </span>
            <span className="font-mono-num text-slate-400">
              Q {hud.rlStatesLearned}
            </span>
            {hud.alertCount > 0 && (
              <span className="font-mono-num rounded-xs border border-red-700/70 bg-red-950 px-1.5 py-0.5 text-[10px] font-bold text-red-400">
                ALERT x{hud.alertCount}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Transient Top-Center Event Banner */}
      {hud.bannerText && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-20 -translate-x-1/2">
          <div
            className="rounded-md border px-4 py-1.5 text-center shadow-lg"
            style={{
              backgroundColor: 'rgba(9, 14, 23, 0.92)',
              borderColor: isExtract
                ? 'rgba(239, 68, 68, 0.7)'
                : 'rgba(34, 211, 238, 0.65)',
            }}
          >
            <span className="font-mono-num text-xs font-bold tracking-widest text-slate-100 uppercase">
              {hud.bannerText}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
