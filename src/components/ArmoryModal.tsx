import { Shield, Sparkles, Wind, X, Zap } from 'lucide-react';
import { UPGRADE_COSTS } from '../game/MazeGameEngine';
import type { HudSnapshot, UpgradeId } from '../game/types';

interface ArmoryModalProps {
  open: boolean;
  hud: HudSnapshot;
  onClose: () => void;
  onBuyUpgrade: (id: UpgradeId) => void;
}

const UPGRADE_META: {
  id: UpgradeId;
  name: string;
  desc: string;
  icon: typeof Zap;
  accent: string;
}[] = [
  {
    id: 'thrusters',
    name: 'Overclocked Thrusters',
    desc: '+8% movement speed & -15% Dash cooldown per rank.',
    icon: Wind,
    accent: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10',
  },
  {
    id: 'capacitor',
    name: 'EMP Capacitor Array',
    desc: '+1.4m EMP blast radius & +0.7s stun duration per rank.',
    icon: Zap,
    accent: 'text-amber-400 border-amber-500/40 bg-amber-500/10',
  },
  {
    id: 'armor',
    name: 'Reactive Shield Core',
    desc: '+1 Maximum Agent Integrity segment per rank.',
    icon: Shield,
    accent: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
  },
  {
    id: 'decoy_mk2',
    name: 'Hologram Decoy Mk.II',
    desc: '+0.8s decoy lure duration & -1.6s recharge per rank.',
    icon: Sparkles,
    accent: 'text-sky-400 border-sky-500/40 bg-sky-500/10',
  },
];

export function ArmoryModal({
  open,
  hud,
  onClose,
  onBuyUpgrade,
}: ArmoryModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(5, 8, 14, 0.78)' }}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-700 p-6 shadow-2xl"
        style={{ backgroundColor: 'rgba(9, 14, 23, 0.97)' }}
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <div className="font-mono-num text-[11px] tracking-widest text-emerald-400">
              DATA SHARD ARMORY
            </div>
            <h2 className="mt-0.5 text-2xl font-bold text-white">
              AGENT UPGRADES
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1">
              <span className="font-mono-num text-xs font-bold text-emerald-300">
                SHARDS: {hud.shardBank}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5">
          {UPGRADE_META.map((item) => {
            const level = hud.upgrades[item.id];
            const costs = UPGRADE_COSTS[item.id];
            const maxed = level >= costs.length;
            const nextCost = maxed ? 0 : costs[level];
            const canAfford = !maxed && hud.shardBank >= nextCost;
            const Icon = item.icon;

            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/90 p-3.5"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border ${item.accent}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-white">
                        {item.name}
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        LVL {level}/{costs.length}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-400">{item.desc}</p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onBuyUpgrade(item.id)}
                  className={`font-mono-num shrink-0 rounded-md border px-3 py-1.5 text-xs font-bold transition-colors ${
                    maxed
                      ? 'border-slate-700 bg-slate-800 text-slate-500 cursor-default'
                      : canAfford
                        ? 'border-emerald-400/60 bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        : 'border-slate-700 bg-slate-950 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  {maxed ? 'MAXED' : `${nextCost} SHARDS`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
