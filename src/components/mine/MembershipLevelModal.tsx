import React, { useState } from 'react';
import { X, Crown } from 'lucide-react';
import { User, VIPTier, CurrencyCode } from '../../types';
import { VIP_TIERS, ETB_VIP_TIERS } from '../../data/seedData';

interface MembershipLevelModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  vipTiers?: VIPTier[];
  etbVipTiers?: VIPTier[];
  onNavigateTab: (tab: any) => void;
}

export const MembershipLevelModal: React.FC<MembershipLevelModalProps> = ({
  isOpen,
  onClose,
  user,
  vipTiers = VIP_TIERS,
  etbVipTiers = ETB_VIP_TIERS,
  onNavigateTab
}) => {
  const [currencyTab, setCurrencyTab] = useState<CurrencyCode>(
    user?.activeCurrency === 'ETB' ? 'ETB' : 'USD'
  );

  if (!isOpen) return null;

  const isEtb = currencyTab === 'ETB';
  const activeTiers = isEtb
    ? (etbVipTiers && etbVipTiers.length > 0 ? etbVipTiers : ETB_VIP_TIERS)
    : (vipTiers && vipTiers.length > 0 ? vipTiers : VIP_TIERS);

  const currentLevel = isEtb ? (user?.etbVipLevel || 1) : (user?.vipLevel || 1);
  const currentTier = activeTiers.find(t => t.level === currentLevel) || activeTiers[0];
  const displayBal = isEtb ? (user?.etbBalance ?? 0) : (user?.usdBalance ?? user?.balance ?? 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="w-full max-w-sm max-h-[85vh] rounded-3xl bg-[#10121a] border border-[#DC2626]/40 overflow-hidden shadow-2xl text-white flex flex-col">
        {/* Header */}
        <div className="relative p-5 bg-gradient-to-br from-[#2a0808] via-[#1a0f12] to-[#0a0c10] border-b border-neutral-800 shrink-0">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 rounded-full bg-black/50 text-neutral-400 hover:text-white"
          >
            <X size={18} />
          </button>

          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-[#FDE047] flex items-center justify-center font-black shadow-lg shadow-[#DC2626]/30 border border-[#E5A93C]/40">
              <Crown size={22} />
            </span>
            <div>
              <h3 className="text-base font-black text-white">Membership Level</h3>
              <p className="text-[11px] text-[#E5A93C] font-semibold">
                {isEtb ? `ETB VIP ${currentLevel}` : `USD VIP ${currentLevel}`} ({currentTier.name})
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 mt-3 p-1 rounded-xl bg-black/60 border border-neutral-800 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setCurrencyTab('USD')}
              className={`py-1.5 rounded-lg transition-colors ${
                !isEtb ? 'bg-[#DC2626] text-white' : 'text-neutral-400 hover:text-white'
              }`}
            >
              USD VIP (1–6)
            </button>
            <button
              type="button"
              onClick={() => setCurrencyTab('ETB')}
              className={`py-1.5 rounded-lg transition-colors ${
                isEtb ? 'bg-emerald-600 text-white' : 'text-neutral-400 hover:text-white'
              }`}
            >
              ETB VIP (1–5)
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {/* User Status Card */}
          <div className="p-4 rounded-2xl bg-neutral-900 border border-neutral-800 space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">{isEtb ? 'ETB Balance:' : 'USD Balance:'}</span>
              <span className={`font-extrabold ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
                {isEtb
                  ? `${displayBal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ETB`
                  : `$${displayBal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT`}
              </span>
            </div>
            {!isEtb && (
              <div className="flex justify-between items-center">
                <span className="text-neutral-400">Valid Direct Investors:</span>
                <span className="font-extrabold text-white">{user?.validDirectMembersCount || 0} Members</span>
              </div>
            )}
            <div className="flex justify-between items-center">
              <span className="text-neutral-400">Daily Compound Rate:</span>
              <span className={`font-extrabold ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
                {(currentTier.dailyRate * 100).toFixed(1)}% / day
              </span>
            </div>
          </div>

          <h4 className="text-xs font-black uppercase tracking-wider text-neutral-300 px-1 pt-1">
            {isEtb ? 'ETB VIP Packages (Strict Isolation)' : 'USD VIP Tier Privileges'}
          </h4>

          {/* Tiers List */}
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
                      ? isEtb
                        ? 'bg-gradient-to-r from-emerald-950/60 to-neutral-900 border-emerald-500 shadow-md'
                        : 'bg-gradient-to-r from-[#2c0d0d] to-neutral-900 border-[#DC2626] shadow-md shadow-[#DC2626]/20'
                      : 'bg-neutral-900/80 border-neutral-800'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-lg text-xs font-black ${
                          isCurrent
                            ? isEtb
                              ? 'bg-emerald-600 text-white'
                              : 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] text-white border border-[#E5A93C]/40'
                            : 'bg-neutral-800 text-neutral-300'
                        }`}
                      >
                        {isEtb ? `ETB V${tier.level}` : `VIP ${tier.level}`}
                      </span>
                      <span className="text-xs font-bold text-white">{tier.name}</span>
                    </div>
                    <span className={`text-xs font-extrabold ${isEtb ? 'text-emerald-300' : 'text-[#E5A93C]'}`}>
                      {(tier.dailyRate * 100).toFixed(1)}% Daily
                    </span>
                  </div>

                  <div className="mt-2 text-[11px] text-neutral-400 space-y-1">
                    <div className="flex justify-between">
                      <span>Qualifying Balance:</span>
                      <span className="text-neutral-200 font-semibold">
                        {isEtb ? etbRange : `$${tier.minBalance.toLocaleString()} – $${tier.maxBalance.toLocaleString()} USDT`}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Qualification Rule:</span>
                      <span className="text-neutral-200 font-semibold">
                        {isEtb
                          ? 'Auto-tier by ETB assets'
                          : tier.minDirectMembers === 0
                          ? 'None required'
                          : `${tier.minDirectMembers} valid members (≥$30 USDT)`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-neutral-950 border-t border-neutral-800 flex gap-2">
          <button
            onClick={() => {
              onClose();
              onNavigateTab('finance');
            }}
            className={`flex-1 py-2.5 rounded-xl text-white font-extrabold text-xs shadow-md border ${
              isEtb
                ? 'bg-gradient-to-r from-emerald-700 to-emerald-600 border-emerald-400/40'
                : 'bg-gradient-to-r from-[#DC2626] to-[#B91C1C] hover:from-[#EF4444] border-[#E5A93C]/40'
            }`}
          >
            {isEtb ? 'Deposit ETB via CBE' : 'Upgrade via Recharge'}
          </button>
        </div>
      </div>
    </div>
  );
};
