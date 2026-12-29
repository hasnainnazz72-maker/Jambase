import React from 'react';
import { X, Crown } from 'lucide-react';
import { User, VIPTier } from '../../types';
import { ETB_VIP_TIERS } from '../../data/seedData';

interface MembershipLevelModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  etbVipTiers?: VIPTier[];
  onNavigateTab: (tab: any) => void;
}

export const MembershipLevelModal: React.FC<MembershipLevelModalProps> = ({
  isOpen,
  onClose,
  user,
  etbVipTiers = ETB_VIP_TIERS,
  onNavigateTab
}) => {
  if (!isOpen) return null;

  const activeTiers = etbVipTiers && etbVipTiers.length > 0 ? etbVipTiers : ETB_VIP_TIERS;
  const currentLevel = user?.etbVipLevel || 1;
  const currentTier = activeTiers.find((t) => t.level === currentLevel) || activeTiers[0];
  const displayBal = user?.etbBalance ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-sm max-h-[85vh] rounded-3xl bg-[#10121a] border border-emerald-500/40 overflow-hidden shadow-2xl text-white flex flex-col">
        <div className="relative p-5 bg-gradient-to-br from-[#071f17] via-[#0c1415] to-[#0a0c10] border-b border-neutral-800 shrink-0">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full bg-black/50 text-neutral-400 hover:text-white"
          >
            <X size={18} />
          </button>

          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-black shadow-lg border border-emerald-400/40">
              <Crown size={22} />
            </span>
            <div>
              <h3 className="text-base font-black text-white">ETB Membership Level</h3>
              <p className="text-[11px] text-emerald-300 font-semibold">
                ETB VIP {currentLevel} ({currentTier.name})
              </p>
            </div>
          </div>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">ETB Balance:</span>
              <span className="font-extrabold text-emerald-300">
                {displayBal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">Daily Compound Rate:</span>
              <span className="font-extrabold text-emerald-300">
                {(currentTier.dailyRate * 100).toFixed(1)}% / day
              </span>
            </div>
          </div>

          <h4 className="text-xs font-black uppercase tracking-wider text-neutral-300 px-1 pt-1">
            ETB VIP Packages (1–5)
          </h4>

          <div className="space-y-2.5">
            {activeTiers.map((tier, idx) => {
              const isCurrent = tier.level === currentLevel;
              const etbRange =
                idx < activeTiers.length - 1
                  ? `${tier.minBalance.toLocaleString()} – ${(tier.maxBalance - 1).toLocaleString()} ETB`
                  : `${tier.minBalance.toLocaleString()} – ${tier.maxBalance.toLocaleString()} ETB`;

              return (
                <div
                  key={tier.level}
                  className={`p-3.5 rounded-2xl border transition-all ${
                    isCurrent
                      ? 'bg-gradient-to-r from-emerald-950/60 to-neutral-900 border-emerald-500 shadow-md'
                      : 'bg-neutral-900/80 border-neutral-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-xs font-black ${
                          isCurrent ? 'bg-emerald-600 text-white' : 'bg-neutral-800 text-neutral-300'
                        }`}
                      >
                        ETB V{tier.level}
                      </span>
                      <span className="text-xs font-bold text-white">{tier.name}</span>
                    </div>
                    <span className="text-xs font-extrabold text-emerald-300">
                      {(tier.dailyRate * 100).toFixed(1)}% Daily
                    </span>
                  </div>

                  <div className="mt-2 text-[11px] text-neutral-400 space-y-1">
                    <div className="flex justify-between">
                      <span>Qualifying Balance:</span>
                      <span className="text-neutral-200 font-semibold">{etbRange}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Qualification Rule:</span>
                      <span className="text-neutral-200 font-semibold">Auto-tier by ETB assets</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 bg-neutral-950 border-t border-neutral-800 flex gap-2">
          <button
            onClick={() => {
              onClose();
              onNavigateTab('finance');
            }}
            className="flex-1 py-2.5 rounded-xl text-white font-extrabold text-xs shadow-md border bg-gradient-to-r from-emerald-700 to-emerald-600 border-emerald-400/40"
          >
            Deposit ETB via CBE
          </button>
        </div>
      </div>
    </div>
  );
};
